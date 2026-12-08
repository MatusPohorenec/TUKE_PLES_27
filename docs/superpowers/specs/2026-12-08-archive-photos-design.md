# Archive photos in the wall's opening – design

2026-12-08. Status: approved by the user 2026-12-08.

## Intent

The wall's opening runs the timeline 1952 → 2027 (`setCooperation(..., { reveal: true })` in
`apps/web/src/globe/core.ts`). Before 1990 the map is nearly dark (Miskolc 1966, Praha 1980, Budapest 1982, Jena 1984),
so the early decades feel empty (the user, 2026-11-04: „strašne hluché miesta"). The user wants historical photos of
TUKE in the timeline: **when the year counter reaches a year that has a photo, the timeline stops, the photo pops up,
then the years run on.** Photos belong to a year, not to a milestone: the milestone captions stay as they are, and a
photo of 1970 shows at 1970 even though 1970 has no milestone.

The photos come from TUKE (Haló TU, faculty pages, the TUKE archive; the user speaks for TUKE, so these are cleared)
and a few from other people (Facebook groups on old Košice, TASR), which need their authors' permission first. The list
of candidates is in `.data/fotky-milniky-kandidati.md` (git-ignored: names of private people). Better originals will
arrive from TUKE later, so photos must be replaceable at any time without a deploy.

## Goals

- An admin uploads archive photos in /admin with a year, a caption, a credit and an order; can hide, reorder, edit and
  delete them. Stored in the venue's database.
- In every opening (2D and 3D, every round of the cycle) the timeline holds at each year with visible photos and shows
  them one after another, **at most 3 per year, only one on screen at a time** (the user: „2–3 najvýznamnejšie … nech
  toho nie je veľa na ploche").
- The photo looks like the guests' postcard (silver frame, slight tilt) but is clearly archive: year, caption, credit.
- No deploy needed to add, replace or remove a photo.

## Non-goals

- No change to `MILESTONES` or their timing (a year with a milestone and photos shows both).
- No archive photos outside the opening (they do not come back later like the guests' photos).
- No photos in the fade-out (the timeline backwards).
- No public page listing the archive (only the wall uses it).
- No sharing between venues: the lobby (/vestibul) has its own database and starts empty.

## Anti-goals (a failure even if it works)

- More than one archive photo on screen, or an archive photo together with a guest's photo or a place card.
- The opening stalls or breaks when the API is down, a photo fails to load, or the list arrives late: then the opening
  must run exactly as today.
- A blank hold (the timeline waits for a photo that never appears).
- Archive photos lost by „Zmazať všetky fotky" (the guests' photos purge after the ball).
- Personal data or the candidates list in the public repo.

## Constraints

- Production: TUKE Plesk, API on Node 18 (no Node 20+ APIs), MS SQL Server 2022, T-SQL migrations applied by
  `npm run db:migrate`; the TUKE databases are migrated only with the user's OK (`--env .env.tuke`, both venues).
- No CDN; the API serves the JPEGs itself (like `/photos/:id`), with long public caching.
- Plesk replaces API error bodies: the web needs Slovak fallback messages by status (`apps/web/src/lib/api.ts`).
- The opening is ~54 s today; each archive photo adds its hold (see Timing). With ~15–20 photos it becomes ~2 min.
- Reveal timing is GPU-driven and computed once per `setCooperation`: the holds must be known **before** the opening
  starts.

## Approaches (the user chose A)

- **A. Upload in /admin, stored in the database** (chosen). New table, API routes, an admin card, the wall loads the
  list before the opening. Photos change any time without a deploy (originals from TUKE, missing years); not in the
  repo or the web zip. Cost: the most work (migration, API, admin, wall); the lobby needs its own uploads.
- B. Files bundled into the web build (git-ignored folder + JSON list, build:tuke copies them). Less work, no
  migration, both venues get them; but every change is a build + Plesk upload, nothing visible in /admin, the list
  lives per PC. Rejected: photos will keep changing until the ball.
- C. Reuse the guests' `dbo.photos` with a new kind. Rejected: „Zmazať všetky fotky" would delete the archive, and
  the guests' logic (review, undo, device hashes, the gallery feed) does not fit.

## Design

### Data (migration `0005_archive_photos.sql`)

`dbo.archive_photos` in each venue's database:

| column | type | notes |
|---|---|---|
| id | UNIQUEIDENTIFIER PK, default NEWID() | |
| event_id | INT FK → events, ON DELETE CASCADE | the venue's event (ples-2027 / vestibul), like dbo.photos |
| year | SMALLINT NOT NULL | TUKE_FOUNDED … 2100 (checked in the API) |
| caption | NVARCHAR(200) NOT NULL | e.g. „Dostavba areálu VŠT" |
| credit | NVARCHAR(200) NULL | e.g. „foto: Jaro Baláž" / „Haló TU 2017/18" |
| sort | INT NOT NULL default 0 | order within the year (lower first) |
| hidden | BIT NOT NULL default 0 | off the wall, kept in /admin |
| width, height | INT NOT NULL | of `image` |
| image, thumb | VARBINARY(MAX) NOT NULL | JPEG of the wall + small one for /admin |
| created_at, updated_at | DATETIME2(3) | updated_at bumps on every PATCH and on replace (cache key) |

Index `(event_id, hidden, year, sort)`. Plus `events.archive_on BIT NOT NULL DEFAULT 1` (a switch for the whole
opening, e.g. if the photos slow a rehearsal). Without the migration the API runs on: the list is empty, the admin
card shows an error (as with 0004).

### API (routes/archive.ts, mounted for both venues like the others)

- `GET /events/:slug/archive` – public, shared per venue for ~10 s like /live: `{ on, photos: [{ id, year, caption,
  credit, width, height, sort, v }] }` with only visible photos, at most 3 per year (by sort, then created_at), `v` =
  updated_at (cache buster). Empty when `archive_on` is false or the table is missing.
- `GET /events/:slug/archive/:id?v=…[&size=thumb]` – the JPEG (beside the guests' `/events/:slug/photos/:id`); visible: `public, max-age=604800, immutable` (the `v` changes on
  replace); hidden: only with the admin session, `private, no-store`.
- Admin (session cookie as today): `GET /admin/archive` (all, incl. hidden, with thumbs' URLs), `POST /admin/archive`
  (multipart: `meta` JSON {year, caption, credit?, sort?} + `photo` + `thumb`, through `cleanJpeg` like the guests'
  photos: metadata stripped, size checked), `PATCH /admin/archive/:id` (year, caption, credit, sort, hidden; optional new
  image = replace), `DELETE /admin/archive/:id`. `EventPatch` gets `archive` (on/off). Audit rows: archive_add,
  archive_edit, archive_delete. Limit e.g. 300 photos per venue. zod schemas in `packages/shared/src/api.ts`.
- The guests' „Zmazať všetky fotky" (DELETE /admin/photos) does not touch dbo.archive_photos.

### Admin (AdminArchive.tsx, a card below the guests' photos)

- Title „Archívne fotky v otváraní (N fotiek · M rokov · +X s)", where X = how much longer the opening gets.
- Switch „Zobrazovať v otváraní" (archive_on).
- Upload: pick a file, preview, year (number), caption, credit, „Pridať". The browser resizes like `lib/photo.ts`
  (long side `LIMITS.photoSide`, 1280 px; thumb 360 px). Several files at once is the builder's call.
- List grouped by year: thumbnail (click = full JPEG), caption, credit, ↑/↓ to reorder within the year, „Skryť /
  Zobraziť", „Upraviť" (fields + „Vymeniť fotku"), „Zmazať". A year with more than 3 visible photos says that only the
  first 3 are shown.

### Wall

- Wall.tsx loads `/events/:slug/archive` with the event data and preloads every image (`img.decode()`, 8 s timeout).
  Only photos whose image decoded count. `?archive=0` turns them off (like `?photos=0`).
- Before `setCooperation(..., { reveal: true })` it passes the holds: `scene.setYearHolds(Map<year, seconds>)`.
  **The first opening after the page loads waits for the list and the images at most 5 s** (Claude's call: otherwise
  the photos would first appear after the 30-minute hold, at the moment that counts they would be missing); photos not
  decoded by then are left out of that opening, and with the API down it starts after the 5 s without photos. Later
  openings use what is loaded by then (the list is reloaded before each opening, cheap, cached).
- core.ts: a year with photos gets `length = max(length, places part) + hold`, the places of that year land in the
  part before the hold, the hold comes after them, and the year counter stays on that year for the whole slot. Hold per
  photo = enter 1.2 s + show 3.5 s + leave 0.8 s + gap 0.5 s ≈ **6 s** (the user approved „about 4 s on screen").
  `LAUNCH_WINDOW` logic keeps working (later beams may leave during the hold).
- The scene reports the hold through a callback `onArchive(year, startAt)` (or Wall derives it from `onYear` plus the
  known schedule: the builder's call), and **ArchiveMoments.tsx** plays that year's photos one by one: the postcard
  rises into free space (scale + fade + the glint), shows, and fades out. **It does not fly out of Košice's star**
  (Claude's call): the longer opening turns the globe ~110°, so Košice is behind it for the later years, and the globe
  must never stop or turn for a photo (the 2026-11-16 lesson). An archive photo belongs to a year, not a place, so no
  line and no flare either. Placement reuses PhotoMoments' `placeCard` (obstacles: title, counters, year
  box, QR, nav; prefers the free side of the map/globe); one size scale for all archive cards so they do not jump.
- Look: the guests' postcard (photo-moments.css) with its own variant: kicker „Z archívu TUKE", big year, caption,
  credit in small type, black-and-white photos keep their colours. Phones: smaller card, same rules.
- Stage: while an archive photo is up, `stage.photo` is set, so guests' photos and place cards wait (both already stay
  away during the reveal).
- The year box and the milestone caption stay as today; at a milestone year both are visible.
- Guests' lights sent during an opening keep flying in as its finale, after the last year (the user, 2026-12-08:
  „nechať tak"), even though the opening is now ~2–2.5 min: no live beams during the holds.
- Fade-out, replay (`R`) and the view switch: a running archive photo leaves at once when the scene changes or fades.

### Timing example

Today ≈ 54 s. With photos in 1952, 1966, 1969, 1970, 1972 (2), 1977 (2), 1984, 1989, 1991, 2020, 2027 = 14 photos →
+84 s ≈ 2 min 20 s per opening. The admin card shows the added seconds so the user can keep it in check.

### Testing

- `tools/api-smoke.mjs`: archive list public/hidden, upload (EXIF/GPS stripped, too large 413, cut JPEG 400), PATCH,
  replace changes `v`, delete, the 3-per-year cap, archive_on false → empty, „Zmazať všetky fotky" leaves the archive,
  both venues, the Node 18 bundle.
- Local wall in the pane (1280×720 and 1920×1080, `?view=2d`, `?view=3d`, `?cycle=fast`): the timeline holds at the
  right years, one card at a time, no overlap with title/counters/QR, guests' photos and cards wait, the opening's
  length matches the admin's estimate, no long tasks; API down → the opening as today.
- Admin in the pane at phone and desktop size.

### Deploy

Tag `pred-archivom` first. Migration 0005 on both TUKE databases with the user's OK, then both zips.

**Live data must survive** (the user, on approving: production already holds real attendance confirmations since
2026-11-27). Migration 0005 is purely additive: `CREATE TABLE dbo.archive_photos` and `ALTER TABLE dbo.events ADD
archive_on … DEFAULT 1`; no DROP, no UPDATE/DELETE of existing rows, no change to attendees, photos, pins or
submissions, and no re-seed (`db:seed` is not part of this deploy). Before running it on TUKE: a read-only count of
attendees, events, photos, pins (aggregates only) per venue, then `db:migrate -- --env .env.tuke` (+ `--venue
vestibul`), then the same counts again and the event's status/photo_mode unchanged. The migration is rehearsed first on
a local copy with test attendees. Then the user
uploads the first photos in /admin (TUKE-owned ones first; others once their authors agree).

## Left to the builder

Exact card size and placement weights, animation curves, how the hold is signalled from core.ts to React, whether the
admin uploads several files at once, the per-venue cache time of the list, file names.
