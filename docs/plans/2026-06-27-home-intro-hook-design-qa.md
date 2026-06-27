# Home Intro Hook Design / QA Plan

> **For Hermes:** Use subagent-driven-development skill only if this evolves beyond lightweight design iteration. For now, keep changes tightly scoped to Home + intro.

**Goal:** Make the Helix Core intro feel like a Mooboard identity hook that meaningfully enhances entry into the Home PM Lens Command Deck without overdecorating the rest of the app.

**Architecture:** Keep the intro isolated in `components/home/MooboardBootLayer.tsx` and keep Home composition in `components/home/PMLensHome.tsx`. Do not push boot effects into Equity/Crypto/Biopharma/Calendar/Portfolio routes. Use existing motifs and rose-gold/rose-copper design tokens so the intro and Home feel unified, not like a separate splash screen.

**Tech Stack:** Next.js / React / TypeScript / Tailwind CSS, existing Mooboard cockpit motif components.

---

## 1. Product Principle

The intro is not a loader. It is an identity handoff.

- Good: “Entering the PM Lens Command Deck.”
- Bad: “System scanning / online / source checks complete.”
- Good: short cinematic ignition, orbit activation, and handoff into Home.
- Bad: blocking wait screen, fake diagnostics, fake counts, or Ironman/Jarvis mimicry.

The effect should be scoped to:

- Home initial entry.
- Returning to Home from another route/tab.
- The Home hero/core visual language.

It should not affect:

- Equity chart use.
- Crypto chart use.
- Biopharma feed workflows.
- Calendar/Portfolio pages.
- Source/API loading states.

---

## 2. Ideation Directions

### Direction A — Current Baseline: Cinematic 3-Act Intro

**Intent:** Keep the current sequence, refine timing and handoff.

- Act 1: Helix core ignition.
- Act 2: 8-node market vitals orbit activation.
- Act 3: PM Lens Command Deck handoff.

**Best when:** We want a memorable but restrained Mooboard signature.

**Risks:** Too long if replayed frequently; too subtle if timing is compressed too much.

**Target:** ~2.6–3.0s, with quick fade.

### Direction B — Micro Hook on Home Return

**Intent:** Full intro on first page load, shorter pulse on route-return.

- Initial load: full 3-act.
- Return to Home: 0.8–1.2s core pulse / orbit shimmer.

**Best when:** Replay starts feeling repetitive during frequent navigation.

**Risks:** Requires route-entry state logic; can become too clever.

**Target:** Consider only if user feedback says current replay is too heavy.

### Direction C — Home-Integrated Ambient Hook

**Intent:** Reduce overlay feel; let the Home core itself briefly ignite after page render.

- No full-screen overlay after first second.
- The Home Helix Core continues the final pulse.
- Cards/modules subtly settle in.

**Best when:** We want a less blocking, more premium product feel.

**Risks:** More CSS complexity; harder to QA across viewport/theme.

**Target:** Potential future polish after current intro is accepted.

---

## 3. Design Acceptance Criteria

### Identity

- Uses warm rose-gold / rose-copper / porcelain palette discipline.
- Avoids cool blue-tech drift except where already part of broader app context.
- Avoids Ironman/Jarvis cues: no red/gold arc reactor, no assistant language, no fake HUD diagnostics.
- Feels like Mooboard: private, source-backed, PM Lens cockpit, local-first.

### Copy

Allowed copy:

- `Initializing Mooboard Lens…`
- `Aligning market vitals`
- `Preparing PM Lens cockpit`
- `LOCAL-FIRST · SOURCE-BACKED`
- `PM Lens Command Deck`

Avoid copy:

- `Scan complete`
- `Sources verified`
- `Data loaded`
- `Online`
- `AI assistant ready`
- Any exact count/status not backed by live state.

### Motion

- Full intro target: 2.6–3.0s.
- Handoff fade should feel quick, not sluggish.
- Motion should create depth through scale, opacity, radial field, and orbit activation — not noisy animation.
- `prefers-reduced-motion: reduce` should near-skip or stay below ~200ms.

