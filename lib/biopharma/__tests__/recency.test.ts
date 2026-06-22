import { describe, it, expect } from "vitest";
import {
  FEED_WINDOW,
  MAX_AGE_HOURS,
  ageHours,
  feedMeta,
  isWithinWindow,
  rankScore,
  recencyPenalty,
} from "../sourceRelevance";
import { demoEvents } from "../demo";

describe("recency ranking", () => {
  it("ranks a fresh high-relevance article above an older high-relevance one", () => {
    expect(rankScore(120, 1)).toBeGreaterThan(rankScore(120, 96));
  });

  it("lets a fresh medium-relevance article outrank a stale low-relevance one", () => {
    expect(rankScore(70, 1)).toBeGreaterThan(rankScore(40, 100));
  });

  it("applies a penalty to 3–7 day old items (and none under 24h)", () => {
    expect(recencyPenalty(10)).toBe(0);
    expect(recencyPenalty(48)).toBe(12);
    expect(recencyPenalty(96)).toBe(30);
    expect(recencyPenalty(96)).toBeGreaterThan(recencyPenalty(48));
  });

  it("hides / heavily deprioritizes items older than the 7-day window", () => {
    expect(isWithinWindow(10)).toBe(true);
    expect(isWithinWindow(MAX_AGE_HOURS)).toBe(true);
    expect(isWithinWindow(MAX_AGE_HOURS + 1)).toBe(false);
    expect(rankScore(140, MAX_AGE_HOURS + 1)).toBe(Number.NEGATIVE_INFINITY);
  });

  it("does not let a very high-relevance 4-day item outrank a fresh high-quality event", () => {
    const staleSpecialistFda = rankScore(140, 96); // specialist + boost, 4 days old
    const freshOfficialFda = rankScore(130, 2); // official/wire + boost, fresh
    expect(freshOfficialFda).toBeGreaterThan(staleSpecialistFda);
  });
});

describe("feed metadata", () => {
  it("exposes updatedAt and a window label", () => {
    expect(feedMeta(123456)).toEqual({ updatedAt: 123456, window: "7d" });
    expect(FEED_WINDOW).toBe("7d");
  });
});

describe("demo events freshness", () => {
  it("renders demo events that all fall within the feed window", () => {
    const events = demoEvents();
    const nowSec = Date.now() / 1000;
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(e.provenance).toBe("demo");
      expect(isWithinWindow(ageHours(e.source.datetime, nowSec))).toBe(true);
    }
  });
});
