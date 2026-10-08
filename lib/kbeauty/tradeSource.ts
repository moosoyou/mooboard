import "server-only";

import { periodFromApi, toYymm, type Period } from "./tradePeriods";

/**
 * Korea Customs Service trade statistics, read through data.go.kr.
 *
 *   15100475  관세청_품목별 국가별 수출입실적(GW)
 *             GET {BASE}/nitemtrade/getNitemtradeList
 *               ?serviceKey&strtYymm&endYymm&cntyCd(REQUIRED, ISO-2)&hsSgn(optional)
 *   15101609  관세청_품목별 수출입실적(GW) — World, no country
 *             GET {BASE}/Itemtrade/getItemtradeList
 *               ?serviceKey&strtYymm&endYymm&hsSgn(optional)
 *
 * Both answer XML: <response><header><resultCode/><resultMsg/></header>
 * <body><items><item>…</item></items></body></response>. Item fields per the
 * dataset pages (read 2026-09-28): year ("2016.01"), statCd / statCdCntnKor1
 * (country, 15100475 only), hsCd (15100475) or hsCode (15101609), statKor
 * (item name), expWgt (kg, net), expDlr ("수출금액(달러)", the declared FOB
 * dollar value), impWgt, impDlr, balPayments. The window is one year or less.
 * Figures are revised: "매월 15일경 … 전월까지의 자료를 현행화" — every month
 * around the 15th KCS re-states everything through the previous month.
 *
 * A gateway refusal comes back as a different document, recorded verbatim on
 * 2026-09-28 from a keyless call (HTTP 401):
 *   <OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE_KEY_IS_NULL</errMsg>
 *   <returnAuthMsg>서비스 접근거부</returnAuthMsg><returnReasonCode>20</returnReasonCode>…
 *
 * ─── KEY-DAY CHECKLIST ────────────────────────────────────────────────────
 * Nothing below has been seen with a key. Each is ONE switch in `KCS_API` (or
 * one declaration in tradeCodes.ts), and `node scripts/backfill-kb-trade.mjs
 * --probe` makes the handful of calls that settles them, printing the raw XML:
 *
 *  1. expDlr unit — dollars (the field title says 달러; TRASS and KCII publish
 *     thousand USD). Check: World 3304991000 for one recent month should be
 *     hundreds of millions of dollars. → `valueUnit`
 *  2. Rows per month plus a total ("총계") row? Non-month rows are dropped and
 *     counted either way; confirm nothing else rides along. → `periodFromApi`
 *  3. Does a 4-digit (or 2-digit) hsSgn return ONE aggregated line or every
 *     10-digit line beneath it? The docs sample returns hsCd "0202". Until
 *     known, every line is queried at 10 digits, which is correct under both
 *     answers and costs 34 calls per partner-window instead of 6.
 *     → `hsQueryMode: "heading"` once expansion is confirmed.
 *  4. The NODATA shape: an empty <items/>, a resultCode "03", or something
 *     else. Empty items are a real zero; code 03 is treated the same
 *     (`nodataIsEmpty`); anything else fails loud.
 *  5. History depth. SETTLED 2026-10-05: both endpoints reach back to
 *     1995-01 and no further — every month up to 1994-12 answers empty (code
 *     00), and a window straddling the floor quietly returns only its months
 *     from 1995-01. → `historyFloor` "1995-01", a CLAMP, never a request
 *     default: an empty answer is identical for "no trade", "not published",
 *     "before 1995" and "no such code", so the floor must never go lower, or
 *     the writer would bank invented zeros. The board's own start is
 *     LONG_RUN_FROM (tradeCodes.ts, 2002-01).
 *  6. The `year` spelling — "2016.01" per the docs; "201601" and "2016-01" are
 *     accepted too. Anything else is dropped as a non-month row and counted.
 *  7. Paging. No numOfRows/pageNo is documented. If a <totalCount> larger than
 *     the rows returned appears, or the items exactly fill a <numOfRows> with
 *     no total, the parse fails loud ("truncated") — then add paging here. The
 *     probe asks for a full 12-month window so a default page of 10 shows.
 *  8. Line start dates. SETTLED 2026-10-05 from KCS's yearly HSK tables and
 *     the export data: inside 1995-01..now only 3401300000 (2002-01) and
 *     3307904000 (2019-10) start late among the basket's 33 lines, and the
 *     device line 8543702020 starts 2007-01 (its predecessor code is not
 *     chained). Each is declared in tradeCodes.ts with a `since`, and each
 *     basket line with a CODE_SPLITS entry naming what it was carved from
 *     (even goods outside the basket). A late line needs BOTH: `since` alone
 *     only marks a bucket made entirely of late lines; a bucket or total that
 *     also holds older lines would jump when the new line starts, with no
 *     break flagged. The backfill's line report prints each line's first and
 *     last month with World exports and flags any year with none, so a
 *     mistyped or not-in-force code — whose empty answers look exactly like
 *     real zeros — is caught.
 *  9. Per-second limit (code 23) and latency FROM VERCEL — tune
 *     `concurrency`. The local --probe proves the key and the shapes, not
 *     that Vercel's region reaches apis.data.go.kr quickly: once the key is
 *     live in Production, call /api/cron/kbeauty-trade?dry=1&max=20 with the
 *     CRON_SECRET and read `elapsedMs` and the outcomes. Exact mode needs
 *     ~4,000 calls a month inside fourteen 180-second runs; if calls are
 *     slow, raise `concurrency`, set `preferredRegion` ("icn1") on the cron
 *     route, or settle checklist 3 and switch to heading mode.
 * ──────────────────────────────────────────────────────────────────────────
 */
