# Archive photos in the wall's opening – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin-uploaded historical photos that pop up at their year during the wall's 1952 → 2027 opening, the
timeline holding while they show.

**Architecture:** A new table `dbo.archive_photos` per venue database (migration 0005), public + admin routes in a new
`apps/api/src/routes/archive.ts`, an admin card, and on the wall a hook that loads/decodes the photos, passes per-year
holds to the scene before each opening, and a component that plays them when the scene signals a hold.

**Tech Stack:** T-SQL + Kysely 0.27 (tedious), Hono 4 on Node 18, zod, React 19, three.js scene classes, `node --test`
via tsx for the timeline math, `tools/api-smoke.mjs` for the API.

**Spec:** `docs/superpowers/specs/2026-12-08-archive-photos-design.md` (read it first; this plan argues from it).

## Global Constraints

- API stays Node-18-compatible (no Node 20+ APIs); test the bundle with `/c/Users/matus/AppData/Local/nvm/v18.20.6/node.exe`.
- Migration 0005 is additive only: `CREATE TABLE`, `ALTER TABLE … ADD … DEFAULT`; no DROP, no UPDATE/DELETE of rows.
- Never touch the TUKE databases while developing; 0005 runs there only in Task 8 and only with the user's OK.
- Every table name qualified `dbo.`; Kysely types in `packages/db/src/schema.ts` use the SQL names.
- At most 3 photos per year on the wall, one on screen at a time; 6 s per photo (enter 1.2 + show 3.5 + leave 0.8 +
  gap 0.5).
- The first opening after the page loads waits for the archive at most 5 s; later openings never wait.
- Archive photos never fly out of a star, never stop or turn the globe, never show outside the opening.
- „Zmazať všetky fotky" (DELETE /admin/photos) must not touch `dbo.archive_photos`.
- UI texts Slovak; code, comments, commits English; commits end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No candidate photos, names of private people or `.data/` content in the repo (public).

## Review Focus

1. A 4th visible photo in one year → the public list carries only the first 3 (sort, then created_at); the admin card
   says so. Test: api-smoke uploads 4 for one year (Task 2).
2. Hiding or deleting a photo in /admin → it is gone from the next opening (the wall reloads the list before each
   opening) and its JPEG answers 404 to visitors. Test: api-smoke (Task 2) + pane check (Task 7).
3. Year outside `TUKE_FOUNDED … 2100`, empty caption, caption > 200 chars → 400 with the field in the log line. Test:
   api-smoke (Task 2).
4. The API down or slow when the wall starts → the first opening starts after ≤ 5 s exactly as today (no holds, no
   blank pause). Test: pane with the API stopped (Task 7).
5. A database without migration 0005 → `GET /events/:slug/archive` answers 200 `{ on: false, photos: [] }`, the
   event and /live still work. Test: run the smoke's archive GET against ples_vestibul_dev before migrating it (Task 2).

---

### Task 1: Data model and shared types

**Files:**
- Create: `packages/db/migrations/0005_archive_photos.sql`
- Modify: `packages/db/src/schema.ts` (new `ArchivePhotosTable`, `EventsTable.archive_on`, `Database.archive_photos`,
  audit action list comment)
- Modify: `packages/shared/src/constants.ts` (new `ARCHIVE`), `packages/shared/src/api.ts` (schemas + types)

