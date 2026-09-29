import { describe, expect, it } from "vitest";
import { TradeApiError, fetchTrade, parseTradeXml, redactKey, serviceKey, tradeUrl } from "../tradeSource";
import { SERVICE_KEY_IS_NULL_401, gatewayError, tradeBody } from "../fixtures/tradeXml";

/**
 * The Korea Customs parser. The 401 body is recorded; the normal bodies follow
 * the documented shape with synthetic numbers (see fixtures/tradeXml.ts).
 */

const US_ROWS = tradeBody([
  { year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "123456789", expWgt: "4567.5" },
  { year: "2026.08", hs: "3304991000", statCd: "US", expDlr: "98,765,432", expWgt: "3210" },
]);

function reply(status: number, body: string): typeof fetch {
  return (async () => new Response(body, { status, headers: { "content-type": "text/xml" } })) as unknown as typeof fetch;
}

async function kindOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "resolved";
  } catch (e) {
    return e instanceof TradeApiError ? e.kind : `other: ${String(e)}`;
  }
}

describe("normal answers", () => {
  it("parses per-month rows into USD and kg", () => {
    const r = parseTradeXml(US_ROWS, "US");
    expect(r.droppedNonMonth).toBe(0);
    expect(r.rows).toEqual([
      { partner: "US", hs10: "3304991000", period: "2026-07", valueUsd: 123456789, qtyKg: 4567.5 },
      { partner: "US", hs10: "3304991000", period: "2026-08", valueUsd: 98765432, qtyKg: 3210 },
    ]);
  });

  it("scales a thousand-dollar unit when the switch says so (key-day checklist 1)", () => {
    expect(parseTradeXml(US_ROWS, "US", { valueUnit: "thousand_usd" }).rows[0].valueUsd).toBe(123456789000);
  });

  it("drops and counts a total row and any other non-month row (checklist 2)", () => {
    const body = tradeBody([
      { year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "10", expWgt: "1" },
      { year: "총계", hs: "3304991000", statCd: "US", expDlr: "10", expWgt: "1" },
      { year: "2026", hs: "3304991000", statCd: "US", expDlr: "10", expWgt: "1" },
    ]);
    const r = parseTradeXml(body, "US");
    expect(r.rows).toHaveLength(1);
    expect(r.droppedNonMonth).toBe(2);
  });

  it("reads the World endpoint's hsCode field and files the rows under WORLD", () => {
    const body = tradeBody([{ year: "202608", hs: "3304991000", expDlr: "500", expWgt: "20" }], { world: true });
    expect(parseTradeXml(body, "WORLD").rows).toEqual([{ partner: "WORLD", hs10: "3304991000", period: "2026-08", valueUsd: 500, qtyKg: 20 }]);
  });

  it("treats an empty item list as a real zero — no rows, no error (checklist 4)", () => {
    expect(parseTradeXml(tradeBody([]), "US")).toEqual({ rows: [], droppedNonMonth: 0 });
  });

  it("treats resultCode 03 (NODATA) as empty while the switch says so, and as an error when it does not", () => {
    const body = tradeBody([], { resultCode: "03", resultMsg: "NODATA_ERROR" });
    expect(parseTradeXml(body, "US").rows).toEqual([]);
    expect(() => parseTradeXml(body, "US", { nodataIsEmpty: false })).toThrow(TradeApiError);
  });
});

