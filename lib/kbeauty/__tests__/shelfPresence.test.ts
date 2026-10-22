import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { absentListedOwners, heldLaddersLine, laddersFrom, ownersWithSlots, presenceLine, readFrom, readTo, shelfDay, type LadderHistory } from "../shelfPresence";
import { buildHistory, calendarDates } from "../history";
import { MIN_HISTORY_DAYS } from "../historyNodes";
import { NODES } from "../nodes";
import type { Company } from "../types";
import { L, attribute, cap, ledgerOf, resolve, type Place } from "./shelfFixtures";

/**
 * The Reference's live shelf facts: a profile's presence line, the listed
 * owners with no slot on ANY ladder, and the ladders History holds back —
 * each read from the ladders' own histories, never written by hand.
 */

const TO = "2026-10-11";

// Beauty from 26 Jul: APR in the US every day, Illiyoon (Amorepacific) in Germany from 1 Oct. Japan joined
// the ladder on 20 Sep (nodes.ts declares it), and Illiyoon held a slot there on its last day.
const BEAUTY = ledgerOf("2026-07-26", TO, {
  US: () => ({ place: { 5: L("MC1", "medicube cream") } as Record<number, Place> }),
  DE: (d) => ({ place: (d >= "2026-10-01" ? { 9: L("IL1", "Illiyoon lotion") } : {}) as Record<number, Place> }),
  JP: (d) => (d < "2026-09-20" ? null : { place: (d === TO ? { 40: L("IL2", "Illiyoon cream") } : {}) as Record<number, Place> }),
});
// Facial skin care from 20 Sep: APR in the UK.
const FACE = ledgerOf("2026-09-20", TO, { UK: () => ({ place: { 3: L("MC2", "medicube pad") } as Record<number, Place> }) }, "beauty/face");
// Japan's Makeup ladder from 20 Sep, read on 7 days only: Innisfree (Amorepacific Holdings).
const MAKEUP = ledgerOf("2026-09-20", TO, { JP: (_d, i) => (i % 3 === 0 ? { place: { 12: L("IN1", "Innisfree tint") } as Record<number, Place> } : null) }, "beauty/makeup");

const LADDERS: LadderHistory[] = [
  { label: "Beauty", history: BEAUTY },
  { label: "Facial skin care", history: FACE },
  { label: "Makeup", history: MAKEUP },
];

describe("a profile's shelf line, read live from every ladder", () => {
  it("names the brands, then each ladder with its first day and its markets, in board order", () => {
    expect(presenceLine("apr", LADDERS)).toBe("Read to 11 Oct: medicube held an attributed slot on some day — Beauty (from 26 Jul): US; Facial skin care (from 20 Sep): UK.");
    expect(presenceLine("amorepacific", LADDERS)).toBe("Read to 11 Oct: Illiyoon held an attributed slot on some day — Beauty (from 26 Jul, Japan from 20 Sep): DE, JP.");
  });

  it("dates a market that joined a ladder late by its own first day, and only a market it names", () => {
    expect(NODES.find((n) => n.key === "beauty")!.since).toEqual({ JP: "2026-09-20" });
    // APR held no Japanese slot: its Beauty clause carries the ladder's first day alone.
    expect(presenceLine("apr", LADDERS)).toContain("Beauty (from 26 Jul): US;");
    expect(laddersFrom(LADDERS)).toBe("Beauty from 26 Jul, Japan from 20 Sep; Facial skin care and Makeup from 20 Sep");
    // Only a late market: its own day alone (live, Innisfree: "Beauty (Japan from 20 Sep): JP").
    const jpOnly = ledgerOf("2026-07-26", TO, {
      US: () => ({ place: {} as Record<number, Place> }),
      JP: (d) => (d < "2026-09-20" ? null : { place: { 7: L("IN2", "Innisfree serum") } as Record<number, Place> }),
    });
    expect(presenceLine("amorepacific-holdings", [{ label: "Beauty", history: jpOnly }])).toBe("Read to 11 Oct: Innisfree held an attributed slot on some day — Beauty (Japan from 20 Sep): JP.");
  });

  it("says a parent's line counts its own brands only, naming the subsidiaries mapped as rows of their own", () => {
    expect(presenceLine("amorepacific-holdings", LADDERS, ["Amorepacific Corp"])).toBe(
      "Read to 11 Oct: Innisfree held an attributed slot on some day — Makeup (from 20 Sep): JP. Its own brands only: those of Amorepacific Corp are on that company's profile.",
    );
    expect(presenceLine("lg-hnh", LADDERS, ["Craver Corporation", "House of Hur Korea"])).toMatch(
      /a floor, not proof of absence\. Its own brands only: those of Craver Corporation and House of Hur Korea are on their own profiles\.$/,
    );
  });

  it("counts the Makeup ladder History holds back: a slot there is still a fact", () => {
    expect(presenceLine("amorepacific-holdings", LADDERS)).toBe("Read to 11 Oct: Innisfree held an attributed slot on some day — Makeup (from 20 Sep): JP.");
  });

  it("says 'a floor, not proof of absence' for a company with none, naming the ladders read and their first days", () => {
    expect(presenceLine("lg-hnh", LADDERS)).toBe(
      "Read to 11 Oct (Beauty from 26 Jul, Japan from 20 Sep; Facial skin care and Makeup from 20 Sep): no attributed slot on any list — a floor, not proof of absence.",
    );
  });

  it("says nothing with no ladder read", () => {
    expect(presenceLine("apr", [])).toBeNull();
    expect(laddersFrom([])).toBe("");
  });
});

