import { describe, expect, it } from "vitest";
import { isoWeek } from "../badge";
import {
  BADGE_HEALTH_GATE,
  BADGE_MIN_READS,
  BADGE_RAMP,
  badgeGate,
  HEALTH_READS,
  haltEvent,
  haltEvents,
  haltReading,
  ownRecord,
  pilotDays,
  pilotWeek,
  SLOT_START_UNTIL_MIN,
  SLOT_UNTIL_MIN,
  slotClock,
  slotsInProgress,
  unresumed,
  unrequestedAttempts,
  weekCap,
  type AttemptRow,
  type GateInputs,
  type MorningRun,
  type ObsState,
  type RunRow,
} from "../badgeGate";
import { refusalsByMarket } from "../collector";
import { COLLECTED_NODES } from "../nodes";
import { WESTERN_MARKETS } from "../shelfBatch";
import type { LaneRunRow } from "../shelfStore.supabase";
import { KB_RUN_21_OCT } from "./badgeKbRun";

/**
 * B6 (pure) and B11 — the gates of §5 (badgeGate.ts), every branch. The route
 * side of B6 (auth, production, the env switch, the claim) is in
 * badgeRoute.test.ts.
 */

const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const ok = <T,>(value: T) => ({ ok: true as const, value });
const bad = (error: string) => ({ ok: false as const, error });

/** Every list of `market` banked ok on each of the 7 days to `today`. */
function lanes(market: string, today: string, nodes = market === "JP" ? ["beauty", "beauty/face", "beauty/makeup"] : ["beauty", "beauty/face"]): LaneRunRow[] {
  const out: LaneRunRow[] = [];
  for (let i = 6; i >= 0; i--)
    for (const node of nodes) out.push({ captureDate: plus(today, -i), node, marketplace: market, status: "ok", error: null, capturedAt: `${plus(today, -i - 1)}T22:00:30Z` });
  return out;
}
/** The 07:00 run's Western lanes over 7 days: `banked` of the 70 lane-days ok. */
function western(today: string, banked: number): LaneRunRow[] {
  const out: LaneRunRow[] = [];
  let n = 0;
  for (let i = 6; i >= 0; i--)
    for (const node of ["beauty", "beauty/face"])
      for (const m of WESTERN_MARKETS) {
        const status = n++ < banked ? "ok" : "error";
        out.push({ captureDate: plus(today, -i), node, marketplace: m, status, error: status === "ok" ? null : "short_ladder: 50/100", capturedAt: `${plus(today, -i - 1)}T22:00:30Z` });
      }
  return out;
}

const attempt = (marketplace: string, run_date: string, seq: number, asin = `B0ASIN${String(seq).padStart(4, "0")}`): AttemptRow => ({
  marketplace, run_date, iso_week: isoWeek(run_date), seq, asin, attempted_at: `${run_date}T10:0${Math.min(seq, 9)}:00Z`,
});
const obsOf = (a: AttemptRow, page_state = "product"): ObsState => ({ marketplace: a.marketplace, run_date: a.run_date, seq: a.seq, asin: a.asin, page_state, requested_at: a.attempted_at });
const run = (marketplace: string, run_date: string, phase: "start" | "end", status: string | null = null, stop_state: string | null = null, written_at = `${run_date}T10:0${phase === "start" ? 0 : 4}:00Z`): RunRow => ({
  marketplace, run_date, phase, iso_week: isoWeek(run_date), slot: new Date(`${run_date}T00:00:00Z`).getUTCDay() === 3 ? "wed" : "sat", status, stop_state, reason: null, written_at,
});
/** A whole completed run: start, n attempts with product pages, end. */
function completed(marketplace: string, date: string, n: number) {
  const as = Array.from({ length: n }, (_, i) => attempt(marketplace, date, i + 1));
  return { attempts: as, obs: as.map((a) => obsOf(a)), runs: [run(marketplace, date, "start"), { ...run(marketplace, date, "end", "completed"), requested: n }] };
}
/** The 07:00 (and 07:20) US rows of a morning, all ok. */
const morning = (date: string, extra: Partial<MorningRun>[] = []): MorningRun[] => [
  { capture_date: date, node: "beauty", marketplace: "US", status: "ok", error: null, captured_at: `${plus(date, -1)}T22:00:06Z` },
  { capture_date: date, node: "beauty/face", marketplace: "US", status: "ok", error: null, captured_at: `${plus(date, -1)}T22:00:40Z` },
  ...extra.map((e) => ({ capture_date: date, node: "beauty/face-treatments", marketplace: "US", status: "error", error: null, captured_at: `${plus(date, -1)}T22:20:30Z`, ...e })),
];

interface Scenario {
  market?: "US" | "JP";
  now?: string;
  enabled?: boolean;
  switchedAt?: string;
  attempts?: AttemptRow[];
  runs?: RunRow[];
  obs?: ObsState[];
  mornings?: MorningRun[];
  western?: number;
  marketRuns?: LaneRunRow[];
  refused?: Record<string, string>;
  mode?: GateInputs["mode"];
}

/** Gate inputs for a slot: by default the US at 10:05 UTC on Wed 4 Nov 2026, switched on 30 Oct, nothing before it, every list healthy. */
function scenario(s: Scenario = {}): GateInputs {
  const market = s.market ?? "US";
  const now = new Date(s.now ?? "2026-11-04T10:05:00Z");
  const clock = slotClock(now);
  if (!clock.ok) throw new Error(`not a slot: ${clock.reason}`);
  const today = clock.date;
  return {
    market,
    now,
    clock,
    control: ok({ enabled: s.enabled ?? true, updated_at: s.switchedAt ?? "2026-10-30T03:00:00Z" }),
    attempts: ok(s.attempts ?? []),
    // This invocation's own claim is always there by now.
    runs: ok([...(s.runs ?? []), run(market, today, "start", null, null, now.toISOString())]),
    obs: ok(s.obs ?? []),
    mornings: ok(s.mornings ?? []),
    westernRuns: ok(western(today, s.western ?? 70)),
    marketRuns: ok(s.marketRuns ?? lanes(market, today)),
    refusedToday: ok(new Map(Object.entries(s.refused ?? {}))),
    mode: s.mode,
  };
}
const gate = (s: Scenario = {}) => badgeGate(scenario(s));

describe("B6 — gate 4, the slot clock (no I/O)", () => {
  it("starts at 10:00–11:19 UTC on a Seoul Wednesday or Saturday", () => {
    expect(slotClock(new Date("2026-11-04T10:00:00Z"))).toEqual({ ok: true, date: "2026-11-04", slot: "wed", isoWeek: "2026-W45" });
    expect(slotClock(new Date("2026-11-07T11:19:59Z"))).toEqual({ ok: true, date: "2026-11-07", slot: "sat", isoWeek: "2026-W45" });
    expect([SLOT_START_UNTIL_MIN, SLOT_UNTIL_MIN]).toEqual([11 * 60 + 20, 11 * 60 + 30]);
  });

  it("stands down on any other day, and outside the hour — 07:30 KST on a Wednesday (22:30 UTC Tuesday), 09:59 UTC, and a late start from 11:20 UTC (the database's 11:30 would refuse its requests mid-run and halt the pilot)", () => {
    expect(slotClock(new Date("2026-11-05T10:05:00Z"))).toEqual({ ok: false, reason: "not a slot day" });
    expect(slotClock(new Date("2026-11-08T10:05:00Z"))).toEqual({ ok: false, reason: "not a slot day" });
    expect(slotClock(new Date("2026-11-03T22:30:00Z"))).toEqual({ ok: false, reason: "not a slot hour" });
    expect(slotClock(new Date("2026-11-04T09:59:59Z"))).toEqual({ ok: false, reason: "not a slot hour" });
    expect(slotClock(new Date("2026-11-04T11:20:00Z"))).toEqual({ ok: false, reason: "not a slot hour" });
    expect(slotClock(new Date("2026-11-04T11:29:50Z"))).toEqual({ ok: false, reason: "not a slot hour" });
    expect(slotClock(new Date("2026-11-04T11:30:00Z"))).toEqual({ ok: false, reason: "not a slot hour" });
  });

  it("stands down in the Black Friday blackout (25 Nov, 1 Dec), passes 2 Dec, and is over after 31 Dec", () => {
    expect(slotClock(new Date("2026-11-25T10:05:00Z"))).toEqual({ ok: false, reason: "Black Friday blackout" });
    expect(slotClock(new Date("2026-11-28T10:05:00Z"))).toEqual({ ok: false, reason: "Black Friday blackout" });
    expect(slotClock(new Date("2026-12-01T10:05:00Z"))).toEqual({ ok: false, reason: "Black Friday blackout" });
    expect(slotClock(new Date("2026-12-02T10:05:00Z"))).toEqual({ ok: true, date: "2026-12-02", slot: "wed", isoWeek: "2026-W49" });
    expect(slotClock(new Date("2026-12-30T10:05:00Z"))).toEqual({ ok: true, date: "2026-12-30", slot: "wed", isoWeek: "2026-W53" });
    expect(slotClock(new Date("2027-01-02T10:05:00Z"))).toEqual({ ok: false, reason: "pilot over" });
  });
});