**Interfaces:**
- Produces:
  - SQL table `dbo.archive_photos` exactly as in the spec's Data table; index `archive_photos_wall (event_id, hidden,
    year, sort)`; `dbo.events.archive_on BIT NOT NULL CONSTRAINT events_archive_on_df DEFAULT 1`.
  - `ARCHIVE = { perYear: 3, photoSeconds: 6, enterMs: 1200, showMs: 3500, leaveMs: 800, gapMs: 500, perVenue: 300,
    firstWaitMs: 5000, captionChars: 200, creditChars: 200, maxYear: 2100 } as const` in constants.ts.
  - `archiveHoldSeconds(countsPerYear: ReadonlyMap<number, number>): number` in constants.ts = Σ min(perYear, n) ×
    photoSeconds (used by the admin estimate).
  - api.ts: `ArchiveMetaSchema = z.object({ year: z.number().int().min(TUKE_FOUNDED).max(ARCHIVE.maxYear), caption:
    z.string().trim().min(2).max(ARCHIVE.captionChars), credit: z.string().trim().max(ARCHIVE.creditChars).optional(),
    sort: z.number().int().min(0).max(999).optional() })`; `ArchivePatchSchema = ArchiveMetaSchema.partial().extend({
    hidden: z.boolean().optional() })`; `EventPatchSchema` gains `archive: z.boolean().optional()`;
    `EventInfo` gains `archive: boolean`.
  - Types: `ArchivePhoto { id: string; year: number; caption: string; credit: string | null; width: number; height:
    number; sort: number; v: string }`, `ArchiveList { on: boolean; photos: ArchivePhoto[] }`, `AdminArchivePhoto
    extends ArchivePhoto { hidden: boolean; createdAt: string }`.

- [ ] **Step 1:** Write 0005 following the style of `0004_photos.sql` (header comment saying it is additive and why,
  `GO` batches).
- [ ] **Step 2:** Rehearse the „live data survives" check locally: insert two test attendances into ples_dev (POST
  `/api/events/ples-2027/attendees` while status open), note `SELECT COUNT(*)` of attendees, pins, photos, events and
  the event's status/photo_mode.
- [ ] **Step 3:** Run `npm run db:migrate` and `npm run db:migrate -- --venue vestibul`.
  Expected: 0005 applied on both; counts and status/photo_mode identical to Step 2; `events.archive_on` = 1;
  a second `npm run db:migrate` reports nothing to apply.
- [ ] **Step 4:** Add the schema.ts types, `ARCHIVE`, `archiveHoldSeconds`, the zod schemas and types.
- [ ] **Step 5:** `npm run typecheck` → passes.
- [ ] **Step 6:** Commit `DB: archive photos table (migration 0005), shared types`.

### Task 2: API – public list, JPEGs, admin CRUD, event switch

**Files:**
- Create: `apps/api/src/routes/archive.ts`
- Modify: `apps/api/src/app.ts` (mount `archiveRoutes` at `${base}/events` and `archiveAdminRoutes` at
  `${base}/admin`, beside the photo routes), `apps/api/src/routes/events.ts` (`eventInfo().archive = ev.archive_on ??
  false`), `apps/api/src/routes/admin.ts` (PATCH event: `archive` → `archive_on`), `apps/api/src/routes/photos.ts`
  (export `readJpeg` and an `uploadLimit` factory for reuse)
- Test: `tools/api-smoke.mjs` (new section „archive photos" after the guests' photos)

**Interfaces:**
- Consumes: Task 1 schemas/types, `cleanJpeg`, `shared()`, `hasSession`, `venueOf`, `loadEvent`, `db`, `fail`,
  `readJson`, admin `audit`.
- Produces (paths relative to `/api` and `/api/vestibul`):
  - `GET /events/:slug/archive` → `ArchiveList`; shared per `${venue}/${slug}` for 10 s; `CACHE.live`; visible photos
    only, ordered year, sort, created_at, at most `ARCHIVE.perYear` per year; `{ on: false, photos: [] }` when
    `archive_on` is false or the table is missing (catch the SQL error like `photoFeed`).
  - `GET /events/:slug/archive/:id?v=…[&size=thumb]` → JPEG; visible + on: `public, max-age=604800, immutable`;
    otherwise only with the admin session, `private, no-store`; else 404.
  - `GET /admin/archive` → `{ photos: AdminArchivePhoto[] }` (all, incl. hidden).
  - `POST /admin/archive` multipart `meta` (ArchiveMetaSchema JSON) + `photo` + `thumb` → 201 `{ id }`; refuses 409
    `archive_full` at `ARCHIVE.perVenue`.
  - `PATCH /admin/archive/:id` JSON (ArchivePatchSchema) or multipart (meta + photo + thumb = replace) → 200; bumps
    `updated_at`.
  - `DELETE /admin/archive/:id` → 200 / 404.
  - Audit actions `archive_add`, `archive_edit`, `archive_delete`, `event_update` with `archive`.
  - Writes drop the shared list cache of the venue (like `forgetGate`).

- [ ] **Step 1: Write the failing smoke section.** Checks (each a `check(label, ok)`):
  - `archive list is public` – GET `${EV}/archive` 200, `on === true`, `photos` array.
  - `archive upload needs admin` – POST /admin/archive without cookie → 401.
  - `archive upload` – 201 for year 1970, caption `Test archív`, credit `smoke`, TINY_JPEG with EXIF (reuse the
    guests' EXIF fixture); its JPEG from `${EV}/archive/:id?v=` has no EXIF/GPS and `public, max-age=604800, immutable`.
  - `archive year out of range 400` – year 1951 and 2101 → 400; caption `''` → 400; caption of 201 chars → 400.
  - `archive 3 per year` – four photos for 1971 with sort 0..3 → public list has exactly 3 for 1971, sorts 0,1,2.
  - `archive hide` – PATCH hidden true → gone from the list, JPEG 404 for an anonymous request, 200 with the cookie.
  - `archive replace bumps v` – PATCH multipart with a new photo → list entry's `v` differs.
  - `archive switch off` – PATCH event `{ archive: false }` → list `{ on: false, photos: [] }`, event `archive === false`;
    back on.
  - `guests' delete-all keeps the archive` – after DELETE /admin/photos the archive list still has this run's photos.
  - `archive delete` – DELETE each test photo → 200, second DELETE 404; list back to the starting count.
  - Run for both venues (`--venue vestibul`).