export const KCS_API = {
  base: "https://apis.data.go.kr/1220000",
  countryPath: "/nitemtrade/getNitemtradeList",
  worldPath: "/Itemtrade/getItemtradeList",
  /** "조회기간 1년이내" — both endpoints. */
  maxWindowMonths: 12,
  /** Checklist 1. */
  valueUnit: "usd" as "usd" | "thousand_usd",
  /** Checklist 3. `exact` is correct whatever the API does with a short code. */
  hsQueryMode: "exact" as "exact" | "heading",
  /** Checklist 4. */
  nodataIsEmpty: true,
  /** Checklist 5 — the API's verified floor. A clamp only: no request is ever
   *  made for a month before it. The backfill's default start is
   *  LONG_RUN_FROM (tradeCodes.ts). */
  historyFloor: "1995-01" as Period,
  /** Checklist 9. Calls in flight at once. */
  concurrency: 4,
  fetchTimeoutMs: 15_000,
} as const;

export const DATA_GO_KR_ENV = "DATA_GO_KR_SERVICE_KEY";

/**
 * The service key, or null when none is configured.
 *
 * data.go.kr issues each key twice — an "Encoding" form (already
 * percent-encoded) and a "Decoding" form. URLSearchParams encodes whatever it
 * is given, so the Encoding form would be encoded a second time and refused as
 * an unregistered key. A key containing a percent sign is decoded first, so
 * either form works.
 */
