/**
 * "Bought in past month" badge pilot — the PRIVATE maintainer report, and the
 * read-only gate check. READ-ONLY: it never writes a row, never uploads,
 * never requests a page from Amazon, and prints no key.
 *
 *   node --env-file=.env.local scripts/kbeauty-badge-report.mjs [--out /path/report.html]
 *       Reads the pilot's four tables, its evidence pages (kb-raw badge/…), the
 *       kb_run rows around each pilot day and the Beauty list's history (for
 *       the market-wide turnovers and the K mark), and writes an HTML report
 *       (lib/kbeauty/badgeReport.ts) to --out — by default a file in the
 *       system's temporary folder, and NEVER the repo: a path inside it is
 *       refused. The stored pages are written beside it as plain text (so no
 *       page of Amazon's can run, or load anything, when opened) and linked.
 *       The owner sees it as that file, or as a PRIVATE claude.ai artifact.
 *
 *   node --env-file=.env.local scripts/kbeauty-badge-report.mjs --gates [--date YYYY-MM-DD]
 *       What the slot's gates read for that Seoul date (default today), for
 *       the US and Japan: the slot clock's verdict for that day, the switch
 *       and the halt (once the SQL has been run; the halt is printed even
 *       while the switch is off, so a halt waiting for the next switch-on is
 *       named — with the events since the switch was last on, which a
 *       switch-off has lifted but the next switch-on resumes past), both health modes, today's refusals, and the selection fold
 *       with the lane gate — printed with no key. Nothing is claimed or
 *       written. On a day that is not a slot day, gates 6–11 are read as for a
 *       Wednesday. For a past date the selection folds only the Beauty list's
 *       reads, failed runs and lane days dated on or before it (as that day's
 *       slot would have read them); the switch and the stops (h2) are read as
 *       they are now, the morning-after checks (h1, h3) only for pilot days
 *       before that date, and that date's own slot as the one being checked
 *       by gates 6–11. The halt read while the switch is off reads every slot,
 *       that date's own of each market included (a slot that started that day
 *       and never finished counts as a halt in both markets' readings); each
 *       line names the newest halt only, and the report's Halts list every
 *       one. Before a switch-on, read the halt with --gates and no --date.
 *
 * The TypeScript modules are loaded through jiti (installed with Tailwind v4's
 * toolchain), so this reads through the same store, gates, fold and parser as
 * the cron — nothing here re-implements a rule.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadModules() {
  let createJiti;
  try {
    ({ createJiti } = await import("jiti"));
  } catch {
    console.error("jiti is not installed (it ships with Tailwind v4's toolchain) — run `npm install` first.");
    process.exit(1);
  }
  const jiti = createJiti(import.meta.url, {
    alias: { "@": ROOT, "server-only": path.join(ROOT, "test/stubs/server-only.ts") },
  });
  const load = (p) => jiti.import(path.join(ROOT, p));
  return {
    store: await load("lib/kbeauty/badgeStore.supabase.ts"),
    gate: await load("lib/kbeauty/badgeGate.ts"),
    select: await load("lib/kbeauty/badgeSelect.ts"),
    report: await load("lib/kbeauty/badgeReport.ts"),
    badge: await load("lib/kbeauty/badge.ts"),
    history: await load("lib/kbeauty/history.ts"),
    resolvers: await load("lib/kbeauty/shelfResolve.ts"),
    track: await load("lib/kbeauty/trackRecord.ts"),
    nodes: await load("lib/kbeauty/nodes.ts"),
  };
}

function parseArgs(argv) {
  const out = { gates: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--gates") out.gates = true;
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--date") out.date = argv[++i];
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return out;
}

const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const message = (e) => (e instanceof Error ? e.message : String(e));
const settle = (p) => p.then((value) => ({ ok: true, value }), (e) => ({ ok: false, error: message(e) }));

/** A path inside the repo is refused: the report and its stored pages never land in it. */
function outsideRepo(p) {
  const abs = path.resolve(p);
  const rel = path.relative(ROOT, abs);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    console.error(`refusing to write inside the repo (${abs}): pass --out with a path outside ${ROOT}`);
    process.exit(2);
  }
  return abs;
}