- [ ] **Step 2:** `node tools/api-smoke.mjs` against the dev API → the new checks fail (404s).
- [ ] **Step 3:** Implement `archive.ts`, the mounts and the event switch.
- [ ] **Step 4:** Smoke passes for both venues: `node tools/api-smoke.mjs` and `node tools/api-smoke.mjs
  http://localhost:8787/api --venue vestibul`.
- [ ] **Step 5:** Review Focus 5: in ples_dev rename the table (`EXEC sp_rename 'dbo.archive_photos',
  'archive_photos_x'`), check `GET ${EV}/archive` → 200 `{ on: false, photos: [] }` and `/live` 200, rename it back,
  re-run the archive section.
- [ ] **Step 6:** Build the Node 18 bundle (`npm run build:tuke`) and run the smoke against it on Node 18 (as the
  README describes), also under `/app.js/api`.
- [ ] **Step 7:** Commit `API: archive photos (public list, JPEGs, admin CRUD, switch)`.

### Task 3: Timeline holds in the scene

**Files:**
- Create: `apps/web/src/globe/timeline.ts`, `apps/web/src/globe/timeline.test.ts`
- Modify: `apps/web/src/globe/core.ts` (use `planYears`, `setYearHolds`, `onHold`), root `package.json` (script
  `"test": "node --import tsx --test apps/web/src/globe/*.test.ts"`)

**Interfaces:**
- Produces:
  - `planYears(input: { start: number; first: number; last: number; perYear: ReadonlyMap<number, { distanceKm: number;
    id: string }[]>; milestones: ReadonlySet<number>; holds: ReadonlyMap<number, number> }): { years: YearSlot[]; land:
    Map<string, number> }` with `YearSlot = { year: number; start: number; end: number; holdAt: number | null }` – the
    loop now in `setCooperation` moved out unchanged, plus: a year with a hold h gets `places = list.length ?
    min(YEAR_MAX, YEAR_BASE + YEAR_PER_PLACE·n) : YEAR_EMPTY` (no MILESTONE_HOLD minimum), its places land inside the
    first `places` seconds, `holdAt = start + places`, `end = holdAt + h`; years without a hold behave exactly as
    today (`holdAt: null`). Move the YEAR_* / LAUNCH_WINDOW / MILESTONE_HOLD constants and `beamSeconds` with it.
  - `WallScene.setYearHolds(holds: ReadonlyMap<number, number>): void` (stored, read by the next `setCooperation`).
  - `WallScene.onHold?: (year: number) => void` – fired once per opening when the frame time passes a year's `holdAt`
    (in `advanceYear`); `fadeOut`, a new `setCooperation` and dispose stop pending holds.

- [ ] **Step 1: Failing tests** in `timeline.test.ts`:
  - `no holds = today's schedule`: a fixture of 5 places over 1952–1960 → same `years`/`land` as the pre-refactor
    code (capture the expected numbers by running the old loop once and pasting them).
  - `a hold stretches its year`: holds `{1970 → 6}`, two places in 1970 → slot 1970 length = places part + 6,
    both landings < holdAt, `holdAt - start` = places part, 1971 starts at `end` of 1970.
  - `milestone with a hold`: 1972 is a milestone and has hold 12 → length = places part + 12 (not + 2.4).
  - `empty year with a hold`: 1953 no places, hold 6 → length 0.09 + 6.
  - `total grows by the sum of holds`: last year's end with holds − without = Σ holds.