describe("a market whose reads stopped early carries its own last day", () => {
  // As live on 16 Oct: Japan's Facial skin care reads stopped on 7 Oct and its Makeup reads on 12 Oct, while every
  // other lane ran to 15 Oct. "Read to 15 Oct: … Facial skin care (from 20 Sep): JP" said Japan's ran on too.
  // Here: Facial skin care from 20 Sep, UK to 11 Oct, France to 9 Oct and JP (Illiyoon) to 7 Oct; Makeup, JP only, to 9 Oct.
  // Markets that stopped early are named in board order.
  const FACE_EARLY = ledgerOf(
    "2026-09-20",
    TO,
    {
      UK: () => ({ place: { 3: L("MC2", "medicube pad") } as Record<number, Place> }),
      FR: (d) => (d <= "2026-10-09" ? { place: {} as Record<number, Place> } : null),
      JP: (d) => (d <= "2026-10-07" ? { place: { 6: L("IL3", "Illiyoon toner") } as Record<number, Place> } : null),
    },
    "beauty/face",
  );
  const MAKEUP_EARLY = ledgerOf("2026-09-20", "2026-10-09", { JP: () => ({ place: { 12: L("IN1", "Innisfree tint") } as Record<number, Place> }) }, "beauty/makeup");
  const EARLY: LadderHistory[] = [
    { label: "Beauty", history: BEAUTY },
    { label: "Facial skin care", history: FACE_EARLY },
    { label: "Makeup", history: MAKEUP_EARLY },
  ];

  it("dates a clause whose every market stopped early to that day, and a market that stopped beside others by name", () => {
    expect(presenceLine("amorepacific", EARLY)).toBe(
      "Read to 11 Oct: Illiyoon held an attributed slot on some day — Beauty (from 26 Jul, Japan from 20 Sep): DE, JP; Facial skin care (20 Sep to 7 Oct): JP.",
    );
    expect(presenceLine("amorepacific-holdings", EARLY)).toBe("Read to 11 Oct: Innisfree held an attributed slot on some day — Makeup (20 Sep to 9 Oct): JP.");
    // A market read to the newest day is open-ended, as before.
    expect(presenceLine("apr", EARLY)).toBe("Read to 11 Oct: medicube held an attributed slot on some day — Beauty (from 26 Jul): US; Facial skin care (from 20 Sep): UK.");
  });

  it("names every market that stopped early in the ladders read, and the floor line says so too", () => {
    expect(laddersFrom(EARLY)).toBe("Beauty from 26 Jul, Japan from 20 Sep; Facial skin care from 20 Sep, France to 9 Oct, Japan to 7 Oct; Makeup 20 Sep to 9 Oct");
    expect(presenceLine("lg-hnh", EARLY)).toBe(
      "Read to 11 Oct (Beauty from 26 Jul, Japan from 20 Sep; Facial skin care from 20 Sep, France to 9 Oct, Japan to 7 Oct; Makeup 20 Sep to 9 Oct): no attributed slot on any list — a floor, not proof of absence.",
    );
  });

  it("dates a late market that stopped early by both of its days", () => {
    const jpEarly = ledgerOf("2026-07-26", TO, {
      US: () => ({ place: {} as Record<number, Place> }),
      JP: (d) => (d < "2026-09-20" || d > "2026-10-05" ? null : { place: { 7: L("IN2", "Innisfree serum") } as Record<number, Place> }),
    });
    expect(presenceLine("amorepacific-holdings", [{ label: "Beauty", history: jpEarly }])).toBe(
      "Read to 11 Oct: Innisfree held an attributed slot on some day — Beauty (Japan 20 Sep to 5 Oct): JP.",
    );
  });

  it("reads to the newest OBSERVED day: a day every lane failed on was not read", () => {
    const captures: Record<string, Record<string, ReturnType<typeof cap>>> = { US: {} };
    for (const d of ["2026-10-09", "2026-10-10"]) captures.US[d] = cap("US", d, { 5: L("MC1", "medicube cream") });
    const h = buildHistory({ node: "beauty", captures, runs: [{ marketplace: "US", captureDate: "2026-10-11", status: "failed", error: "blocked" }], attribute, resolve });
    expect(h.window.last).toBe("2026-10-11");
    const one = [{ label: "Beauty", history: h }];
    expect(readTo(one)).toBe("2026-10-10");
    expect(presenceLine("apr", one)).toBe("Read to 10 Oct: medicube held an attributed slot on some day — Beauty (from 9 Oct): US.");
  });
});