/** The Beauty list's read: its turnovers, and the board's titles for the K mark. */
async function boardRead(m, days) {
  const read = await m.store.getHistory("beauty", days);
  const { attribute, resolve } = m.resolvers.makeShelfResolvers();
  const ledger = m.history.buildHistory({ node: "beauty", captures: read.captures, runs: read.runs, attribute, resolve });
  const titles = {};
  for (const [market, byDate] of Object.entries(read.captures))
    for (const date of Object.keys(byDate).sort()) for (const s of byDate[date].slots) if (s.title) titles[`${market}|${s.asin}`] = s.title;
  return { read, ledger, titles, attribute, resolve };
}

const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The Beauty list's read and lane days as they stood on `day`: nothing dated after it (a past --date). */
function asOf(read, laneDays, day) {
  const captures = Object.fromEntries(Object.entries(read.captures).map(([market, byDate]) => [market, Object.fromEntries(Object.entries(byDate).filter(([d]) => d <= day))]));
  return { captures, runs: read.runs.filter((r) => r.captureDate <= day), laneDays: laneDays.filter((d) => d.capture_date <= day) };
}

async function gatesCheck(m, date) {
  const realToday = m.gate.seoulDate(new Date());
  const today = date ?? realToday;
  const past = today < realToday;
  const clock = { date: today, slot: new Date(`${today}T00:00:00Z`).getUTCDay() === 6 ? "sat" : "wed", isoWeek: m.badge.isoWeek(today) };
  console.log(`Badge pilot gate check for ${today} (${clock.isoWeek}), read-only. Health mode in force: ${m.gate.BADGE_HEALTH_GATE}.`);
  // Gate 4's calendar for that day, read at the slot's own hour (10:05 UTC): the blackout, the pilot's end, Wednesday or Saturday.
  const slot = m.gate.slotClock(new Date(`${today}T10:05:00Z`));
  console.log(`  slot clock: ${slot.ok ? `a ${slot.slot === "wed" ? "Wednesday" : "Saturday"} slot day` : `${slot.reason} — no slot runs that day${slot.reason === "not a slot day" ? "; gates 6–11 below are read as for a Wednesday" : "; gates 6–11 below are read all the same"}`}`);
  const H = m.gate.HEALTH_READS;
  const [control, attempts, runs] = await Promise.all([settle(m.store.readControl()), settle(m.store.readAttempts()), settle(m.store.readPilotRuns())]);
  const halt = attempts.ok ? await settle(m.store.readHaltInputs(m.gate.pilotDays(attempts.value, today))) : { ok: false, error: "the attempts could not be read" };
  const western = await settle(m.store.laneRunsSince(H.westernNodes(), H.westernMarkets(), H.from(today)));
  // A past date reads back far enough to fold its own 30 days, then drops what came after it.
  const board = await settle(boardRead(m, m.track.TRACK_READ_DAYS + (past ? dayDiff(today, realToday) : 0)));
  const laneDays = await settle(m.store.readLaneDays(m.nodes.NODES.map((n) => n.key)));
  console.log(`  switch: ${control.ok ? `${control.value.enabled ? "on" : "off"}, last changed ${control.value.updated_at}` : `not readable (${control.error})`}`);
  // Switched off, the switch's history on record (each slot's end row keeps the switch as it read it): a switch-off lifts a
  // halt as any change does, so the events since it was last on are what the next switch-on resumes past.
  const history = control.ok && !control.value.enabled ? await settle(m.store.readAllRuns()) : null;
  console.log(`  attempts: ${attempts.ok ? attempts.value.length : `not readable (${attempts.error})`}; run rows: ${runs.ok ? runs.value.length : `not readable (${runs.error})`}`);
  if (western.ok) {
    const a = m.gate.western90(western.value, today);
    console.log(`  health (A) western_90: ${a.banked}/${a.expected} Western lane-days — ${a.pass ? "passes" : a.reason}`);
  } else console.log(`  health (A) western_90: not readable (${western.error})`);
  for (const market of ["US", "JP"]) {
    console.log(`\n  ${market}`);
    const marketRuns = await settle(m.store.laneRunsSince(H.marketNodes(), [market], H.from(today)));
    const refused = await settle(m.store.refusedMarkets(today, H.boardNodes(market)));
    if (marketRuns.ok) {
      const b = m.gate.ownRecord(market, marketRuns.value, today);
      console.log(`    health (B) own_7_days: ${b.banked}/${b.expected} board list-days banked — ${b.pass ? "passes" : b.reason}`);
      const todays = marketRuns.value.filter((r) => r.captureDate === today).map((r) => `${r.node} ${r.status}${r.error ? ` (${r.error.slice(0, 60)})` : ""}`);
      console.log(`    today's kb_run rows: ${todays.join("; ") || "none"}`);
    } else console.log(`    run rows: not readable (${marketRuns.error})`);
    console.log(`    refused today: ${refused.ok ? refused.value.get(market) ?? "no" : `not readable (${refused.error})`}`);
    const verdict = m.gate.badgeGate({
      market,
      now: new Date(),
      clock,
      control,
      attempts,
      runs,
      obs: halt.ok ? { ok: true, value: halt.value.obs } : halt,
      mornings: halt.ok ? { ok: true, value: halt.value.mornings } : halt,
      westernRuns: western,
      marketRuns,
      refusedToday: refused,
    });
    console.log(`    gates 6–11: ${verdict.run ? `would run, pilot week ${verdict.pilotWeek}, cap ${verdict.cap}` : `stand down at gate ${verdict.gate}: ${verdict.reason}`}`);
    // Switched off, gate 6 stands down before the halt is read: read it all the same (a switch-on lifts every pending halt).
    if (!verdict.run && verdict.gate === 6 && control.ok && attempts.ok && runs.ok && halt.ok) {
      // No claim of its own here: today's slot of this market is read as any other (a crash earlier today is named), as the report reads it.
      const h = m.gate.haltReading(
        { market, today, now: new Date(), attempts: attempts.value, runs: runs.value, obs: halt.value.obs, mornings: halt.value.mornings },
        control.value.updated_at,
        { marketplace: "", run_date: "" },
      );
      console.log(
        `    halt (read although the switch is off): ${h.halted ? `halted — ${h.halted.text} on ${h.halted.date}; switching on would lift it and every older event, so review first` : `no halt event newer than the switch's last change (${h.events.length} event${h.events.length === 1 ? "" : "s"} on record)`}`,
      );
      if (history?.ok) {
        const lastOn = m.report.switchStamps(history.value, control.value).filter((x) => x.enabled).at(-1)?.at ?? null;
        const since = h.events.filter((e) => lastOn == null || Date.parse(e.at) > Date.parse(lastOn));
        if (since.length)
          console.log(
            `    halt events since the switch was last on (${lastOn ?? "no switch-on on record"}): ${since.length}, the newest ${since.at(-1).text} on ${since.at(-1).date} — the switch is off, and a switch-off lifts a halt as any change does, so the next switch-on resumes the pilot past all of them; review each in the report first`,
          );
      } else if (history) console.log(`    the switch's history: not readable (${history.error}); take every halt event on record (${h.events.length}) as one the next switch-on would resume past`);
    }
    if (board.ok && laneDays.ok) {
      const cap = verdict.cap ?? m.gate.BADGE_RAMP[0];
      const read = past ? asOf(board.value.read, laneDays.value, today) : { captures: board.value.read.captures, runs: board.value.read.runs, laneDays: laneDays.value };
      const sel = m.select.badgeSelection({ market, cap, today, captures: read.captures, runs: read.runs, laneDays: read.laneDays, attribute: board.value.attribute, resolve: board.value.resolve });
      const when = past ? ` as of ${today} (reads on or before it)` : "";
      if (sel.ok)
        console.log(`    selection${when} (${verdict.cap != null ? `cap ${cap}` : `cap not read: the gates stood down before or at gate 8; selection shown at ${cap}`}): ${sel.selected.length} of ${sel.basis.available} stayers on that day's read; window ${sel.basis.window.from}–${sel.basis.window.to}, ${sel.basis.reads} reads (at least ${sel.basis.minReads}); track record #${sel.selected.map((x) => x.recordRank).join(", #")}`);
      else console.log(`    selection${when}: stands down — ${sel.reason}${sel.basis?.reads != null ? ` (${sel.basis.reads} reads, at least ${sel.basis.minReads})` : ""}`);
    } else console.log(`    selection: not readable (${board.ok ? laneDays.error : board.error})`);
  }
}