describe("B6 — gate 6, the owner's switch", () => {
  it("runs when on; stands down 'switched off' when off; 'could not read' when the read failed", () => {
    expect(gate()).toMatchObject({ run: true, pilotWeek: 1, cap: 5 });
    expect(gate({ enabled: false })).toMatchObject({ run: false, gate: 6, reason: "switched off" });
    expect(badgeGate({ ...scenario(), control: bad("relation does not exist") })).toMatchObject({ run: false, gate: 6, reason: "could not read the switch: relation does not exist" });
  });

  it("a switch time that cannot be read stands the market down — never a halt lifted by it (fails closed)", () => {
    for (const t of ["", "not a time"]) expect(gate({ switchedAt: t })).toMatchObject({ run: false, gate: 6, reason: expect.stringMatching(/^could not read the switch time: /) });
    // The same rule in the pure helper: a non-finite switch time means halted.
    const ev = { kind: "h2" as const, at: "2026-11-04T10:05:00.000Z", date: "2026-11-04", text: "x" };
    expect(unresumed([ev], "")).toBe(ev);
    expect(unresumed([ev], "2026-11-05T00:00:00Z")).toBeNull();
  });
});

describe("B6 — gate 7, halted until reviewed", () => {
  const NEXT_WED = "2026-11-11T10:05:00Z";
  const last = completed("US", "2026-11-04", 5);

  it("the very first run (its own claim only, nothing before) is not halted", () => {
    const v = gate();
    expect(v).toMatchObject({ run: true });
    expect(v.reading.haltEvents).toBe(0);
  });

  it("a JP slot at 10:30 UTC after a completed US run the same day is not halted (today is never a pilot day)", () => {
    const v = gate({ market: "JP", now: "2026-11-04T10:30:00Z", ...last });
    expect(v).toMatchObject({ run: true, pilotWeek: 1, cap: 5 });
    expect(pilotDays(last.attempts, "2026-11-04")).toEqual([]);
  });

  it("h1 — a US refusal on a 07:20 category list the morning after a past pilot day halts; a 'skipped:' row does not", () => {
    const refused = gate({ now: NEXT_WED, ...last, mornings: morning("2026-11-05", [{ error: "stopped p1: HTTP 503" }]) });
    expect(refused).toMatchObject({ run: false, gate: 7 });
    expect((refused as { reason: string }).reason).toMatch(/^halted: Amazon refused the US beauty\/face-treatments list \(HTTP 503\) the morning after the pilot day of 2026-11-04 on 2026-11-05; review, then switch on again$/);
    const bot = gate({ now: NEXT_WED, ...last, mornings: [...morning("2026-11-05").slice(0, 1), { ...morning("2026-11-05")[1], status: "error", error: "bot_check p1" }] });
    expect(bot).toMatchObject({ run: false, gate: 7 });
    const skipped = gate({ now: NEXT_WED, ...last, mornings: morning("2026-11-05", [{ error: "skipped: the 07:00 KST run banked 43 of 70 Western lane-days over the last 7 days, under 90%" }]) });
    expect(skipped).toMatchObject({ run: true });
    // A short ladder is not a refusal either.
    expect(gate({ now: NEXT_WED, ...last, mornings: morning("2026-11-05", [{ error: "short_ladder: 0/50" }]) })).toMatchObject({ run: true });
  });

  it("h3 — a past pilot day whose next-morning 07:00 US rows are missing halts, once 09:00 KST that morning has passed", () => {
    const missing = gate({ now: NEXT_WED, ...last, mornings: morning("2026-11-05").slice(0, 1) });
    expect(missing).toMatchObject({ run: false, gate: 7 });
    expect((missing as { reason: string }).reason).toContain("the 07:00 KST US beauty/face rows of 2026-11-05 were missing at 09:00 KST");
    // Before 09:00 KST that morning (08:00 KST), the morning is not read yet: no event.
    const early = haltEvents({ ...last, mornings: [], own: { marketplace: "US", run_date: "2026-11-05" }, today: "2026-11-05" }, new Date("2026-11-04T23:00:00Z"));
    expect(early).toEqual([]);
    const after = haltEvents({ ...last, mornings: [], own: { marketplace: "US", run_date: "2026-11-05" }, today: "2026-11-05" }, new Date("2026-11-05T00:00:01Z"));
    expect(after.map((e) => [e.kind, e.at])).toEqual([["h3", "2026-11-05T00:00:00.000Z"]]);
  });

  it("h3 is fixed at 09:00 KST: rows a later rerun of the collector writes (12:00 KST) do not lift it, nor the ramp's freeze — only a switch change after 09:00 KST does", () => {
    // US pilot day Wed 4 Nov (W45); no 07:00 rows on 5 Nov by 09:00 KST; a manual rerun banks both lists at 12:00 KST.
    const late = morning("2026-11-05").map((r) => ({ ...r, captured_at: "2026-11-05T03:00:00Z" }));
    const switchedAt = "2026-11-03T00:00:00Z";
    const v = gate({ now: NEXT_WED, ...last, mornings: late, switchedAt });
    expect(v).toMatchObject({ run: false, gate: 7 });
    expect((v as { reason: string }).reason).toBe(
      "halted: the 07:00 KST US beauty and beauty/face rows of 2026-11-05 were missing at 09:00 KST (the morning after the pilot day of 2026-11-04; the beauty and beauty/face rows came only after 09:00 KST, which does not lift the halt) on 2026-11-05; review, then switch on again",
    );
    // The same as with no rows at all: the event stays where it was, at 09:00 KST.
    const own = { marketplace: "US", run_date: "2026-11-11" };
    const withLate = haltEvents({ ...last, mornings: late, own, today: "2026-11-11" }, new Date(NEXT_WED));
    const without = haltEvents({ ...last, mornings: [], own, today: "2026-11-11" }, new Date(NEXT_WED));
    expect(withLate.map((e) => [e.kind, e.at, e.pilotDay])).toEqual([["h3", "2026-11-05T00:00:00.000Z", "2026-11-04"]]);
    expect(without.map((e) => [e.kind, e.at])).toEqual(withLate.map((e) => [e.kind, e.at]));
    // The ramp stays frozen at week 1's cap: W46 is pilot week 2, its cap 5, not 10 — late rows or none.
    const k46 = pilotWeek(last.attempts, "2026-W46");
    expect(k46).toBe(2);
    expect(weekCap(k46, last.attempts, withLate, last.runs, last.obs)).toBe(5);
    expect(weekCap(k46, last.attempts, without, last.runs, last.obs)).toBe(5);
    // A switch change before 09:00 KST (08:59) does not lift it; one after it does (and the cap stays 5).
    expect(gate({ now: NEXT_WED, ...last, mornings: late, switchedAt: "2026-11-04T23:59:00Z" })).toMatchObject({ run: false, gate: 7 });
    expect(gate({ now: NEXT_WED, ...last, mornings: late, switchedAt: "2026-11-05T03:30:00Z" })).toMatchObject({ run: true, pilotWeek: 2, cap: 5 });
    // A row captured at 09:00 KST exactly counts; one whose time cannot be read counts as missing (never fails open).
    const atNine = morning("2026-11-05").map((r) => ({ ...r, captured_at: "2026-11-05T00:00:00Z" }));
    expect(gate({ now: NEXT_WED, ...last, mornings: atNine, switchedAt })).toMatchObject({ run: true, pilotWeek: 2, cap: 10 });
    const unreadable = morning("2026-11-05").map((r, i) => (i === 1 ? { ...r, captured_at: "garbage" } : r));
    expect(gate({ now: NEXT_WED, ...last, mornings: unreadable, switchedAt })).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("the 07:00 KST US beauty/face rows of 2026-11-05 were missing at 09:00 KST") });
  });

  it("haltReading names a halt waiting for the next switch-on while the switch is off (gate 6 stands down before gate 7 reads it)", () => {
    const off = scenario({ now: NEXT_WED, ...last, mornings: [], enabled: false });
    expect(badgeGate(off)).toMatchObject({ run: false, gate: 6, reason: "switched off" });
    const rows = { market: "US", today: "2026-11-11", now: new Date(NEXT_WED), attempts: last.attempts, runs: (off.runs as { value: RunRow[] }).value, obs: last.obs, mornings: [] };
    const h = haltReading(rows, "2026-10-30T03:00:00Z");
    expect(h.halted).toMatchObject({ kind: "h3", at: "2026-11-05T00:00:00.000Z", pilotDay: "2026-11-04" });
    expect(h.events).toHaveLength(1);
    expect(h.running).toEqual([]);
    // Any change of the switch after the event lifts it — which is why the owner reads it before switching on.
    expect(haltReading(rows, "2026-11-06T00:00:00Z").halted).toBeNull();
  });

  it("the read-only gate check's reading (no own claim) names a slot of the same market that started today and never finished, as the other market's reading does (final round 2)", () => {
    const crashed = { market: "US", today: "2026-11-04", now: new Date("2026-11-04T10:20:00Z"), attempts: [], runs: [run("US", "2026-11-04", "start", null, null, "2026-11-04T10:05:00Z")], obs: [], mornings: [] };
    const switchedAt = "2026-10-30T00:00:00Z";
    // The cron's own reading never counts its own claim: the US slot of today is its own.
    expect(haltReading(crashed, switchedAt).halted).toBeNull();
    expect(haltReading({ ...crashed, market: "JP" }, switchedAt).halted?.text).toContain("the US slot of 2026-11-04 started and never finished");
    // The gate check passes an own slot no row matches: the US reading names it too.
    expect(haltReading(crashed, switchedAt, { marketplace: "", run_date: "" }).halted?.text).toContain("the US slot of 2026-11-04 started and never finished");
    // Still running (under 360 s), it is no halt in either reading, only a slot in progress.
    const fresh = { ...crashed, now: new Date("2026-11-04T10:08:00Z") };
    expect(haltReading(fresh, switchedAt, { marketplace: "", run_date: "" })).toMatchObject({ halted: null, running: [expect.objectContaining({ marketplace: "US", run_date: "2026-11-04" })] });
  });

  it("Japan's Saturday after a US pilot Wednesday whose next-morning rows came late stays halted — it is not lifted by the late rows", () => {
    // JP's Wednesday 4 Nov stood down before any request (Amazon refused JP that day); the US rows of 5 Nov came at 12:00 KST.
    const late = morning("2026-11-05").map((r) => ({ ...r, captured_at: "2026-11-05T03:00:00Z" }));
    const jpWed = [run("JP", "2026-11-04", "start", null, null, "2026-11-04T10:30:00Z"), { ...run("JP", "2026-11-04", "end", "stood_down", null, "2026-11-04T10:30:05Z"), reason: "Amazon refused JP today (bot check)" }];
    const sat = { market: "JP" as const, now: "2026-11-07T10:30:05Z", ...last, runs: [...last.runs, ...jpWed], switchedAt: "2026-11-03T00:00:00Z" };
    expect(gate({ ...sat, mornings: [] })).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("rows of 2026-11-05 were missing at 09:00 KST") });
    expect(gate({ ...sat, mornings: late })).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("rows of 2026-11-05 were missing at 09:00 KST") });
    // Once on time, the same Saturday runs.
    expect(gate({ ...sat, mornings: morning("2026-11-05") })).toMatchObject({ run: true, pilotWeek: 1, cap: 5 });
  });

  it("an event dated after now is ignored (an h1 row stamped in the future, an h3 morning not yet reached)", () => {
    const future = haltEvents(
      { ...last, mornings: morning("2026-11-05", [{ error: "bot_check p1", captured_at: "2026-11-20T00:00:00Z" }]), own: { marketplace: "US", run_date: "2026-11-11" }, today: "2026-11-11" },
      new Date(NEXT_WED),
    );
    expect(future).toEqual([]);
  });

  it("h2 (i) — a stopped end row from last Wednesday halts, whatever stopped it (a failed store write included)", () => {
    const stopped = { ...last, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stopped", "store_write")] };
    const v = gate({ now: NEXT_WED, ...stopped, mornings: morning("2026-11-05") });
    expect(v).toMatchObject({ run: false, gate: 7 });
    expect((v as { reason: string }).reason).toBe("halted: the US run of 2026-11-04 stopped (store_write) on 2026-11-04; review, then switch on again");
  });

  it("an observation refused after a 503 bot check: the next week is halted (the stopped end row, and the attempt with no observation)", () => {
    const a = attempt("US", "2026-11-04", 1);
    const v = gate({ now: NEXT_WED, attempts: [a], obs: [], runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stopped", "store_write")], mornings: morning("2026-11-05") });
    expect(v).toMatchObject({ run: false, gate: 7 });
    // With the end row lost too, the attempt alone halts it.
    const lost = gate({ now: NEXT_WED, attempts: [a], obs: [], runs: [run("US", "2026-11-04", "start")], mornings: morning("2026-11-05") });
    expect(lost).toMatchObject({ run: false, gate: 7 });
    // And a bot check whose observation was written halts by the observation alone.
    const seen = gate({ now: NEXT_WED, attempts: [a], obs: [obsOf(a, "bot_check")], runs: [run("US", "2026-11-04", "start"), { ...run("US", "2026-11-04", "end", "completed"), requested: 1 }], mornings: morning("2026-11-05") });
    expect((seen as { reason: string }).reason).toContain("bot_check on US request 1");
  });

  it("h2 (iii) — a start row with no end row from last Wednesday halts (not merely 'stopped this week'); one under 360 s old is no halt, but another slot still running", () => {
    const v = gate({ now: NEXT_WED, runs: [run("US", "2026-11-04", "start")] });
    expect(v).toMatchObject({ run: false, gate: 7 });
    expect((v as { reason: string }).reason).toContain("the US slot of 2026-11-04 started and never finished");
    const fresh = gate({ market: "JP", now: "2026-11-04T10:30:00Z", runs: [run("US", "2026-11-04", "start", null, null, "2026-11-04T10:25:00Z")] });
    expect(fresh).toMatchObject({ run: false, gate: 7, reason: "another slot is still running (the US slot of 2026-11-04, started 2026-11-04T10:25:00Z)" });
    expect(fresh.reading.halt).toBeNull();
    const stale = gate({ market: "JP", now: "2026-11-04T10:30:00Z", runs: [run("US", "2026-11-04", "start", null, null, "2026-11-04T10:23:59Z")] });
    expect(stale).toMatchObject({ run: false, gate: 7, reason: expect.stringMatching(/^halted: the US slot of 2026-11-04 started and never finished/) });
  });

  it("another slot still running stands the market down, whatever its age short of the halt — a stop it meets later would not reach this run otherwise", () => {
    // Probe P1: a JP slot at 10:30:00 sees a US start row of 10:28:00 with no end row, its 2 requests both answered (the US run is in its pause).
    const us = completed("US", "2026-11-04", 2);
    us.attempts.forEach((a, i) => (a.attempted_at = `2026-11-04T10:28:${String(10 + 6 * i).padStart(2, "0")}Z`));
    const inFlight = { attempts: us.attempts, obs: us.attempts.map((a) => obsOf(a)), runs: [run("US", "2026-11-04", "start", null, null, "2026-11-04T10:28:00Z")] };
    const jp = gate({ market: "JP", now: "2026-11-04T10:30:00Z", ...inFlight });
    expect(jp).toMatchObject({ run: false, gate: 7, reason: "another slot is still running (the US slot of 2026-11-04, started 2026-11-04T10:28:00Z)" });
    expect(jp.reading.halt).toBeNull();
    // Once the US run has written its end row, Japan runs.
    expect(gate({ market: "JP", now: "2026-11-04T10:31:00Z", ...inFlight, runs: [...inFlight.runs, { ...run("US", "2026-11-04", "end", "completed", null, "2026-11-04T10:30:20Z"), requested: 2 }] })).toMatchObject({ run: true });
    // Its own claim is never another slot; a resumed old one (halt lifted by the owner) no longer blocks.
    expect(slotsInProgress([run("US", "2026-11-04", "start", null, null, "2026-11-04T10:05:00Z")], new Date("2026-11-04T10:06:00Z"), { marketplace: "US", run_date: "2026-11-04" })).toEqual([]);
    expect(gate({ now: NEXT_WED, runs: [run("US", "2026-11-04", "start")], switchedAt: "2026-11-10T00:00:00Z" })).toMatchObject({ run: true });
  });

  it("probe P-B: a slot met mid-request (an attempt not yet answered) is 'another slot is still running', not a halt that never happened", () => {
    const wed = "2026-11-04";
    const a1 = { ...attempt("US", wed, 1), attempted_at: `${wed}T10:30:00Z` };
    const v = gate({ market: "JP", now: "2026-11-04T10:30:20Z", attempts: [a1], runs: [run("US", wed, "start", null, null, `${wed}T10:29:50Z`)] });
    expect(v).toMatchObject({ run: false, gate: 7, reason: "another slot is still running (the US slot of 2026-11-04, started 2026-11-04T10:29:50Z)" });
    expect(v.reading.halt).toBeNull();
    expect(v.reading.haltEvents).toBe(0);
    // A non-product answer it has already met is a real stop, and halts.
    const met = gate({ market: "JP", now: "2026-11-04T10:30:20Z", attempts: [a1], obs: [obsOf(a1, "http_refusal")], runs: [run("US", wed, "start", null, null, `${wed}T10:29:50Z`)] });
    expect(met).toMatchObject({ run: false, gate: 7, reason: expect.stringMatching(/^halted: http_refusal on US request 1/) });
  });

  it("an event whose time cannot be read is dated now and halts; a start row whose time cannot be read is unfinished (never fails open)", () => {
    const stop = gate({ now: NEXT_WED, ...last, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stopped", "bot_check", "garbage")], mornings: morning("2026-11-05") });
    expect(stop).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("stopped (bot_check) (its time could not be read)") });
    // Even with the switch changed after every readable event.
    const resumedLater = gate({ now: NEXT_WED, ...last, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stopped", "bot_check", "garbage")], mornings: morning("2026-11-05"), switchedAt: "2026-11-10T00:00:00Z" });
    expect(resumedLater).toMatchObject({ run: false, gate: 7 });
    const start = gate({ market: "JP", now: "2026-11-04T10:30:00Z", runs: [run("US", "2026-11-04", "start", null, null, "")] });
    expect(start).toMatchObject({ run: false, gate: 7, reason: expect.stringMatching(/^halted: the US slot of 2026-11-04 started and never finished \(its time could not be read\)/) });
  });

  it("h2 (v) — a run that could not store an evidence page halts the next slot (a failed write)", () => {
    const lost = { ...last, runs: [run("US", "2026-11-04", "start"), { ...run("US", "2026-11-04", "end", "completed"), requested: 5, evidence_missing: 2 }] };
    const v = gate({ now: NEXT_WED, ...lost, mornings: morning("2026-11-05") });
    expect(v).toMatchObject({ run: false, gate: 7, reason: "halted: the US run of 2026-11-04 could not store 2 evidence pages on 2026-11-04; review, then switch on again" });
    expect(gate({ now: NEXT_WED, ...lost, mornings: morning("2026-11-05"), switchedAt: "2026-11-10T00:00:00Z" })).toMatchObject({ run: true });
    // None lost: no event.
    expect(gate({ now: NEXT_WED, ...last, runs: [run("US", "2026-11-04", "start"), { ...run("US", "2026-11-04", "end", "completed"), requested: 5, evidence_missing: 0 }], mornings: morning("2026-11-05") })).toMatchObject({ run: true });
  });

  it("h2 (vi) — a slot holding more attempt rows than its end row says it requested (another invocation's lost-claim close, written while a run of the slot was asking) halts and stops the week (final round 1)", () => {
    // Wed 4 Nov, US: invocation B claimed at 10:00:01 and asked 5 pages (each answered); invocation A's claim answer was
    // lost, so A closed the slot "stood down" at 10:00:20. B's own end row (which would have held evidence_missing) was refused.
    const wed = "2026-11-04";
    const b = completed("US", wed, 5);
    b.attempts.forEach((a, i) => (a.attempted_at = `${wed}T10:00:${String(25 + 6 * i).padStart(2, "0")}Z`));
    const closedByA = { ...run("US", wed, "end", "stood_down", null, `${wed}T10:00:20Z`), reason: "the claim could not be confirmed (its start row may exist); nothing was asked", requested: 0 };
    const rows = { attempts: b.attempts, obs: b.attempts.map((a) => obsOf(a)), runs: [run("US", wed, "start", null, null, `${wed}T10:00:01Z`), closedByA] };
    // Japan at 10:30 the same day: halted at once (nothing in the slot is unfinished, and the database would accept Japan's attempts).
    const jp = gate({ market: "JP", now: `${wed}T10:30:00Z`, ...rows });
    expect(jp).toMatchObject({ run: false, gate: 7 });
    expect((jp as { reason: string }).reason).toBe(
      "halted: the US slot of 2026-11-04 holds 5 attempt rows, but its end row (stood_down) says 0 requested: another invocation closed the slot while its run was asking, so that run's own end row (and any stop it recorded) was not written on 2026-11-04; review, then switch on again",
    );
    const ev = haltEvents({ ...rows, mornings: [], own: { marketplace: "JP", run_date: wed }, today: wed }, new Date(`${wed}T10:30:00Z`));
    expect(ev.map((e) => [e.kind, e.part, e.at])).toEqual([["h2", "vi", `${wed}T10:00:49.000Z`]]);
    // Switched on again: the rest of W45 stays stopped (Japan's Saturday), and W46 runs at week 1's cap.
    expect(gate({ market: "JP", now: "2026-11-07T10:35:00Z", ...rows, runs: [...rows.runs, run("JP", wed, "start", null, null, `${wed}T10:30:00Z`), run("JP", wed, "end", "stood_down", null, `${wed}T10:30:05Z`)], switchedAt: "2026-11-05T01:00:00Z" })).toMatchObject({ run: false, gate: 9, reason: expect.stringMatching(/^stopped this week \(the US slot of 2026-11-04 holds 5 attempt rows/) });
    expect(gate({ now: NEXT_WED, ...rows, mornings: morning("2026-11-05"), switchedAt: "2026-11-05T01:00:00Z" })).toMatchObject({ run: true, pilotWeek: 2, cap: 5 });
    // Never a normal run's state: an end row whose `requested` is its attempt rows, a stood-down slot with none, and a stopped
    // run with one attempt row it never requested (that is h2 i, named as such) give no (vi) event.
    const normal = haltEvents({ ...rows, runs: [rows.runs[0], { ...closedByA, status: "completed", requested: 5 }], mornings: [], own: { marketplace: "JP", run_date: wed }, today: wed }, new Date(`${wed}T10:30:00Z`));
    expect(normal).toEqual([]);
    expect(haltEvents({ attempts: [], obs: [], runs: rows.runs, mornings: [], own: { marketplace: "JP", run_date: wed }, today: wed }, new Date(`${wed}T10:30:00Z`))).toEqual([]);
    const refused = { ...run("US", wed, "end", "stopped", "attempt_refused", `${wed}T10:01:10Z`), requested: 4 };
    const parts = haltEvents({ ...rows, obs: rows.obs.slice(0, 4), runs: [rows.runs[0], refused], mornings: [], own: { marketplace: "JP", run_date: wed }, today: wed }, new Date(`${wed}T10:30:00Z`)).map((e) => e.part);
    expect(parts.sort()).toEqual(["i", "iv"]);
  });

  it("h2 (iv) — an attempt with no observation halts", () => {
    const a = attempt("US", "2026-11-04", 3);
    const v = gate({ now: NEXT_WED, attempts: [a], runs: [run("US", "2026-11-04", "start"), { ...run("US", "2026-11-04", "end", "completed"), requested: 1 }], mornings: morning("2026-11-05") });
    expect(v).toMatchObject({ run: false, gate: 7 });
    expect((v as { reason: string }).reason).toContain("US request 3 (B0ASIN0003) of 2026-11-04 has no recorded answer");
  });

  it("h2 (iii) and (iv) are dated when they became unfinished (360 s on), so a switch statement run while the slot was still going does not forgive a crash after it (probe P1)", () => {
    const wed = "2026-11-04";
    const a1 = { ...attempt("US", wed, 1), attempted_at: `${wed}T10:00:20Z` };
    const crashed = { attempts: [a1], runs: [run("US", wed, "start", null, null, `${wed}T10:00:00Z`)], mornings: morning("2026-11-05") };
    const events = haltEvents({ ...crashed, obs: [], own: { marketplace: "US", run_date: "2026-11-11" }, today: "2026-11-11" }, new Date(NEXT_WED));
    expect(events.map((e) => [e.text, e.at])).toEqual([
      ["the US slot of 2026-11-04 started and never finished", "2026-11-04T10:06:00.000Z"],
      ["US request 1 (B0ASIN0001) of 2026-11-04 has no recorded answer", "2026-11-04T10:06:20.000Z"],
    ]);
    // The owner ran a switch statement at 10:02, while the slot was going; it was killed after. The next Wednesday is halted …
    const p1 = gate({ now: NEXT_WED, ...crashed, switchedAt: `${wed}T10:02:00Z` });
    expect(p1).toMatchObject({ run: false, gate: 7, reason: expect.stringMatching(/^halted: US request 1 \(B0ASIN0001\) of 2026-11-04 has no recorded answer/) });
    // … as with the switch untouched (probe P2) — and a switch statement once it was unfinished lifts it.
    expect(gate({ now: NEXT_WED, ...crashed })).toMatchObject({ run: false, gate: 7 });
    expect(gate({ now: NEXT_WED, ...crashed, switchedAt: `${wed}T10:06:21Z` })).toMatchObject({ run: true, cap: 5 });
    // A slot killed before any request, the same.
    expect(gate({ now: NEXT_WED, runs: crashed.runs, mornings: [], switchedAt: `${wed}T10:02:00Z` })).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("started and never finished") });
  });

  it("an attempt row written whose confirmation was lost (its run stopped / attempt_refused one request short) is named as such — still an event, never 'no recorded answer'", () => {
    const wed = "2026-11-04";
    const a1 = { ...attempt("US", wed, 1), attempted_at: `${wed}T10:00:10Z` };
    const a2 = { ...attempt("US", wed, 2), attempted_at: `${wed}T10:00:20Z` };
    const end = { ...run("US", wed, "end", "stopped", "attempt_refused", `${wed}T10:00:40Z`), requested: 1 };
    const runs = [run("US", wed, "start", null, null, `${wed}T10:00:00Z`), end];
    expect([...unrequestedAttempts([a1, a2], runs, [obsOf(a1)])]).toEqual(["US|2026-11-04|2"]);
    const jp = gate({ market: "JP", now: "2026-11-04T10:30:00Z", attempts: [a1, a2], obs: [obsOf(a1)], runs });
    expect(jp).toMatchObject({ run: false, gate: 7, reason: "halted: US attempt 2 (B0ASIN0002) of 2026-11-04: its row was written but never confirmed to the app, which made no request on 2026-11-04; review, then switch on again" });
    // Without the end row's count nothing is known: it stays a request with no recorded answer.
    expect(unrequestedAttempts([a1, a2], [runs[0], { ...end, requested: null }], [obsOf(a1)]).size).toBe(0);
    expect(unrequestedAttempts([a1, a2], [runs[0]], [obsOf(a1)]).size).toBe(0);
    // A refused attempt the database answered leaves no row: nothing to name.
    expect(unrequestedAttempts([a1], runs, [obsOf(a1)]).size).toBe(0);
  });

  it("each lifts when the owner switches on again after it (updated_at later): the resume", () => {
    const later = "2026-11-10T01:00:00Z";
    const cases: Scenario[] = [
      { ...last, mornings: morning("2026-11-05", [{ error: "stopped p1: HTTP 503" }]) },
      { ...last, mornings: morning("2026-11-05").slice(0, 1) },
      { ...last, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stopped", "store_write")], mornings: morning("2026-11-05") },
      { runs: [run("US", "2026-11-04", "start")] },
      { attempts: [attempt("US", "2026-11-04", 1)], runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "completed")], mornings: morning("2026-11-05") },
      { ...last, runs: [run("US", "2026-11-04", "start"), { ...run("US", "2026-11-04", "end", "completed"), evidence_missing: 1 }], mornings: morning("2026-11-05") },
    ];
    for (const c of cases) {
      expect(gate({ now: NEXT_WED, ...c })).toMatchObject({ run: false, gate: 7 });
      expect(gate({ now: NEXT_WED, ...c, switchedAt: later })).toMatchObject({ run: true });
    }
    expect(haltEvent({ ...last, mornings: morning("2026-11-05").slice(0, 1), own: { marketplace: "US", run_date: "2026-11-11" }, today: "2026-11-11" }, new Date(NEXT_WED), later)).toBeNull();
  });

  it("a read the halt needs that failed stands the market down", () => {
    for (const k of ["attempts", "runs", "obs", "mornings"] as const) {
      expect(badgeGate({ ...scenario(), [k]: bad("timeout") })).toMatchObject({ run: false, gate: 7, reason: expect.stringMatching(/^could not read .*: timeout$/) });
    }
  });
});

describe("B6 — gate 8, the pilot's weeks and the ramp (5, 10, 20, 20; no step up after a halt)", () => {
  const weeks = ["2026-11-04", "2026-11-11", "2026-11-18", "2026-12-02"]; // W45, W46, W47, W49 (W48 is the blackout)

  it("first attempted week → 5; second → 10; third and fourth → 20; a fifth → pilot over; W48 with no attempts is not counted", () => {
    expect(BADGE_RAMP).toEqual([5, 10, 20, 20]);
    const all: ReturnType<typeof completed>[] = [];
    weeks.forEach((d, i) => {
      const prior = all.reduce(
        (a, c) => ({ attempts: [...a.attempts, ...c.attempts], obs: [...a.obs, ...c.obs], runs: [...a.runs, ...c.runs] }),
        { attempts: [] as AttemptRow[], obs: [] as ObsState[], runs: [] as RunRow[] },
      );
      const v = gate({ now: `${d}T10:05:00Z`, ...prior, mornings: prior.attempts.length ? [...new Set(prior.attempts.map((a) => a.run_date))].flatMap((p) => morning(plus(p, 1))) : [] });
      expect(v, d).toMatchObject({ run: true, pilotWeek: i + 1, cap: [5, 10, 20, 20][i] });
      all.push(completed("US", d, [5, 10, 20, 20][i]));
    });
    const prior = all.flatMap((c) => c.attempts);
    expect(pilotWeek(prior, "2026-W50")).toBe(5);
    const fifth = gate({ now: "2026-12-09T10:05:00Z", attempts: prior, obs: all.flatMap((c) => c.obs), runs: all.flatMap((c) => c.runs), mornings: weeks.flatMap((d) => morning(plus(d, 1))) });
    expect(fifth).toMatchObject({ run: false, gate: 8, reason: "pilot over" });
  });

  it("a halt event in week 2, resumed: week 3's cap stays 10, and week 4's", () => {
    const w1 = completed("US", "2026-11-04", 5);
    const w2 = completed("US", "2026-11-11", 10);
    const attempts = [...w1.attempts, ...w2.attempts];
    const obs = [...w1.obs, ...w2.obs];
    const runs = [...w1.runs, ...w2.runs];
    // h1 on the morning after week 2's pilot day; resumed on 16 Nov.
    const mornings = [...morning("2026-11-05"), ...morning("2026-11-12", [{ error: "bot_check p1" }])];
    const v = gate({ now: "2026-11-18T10:05:00Z", attempts, obs, runs, mornings, switchedAt: "2026-11-16T00:00:00Z" });
    expect(v).toMatchObject({ run: true, pilotWeek: 3, cap: 10 });
    expect(weekCap(4, attempts, [{ kind: "h1", at: "2026-11-11T22:20:00Z", date: "2026-11-12", text: "x" }], runs, obs)).toBe(10);
    // With no event, week 3 is 20.
    expect(gate({ now: "2026-11-18T10:05:00Z", attempts, obs, runs, mornings: [...morning("2026-11-05"), ...morning("2026-11-12")] })).toMatchObject({ run: true, pilotWeek: 3, cap: 20 });
  });
});

describe("B6 — gate 8: only halts from the pilot's first request day on hold the ramp", () => {
  it("a stood-down slot before the pilot began (switched off, its end row lost) halts until switched on, but leaves the ramp 5 / 10 / 20", () => {
    // Sat 31 Oct (W44): a start row, no end row, no request. Switched on 1 Nov. W45 and W46 run normally.
    const pre = run("US", "2026-10-31", "start", null, null, "2026-10-31T10:00:00Z");
    const w45 = completed("US", "2026-11-04", 5);
    const w46 = completed("US", "2026-11-11", 10);
    expect(gate({ now: "2026-11-04T10:05:00Z", runs: [pre] })).toMatchObject({ run: false, gate: 7, reason: expect.stringContaining("the US slot of 2026-10-31 started and never finished") });
    expect(gate({ now: "2026-11-04T10:05:00Z", runs: [pre], switchedAt: "2026-11-01T00:00:00Z" })).toMatchObject({ run: true, pilotWeek: 1, cap: 5 });
    const v = gate({
      now: "2026-11-18T10:05:00Z", switchedAt: "2026-11-01T00:00:00Z",
      attempts: [...w45.attempts, ...w46.attempts], obs: [...w45.obs, ...w46.obs], runs: [pre, ...w45.runs, ...w46.runs],
      mornings: [...morning("2026-11-05"), ...morning("2026-11-12")],
    });
    expect(v).toMatchObject({ run: true, pilotWeek: 3, cap: 20 });
    // From the first request day on, the same lost end row holds the ramp: a stood-down Saturday of W45, after Wednesday's requests.
    const sat45 = run("US", "2026-11-07", "start", null, null, "2026-11-07T10:00:00Z");
    const held = gate({
      now: "2026-11-18T10:05:00Z", switchedAt: "2026-11-08T00:00:00Z",
      attempts: [...w45.attempts, ...w46.attempts], obs: [...w45.obs, ...w46.obs], runs: [...w45.runs, sat45, ...w46.runs],
      mornings: [...morning("2026-11-05"), ...morning("2026-11-12")],
    });
    expect(held).toMatchObject({ run: true, pilotWeek: 3, cap: 5 });
  });

  it("a halt in an ISO week that never held an attempt row freezes the cap at the pilot week before it: W45 asks 5, W46 stops before asking, W47 and W49 ask at most 5 (final round 1)", () => {
    const w45 = completed("US", "2026-11-04", 5);
    const mornings = morning("2026-11-05");
    // Wed 11 Nov (W46): the US slot passed the gates, and its first attempt was refused (an emergency switch-off): no attempt row.
    const stopped = [run("US", "2026-11-11", "start", null, null, "2026-11-11T10:00:01Z"), run("US", "2026-11-11", "end", "stopped", "attempt_refused", "2026-11-11T10:00:30Z")];
    // Or: the W46 slot stood down and its end row was lost (h2 iii, 360 s after its start).
    const lost = [run("US", "2026-11-11", "start", null, null, "2026-11-11T10:00:01Z")];
    for (const [what, w46] of [["stopped", stopped], ["end row lost", lost]] as const) {
      const runs = [...w45.runs, ...w46];
      // Before the switch-on, W47 is halted; after it, W47 is pilot week 2 (W46 held no attempt) and its cap stays week 1's 5.
      expect(gate({ now: "2026-11-18T10:05:00Z", ...w45, runs, mornings, switchedAt: "2026-11-11T09:00:00Z" }), what).toMatchObject({ run: false, gate: 7 });
      const v = gate({ now: "2026-11-18T10:05:00Z", ...w45, runs, mornings, switchedAt: "2026-11-12T01:00:00Z" });
      expect(v, what).toMatchObject({ run: true, pilotWeek: 2, cap: 5 });
      const events = haltEvents({ ...w45, runs, mornings, own: { marketplace: "US", run_date: "2026-11-18" }, today: "2026-11-18" }, new Date("2026-11-18T10:05:00Z"));
      expect(events.map((e) => [e.kind, e.date]), what).toEqual([["h2", "2026-11-11"]]);
      expect(pilotWeek(w45.attempts, "2026-W47")).toBe(2);
      expect(weekCap(2, w45.attempts, events, runs, w45.obs), what).toBe(5);
      // W49, after W47 asked its 5: pilot week 3, still 5.
      const w47 = completed("US", "2026-11-18", 5);
      expect(weekCap(pilotWeek([...w45.attempts, ...w47.attempts], "2026-W49"), [...w45.attempts, ...w47.attempts], events, [...runs, ...w47.runs], [...w45.obs, ...w47.obs]), what).toBe(5);
    }
    // The same halt in a week that holds attempts freezes at that week's own cap (unchanged): an event dated in W46 after W46's 10.
    const w46 = completed("US", "2026-11-11", 10);
    const inW46 = [{ kind: "h1" as const, at: "2026-11-11T22:20:00Z", date: "2026-11-12", text: "x" }];
    expect(weekCap(3, [...w45.attempts, ...w46.attempts], inW46, [...w45.runs, ...w46.runs], [...w45.obs, ...w46.obs])).toBe(10);
  });

  it("a halt in an ISO week whose only attempt row was never requested (its confirmation lost: query f) freezes at the week before it too: W46 is pilot week 2, W47 pilot week 3, both W47 and W49 at most 5 (final round 1 fixes)", () => {
    const w45 = completed("US", "2026-11-04", 5);
    const wed = "2026-11-11";
    // Wed 11 Nov (W46): attempt 1's insert landed but its answer was lost, so the run asked nothing and stopped one request short.
    const a1 = { ...attempt("US", wed, 1), attempted_at: `${wed}T10:00:10Z` };
    const start = run("US", wed, "start", null, null, `${wed}T10:00:01Z`);
    const end = { ...run("US", wed, "end", "stopped", "attempt_refused", `${wed}T10:00:30Z`), requested: 0 };
    const attempts = [...w45.attempts, a1];
    const runs = [...w45.runs, start, end];
    const mornings = [...morning("2026-11-05"), ...morning("2026-11-12")];
    expect([...unrequestedAttempts(attempts, runs, w45.obs)]).toEqual(["US|2026-11-11|1"]);
    // The row makes W46 a pilot week, as the database counts it; it does not lift the freeze: W47 asks at most 5, never 10.
    expect(pilotWeek(attempts, "2026-W47")).toBe(3);
    expect(gate({ now: "2026-11-18T10:05:00Z", attempts, obs: w45.obs, runs, mornings, switchedAt: "2026-11-12T01:00:00Z" })).toMatchObject({ run: true, pilotWeek: 3, cap: 5 });
    // W49, after W47 asked its 5: pilot week 4, still 5.
    const w47 = completed("US", "2026-11-18", 5);
    const v49 = gate({
      now: "2026-12-02T10:05:00Z", switchedAt: "2026-11-12T01:00:00Z",
      attempts: [...attempts, ...w47.attempts], obs: [...w45.obs, ...w47.obs], runs: [...runs, ...w47.runs], mornings: [...mornings, ...morning("2026-11-19")],
    });
    expect(v49).toMatchObject({ run: true, pilotWeek: 4, cap: 5 });
    // The same W46 attempt, asked (an answer kept, then the run stopped): W46 made a request, so the freeze is its own cap, 10.
    const asked = [...runs.slice(0, -1), { ...end, stop_state: "store_write", requested: 1 }];
    expect(gate({ now: "2026-11-18T10:05:00Z", attempts, obs: [...w45.obs, obsOf(a1)], runs: asked, mornings, switchedAt: "2026-11-12T01:00:00Z" })).toMatchObject({ run: true, pilotWeek: 3, cap: 10 });
    // With no end row to say it was never requested, the attempt counts as a request (its slot never finished): 10.
    expect(gate({ now: "2026-11-18T10:05:00Z", attempts, obs: w45.obs, runs: [...w45.runs, start], mornings, switchedAt: "2026-11-12T01:00:00Z" })).toMatchObject({ run: true, pilotWeek: 3, cap: 10 });
  });
});

describe("B6 — gate 9, the week", () => {
  it("an attempt this week in this market → 'read this week'; in the other market only → runs", () => {
    const us = completed("US", "2026-11-04", 5);
    // Saturday after a Wednesday with requests: stands down.
    expect(gate({ now: "2026-11-07T10:05:00Z", ...us, mornings: morning("2026-11-05") })).toMatchObject({ run: false, gate: 9, reason: "read this week" });
    expect(gate({ market: "JP", now: "2026-11-04T10:30:00Z", ...us })).toMatchObject({ run: true });
  });

  it("a stopped run this week, in either market → 'stopped this week', even after the owner has resumed", () => {
    const runs = [run("JP", "2026-11-04", "start"), run("JP", "2026-11-04", "end", "stopped", "attempt_refused")];
    expect(gate({ now: "2026-11-07T10:05:00Z", runs, switchedAt: "2026-11-05T00:00:00Z" })).toMatchObject({ run: false, gate: 9, reason: "stopped this week (the JP run of 2026-11-04 stopped (attempt_refused))" });
    // A stopped end row dated after now is no halt event, and still stops the week.
    const future = [run("JP", "2026-11-04", "start"), run("JP", "2026-11-04", "end", "stopped", "bot_check", "2026-11-30T00:00:00Z")];
    expect(gate({ now: "2026-11-07T10:05:00Z", runs: future })).toMatchObject({ run: false, gate: 9, reason: "stopped this week (the JP run of 2026-11-04 stopped)" });
  });

  it("probe P-A: a stop whose end row was lost still stops the week, in either market, once the owner has resumed — whatever recorded it", () => {
    // US Wed 4 Nov: request 1 a product page, request 2 a bot check; the end row's write failed (its start row only).
    // JP stood down that Wednesday (halted). The owner switches on again on Thursday at 03:00 UTC.
    const wed = "2026-11-04";
    const a1 = { ...attempt("US", wed, 1), attempted_at: `${wed}T10:00:10Z` };
    const a2 = { ...attempt("US", wed, 2), attempted_at: `${wed}T10:00:20Z` };
    const jpWed = [run("JP", wed, "start", null, null, `${wed}T10:30:01Z`), run("JP", wed, "end", "stood_down", null, `${wed}T10:30:05Z`)];
    const base = { market: "JP" as const, now: "2026-11-07T10:30:30Z", switchedAt: "2026-11-05T03:00:00Z", mornings: morning("2026-11-05") };
    const botCheck = gate({ ...base, attempts: [a1, a2], obs: [obsOf(a1), obsOf(a2, "bot_check")], runs: [run("US", wed, "start", null, null, `${wed}T10:00:01Z`), ...jpWed] });
    // The week's first stop event is named: here the bot check (10:00:20), before the start row became unfinished (10:06:01).
    expect(botCheck).toMatchObject({ run: false, gate: 9, reason: "stopped this week (bot_check on US request 2 (B0ASIN0002) of 2026-11-04)" });
    // The observation lost too: the request with no recorded answer stops the week.
    const unanswered = gate({ ...base, attempts: [a1, a2], obs: [obsOf(a1)], runs: [run("US", wed, "start", null, null, `${wed}T10:00:01Z`), ...jpWed] });
    expect(unanswered).toMatchObject({ run: false, gate: 9 });
    expect((unanswered as { reason: string }).reason).toMatch(/^stopped this week \(/);
    // A slot killed before any request (its start row only) stops the week as well; so does a lost evidence page.
    expect(gate({ ...base, runs: [run("US", wed, "start", null, null, `${wed}T10:00:01Z`), ...jpWed] })).toMatchObject({ run: false, gate: 9, reason: "stopped this week (the US slot of 2026-11-04 started and never finished)" });
    const lostPage = [run("US", wed, "start"), { ...run("US", wed, "end", "completed"), evidence_missing: 1 }];
    expect(gate({ ...base, ...completed("US", wed, 5), runs: [...lostPage, ...jpWed] })).toMatchObject({ run: false, gate: 9, reason: "stopped this week (the US run of 2026-11-04 could not store 1 evidence page)" });
    // With the end row written, the same: the week is stopped.
    expect(gate({ ...base, attempts: [a1, a2], obs: [obsOf(a1), obsOf(a2, "bot_check")], runs: [run("US", wed, "start"), run("US", wed, "end", "stopped", "bot_check"), ...jpWed] })).toMatchObject({
      run: false, gate: 9, reason: "stopped this week (bot_check on US request 2 (B0ASIN0002) of 2026-11-04)",
    });
    // The next week runs (resumed, no stop in it) — at week 1's cap still (no step up after a halt).
    const next = gate({ ...base, market: "US", now: "2026-11-11T10:05:00Z", attempts: [a1, a2], obs: [obsOf(a1), obsOf(a2, "bot_check")], runs: [run("US", wed, "start", null, null, `${wed}T10:00:01Z`), ...jpWed] });
    expect(next).toMatchObject({ run: true, pilotWeek: 2, cap: 5 });
  });

  it("Saturday: no Wednesday row → stand down; after a stood-down Wednesday → runs; after a completed one → stand down", () => {
    const sat = "2026-11-07T10:05:00Z";
    expect(gate({ now: sat })).toMatchObject({ run: false, gate: 9, reason: "no stood-down Wednesday this week" });
    expect(gate({ now: sat, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "stood_down")] })).toMatchObject({ run: true, pilotWeek: 1, cap: 5 });
    expect(gate({ now: sat, runs: [run("US", "2026-11-04", "start"), run("US", "2026-11-04", "end", "partial")] })).toMatchObject({ run: false, reason: "no stood-down Wednesday this week" });
    // The other market's stood-down Wednesday does not count.
    expect(gate({ now: sat, runs: [run("JP", "2026-11-04", "start"), run("JP", "2026-11-04", "end", "stood_down")] })).toMatchObject({ run: false, reason: "no stood-down Wednesday this week" });
  });
});

