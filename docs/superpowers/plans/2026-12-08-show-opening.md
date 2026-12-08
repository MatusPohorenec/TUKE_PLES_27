# Ceremonial opening with music and narration – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A /admin switch puts the ball's wall into a silent waiting picture (dark turning globe) and then starts one
ceremonial opening with pre-generated music and a spoken sentence per milestone and archive photo; the evening cycle
stays silent.

**Architecture:** A show state on the event (`off | waiting | started` + start time) set by an admin PATCH and carried
in `EventInfo` (so `/live` brings it to the wall every 2 s). Pure functions decide the wall's phase and the timeline's
holds; a small Web Audio player plays static MP3s listed in a manifest that a local Node script generates with
ElevenLabs from a texts file. Audio ships in the web build; nothing calls ElevenLabs at the ball.

**Tech Stack:** React 19 + TypeScript (Vite), three.js scenes in apps/web/src/globe, Hono 4 API on MS SQL (Kysely 0.27,
T-SQL migrations), Node 24 locally for the script, ElevenLabs REST API (TTS with timestamps, Music), Web Audio API.

**Spec:** docs/superpowers/specs/2026-12-08-show-opening-design.md

## Global Constraints

- The API stays Node-18-compatible (esbuild target node18, no Node 20+ APIs); the generator script runs only locally.
- `ELEVENLABS_API_KEY` is read from the repo's `.env` by the script only; never printed, never in the web bundle.
- Sound only on pages whose address has `zvuk=1`; `zvuk=0` or no parameter = silent, no unlock hint.
- Each sentence and the music play at most once per page; a reload during or after the opening plays no sound.
- Missing/failed audio never stalls the timeline: that year/photo falls back to today's silent timing.
- A photo's sentence matches only the same photo id **and** the same caption text; otherwise silent.
- Only the ball venue (`ples`) shows the show control; the ball's event starts in `waiting` (spec), the lobby's
  stays `off` = today's behaviour. The manifest's `music` is a list of 1–2 tracks (spec: crossfade when one is short).
- Ducking: music at 100 %, 35 % while a sentence plays; music fades out over 3 s after the guests' finale.
- Sentence padding: a milestone year's places part lasts ≥ sentence + 0.6 s; a photo stays ≥ sentence + 0.6 s.
- UI texts Slovak; code, comments, commits English; commits end with the Co-Authored-By line from the session.
- Migrations are purely additive; the TUKE databases are migrated only with the user's OK (`--env .env.tuke`).

## Review Focus