describe("refusals and errors", () => {
  it("reads the recorded keyless 401 as no_key, code 20, and stops the run", async () => {
    const err = (() => {
      try {
        parseTradeXml(SERVICE_KEY_IS_NULL_401, "US");
      } catch (e) {
        return e as TradeApiError;
      }
    })()!;
    expect(err.kind).toBe("no_key");
    expect(err.code).toBe("20");
    expect(err.stopsRun).toBe(true);
    expect(err.retryable).toBe(false);
    // Through the client too: the 401 status must not hide the XML reason.
    expect(await kindOf(fetchTrade({ partner: "US", hsSgn: "3304991000", from: "2026-07", to: "2026-07" }, "k", { fetchImpl: reply(401, SERVICE_KEY_IS_NULL_401) }))).toBe("no_key");
  });

  it("maps the gateway's codes to what the caller must do", () => {
    const k = (code: string) => {
      try {
        parseTradeXml(gatewayError(code, "X"), "US");
      } catch (e) {
        return e as TradeApiError;
      }
      throw new Error("did not throw");
    };
    expect(k("22").kind).toBe("daily_limit");
    expect(k("22").stopsRun).toBe(true);
    expect(k("23").kind).toBe("rate_limit");
    expect(k("23").retryable).toBe(true);
    expect(k("30").kind).toBe("auth");
    expect(k("31").kind).toBe("auth");
    expect(k("29").kind).toBe("blocked");
    expect(k("29").stopsRun).toBe(true);
    expect(k("05").kind).toBe("transient");
    expect(k("10").kind).toBe("bad_request");
  });

  it("maps a non-00 result code in a normal envelope the same way", () => {
    expect(() => parseTradeXml(tradeBody([], { resultCode: "22", resultMsg: "LIMITED" }), "US")).toThrow(/KCS answered 22/);
  });

  it("fails loud on a blank export field rather than inventing a zero", () => {
    const body = tradeBody([{ year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "", expWgt: "1" }]);
    expect(() => parseTradeXml(body, "US")).toThrow(/expDlr> missing or blank/);
  });

  it("refuses a row for a country other than the one asked for", () => {
    expect(() => parseTradeXml(US_ROWS, "JP")).toThrow(/asked for JP/);
  });

  it("refuses the same line twice in one answer", () => {
    const body = tradeBody([
      { year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "1", expWgt: "1" },
      { year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "2", expWgt: "1" },
    ]);
    expect(() => parseTradeXml(body, "US")).toThrow(/twice/);
  });

  it("refuses a truncated answer when a totalCount says there are more rows (checklist 7)", () => {
    const body = tradeBody([{ year: "2026.07", hs: "3304991000", statCd: "US", expDlr: "1", expWgt: "1" }], { totalCount: 40 });
    expect(() => parseTradeXml(body, "US")).toThrow(/truncated/);
  });

  it("refuses an answer that fills a page with no total — a silent page would bank zeros", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ year: `2025.${String(i + 1).padStart(2, "0")}`, hs: "3304991000", statCd: "US", expDlr: "1", expWgt: "1" }));
    expect(() => parseTradeXml(tradeBody(ten, { numOfRows: 10 }), "US")).toThrow(/may be truncated/);
    expect(parseTradeXml(tradeBody(ten, { numOfRows: 10, totalCount: 10 }), "US").rows).toHaveLength(10);
    expect(parseTradeXml(tradeBody(ten.slice(0, 7), { numOfRows: 10 }), "US").rows).toHaveLength(7);
  });

  it("refuses an answer whose rows are all totals — a summed window is not a year of zeros", () => {
    const body = tradeBody([{ year: "총계", hs: "3304991000", statCd: "US", expDlr: "500", expWgt: "1" }]);
    expect(() => parseTradeXml(body, "US")).toThrow(/none of them a single month/);
  });

  it("refuses a body that is not XML, or not a shape it knows", () => {
    expect(() => parseTradeXml("<html>maintenance</html>", "US")).toThrow(/resultCode/);
    expect(() => parseTradeXml("Service Unavailable", "US")).toThrow(/not XML/);
  });

  it("classifies transport failures", async () => {
    const q = { partner: "US", hsSgn: "3304991000", from: "2026-07", to: "2026-07" };
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: reply(503, "Service Unavailable") }))).toBe("transient");
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: reply(404, "Not Found") }))).toBe("bad_request");
    const boom = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: boom }))).toBe("transient");
    const slow = (async () => {
      const e = new Error("timed out");
      e.name = "TimeoutError";
      throw e;
    }) as unknown as typeof fetch;
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: slow }))).toBe("timeout");
    expect((await fetchTrade(q, "k", { fetchImpl: reply(200, US_ROWS) })).rows).toHaveLength(2);
  });

  it("retries a 5xx whose body is an HTML error page — gateway trouble, not a shape to fail on", async () => {
    const q = { partner: "US", hsSgn: "3304991000", from: "2026-07", to: "2026-07" };
    const page = "<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>";
    const err = await fetchTrade(q, "k", { fetchImpl: reply(502, page) }).catch((e) => e);
    expect(err).toBeInstanceOf(TradeApiError);
    expect(err.kind).toBe("transient");
    expect(err.status).toBe(502);
    expect(err.retryable).toBe(true);
    // The same page with a 200 is still a shape this parser does not know.
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: reply(200, page) }))).toBe("parse");
    // A gateway refusal that explains itself keeps its own kind whatever the status.
    expect(await kindOf(fetchTrade(q, "k", { fetchImpl: reply(503, gatewayError("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")) }))).toBe("daily_limit");
  });
});

describe("requests", () => {
  it("asks the country endpoint with cntyCd and the World endpoint without it", () => {
    const c = new URL(tradeUrl({ partner: "US", hsSgn: "3304991000", from: "2025-09", to: "2026-08" }, "abc"));
    expect(c.pathname).toBe("/1220000/nitemtrade/getNitemtradeList");
    expect(c.searchParams.get("cntyCd")).toBe("US");
    expect(c.searchParams.get("strtYymm")).toBe("202509");
    expect(c.searchParams.get("endYymm")).toBe("202608");
    expect(c.searchParams.get("hsSgn")).toBe("3304991000");
    const w = new URL(tradeUrl({ partner: "WORLD", hsSgn: "3304991000", from: "2026-08", to: "2026-08" }, "abc"));
    expect(w.pathname).toBe("/1220000/Itemtrade/getItemtradeList");
    expect(w.searchParams.has("cntyCd")).toBe(false);
  });

  it("accepts either form of the data.go.kr key, and never lets it reach a log", () => {
    expect(serviceKey({ DATA_GO_KR_SERVICE_KEY: "a+b/c==" })).toBe("a+b/c==");
    expect(serviceKey({ DATA_GO_KR_SERVICE_KEY: "a%2Bb%2Fc%3D%3D" })).toBe("a+b/c==");
    expect(serviceKey({ DATA_GO_KR_SERVICE_KEY: "  " })).toBeNull();
    expect(serviceKey({})).toBeNull();
    const url = tradeUrl({ partner: "US", hsSgn: "3304", from: "2026-08", to: "2026-08" }, "a+b/c==");
    // The decoded key is encoded exactly once on the wire.
    expect(new URL(url).searchParams.get("serviceKey")).toBe("a+b/c==");
    expect(redactKey(url)).not.toContain("a%2Bb");
    expect(redactKey(url)).toContain("serviceKey=<redacted>");
  });
});