describe("B6 — gate 10, health (Q3: each market on its own 7-day record)", () => {
  it("is mode B, the owner's answer of 23 Oct", () => {
    expect(BADGE_HEALTH_GATE).toBe("own_7_days");
    expect(BADGE_MIN_READS).toEqual({ US: 14, JP: 10 });
  });

  it("mode A: the pause guard at 62 of 70 Western lane-days stands both markets down; 63 of 70 runs", () => {
    for (const market of ["US", "JP"] as const) {
      const now = market === "US" ? "2026-11-04T10:05:00Z" : "2026-11-04T10:30:00Z";
      const low = gate({ market, now, mode: "western_90", western: 62 });
      expect(low).toMatchObject({ run: false, gate: 10 });
      expect((low as { reason: string }).reason).toBe("the 07:00 KST run banked 62 of 70 Western lane-days over the last 7 days, under 90%");
      expect(gate({ market, now, mode: "western_90", western: 63 })).toMatchObject({ run: true });
    }
  });

  it("mode B on the 21 Oct kb_run log: the US runs, Japan stands down; both modes' readings are recorded", () => {
    const today = "2026-10-21";
    const refusedToday = refusalsByMarket(KB_RUN_21_OCT.filter((r) => r.captureDate === today && r.status === "error" && ["beauty", "beauty/face", "beauty/makeup"].includes(r.node)));
    const at = (market: "US" | "JP", now: string) =>
      badgeGate({
        ...scenario({ market, now: "2026-11-04T10:05:00Z" }),
        now: new Date(now),
        clock: { date: today, slot: "wed", isoWeek: isoWeek(today) },
        runs: ok([run(market, today, "start", null, null, now)]),
        marketRuns: ok(KB_RUN_21_OCT.filter((r) => r.marketplace === market)),
        westernRuns: ok(western(today, 43)),
        refusedToday: ok(refusedToday),
      });
    const us = at("US", "2026-10-21T10:05:00Z");
    expect(us).toMatchObject({ run: true });
    expect(us.reading.own7).toMatchObject({ banked: 14, expected: 14, pass: true });
    expect(us.reading.western90).toMatchObject({ banked: 43, expected: 70, pass: false });
    const jp = at("JP", "2026-10-21T10:30:00Z");
    expect(jp).toMatchObject({ run: false, gate: 10 });
    expect((jp as { reason: string }).reason).toBe("Amazon refused JP in the last 7 days (bot check on beauty/face, 2026-10-15)");
  });

  it("mode B: one US refusal in the 7 days, on any list, stands the US down; a list not banked on one day does too", () => {
    const today = "2026-11-04";
    const rows = lanes("US", today);
    const refusal: LaneRunRow = { captureDate: "2026-11-01", node: "beauty/face-moisturisers", marketplace: "US", status: "error", error: "stopped p1: HTTP 429", capturedAt: "2026-10-31T22:20:30Z" };
    expect(gate({ marketRuns: [...rows, refusal] })).toMatchObject({ run: false, gate: 10, reason: "Amazon refused US in the last 7 days (HTTP 429 on beauty/face-moisturisers, 2026-11-01)" });
    const hole = rows.filter((r) => !(r.captureDate === "2026-11-02" && r.node === "beauty/face"));
    expect(gate({ marketRuns: hole })).toMatchObject({ run: false, gate: 10, reason: "US's board lists were not all banked in the last 7 days (beauty/face on 2026-11-02 was not)" });
    // An error row beside an ok row of the same day (a re-run) still counts as banked.
    expect(ownRecord("US", [...rows, { ...rows[0], status: "error", error: "short_ladder: 50/100" }], today).pass).toBe(true);
  });

  it("reads refusals on every list the collector reads (the category lists included), and banked reads on the board lists only", () => {
    expect([...HEALTH_READS.marketNodes()].sort()).toEqual(COLLECTED_NODES.map((n) => n.key).sort());
    expect(HEALTH_READS.boardNodes("US")).toEqual(["beauty", "beauty/face"]);
    expect(HEALTH_READS.boardNodes("JP")).toEqual(["beauty", "beauty/face", "beauty/makeup"]);
    expect(HEALTH_READS.westernNodes()).toEqual(["beauty", "beauty/face"]);
    expect(HEALTH_READS.from("2026-11-04")).toBe("2026-10-29");
  });

  it("a health read that failed stands the market down", () => {
    expect(badgeGate({ ...scenario(), marketRuns: bad("timeout") })).toMatchObject({ run: false, gate: 10, reason: "could not read US's run rows: timeout" });
    expect(badgeGate({ ...scenario({ mode: "western_90" }), westernRuns: bad("timeout") })).toMatchObject({ run: false, gate: 10 });
  });
});