export function serviceKey(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env[DATA_GO_KR_ENV]?.trim();
  if (!raw) return null;
  if (!raw.includes("%")) return raw;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export type TradeErrorKind =
  /** No key sent (SERVICE_KEY_IS_NULL). */
  | "no_key"
  /** Key refused: not registered, expired, not approved for this API. Stop the run. */
  | "auth"
  /** Code 22 — the day's quota is spent. Stop the run; resume tomorrow. */
  | "daily_limit"
  /** Code 23 — too many calls this second. Back off and retry. */
  | "rate_limit"
  /** Code 29 — this IP is blocked. Stop; never work around it. */
  | "blocked"
  /** Gateway or upstream trouble (01, 04, 05, HTTP 5xx, network). Retry. */
  | "transient"
  /** The request itself is wrong (10, 12, other HTTP 4xx). Do not retry. */
  | "bad_request"
  /** The answer did not have the shape this parser knows. Fail loud; do not retry. */
  | "parse"
  | "timeout";

export class TradeApiError extends Error {
  readonly kind: TradeErrorKind;
  readonly code?: string;
  readonly status?: number;
  constructor(kind: TradeErrorKind, message: string, opts: { code?: string; status?: number } = {}) {
    super(message);
    this.name = "TradeApiError";
    this.kind = kind;
    this.code = opts.code;
    this.status = opts.status;
  }
  /** Worth another attempt after a pause. */
  get retryable(): boolean {
    return this.kind === "rate_limit" || this.kind === "transient" || this.kind === "timeout";
  }
  /** Every further call in this run would fail the same way. */
  get stopsRun(): boolean {
    return this.kind === "no_key" || this.kind === "auth" || this.kind === "daily_limit" || this.kind === "blocked";
  }
}

/** Gateway and service result codes → what they mean for the caller. Codes
 *  from the dataset page's own error table (read 2026-09-28). */
function kindForCode(code: string, msg: string): TradeErrorKind {
  if (/SERVICE_KEY_IS_NULL/i.test(msg)) return "no_key";
  switch (code) {
    case "20":
    case "30":
    case "31":
    case "32":
    case "33":
      return "auth";
    case "22":
      return "daily_limit";
    case "23":
      return "rate_limit";
    case "29":
      return "blocked";
    case "01":
    case "02":
    case "04":
    case "05":
      return "transient";
    default:
      return "bad_request";
  }
}

export interface TradeQuery {
  /** ISO-2, or "WORLD" for the item-only endpoint. */
  partner: string;
  /** 10 digits, or a heading when `KCS_API.hsQueryMode` is "heading". */
  hsSgn: string;
  from: Period;
  to: Period;
}

/** One export line for one month, normalised: US dollars, kilograms. */
export interface TradeRow {
  partner: string;
  hs10: string;
  period: Period;
  valueUsd: number;
  qtyKg: number;
}

export interface ParseResult {
  rows: TradeRow[];
  /** Items whose `year` was not one month (a total line, an annual line) — dropped, counted. */
  droppedNonMonth: number;
}

function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  if (m) return decodeEntities(m[1].trim());
  if (new RegExp(`<${name}(?:\\s[^>]*)?/>`).test(xml)) return "";
  return null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * A number the parser will stand behind. A missing or blank export field is a
 * PARSE ERROR, never a zero: the zero rows this feed banks are the ones it can
 * prove (a successful call that returned no line for a published month), and
 * a blank field is not that proof.
 */
function num(raw: string | null, field: string, ctx: string): number {
  if (raw == null || raw === "") throw new TradeApiError("parse", `${ctx}: <${field}> missing or blank`);
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new TradeApiError("parse", `${ctx}: <${field}> is not a non-negative number: "${raw}"`);
  return n;
}

/**
 * Parse one response body. Throws TradeApiError for a gateway refusal, a
 * non-00 result code, or any shape this parser does not recognise.
 *
 * `partner` is the country asked for ("WORLD" for 15101609); a row for another
 * country fails loud rather than being filed under the wrong partner.
 */
export function parseTradeXml(
  xml: string,
  partner: string,
  opts: { valueUnit?: "usd" | "thousand_usd"; nodataIsEmpty?: boolean } = {},
): ParseResult {
  const valueUnit = opts.valueUnit ?? KCS_API.valueUnit;
  const nodataIsEmpty = opts.nodataIsEmpty ?? KCS_API.nodataIsEmpty;
  const body = xml.trim();
  if (!body.startsWith("<")) throw new TradeApiError("parse", `not XML: "${body.slice(0, 80)}"`);

  // Gateway refusal — a different document from a normal answer.
  if (/<OpenAPI_ServiceResponse[\s>]/.test(body)) {
    const code = tag(body, "returnReasonCode") ?? "";
    const msg = tag(body, "errMsg") ?? tag(body, "returnAuthMsg") ?? "";
    throw new TradeApiError(kindForCode(code, msg), `data.go.kr refused the call: ${msg || "no message"} (code ${code || "?"})`, { code });
  }

  const resultCode = tag(body, "resultCode");
  if (resultCode == null) throw new TradeApiError("parse", "no <resultCode> — unrecognised response shape");
  const resultMsg = tag(body, "resultMsg") ?? "";
  if (resultCode === "03" && nodataIsEmpty) return { rows: [], droppedNonMonth: 0 };
  if (resultCode !== "00") {
    throw new TradeApiError(kindForCode(resultCode, resultMsg), `KCS answered ${resultCode}: ${resultMsg}`, { code: resultCode });
  }

  const items = [...body.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  // A silently paged answer would be banked as months of zero exports — the
  // worst failure this feed has — so any sign of paging fails the call.
  // data.go.kr's usual envelope names both; this API documents neither.
  const totalCount = tag(body, "totalCount");
  const numOfRows = tag(body, "numOfRows");
  if (totalCount != null && totalCount !== "" && Number(totalCount) > items.length) {
    throw new TradeApiError("parse", `response truncated: totalCount ${totalCount} but ${items.length} items — the API pages; add paging`);
  }
  if (numOfRows != null && numOfRows !== "" && items.length > 0 && items.length >= Number(numOfRows) && (totalCount == null || totalCount === "")) {
    throw new TradeApiError("parse", `response may be truncated: ${items.length} items fill numOfRows ${numOfRows} and no totalCount says that is all — add paging`);
  }

  const scale = valueUnit === "thousand_usd" ? 1000 : 1;
  const rows: TradeRow[] = [];
  const seen = new Set<string>();
  let droppedNonMonth = 0;
  for (const it of items) {
    const year = tag(it, "year");
    if (year == null) throw new TradeApiError("parse", "item without <year>");
    const period = periodFromApi(year);
    if (!period) {
      droppedNonMonth += 1;
      continue;
    }
    const hs = (tag(it, "hsCd") ?? tag(it, "hsCode") ?? "").replace(/\D/g, "");
    if (!hs) throw new TradeApiError("parse", `item for ${period} without an HS code`);
    const country = partner === "WORLD" ? "WORLD" : (tag(it, "statCd") ?? "").trim().toUpperCase();
    if (country !== partner) {
      throw new TradeApiError("parse", `asked for ${partner}, got a row for "${country}" — refusing to file it under either`);
    }
    const ctx = `${partner} ${hs} ${period}`;
    const key = `${hs}|${period}`;
    if (seen.has(key)) throw new TradeApiError("parse", `${ctx}: the same line twice in one answer`);
    seen.add(key);
    rows.push({
      partner,
      hs10: hs,
      period,
      valueUsd: num(tag(it, "expDlr"), "expDlr", ctx) * scale,
      qtyKg: num(tag(it, "expWgt"), "expWgt", ctx),
    });
  }
  // Lines came back, but not one of them is a month: the API summed the window
  // (or spells months in a way this parser does not know). Read as "no
  // monthly rows", that would bank a year of zeros — so it is a parse error.
  if (!rows.length && droppedNonMonth > 0) {
    throw new TradeApiError("parse", `${droppedNonMonth} rows and none of them a single month — the API may aggregate the window (key-day checklist 2, 6)`);
  }
  return { rows, droppedNonMonth };
}

/** The request URL for `q`. The key rides in the query string, so never log
 *  this URL — `redactKey` it first. */
export function tradeUrl(q: TradeQuery, key: string): string {
  const params = new URLSearchParams({ serviceKey: key, strtYymm: toYymm(q.from), endYymm: toYymm(q.to) });
  if (q.hsSgn) params.set("hsSgn", q.hsSgn);
  const isWorld = q.partner === "WORLD";
  if (!isWorld) params.set("cntyCd", q.partner);
  return `${KCS_API.base}${isWorld ? KCS_API.worldPath : KCS_API.countryPath}?${params}`;
}

export function redactKey(url: string): string {
  return url.replace(/([?&]serviceKey=)[^&]*/, "$1<redacted>");
}

/**
 * One call. Resolves to the parsed rows, or rejects with a TradeApiError — a
 * timeout and a network failure included, so a caller only ever handles one
 * error type.
 */
export async function fetchTrade(
  q: TradeQuery,
  key: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ParseResult> {
  const url = tradeUrl(q, key);
  const doFetch = opts.fetchImpl ?? fetch;

  let res: Response;
  try {
    res = await doFetch(url, { cache: "no-store", signal: AbortSignal.timeout(opts.timeoutMs ?? KCS_API.fetchTimeoutMs) });
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new TradeApiError("timeout", `timed out after ${opts.timeoutMs ?? KCS_API.fetchTimeoutMs} ms`);
    throw new TradeApiError("transient", `network error: ${String(e)}`);
  }
  const text = await res.text();
  // The gateway answers a refusal with a 4xx AND an XML body naming the reason
  // (the recorded 401). Parse any XML body first so the reason survives; a
  // status alone decides only when there is nothing to parse.
  if (text.trim().startsWith("<")) {
    let parsed: ParseResult;
    try {
      parsed = parseTradeXml(text, q.partner);
    } catch (e) {
      // A 5xx whose body is not a KCS document — a load balancer's HTML error
      // page, a proxy's "502 Bad Gateway" — is gateway trouble, and gateway
      // trouble is retried. Read as "parse" it was a do-not-retry failure. A
      // refusal the gateway DID explain (code 22, 23, …) parses into its own
      // kind above and is thrown as that, whatever the status.
      if (e instanceof TradeApiError && e.kind === "parse" && res.status >= 500) {
        throw new TradeApiError("transient", `HTTP ${res.status}, not a KCS answer: "${text.trim().slice(0, 80)}"`, { status: res.status });
      }
      throw e;
    }
    if (!res.ok) throw new TradeApiError(res.status >= 500 ? "transient" : "bad_request", `HTTP ${res.status} with a normal body`, { status: res.status });
    return parsed;
  }
  if (res.status >= 500) throw new TradeApiError("transient", `HTTP ${res.status}`, { status: res.status });
  if (!res.ok) throw new TradeApiError("bad_request", `HTTP ${res.status}: ${text.slice(0, 120)}`, { status: res.status });
  throw new TradeApiError("parse", `HTTP ${res.status} but not XML: "${text.slice(0, 80)}"`, { status: res.status });
}
