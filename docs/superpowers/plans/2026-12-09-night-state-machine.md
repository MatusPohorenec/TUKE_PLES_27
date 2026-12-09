# Night state machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The ball night as a state machine: one „Ples práve začína" opens the ball and starts the ceremony, the
server enforces the steps, and the printed /onboarding codes lead to /zapoj-sa once the ball has started.

**Architecture:** A pure table in packages/shared (`night.ts`, re-exported from constants.ts) derives the night state
from the stored status and show and lists the allowed steps. The API's event PATCH takes `action` + `from` for the
ball and writes the step with compare and set. The web gets one pure redirect rule (lib/redirect.ts) and an admin card
driven by the table. No migration.

**Tech Stack:** TypeScript, Hono 4, Kysely 0.27 (MS SQL), React 19, node:test via tsx, tools/api-smoke.mjs.

**Spec:** docs/superpowers/specs/2026-12-09-night-state-machine-design.md

**Execution:** native (executing-plans), then one whole-branch review on the most capable model. Ruling: the tasks
share one interface (`NIGHT`, `nightState`, `nightStep`) and are short; the user said „pustime sa do toho".

## Global Constraints

- UI texts Slovak, code/comments/commits English; commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The API stays Node 18 compatible (test the bundle with `/c/Users/matus/AppData/Local/nvm/v18.20.6/node.exe`).
- Never touch the TUKE database; local SQL Server only (`.env`).
- No migration; the lobby (vestibul) keeps raw `status`.
- Button labels exactly: „Zapnúť", „Ples práve začína", „Skúška otvorenia", „Pripraviť znova", „Ukončiť ples",
  „Vrátiť pred ples", „Znova otvoriť ples", „Vypnúť"; confirm for start „Áno, začíname".
- 409 fallback for /admin/events: „Stav plesu sa medzitým zmenil. Pozri sa naň a skús to znova."
- Settle `SHOW_SETTLE_MS` = 6000 after a step into „before".

## Review Focus

- Two phones in /admin, one acts while the other still shows the old state: 409, a clear message, the stale page
  reloads, the state is not changed twice.
- A double tap on „Áno, začíname": one start, no error shown (buttons off while a step is on its way).
- A guest with /onboarding open at the switch lands on /zapoj-sa within one gate poll (10 s) without a flash of the
  form; a submit at that moment gets „Potvrdzovanie účasti je uzavreté."
- The LED PC in preview through rehearsal → „Pripraviť znova" → start: the ceremony plays at the start.
- An /admin tab from the previous bundle sends raw `status` after the upload: 400 shown as an error, nothing changes.

---

### Task 1: The machine in packages/shared

**Files:**
- Create: `packages/shared/src/night.ts`, `packages/shared/src/night.test.ts`
- Modify: `packages/shared/src/constants.ts` (re-export, SHOW_STATES comment), `packages/shared/src/api.ts`
  (EventPatchSchema), `package.json` (test glob)

**Interfaces:**
- Produces: `NIGHT_STATES = ['off','before','rehearsal','ball','after']`, `NightState`; `NIGHT_ACTIONS =
  ['on','start','rehearse','rearm','close','back','reopen','off']`, `NightAction`; `interface NightStep { to:
  NightState; status: EventStatus; show?: ShowState }` (show given: started sets the start time to now, waiting clears
  it); `NIGHT: Record<NightState, Partial<Record<NightAction, NightStep>>>` (key order = button order);
  `nightState(status: EventStatus, show: ShowState): NightState`; `nightStep(from: NightState, action: NightAction):
  NightStep | null`. EventPatchSchema gains `action?: NightAction`, `from?: NightState` (action requires from).

- [ ] **Step 1: Write the failing tests** in night.test.ts:
  - `nightState: the stored status and show give the night state`: draft×{off,waiting,started} → off;
    open+waiting → before; open+off → before; open+started → rehearsal; live×any → ball; closed×any → after.
  - `nightStep: the start opens the ball and starts the show in one step`: `nightStep('before','start')` deepEquals
    `{ to: 'ball', status: 'live', show: 'started' }`.
  - `nightStep: no start from a rehearsal, nothing the table does not list`: null for (rehearsal,start),
    (before,close), (off,start), (after,start), (ball,rehearse), (ball,start).
  - `every step lands in the state it names`: with the show each state stores (off/before waiting, the rest
    started), `nightState(step.status, step.show ?? show) === step.to` for every listed step.
  - `every state can be corrected to every other`: breadth-first search over NIGHT reaches all five states from each.
