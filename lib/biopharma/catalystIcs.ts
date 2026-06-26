import type { CatalystCalendarEventType, CatalystCalendarRow } from "./catalystCalendarTypes";

const TYPE_SHORT: Record<CatalystCalendarEventType, string> = {
  pdufa: "PDUFA",
  adcom: "AdCom",
  "regulatory-decision": "Reg decision",
  "clinical-readout": "Readout",
  conference: "Conference",
  "deal-close": "Deal close",
};

/** RFC 5545 text escaping: backslash, semicolon, comma, and newlines. */
function esc(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** All-day DATE value `yyyymmdd` in UTC. */
function dateValue(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** UTC timestamp `yyyymmddThhmmssZ`. */
function utcStamp(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/**
 * Serializes dated catalyst rows to an RFC 5545 VCALENDAR (all-day VEVENTs).
 * Undated (TBA) rows are skipped — a calendar file needs a date. Pure, so the
 * component can hand it to a Blob download.
 */
export function rowsToIcs(rows: CatalystCalendarRow[], nowMs = Date.now()): string {
  const dated = rows.filter((r) => r.timingStartMs != null);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mooboard//Catalyst Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const r of dated) {
    const summary = `${r.symbol} ${TYPE_SHORT[r.eventType]}: ${r.asset ?? r.eventLabel}`;
    const desc = [
      r.evidence,
      r.watchNext ? `Watch next: ${r.watchNext}` : "",
      `Source: ${r.sourceName} — ${r.sourceUrl}`,
    ]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${r.id}@mooboard`,
      `DTSTAMP:${utcStamp(nowMs)}`,
      `DTSTART;VALUE=DATE:${dateValue(r.timingStartMs as number)}`,
      `SUMMARY:${esc(summary)}`,
      `DESCRIPTION:${esc(desc)}`,
      `URL:${esc(r.sourceUrl)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
