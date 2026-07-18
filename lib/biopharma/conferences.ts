/**
 * Major biopharma conference calendar — curated, organizer-verified dates.
 *
 * Phase 1 is deliberately a STATIC curated list, not a scraped feed:
 * society meeting dates are fixed 12–24 months ahead, so banking them via
 * cron adds machinery without freshness. The zero-fabrication rule: every
 * entry's dates were verified against the organizer's official page at
 * build time (see `verifiedFrom`); anything we could not verify (EHA 2027,
 * AAIC 2026, JPM 2027 — JS-walled or not yet posted) is EXCLUDED, not
 * guessed. Add them when organizers post dates.
 *
 * Locations are included only where the official page stated them.
 */

export type ConferenceField = "oncology" | "hematology" | "cardio" | "metabolic" | "gene-therapy";

export interface Conference {
  id: string;
  name: string;
  shortName: string;
  field: ConferenceField;
  /** ISO dates, inclusive. */
  start: string;
  end: string;
  location?: string;
  /** Official organizer page — the source of the dates. */
  sourceUrl: string;
  /** When the dates were verified against the official page. */
  verifiedAt: string;
}

export const CONFERENCES: Conference[] = [
  {
    id: "esc-2026",
    name: "ESC Congress 2026",
    shortName: "ESC",
    field: "cardio",
    start: "2026-08-28",
    end: "2026-08-31",
    location: "Munich",
    sourceUrl: "https://www.escardio.org/Congresses-Events/ESC-Congress",
    verifiedAt: "2026-07-18",
  },
  {
    id: "wclc-2026",
    name: "IASLC 2026 World Conference on Lung Cancer",
    shortName: "WCLC",
    field: "oncology",
    start: "2026-09-12",
    end: "2026-09-15",
    sourceUrl: "https://wclc.iaslc.org/",
    verifiedAt: "2026-07-18",
  },
  {
    id: "easd-2026",
    name: "EASD Annual Meeting 2026",
    shortName: "EASD",
    field: "metabolic",
    start: "2026-09-28",
    end: "2026-10-02",
    sourceUrl: "https://www.easd.org/annual-meeting/easd-2026.html",
    verifiedAt: "2026-07-18",
  },
  {
    id: "esmo-2026",
    name: "ESMO Congress 2026",
    shortName: "ESMO",
    field: "oncology",
    start: "2026-10-23",
    end: "2026-10-27",
    location: "Madrid",
    sourceUrl: "https://www.esmo.org/meeting-calendar/esmo-congress-2026",
    verifiedAt: "2026-07-18",
  },
  {
    id: "sitc-2026",
    name: "SITC 41st Annual Meeting",
    shortName: "SITC",
    field: "oncology",
    start: "2026-11-04",
    end: "2026-11-08",
    location: "Phoenix",
    sourceUrl: "https://www.sitcancer.org/2026/home",
    verifiedAt: "2026-07-18",
  },
  {
    id: "aha-2026",
    name: "AHA Scientific Sessions 2026",
    shortName: "AHA",
    field: "cardio",
    start: "2026-11-06",
    end: "2026-11-09",
    sourceUrl: "https://professional.heart.org/en/meetings/scientific-sessions",
    verifiedAt: "2026-07-18",
  },
  {
    id: "sabcs-2026",
    name: "San Antonio Breast Cancer Symposium 2026",
    shortName: "SABCS",
    field: "oncology",
    start: "2026-12-08",
    end: "2026-12-11",
    location: "San Antonio",
    sourceUrl: "https://www.sabcs.org/",
    verifiedAt: "2026-07-18",
  },
  {
    id: "ash-2026",
    name: "ASH Annual Meeting 2026",
    shortName: "ASH",
    field: "hematology",
    start: "2026-12-12",
    end: "2026-12-15",
    sourceUrl: "https://www.hematology.org/meetings/annual-meeting",
    verifiedAt: "2026-07-18",
  },
  {
    id: "aacr-2027",
    name: "AACR Annual Meeting 2027",
    shortName: "AACR",
    field: "oncology",
    start: "2027-04-02",
    end: "2027-04-07",
    sourceUrl: "https://www.aacr.org/meeting/aacr-annual-meeting-2027/",
    verifiedAt: "2026-07-18",
  },
  {
    id: "asgct-2027",
    name: "ASGCT Annual Meeting 2027",
    shortName: "ASGCT",
    field: "gene-therapy",
    start: "2027-05-03",
    end: "2027-05-07",
    sourceUrl: "https://www.asgct.org/annual-meeting",
    verifiedAt: "2026-07-18",
  },
  {
    id: "asco-2027",
    name: "ASCO Annual Meeting 2027",
    shortName: "ASCO",
    field: "oncology",
    start: "2027-06-04",
    end: "2027-06-08",
    location: "Chicago",
    sourceUrl: "https://meetings.asco.org/am/attend",
    verifiedAt: "2026-07-18",
  },
  {
    id: "ada-2027",
    name: "ADA Scientific Sessions 2027",
    shortName: "ADA",
    field: "metabolic",
    start: "2027-06-18",
    end: "2027-06-21",
    sourceUrl: "https://professional.diabetes.org/scientific-sessions",
    verifiedAt: "2026-07-18",
  },
];

const DAY_MS = 86_400_000;

/** Days from `now` until the conference starts (negative once started). */
export function daysUntil(c: Conference, now: Date): number {
  const start = Date.parse(c.start + "T00:00:00Z");
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((start - today) / DAY_MS);
}

/** True while the conference is running (inclusive of start/end). */
export function isLive(c: Conference, now: Date): boolean {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return today >= Date.parse(c.start + "T00:00:00Z") && today <= Date.parse(c.end + "T00:00:00Z");
}

/**
 * Upcoming + currently-live conferences, soonest first. Conferences stay
 * visible for `keepEndedDays` after they end (recap window), then roll off.
 */
export function upcomingConferences(now: Date, keepEndedDays = 7): Conference[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return CONFERENCES.filter((c) => Date.parse(c.end + "T00:00:00Z") >= today - keepEndedDays * DAY_MS).sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start),
  );
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sep 12–15" within a month, "Sep 28 – Oct 2" across months. Year omitted. */
export function formatRange(start: string, end: string): string {
  const s = new Date(start + "T00:00:00Z");
  const e = new Date(end + "T00:00:00Z");
  const sm = MONTH_SHORT[s.getUTCMonth()];
  const em = MONTH_SHORT[e.getUTCMonth()];
  if (sm === em) return `${sm} ${s.getUTCDate()}–${e.getUTCDate()}`;
  return `${sm} ${s.getUTCDate()} – ${em} ${e.getUTCDate()}`;
}