- [ ] **Step 2:** `npm test` → fails (module missing).
- [ ] **Step 3:** Implement `planYears` and switch `setCooperation` to it; add `setYearHolds`/`onHold`.
- [ ] **Step 4:** `npm test` passes; `npm run typecheck` passes.
- [ ] **Step 5:** Commit `Wall: timeline holds per year (planYears), onHold`.

### Task 4: Wall loads the archive and sets the holds

**Files:**
- Create: `apps/web/src/lib/useArchive.ts`
- Modify: `apps/web/src/lib/api.ts` (`api.archive(slug)`, `archiveUrl(slug, id, v, size?)`, admin calls used in
  Task 6), `apps/web/src/pages/Wall.tsx`

**Interfaces:**
- Consumes: `ArchiveList`, `ArchivePhoto`, `ARCHIVE`, `WallScene.setYearHolds`.
- Produces:
  - `useArchive(slug: string, enabled: boolean): { photos: ReadyArchivePhoto[]; settled: boolean; reload(): Promise<void> }`
    with `ReadyArchivePhoto = ArchivePhoto & { src: string }`; loads the list, decodes each image (`img.decode()`,
    8 s timeout each, failed ones dropped), keeps at most `ARCHIVE.perYear` per year; `settled` turns true when the
    first load + decodes finished or after `ARCHIVE.firstWaitMs`, whichever comes first, and stays true.
  - `holdsOf(photos: ReadyArchivePhoto[]): Map<number, number>` (count × `ARCHIVE.photoSeconds`).
- [ ] **Step 1:** Implement `api.archive`, `archiveUrl`, `useArchive`, `holdsOf`.
- [ ] **Step 2:** Wall.tsx: `?archive=0` disables; the opening effect (now lines 120–127) additionally waits for
  `settled` and, right before `setCooperation`, calls `scene.setYearHolds(holdsOf(latest photos))` read from a ref –
  the effect must **not** depend on the photo list (a new list must never restart a running opening). Before each
  view switch of the cycle call `reload()` so the next opening has the current list.
- [ ] **Step 3:** `npm run typecheck`; dev server; in the pane with two test photos (1966, 1970) uploaded via smoke-style
  curl: log `scene.years` from JS – 1966 and 1970 slots are 6 s longer; with the API stopped the opening starts after
  ≈ 5 s with no hold.
- [ ] **Step 4:** Commit `Wall: load archive photos, holds before each opening`.

### Task 5: ArchiveMoments on the wall

**Files:**
- Create: `apps/web/src/components/postcard.ts` (move `placeCard`, `pictureSize` (taking `{ width, height }`), the
  layout constants and helpers out of PhotoMoments.tsx unchanged), `apps/web/src/components/ArchiveMoments.tsx`
- Modify: `apps/web/src/components/PhotoMoments.tsx` (import from postcard.ts), `apps/web/src/pages/Wall.tsx` (render
  it), `apps/web/src/styles/photo-moments.css` (variant `.photo-moment.archive`; check the actual css path)

**Interfaces:**
- Consumes: `placeCard`, `pictureSize`, `Stage`, `Box`, `WallScene.onHold`, `ReadyArchivePhoto`.
- Produces: `ArchiveMoments({ scene, photos, stage, obstacles }: { scene: WallScene | null; photos:
  ReadyArchivePhoto[]; stage: Stage; obstacles: () => Box[] })`.