describe("a clause opens on the first day read, not the first day collected", () => {
  // As live on 16 Oct: the Makeup ladder's first day collected is 20 Sep, but Japan's reads on 20, 21 and 22 Sep
  // failed (short ladders) and its first read is 23 Sep. "Makeup (20 Sep to 12 Oct): JP" counted three days nothing
  // was read. Here: Makeup's JP failed 20–22 Sep and was read 23 Sep to 9 Oct; Beauty's JP, which joined on its
  // declared 20 Sep, failed 20–22 Sep too.
  const failed = (m: string, days: string[]) => days.map((d) => ({ marketplace: m, captureDate: d, status: "failed" as const, error: "short_ladder" }));
  const LEADING = ["2026-09-20", "2026-09-21", "2026-09-22"];
  const makeupCaptures: Record<string, Record<string, ReturnType<typeof cap>>> = { JP: {} };
  for (const d of calendarDates("2026-09-23", "2026-10-09")) makeupCaptures.JP[d] = cap("JP", d, { 12: L("IN1", "Innisfree tint") }, 0, "beauty/makeup");
  const MAKEUP_LATE = buildHistory({ node: "beauty/makeup", captures: makeupCaptures, runs: failed("JP", LEADING), attribute, resolve });
  const beautyCaptures: Record<string, Record<string, ReturnType<typeof cap>>> = { US: {}, JP: {} };
  for (const d of calendarDates("2026-07-26", TO)) beautyCaptures.US[d] = cap("US", d, { 5: L("MC1", "medicube cream") });
  for (const d of calendarDates("2026-09-23", TO)) beautyCaptures.JP[d] = cap("JP", d, { 7: L("IN2", "Innisfree serum") });
  const BEAUTY_LATE = buildHistory({ node: "beauty", captures: beautyCaptures, runs: failed("JP", LEADING), attribute, resolve });
  const FAILED_FIRST: LadderHistory[] = [
    { label: "Beauty", history: BEAUTY_LATE },
    { label: "Makeup", history: MAKEUP_LATE },
  ];

  it("dates a ladder whose first days collected failed from its first day read", () => {
    expect(MAKEUP_LATE.window.first).toBe("2026-09-20");
    expect(readFrom([FAILED_FIRST[1]])).toBe("2026-09-23");
    expect(presenceLine("amorepacific-holdings", [LADDERS[0], { label: "Makeup", history: MAKEUP_LATE }])).toBe(
      "Read to 11 Oct: Innisfree held an attributed slot on some day — Makeup (23 Sep to 9 Oct): JP.",
    );
  });

  it("dates a late market from the later of its declared day and its first day read", () => {
    expect(presenceLine("amorepacific-holdings", FAILED_FIRST)).toBe(
      "Read to 11 Oct: Innisfree held an attributed slot on some day — Beauty (Japan from 23 Sep): JP; Makeup (23 Sep to 9 Oct): JP.",
    );
    expect(laddersFrom(FAILED_FIRST)).toBe("Beauty from 26 Jul, Japan from 23 Sep; Makeup 23 Sep to 9 Oct");
    expect(presenceLine("lg-hnh", FAILED_FIRST)).toBe(
      "Read to 11 Oct (Beauty from 26 Jul, Japan from 23 Sep; Makeup 23 Sep to 9 Oct): no attributed slot on any list — a floor, not proof of absence.",
    );
  });
});

