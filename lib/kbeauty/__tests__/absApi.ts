import type { FetchText } from "../importRefresh";
import { NFDH_KOREA_NAME } from "../importCodes";
import { ABS_MERCH_IMP_URL, nfdhMonthlyParser, nfdhQuarterlyParser, parseNfdhText } from "../importSource";

/**
 * Test helper: an answer from the ABS's Data API (importSource.ABS_MERCH_IMP_URL,
 * labelled CSV, A$ thousands) whose SITC 553 totals are an NFDH file's own —
 * what the real API answers for the real file, to within the total check's
 * band — so the refresh's Australian run can be tested without the network.
 * The columns and the codes are the real answer's (abs-merch-imp-553.trim.csv.gz).
 */

const HEAD =
  "STRUCTURE,STRUCTURE_ID,STRUCTURE_NAME,ACTION,COMMODITY_SITC,Commodity by SITC,COUNTRY_ORIGIN,Country of Origin,STATE_DEST,State of Destination,FREQ,Frequency,TIME_PERIOD,Time Period,OBS_VALUE,Observation Value,UNIT_MEASURE,Unit of Measure,UNIT_MULT,Unit of Multiplier,OBS_STATUS,Observation Status,OBS_COMMENT,Observation Comment";

function row(code: string, period: string, thousands: number): string {
  const name = code === "TOT" ? "Total" : `"${NFDH_KOREA_NAME}"`;
  return `DATAFLOW,ABS:MERCH_IMP(1.0.0),"Merchandise Imports by Commodity (SITC), Country and State",I,553,"Perfumery, cosmetic or toilet preparations (excluding soaps)",${code},${name},TOT,Total,M,Monthly,${period},,${thousands},,AUD,Australian Dollars,3,Thousands,,,,`;
}

/**
 * The API's answer for these files: each month's total (and Korea's) as the monthly file sums its SITC 553 lines, and each
 * quarter of the quarterly file spread over its three months — times `scale` (a total the file does not meet), in A$
 * thousands, rounded as the API rounds.
 */
export function absAnswerFor(files: { monthly?: string; quarterly?: string }, scale = 1): string {
  const out: string[] = [HEAD];
  const months = new Map<string, { total: number; korea: number }>();
  if (files.monthly) {
    // Its sums only (checks()): any months, so a test's few lines are summed whatever month they start with.
    const p = nfdhMonthlyParser({ firstMonth: null });
    parseNfdhText(files.monthly, p);
    for (const [m, v] of p.checks().group) months.set(m, { total: v, korea: p.checks().korea.get(m) ?? 0 });
  }
  if (files.quarterly) {
    const p = nfdhQuarterlyParser();
    parseNfdhText(files.quarterly, p);
    for (const [q, v] of p.checks().group) {
      const y = Number(q.slice(0, 4));
      const n = Number(q.slice(6));
      for (let k = 1; k <= 3; k++) months.set(`${y}-${String(3 * (n - 1) + k).padStart(2, "0")}`, { total: v / 3, korea: (p.checks().korea.get(q) ?? 0) / 3 });
    }
  }
  for (const [m, v] of [...months].sort(([a], [b]) => a.localeCompare(b))) {
    out.push(row("TOT", m, Math.round((v.total * scale) / 1000)));
    if (v.korea) out.push(row("RKOR", m, Math.round((v.korea * scale) / 1000)));
  }
  return `${out.join("\r\n")}\r\n`;
}

/** A fetch that answers the ABS API's URL with `answer` (or `status`), and nothing else; `calls` lists every URL asked for. */
export function absFetch(answer: string, status = 200): FetchText & { calls: string[] } {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    if (url === ABS_MERCH_IMP_URL) return { status, text: status === 200 ? answer : "" };
    throw new TypeError(`fetch failed: no fixture for ${url}`);
  }) as FetchText & { calls: string[] };
  f.calls = calls;
  return f;
}
