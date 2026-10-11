import { describe, expect, it } from "vitest";
import { absentListedOwners, heldLaddersLine, laddersFrom, ownersWithSlots, presenceLine, type LadderHistory } from "../shelfPresence";
import { MIN_HISTORY_DAYS } from "../historyNodes";
import type { Company } from "../types";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * The Reference's live shelf facts: a profile's presence line, the listed
 * owners with no slot on ANY ladder, and the ladders History holds back —
 * each read from the ladders' own histories, never written by hand.
 */

const TO = "2026-10-11";

// Beauty from 26 Jul: APR in the US every day, Illiyoon (Amorepacific) in Germany from 1 Oct.
const BEAUTY = ledgerOf("2026-07-26", TO, {
  US: () => ({ place: { 5: L("MC1", "medicube cream") } as Record<number, Place> }),
  DE: (d) => ({ place: (d >= "2026-10-01" ? { 9: L("IL1", "Illiyoon lotion") } : {}) as Record<number, Place> }),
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
    expect(presenceLine("amorepacific", LADDERS)).toBe("Read to 11 Oct: Illiyoon held an attributed slot on some day — Beauty (from 26 Jul): DE.");
  });

  it("counts the Makeup ladder History holds back: a slot there is still a fact", () => {
    expect(presenceLine("amorepacific-holdings", LADDERS)).toBe("Read to 11 Oct: Innisfree held an attributed slot on some day — Makeup (from 20 Sep): JP.");
  });

  it("says 'a floor, not proof of absence' for a company with none, naming the ladders read and their first days", () => {
    expect(presenceLine("lg-hnh", LADDERS)).toBe(
      "Read to 11 Oct (Beauty from 26 Jul; Facial skin care and Makeup from 20 Sep): no attributed slot on any ladder — a floor, not proof of absence.",
    );
  });

  it("says nothing with no ladder read", () => {
    expect(presenceLine("apr", [])).toBeNull();
    expect(laddersFrom([])).toBe("");
  });
});

describe("the listed owners with no attributed slot", () => {
  const co = (id: string, listed: boolean, tier: Company["tier"] = "brand_owner") => ({ id, nameEn: id, listed, tier }) as Company;
  const MAP = [co("apr", true), co("amorepacific", true), co("amorepacific-holdings", true, "conglomerate"), co("lg-hnh", true, "conglomerate"), co("private-co", false), co("cosmax", true, "odm_oem")];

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