- The page reloads mid-opening (or the playback PC's browser restarts): the wall runs the normal silent cycle, no
  narration. → Task 2 `showPhase` test `reload after start is normal`.
- An archive photo is hidden, reordered or gets a new caption after generating: no wrong sentence over a photo. →
  Task 2 `sentenceFor` tests.
- Status goes `closed` (or `open` in a visitor's browser) while `waiting`: no waiting picture for visitors after the
  ball, normal wall. → Task 2 `showPhase` test `closed is normal`.
- Autoplay blocked on the playback PC: the timeline still runs with show timing, the hint shows in WAITING, a click
  unlocks. → Task 5 manual check in the pane (Chrome without the flag).
- Admin switches „Ples práve začína" twice, or back to waiting during the opening: no double sound, the waiting
  picture returns and the next start plays again. → Task 2 `showPhase` tests + Task 5 pane check.

---

### Task 1: Show state on the event (DB, API, admin control)

**Files:**
- Create: `packages/db/migrations/0006_show.sql`
- Modify: `packages/db/src/schema.ts` (EventsTable), `packages/shared/src/constants.ts` (SHOW_STATES),
  `packages/shared/src/api.ts` (EventInfo, EventPatchSchema), `apps/api/src/routes/events.ts` (eventInfo),
  `apps/api/src/routes/admin.ts` (PATCH /events/:slug), `apps/web/src/pages/Admin.tsx` (status card),
  `tools/api-smoke.mjs`

**Interfaces:**
- Produces: `SHOW_STATES = ['off', 'waiting', 'started'] as const`, `type ShowState`;
  `EventInfo.show: ShowState`, `EventInfo.showStartedAt: string | null` (ISO);
  `EventPatchSchema.show: z.enum(SHOW_STATES).optional()`.

- [ ] **Step 1:** Migration 0006: `ALTER TABLE dbo.events ADD show_state NVARCHAR(10) NOT NULL CONSTRAINT
  events_show_state_df DEFAULT 'off' CONSTRAINT events_show_state_ck CHECK (show_state IN ('off','waiting','started'))`
  and `show_started_at DATETIME2(3) NULL`, then `UPDATE dbo.events SET show_state = 'waiting' WHERE slug = 'ples-2027'`
  (spec: the ball starts in waiting; the lobby's event stays `off`), header comment in the style of 0005. The seed
  creates a new ball event with `waiting`, a new lobby with `off`.
- [ ] **Step 2:** Schema + shared types as in Interfaces; `eventInfo` returns `show: ev.show_state ?? 'off'`,
  `showStartedAt: ev.show_started_at?.toISOString() ?? null` (undefined before 0006).
- [ ] **Step 3:** Admin PATCH: `show` sets `show_state`; `'started'` also sets `show_started_at = sysutcdatetime()`,
  `'waiting'`/`'off'` set it to null; audit as today (`event_update` with the input).
- [ ] **Step 4:** api-smoke: as admin PATCH `{show:'waiting'}` → event `.show === 'waiting'`, `/live` event
  `.show === 'waiting'`; `{show:'started'}` → `showStartedAt` is an ISO string; `{show:'bad'}` → 400; restore the
  starting value at the end. Run `npm run db:migrate` (local ples_dev + `--venue vestibul`) and
  `node tools/api-smoke.mjs` and `node tools/api-smoke.mjs --venue vestibul` against `npm run dev`.
  Expected: all checks pass.
- [ ] **Step 5:** Admin.tsx status card, ball venue only, while status is `open` or `live`: heading „Slávnostné
  otvorenie"; in `waiting` the button „Ples práve začína" (→ started) and the line „Stena ukazuje tmavú točiacu sa
  zemeguľu. Svetlá hostí sa zbierajú, ukážu sa až na konci otvorenia."; in `started` the line „Otvorenie spustené o
  HH:MM." and the button „Pripraviť znova" (→ waiting, for rehearsals); in `off` (legacy) the button „Čaká na
  začiatok". No „off" button (spec: waiting | started; a reload after the start already gives the normal wall).
  Check at 375 px and 1280 px in the pane.
- [ ] **Step 6:** `npm run typecheck`; commit „Show state: off / waiting / started on the event, admin control".

### Task 2: Pure show logic and the timeline's sentence holds

**Files:**
- Create: `apps/web/src/lib/show.ts`, `apps/web/src/lib/show.test.ts`
- Modify: `apps/web/src/globe/timeline.ts`, `apps/web/src/globe/timeline.test.ts`, `package.json` (test script:
  `node --import tsx --test "apps/web/src/**/*.test.ts"`)

**Interfaces:**
- Produces (show.ts):
  - `type ShowPhase = 'normal' | 'waiting' | 'ceremony'`
  - `showPhase(i: { show: ShowState; status: EventStatus; sawWaiting: boolean }): ShowPhase` — `waiting` iff
    show is `waiting` and status is not `closed`; `ceremony` iff show is `started`, status not `closed` and
    `sawWaiting`; else `normal`.
  - `interface ShowClip { file: string; seconds: number }`
  - `interface ShowManifest { music: ShowClip[]; milestones: Record<string, ShowClip & { text: string }>;
    photos: Record<string, ShowClip & { caption: string; text: string }> }` (music: 1–2 tracks, crossfaded)
  - `sentenceFor(m: ShowManifest | null, photo: { id: string; caption: string }): ShowClip | null`
  - `milestoneSentence(m: ShowManifest | null, year: number): ShowClip | null`
  - `photoSlotSeconds(sentence: ShowClip | null): number` = `ARCHIVE.photoSeconds` without a sentence, else
    `max(ARCHIVE.photoSeconds, (ARCHIVE.enterMs + ARCHIVE.leaveMs) / 1000 + sentence.seconds + 0.6 + 0.5)`
  - `SENTENCE_PAD = 0.6`
- Produces (timeline.ts): `planYears` takes optional `minimum?: ReadonlyMap<number, number>`: seconds the places'
  part of that year lasts at least, **also when the year has a hold** (the photos start after it).

- [ ] **Step 1: failing tests** in show.test.ts:
  `showPhase({show:'off',status:'live',sawWaiting:true}) === 'normal'`;
  `({show:'waiting',status:'live'}) === 'waiting'`, also with status `'open'` (admin preview);
  `closed is normal`: `({show:'waiting',status:'closed'}) === 'normal'`;
  `({show:'started',status:'live',sawWaiting:true}) === 'ceremony'`;
  `reload after start is normal`: `({show:'started',status:'live',sawWaiting:false}) === 'normal'`.
  `sentenceFor`: same id + caption → clip; same id, other caption → null; unknown id → null; null manifest → null.
  `photoSlotSeconds(null) === 6`; `photoSlotSeconds({seconds:2}) === 6`; `photoSlotSeconds({seconds:7}) === 10.1`.
  In timeline.test.ts: with `minimum` {1966: 5} and holds {1966: 6} the 1966 slot's `holdAt - start === 5` and
  `end - start === 11`; without `minimum` all existing tests pass unchanged.
- [ ] **Step 2:** `npm test` → FAIL (show.ts missing, `minimum` ignored).
- [ ] **Step 3:** Implement show.ts and the `minimum` parameter (the milestone 2.4 s minimum stays as is when no
  `minimum` entry exists for that year).
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit „Show: phase logic, sentence lookup, sentence-length holds in the timeline".

### Task 3: The wall's WAITING phase and the start (no audio yet)

**Files:**
- Create: `apps/web/src/lib/useShow.ts`
- Modify: `apps/web/src/pages/Wall.tsx`, `apps/web/src/globe/core.ts` (only if a setter is needed),
  `apps/web/src/styles` file of the wall (hide counters/year in waiting)

**Interfaces:**
- Consumes: `showPhase`, `EventInfo.show` (Tasks 1–2), `guests.event` from useGuests.
- Produces: `useShow(event: EventInfo | null): { phase: ShowPhase; startedNow: boolean }` — keeps `sawWaiting`
  in a ref (true once this page saw `waiting`); `startedNow` is true for the render where the phase turned
  `waiting → ceremony`.

- [ ] **Step 1:** In WAITING: force the view to `3d` (also over `?view=2d`), do not call `setCooperation`, pass
  `scene = null` to useGuests (the feed keeps polling, nothing is drawn), render no PlaceSpotlight / ArchiveMoments /
  PhotoMoments, hide `.wall-stats` (class `wall waiting`), keep title and QR; the globe turns at base speed.
- [ ] **Step 2:** On `ceremony`: give useGuests the scene again (its summary load must call `setGuests` — check
  useGuests re-syncs when `scene` changes; if not, make it), then run the opening effect once with
  `{ reveal: true }` on the globe; afterwards the cycle continues from the globe's turns (Wall's cycle effect, with
  `cycleView` starting at `3d`). On `normal` (incl. a reload after the start) everything is as today.
- [ ] **Step 3:** Verify in the pane at 1280×720 with the local API (status live, then `waiting` via admin PATCH):
  dark globe turning, no counters/year/cards/photos, QR visible, a test light sent during WAITING does not show;
  PATCH `started` → within ~4 s the opening starts on the globe, the test light lands in the finale; reload → normal
  cycle (2D first). PATCH `waiting` again → waiting picture returns. Back to `off` and status `open` afterwards.
- [ ] **Step 4:** `npm run typecheck`, `npm test`; commit „Wall: waiting picture and the ceremonial start".

### Task 4: Generator script, texts and the generated audio (user gates)

**Files:**
- Create: `tools/otvaranie-audio.mjs`, `data/otvaranie-texty.json`,
  `apps/web/public/audio/otvaranie/manifest.json` + MP3s (generated)

**Interfaces:**
- Produces: the manifest file in the `ShowManifest` shape (Task 2), MP3 file names relative to
  `/audio/otvaranie/`.
- `data/otvaranie-texty.json`: `{ "voice": { "id": "...", "model": "eleven_multilingual_v2" }, "music": [{ "prompt":
  "...", "seconds": N }], "milestones": { "1952": "..." }, "photos": { "<id>": { "caption": "<caption as in
  /admin>", "text": "..." } } }`.

- [ ] **Step 1:** Draft the texts: one Slovak sentence per milestone (`MILESTONES`, 11) and per visible archive photo
  (production `/events/ples-2027/archive`, 26 today), 8–18 words, from the caption/milestone, no new facts. Write
  them into the texts file and show the user the list; **wait for the user's approval** (the user may forward it to
  the organisers).
- [ ] **Step 2:** Script mode `samples`: one approved sentence in 3 Slovak-capable voices (ElevenLabs voice library,
  multilingual v2) → `.data/otvaranie-ukazky/*.mp3`; send them to the user; **wait for the choice**.
- [ ] **Step 3:** Script mode `music`: compute the ceremonial opening's expected length (timeline with the sentence
  holds: run planYears via tsx with the real dataset + manifest durations, or measure in the pane) and generate 2–3
  instrumental variants with Eleven Music (prompt: epic, elegant, light rising, orchestral with a gentle pulse, a
  grand finale, no vocals; ≤ the API's max length per track, two tracks if longer) → `.data/otvaranie-hudba/`;
  **wait for the user's choice**.
- [ ] **Step 4:** Script mode `build`: TTS with timestamps per sentence (duration = last character end time),
  cache by sha256 of voice+model+text (skip unchanged files), normalise loudness with ffmpeg (imageio-ffmpeg's binary
  or a system ffmpeg; −16 LUFS sentences, music −20 LUFS), write MP3s + manifest. Never prints the key.
  Run it; check the manifest lists 11 milestones + 26 photos + music, and total size (< ~10 MB).
- [ ] **Step 5:** Commit the script, texts, manifest and MP3s „Show: generated narration and music".

### Task 5: Playing the show (Web Audio, timing, unlock)

**Files:**
- Create: `apps/web/src/lib/showAudio.ts`
- Modify: `apps/web/src/pages/Wall.tsx`, `apps/web/src/lib/useArchive.ts` (`holdsOf` with a slot function),
  `apps/web/src/components/ArchiveMoments.tsx`

**Interfaces:**
- Consumes: Task 2 helpers, Task 3 `useShow`, Task 4 manifest.
- Produces:
  - `class ShowAudio { load(base: string, m: ShowManifest): Promise<void>; unlocked(): boolean; unlock(): void;
    startMusic(): void; say(clip: ShowClip): number /* seconds, 0 if not playable */; fadeOut(seconds: number): void;
    stop(): void }` — one AudioContext, buffers decoded during WAITING, failed files left out.
  - `holdsOf(photos, slot?: (p: ReadyArchivePhoto) => number)` — default `ARCHIVE.photoSeconds` per photo.
  - ArchiveMoments props `slotOf?: (p) => number` (show time = slot − enter − leave − 0.5 s gap) and
    `onShown?: (p) => void` (called when the postcard has entered).

- [ ] **Step 1:** Wall with `zvuk=1`: fetch `/audio/otvaranie/manifest.json` and `ShowAudio.load` during WAITING;
  in WAITING show a small hint „Zvuk: klikni na stenu" while `!unlocked()`; any pointerdown/keydown calls `unlock()`.
- [ ] **Step 2:** On `ceremony` with sound: `setYearHolds(holdsOf(photos, p => photoSlotSeconds(sentenceFor(m,p))))`,
  pass `minimum` = milestone sentence seconds + 0.6 per milestone year (via a scene setter next to setYearHolds),
  `startMusic()`; `onYear(y, milestone)` with a milestone → `say(milestoneSentence(m, y))`; ArchiveMoments
  `onShown` → `say(sentenceFor(m, p))`; when `!scene.revealing()` plus the guests' finale (~6 s) → `fadeOut(3)`.
  Each clip only once (a Set of played keys). Without `zvuk=1`, without a manifest or on `normal`: today's timing.
- [ ] **Step 3:** Verify in the pane (1280×720, local API, the generated audio): WAITING → start → music, each
  milestone and photo sentence once, ducking audible in a recording, the timeline waits for sentences, music fades
  after the finale, the next round (3D turns → 2D) silent with normal timing; reload during the opening → silent;
  Chrome without the autoplay flag: hint visible, click → sound. Measure long tasks during the start (decode must be
  done before).
- [ ] **Step 4:** `npm run typecheck`, `npm test`; commit „Wall: the ceremonial opening plays music and narration".

### Task 6: Docs, review, deploy

**Files:**
- Modify: `CLAUDE.md` (new section „Ceremonial opening", state of production), `README.md` (LED PC: Chrome with
  `--autoplay-policy=no-user-gesture-required`, open `/?zvuk=1` — before the ball `/?nahlad=1&zvuk=1` after login;
  sound through the hall's PA; rehearsal steps), the spec's status line.

- [ ] **Step 1:** Write the docs; final whole-branch review (fresh reviewer); fix Critical/Important.
- [ ] **Step 2:** With the user's OK: `npm run db:migrate -- --env .env.tuke` and `--venue vestibul` (read-only
  counts before/after unchanged).
- [ ] **Step 3:** `npm run build:tuke`; the user uploads both zips; check health + /build.txt, `/audio/otvaranie/
  manifest.json` 200 and an MP3 200 with `audio/mpeg` from srdcom.tuke.sk, the ball's event carries `show: 'waiting'`, the lobby's `'off'`.
- [ ] **Step 4:** The user rehearses in the admin preview (`/?nahlad=1&zvuk=1`, „Čaká na začiatok" → „Ples práve
  začína") and sets „Pripraviť znova" afterwards.