- Behaviour: on `onHold(year)` it plays that year's photos in order: each placed with `placeCard(w, h, [], obstacles(),
  lit, disc)` (no light points: nothing to keep visible), one scale for all photos of the opening (the smallest one
  that fit), enter `ARCHIVE.enterMs` (scale 0.92 → 1, fade in, the glint), show `showMs`, leave `leaveMs` (fade out),
  gap `gapMs`; sets `stage.photo = true` while up. Caption: kicker `✦ Z archívu TUKE`, big year, caption, credit in
  small type. A scene change, `fadeOut` or unmount removes a shown card at once. If `placeCard` returns null the photo is
  skipped (the hold just passes).
- [ ] **Step 1:** Move the helpers to postcard.ts; PhotoMoments unchanged in behaviour (typecheck; guests' photo still
  shows in the pane with `?view=2d`).
- [ ] **Step 2:** Implement ArchiveMoments + CSS; render it in Wall.tsx unless `?archive=0`.
- [ ] **Step 3:** Pane, 1280×720 `?view=2d` and `?view=3d` with test photos in 1966, 1970, 1972 (×2): numerically
  (`getBoundingClientRect`) one card at a time, no overlap with title, counters, year box, QR; the year counter stays on
  the year during the hold; no guests' photo or place card appears during the opening.
- [ ] **Step 4:** Commit `Wall: archive photos pop up at their year`.

### Task 6: Admin card „Archívne fotky"

**Files:**
- Create: `apps/web/src/components/AdminArchive.tsx`
- Modify: `apps/web/src/pages/Admin.tsx` (render below `<AdminPhotos …/>`, pass `event` and `onSwitch={archive =>
  patch({ archive })}`), `apps/web/src/lib/api.ts` (admin archive calls), admin CSS
- Interfaces: consumes `preparePhoto(file)` from `lib/photo.ts`, `archiveHoldSeconds`, the Task 2 admin routes.
- Behaviour/copy (Slovak): title `Archívne fotky v otváraní (N fotiek · M rokov · +X s)`; switch `Zobrazovať v
  otváraní`; form: file, preview, `Rok`, `Popis`, `Autor / zdroj`, button `Pridať`; list grouped by year, newest year
  last, per photo thumbnail (click = full JPEG in a new tab), caption, credit, `↑` `↓` (swap `sort` with the neighbour
  in the year), `Skryť`/`Zobraziť`, `Upraviť` (inline fields + `Vymeniť fotku`), `Zmazať` (confirm in-page, no
  `window.confirm`); a year with more than 3 visible says `Na stene sa ukážu len prvé 3.`
- [ ] **Step 1:** Implement; typecheck.
- [ ] **Step 2:** Pane at 375 px and 1280 px: add, edit, reorder, hide, replace, delete; the „+X s" matches
  `archiveHoldSeconds`; /vestibul/admin shows its own empty card.
- [ ] **Step 3:** Commit `Admin: archive photos card`.

### Task 7: End-to-end check and docs

**Files:** Modify `CLAUDE.md` (new section „Archive photos", History 2026-12-08, Open questions), `README.md` (admin
step for archive photos; migration 0005 in the deploy steps).
- [ ] **Step 1:** Full fast cycle in the pane (`?cycle=fast`, 1280×720 and 1920×1080) with ~6 test photos: holds at the
  right years in 2D and 3D, opening length = old length + Σ holds (±1 s), no long tasks (PerformanceObserver), a hidden
  photo in /admin is gone from the next opening, API stopped → opening after ≤ 5 s as today.
- [ ] **Step 2:** `npm run typecheck`, `npm test`, smoke on dev API and Node 18 bundle for both venues.
- [ ] **Step 3:** Delete the local test photos; docs; commit `Docs: archive photos`; push.

### Task 8: Deploy with the live data intact (needs the user's OK at each marked step)

- [ ] **Step 1:** `git tag pred-archivom <commit before Task 1>`; push the tag.
- [ ] **Step 2 (OK):** read-only aggregates on both TUKE databases (`--env .env.tuke`, script in the scratchpad):
  counts of attendees, events, photos, pins, submissions, feedback; each event's status, photo_mode. Nothing printed but
  numbers.
- [ ] **Step 3 (OK):** `npm run db:migrate -- --env .env.tuke` and `-- --env .env.tuke --venue vestibul`; no `db:seed`.
- [ ] **Step 4:** repeat Step 2 → identical numbers and statuses; `archive_on` = 1.
- [ ] **Step 5:** `npm run build:tuke`; the user uploads both zips; check health and /build.txt show the commit, both
  databases up, `GET /app.js/api/events/ples-2027/archive` 200 `{ on: true, photos: [] }` with CORS, preflight 204,
  /admin/me 401, /onboarding/ 200.
- [ ] **Step 6:** The user uploads the first TUKE photos in /admin and looks at the wall through „Náhľad stránky".