async function report(m, outArg) {
  const generatedAt = new Date();
  const out = outsideRepo(outArg ?? path.join(os.tmpdir(), `kbeauty-badge-report-${generatedAt.toISOString().slice(0, 10)}.html`));
  const [control, runs, attempts, obs] = await Promise.all([settle(m.store.readControl()), settle(m.store.readAllRuns()), settle(m.store.readAttempts()), settle(m.store.readAllObs())]);
  for (const [what, r] of [["the switch", control], ["run rows", runs], ["attempts", attempts], ["observations", obs]])
    if (!r.ok) {
      console.error(`could not read ${what}: ${r.error}`);
      console.error("(Until the owner has run scripts/kbeauty-badge-pilot.sql, the tables do not exist and every slot stands down \"not provisioned\".)");
      process.exit(1);
    }
  const pilotDays = [...new Set(attempts.value.map((a) => a.run_date))].sort();
  const around = [...new Set(pilotDays.flatMap((d) => Array.from({ length: 9 }, (_, i) => plus(d, i - 7))))];
  const kbRuns = around.length ? await m.store.readRunsOn(["US", "JP"], around) : [];
  const board = await boardRead(m, 150);

  // The stored pages, as plain text beside the report: every observation's, and — for a request whose observation was
  // never written (a failed write, the loop's own failure) — the page where its answer would have been kept, if it was.
  const evidence = {};
  const evidenceLinks = {};
  const dir = `${out}.evidence`;
  const paths = [...new Set([...obs.value.map((o) => o.evidence_path).filter(Boolean), ...m.report.unansweredEvidencePaths(attempts.value, obs.value)])];
  for (const p of paths) {
    const page = await m.store.readBadgeEvidence(p);
    evidence[p] = page;
    if (page == null) continue;
    const file = path.join(dir, `${p}.txt`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, page);
    evidenceLinks[p] = path.relative(path.dirname(out), file);
  }

  const { html, facts } = m.report.buildBadgeReport({
    generatedAt,
    control: control.value,
    runs: runs.value,
    attempts: attempts.value,
    obs: obs.value,
    kbRuns,
    events: board.ledger.marketEvents ?? [],
    titles: board.titles,
    attribute: board.attribute,
    evidence,
    evidenceLinks,
  });
  fs.writeFileSync(out, html);
  console.log(`Wrote ${out}`);
  console.log(`  runs ${runs.value.filter((r) => r.phase === "end").length}, attempt rows ${attempts.value.length}, observations ${obs.value.length}, stored pages ${Object.values(evidence).filter((x) => x != null).length}`);
  console.log(
    `  halts ${facts.haltGroups.length} (${facts.halts.length} event${facts.halts.length === 1 ? "" : "s"}), stops ${facts.stops.length}, partial runs ${facts.partial.length}, requests with no recorded answer ${facts.attemptsWithoutObs.length}, attempt rows with no request ${facts.attemptsNotRequested.length}, parser disagreements ${facts.parser.filter((p) => !p.agrees).length}`,
  );
}

const args = parseArgs(process.argv.slice(2));
const m = await loadModules();
if (args.gates) await gatesCheck(m, args.date);
else await report(m, args.out);
