/**
 * Response bodies for the Korea Customs trade parser's tests.
 *
 * RECORDED: `SERVICE_KEY_IS_NULL_401` is byte-for-byte what both endpoints
 * returned (HTTP 401) to a keyless call on 2026-09-28.
 *
 * DOCUMENTED SHAPE, SYNTHETIC VALUES: everything else follows the response
 * tables on the data.go.kr dataset pages (15100475, 15101609; field names,
 * nesting, the "2016.01" month spelling) with made-up numbers — no key existed
 * to record a real answer, and real figures do not belong in the repo either
 * way. On key day, replace these with recorded bodies (numbers scrubbed) and
 * re-run the tests; the key-day checklist in tradeSource.ts lists what each
 * one stands in for.
 */

export const SERVICE_KEY_IS_NULL_401 = `<?xml version="1.0" encoding="UTF-8"?>
<OpenAPI_ServiceResponse>
<cmmMsgHeader>
  <errMsg>SERVICE_KEY_IS_NULL</errMsg>
  <returnAuthMsg>서비스 접근거부</returnAuthMsg>
  <returnReasonCode>20</returnReasonCode>
</cmmMsgHeader>
</OpenAPI_ServiceResponse>
`;

/** Gateway refusal in the same document shape, for another reason code. */
export function gatewayError(code: string, msg: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<OpenAPI_ServiceResponse>
<cmmMsgHeader>
  <errMsg>SERVICE ERROR</errMsg>
  <returnAuthMsg>${msg}</returnAuthMsg>
  <returnReasonCode>${code}</returnReasonCode>
</cmmMsgHeader>
</OpenAPI_ServiceResponse>
`;
}

export interface XmlItem {
  year: string;
  hs: string;
  statCd?: string;
  country?: string;
  expDlr?: string;
  expWgt?: string;
  impDlr?: string;
  impWgt?: string;
  statKor?: string;
}

/** A normal answer. `world` switches the HS field name the way 15101609 names
 *  it (hsCode) and drops the country fields. */
export function tradeBody(
  items: XmlItem[],
  opts: { world?: boolean; resultCode?: string; resultMsg?: string; totalCount?: number; numOfRows?: number } = {},
): string {
  const rows = items
    .map((it) => {
      const f = (name: string, v: string | undefined) => (v === undefined ? "" : `<${name}>${v}</${name}>`);
      return `<item>${f("balPayments", "0")}${f("expDlr", it.expDlr)}${f("expWgt", it.expWgt)}${f(opts.world ? "hsCode" : "hsCd", it.hs)}${f("impDlr", it.impDlr ?? "0")}${f("impWgt", it.impWgt ?? "0")}${
        opts.world ? "" : `${f("statCd", it.statCd)}${f("statCdCntnKor1", it.country ?? "미국")}`
      }${f("statKor", it.statKor ?? "기초화장용 제품류")}${f("year", it.year)}</item>`;
    })
    .join("");
  const total =
    (opts.numOfRows != null ? `<numOfRows>${opts.numOfRows}</numOfRows><pageNo>1</pageNo>` : "") +
    (opts.totalCount != null ? `<totalCount>${opts.totalCount}</totalCount>` : "");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><response><header><resultCode>${opts.resultCode ?? "00"}</resultCode><resultMsg>${
    opts.resultMsg ?? "NORMAL SERVICE."
  }</resultMsg></header><body><items>${rows}</items>${total}</body></response>`;
}