### Scope

- Intro only mounts from Home.
- No boot overlay on non-Home routes.
- Home route return should replay unless explicitly changed later.
- Non-Home workflows remain immediate and uninterrupted.

### Layout

- Desktop: core remains central; orbit labels legible; not clipped by nav.
- Mobile: text does not crowd; core remains visually centered; no horizontal overflow.
- Short viewport: fade/handoff does not hide Home controls for too long.
- Light mode: still warm/porcelain, not washed out or blue.

---

## 4. Implementation Tasks

### Task 1: Lock intro scope and replay behavior

**Objective:** Ensure boot effect remains Home-only and replays on Home route entry.

**Files:**
- Modify/check: `components/home/PMLensHome.tsx`
- Modify/check: `components/home/MooboardBootLayer.tsx`

**Steps:**
1. Verify `<MooboardBootLayer />` is only rendered by Home.
2. Ensure no `sessionStorage` first-session gate exists unless explicitly requested.
3. Confirm reduced-motion branch is preserved.
4. Run `npx tsc --noEmit`.

**Acceptance:** Home entry shows intro; route-return to Home replays; other routes do not show intro.

### Task 2: Tune intro timing and handoff polish

**Objective:** Make current 3-act sequence feel intentional rather than blocking.

**Files:**
- Modify: `components/home/MooboardBootLayer.tsx`
- Possibly modify CSS/classes used by Home motifs if necessary.

**Steps:**
1. Keep total sequence within ~2.6–3.0s.
2. Keep act transitions readable: core → orbit → cockpit.
3. Avoid adding new copy that implies fake live checks.
4. Browser-smoke desktop and mobile-ish viewport.

**Acceptance:** The intro reads as a brand/identity hook, not as a loader.

### Task 3: Align Home visual echo with intro

**Objective:** Make Home feel like the intro resolves into the command deck.

**Files:**
- Modify: `components/home/PMLensHome.tsx`
- Modify: `components/home/CockpitMotifs.tsx` only if reusable motif polish is needed.

**Steps:**
1. Confirm Home Helix Core/PM Lens card visually matches intro palette and scale.
2. Avoid overdecorating side modules.
3. Keep Home copy concise: `Private by default. Personal by design.` remains primary.
4. Preserve honest empty/source-backed states.

**Acceptance:** The user feels the intro “lands” into the Home screen, rather than disappearing into an unrelated page.

### Task 4: QA and push gate

**Objective:** Verify no regressions before main push.

**Commands:**
```bash
npx tsc --noEmit
npm test
npm run build
git status --short --branch
```

**Browser smoke:**
1. Load `http://localhost:3000/` and confirm intro appears.
2. Click Equity/Crypto/Biopharma, then Home; confirm intro replays.
3. Confirm non-Home routes do not show intro on direct load.
4. Check browser console for errors.
5. Check dark/light theme visual coherence.
6. Check mobile-ish viewport for overflow/copy crowding.

**Acceptance:** All commands pass; console clean; working tree scoped; no secrets/env staged.

---

## 5. QA Checklist

- [ ] Home initial entry intro appears.
- [ ] Home return intro appears.
- [ ] Non-Home direct route does not show intro.
- [ ] Reduced motion near-skips / remains non-disruptive.
- [ ] No fake source checks, counts, scans, or online statuses.
- [ ] Dark mode palette is warm rose-gold / rose-copper.
- [ ] Light mode palette remains warm porcelain / rose-copper.
- [ ] Desktop 1280x720 works.
- [ ] Mobile-ish viewport works with no horizontal overflow.
- [ ] Browser console has no errors.
- [ ] `npx tsc --noEmit` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes.
- [ ] `git status --short --branch` reviewed before commit/push.

---

## 6. Decision Rule

Start with Direction A and tune only if needed.

Move to Direction B only if repeated route-return replay feels too heavy.
Move to Direction C only after the current intro/home relationship is visually approved and we want more premium polish.

Do not broaden the effect beyond Home unless there is a separate product reason.