describe("a range across New Year says the year of its earlier end", () => {
  // The line's last day read is printed without a year ("Read to 3 Jan"); a day before it in another year carries
  // its own, or "from 20 Dec" would read as the coming December.
  const NY_TO = "2027-01-03";
  const BEAUTY_NY = ledgerOf("2026-12-20", NY_TO, { US: () => ({ place: { 5: L("MC1", "medicube cream") } as Record<number, Place> }) });
  const FACE_NY = ledgerOf("2027-01-01", NY_TO, { UK: () => ({ place: { 3: L("MC2", "medicube pad") } as Record<number, Place> }) }, "beauty/face");
  // Stopped in the old year: both ends carry it.
  const MAKEUP_NY = ledgerOf("2026-12-20", NY_TO, { JP: (d) => (d <= "2026-12-30" ? { place: { 12: L("IN1", "Innisfree tint") } as Record<number, Place> } : null) }, "beauty/makeup");
  const NY: LadderHistory[] = [
    { label: "Beauty", history: BEAUTY_NY },
    { label: "Facial skin care", history: FACE_NY },
    { label: "Makeup", history: MAKEUP_NY },
  ];

  it("adds the year to a day in an earlier year than the last day read, and to no other", () => {
    expect(shelfDay("2026-12-20", NY_TO)).toBe("20 Dec 2026");
    expect(shelfDay("2027-01-01", NY_TO)).toBe("1 Jan");
    expect(shelfDay("2026-10-11", "2026-10-16")).toBe("11 Oct");
    expect(readTo(NY)).toBe(NY_TO);
    expect(presenceLine("apr", NY)).toBe("Read to 3 Jan: medicube held an attributed slot on some day — Beauty (from 20 Dec 2026): US; Facial skin care (from 1 Jan): UK.");
    expect(presenceLine("amorepacific-holdings", NY)).toBe("Read to 3 Jan: Innisfree held an attributed slot on some day — Makeup (20 Dec 2026 to 30 Dec 2026): JP.");
    expect(laddersFrom(NY)).toBe("Beauty from 20 Dec 2026; Makeup 20 Dec 2026 to 30 Dec 2026; Facial skin care from 1 Jan");
  });

  it("prints the Beauty coverage line's earlier end the same way", () => {
    const drawer = fs.readFileSync(path.join(__dirname, "../../../components/kbeauty/ReferenceDrawer.tsx"), "utf8");
    expect(drawer).toContain('On the Beauty list, {shelfDay(from, to)} to {dayMonthLabel(to)}: <span className="whitespace-nowrap">K-brands</span> hold');
  });
});

describe("the listed owners with no attributed slot", () => {
  const co = (id: string, listed: boolean, tier: Company["tier"] = "brand_owner", brands = 1) =>
    ({ id, nameEn: id, listed, tier, brands: Array.from({ length: brands }, (_, i) => ({ brand: `${id} ${i}` })) }) as Company;
  const MAP = [
    co("apr", true),
    co("amorepacific", true),
    co("amorepacific-holdings", true, "conglomerate"),
    co("lg-hnh", true, "conglomerate"),
    co("private-co", false),
    co("cosmax", true, "odm_oem"),
    // A listed holdco with no brand of its own in the map (Cosmax BTI, Kolmar Holdings, CJ Corp) can hold no slot.
    co("holdco-no-brands", true, "conglomerate", 0),
  ];

  it("is built from EVERY ladder: an owner on the Makeup ladder alone is present", () => {
    expect(absentListedOwners(MAP, LADDERS).map((c) => c.id)).toEqual(["lg-hnh"]);
    // From Beauty alone — the old source — Holdings would be named absent "in all markets".
    expect(absentListedOwners(MAP, [LADDERS[0]]).map((c) => c.id)).toEqual(["amorepacific-holdings", "lg-hnh"]);
    expect(ownersWithSlots(LADDERS)).toEqual(new Set(["apr", "amorepacific", "amorepacific-holdings"]));
  });
});

describe("the ladders History holds back", () => {
  it("names each one under the minimum, with its markets and banked days; none when all are offered", () => {
    expect(MIN_HISTORY_DAYS).toBe(14);
    expect(heldLaddersLine(LADDERS)).toBe("Not yet offered in History (under 14 banked days on its best-read market): Makeup (JP), 8 days.");
    expect(heldLaddersLine(LADDERS.slice(0, 2))).toBeNull();
  });
});