- [ ] **Step 2:** `npm test` → the new tests fail (module missing).
- [ ] **Step 3:** Implement night.ts as the spec's tables say; `export * from './night.ts'` at the end of
  constants.ts (night.ts imports only types from constants.ts); EventPatchSchema fields + refine (path `from`);
  test glob `"packages/shared/src/**/*.test.ts"` added.
- [ ] **Step 4:** `npm test` and `npm run typecheck` → all pass.
- [ ] **Step 5:** Commit „Shared: the ball night as a state machine (states, steps, patch fields)".

### Task 2: The API enforces the machine

**Files:** Modify `apps/api/src/routes/admin.ts` (PATCH /events/:slug), `apps/api/src/routes/events.ts` (attendance
only open), `tools/api-smoke.mjs`.

**Interfaces:** Consumes `nightState`, `nightStep`, `EventPatch` from Task 1.

- [ ] **Step 1: Write the failing smoke checks** (ball): a helper that walks the table (its own copy, breadth-first)
  with `{ action, from }`; replace every `setStatus` and `show` PATCH of the ball with it. New checks: raw status on
  the ball 400 and nothing changed; a stale `from` 409; a step not in the table 409; start → live + started + time,
  gate open; rehearse → open + started, visitors' gate onboarding; rearm → waiting, time null; back → open + waiting;
  close; reopen keeps the time; attendance during the ball 409; the lobby: action 400, status as before. The run
  restores the starting state through the table.
- [ ] **Step 2:** Run against the current dev API → the new checks fail.
- [ ] **Step 3:** Implement: ball refuses status/show (400 `status:use_action` / `show:use_action`); action →
  read, 409 `state_changed` / `transition_refused`, UPDATE with the read status and show in the WHERE, no row → 409
  `state_changed`; lobby refuses action (400 `action:venue`); attendance only when status is open.
- [ ] **Step 4:** `npm run typecheck`; `node tools/api-smoke.mjs` and `--venue vestibul` pass on the dev API and on
  the Node 18 bundle (also `/app.js/api`).
- [ ] **Step 5:** Commit „API: the ball's status and show change only by a step of the night machine".

### Task 3: /onboarding leads to /zapoj-sa once the ball has started

**Files:** Create `apps/web/src/lib/redirect.ts`, `apps/web/src/lib/redirect.test.ts`; modify
`apps/web/src/main.tsx`, `apps/web/src/pages/Onboarding.tsx`.

**Interfaces:** Produces `redirectOf(i: { state: GateState; page: string; onboarding: boolean; allowed: boolean }):
'/onboarding' | '/zapoj-sa' | null`.

- [ ] **Step 1: Write the failing tests**: (onboarding, '/', not allowed) → '/onboarding'; allowed (preview) → null;
  (onboarding, '/onboarding') → null; (open, '/onboarding') → '/zapoj-sa'; (open, '/') → null; (off, '/onboarding')
  and (off, '/') → null; a venue without onboarding → null in every case.
- [ ] **Step 2:** `npm test` → fail. **Step 3:** implement; main.tsx uses it for both redirects, keeps the query
  string for /zapoj-sa, shows the stage light while redirecting; Onboarding accepts only in open and drops its live link.
- [ ] **Step 4:** `npm test`, `npm run typecheck`; in the pane (375 px): open /onboarding, switch the local ball to the
  ball state → /zapoj-sa within 10 s; „Pred plesom" → / goes to /onboarding as before.
- [ ] **Step 5:** Commit „Web: once the ball has started /onboarding leads to /zapoj-sa".

### Task 4: The admin card drives the machine

**Files:** Modify `apps/web/src/pages/Admin.tsx`, `apps/web/src/pages/admin.css`, `apps/web/src/lib/api.ts`
(409 fallback).

**Interfaces:** Consumes `NIGHT`, `nightState`, `NightAction` from Task 1.

- [ ] **Step 1:** Ball card „Stav plesu": the four states in a row with the current one marked, the hint per state,
  one button per step in NIGHT[state] (labels and „asks" per action from a `Record<NightAction, …>`), the in-page
  confirmation, settle 6 s after on/rearm/back for start and rehearse, every button off while a PATCH runs; a refused
  step shows the message and loads the event again. Lobby card unchanged.
- [ ] **Step 2:** `npm run typecheck`; in the pane at 375 px and 1280 px walk every step on the local ball, two tabs
  for the stale case (409 message, reload), a double tap on „Áno, začíname".
- [ ] **Step 3:** Commit „Admin: the ball's card follows the night machine".

### Task 5: Docs

**Files:** `CLAUDE.md`, `README.md`, the cheat sheet `.data/stavy-plesu.html` (republish artifact
6852d3fa-2607-45a2-bc23-76df6eba968d), memory `invitation-qr.md`.

- [ ] Describe the machine, the redirect, the night's steps; commit „Docs: the night state machine".