describe("B6 — gate 11, today", () => {
  it("a JP refusal today stands Japan down and leaves the US alone; a US refusal stands the US down", () => {
    expect(gate({ market: "JP", now: "2026-11-04T10:30:00Z", refused: { JP: "bot check" } })).toMatchObject({ run: false, gate: 11, reason: "Amazon refused JP today (bot check)" });
    expect(gate({ market: "US", refused: { JP: "bot check" } })).toMatchObject({ run: true });
    expect(gate({ market: "US", refused: { US: "HTTP 503" } })).toMatchObject({ run: false, gate: 11, reason: "Amazon refused US today (HTTP 503)" });
  });

  it("today's 07:00 Beauty or Facial skin care row missing stands the market down", () => {
    // Mode A, so the health gate does not catch the hole first.
    const rows = lanes("US", "2026-11-04").filter((r) => !(r.captureDate === "2026-11-04" && r.node === "beauty"));
    expect(gate({ mode: "western_90", marketRuns: rows })).toMatchObject({ run: false, gate: 11, reason: "today's 07:00 KST US beauty rows are missing" });
  });

  it("an unreadable refusal read stands the market down", () => {
    expect(badgeGate({ ...scenario(), refusedToday: bad("timeout") })).toMatchObject({ run: false, gate: 11, reason: "could not read today's refusals: timeout" });
  });
});

describe("B11 — the ISO week", () => {
  it("is the run date's own, 2026-W53 at the year's end", () => {
    expect(isoWeek("2026-11-04")).toBe("2026-W45");
    expect(isoWeek("2026-11-27")).toBe("2026-W48");
    expect(isoWeek("2026-12-30")).toBe("2026-W53");
    expect(isoWeek("2027-01-02")).toBe("2026-W53");
    expect(isoWeek("2027-01-04")).toBe("2027-W01");
    expect(isoWeek("2026-01-01")).toBe("2026-W01");
    expect(isoWeek("2025-12-29")).toBe("2026-W01");
  });
});
