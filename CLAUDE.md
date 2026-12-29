# Ples TUKE 2027 – „S TUKE rozsvieťme mapu sveta"

Live web app for the TUKE ball 2027, which celebrates **75 years of the Technical University of Košice (founded 8 July 1952)**.
A dark, "switched-off" rotating globe is shown on the LED wall at the ball: light flies from Košice to every place where TUKE
has documented cooperation, places light up as twinkling stars, and guests add the places they have been to via a QR code,
live, with a photo if they like (in a place they lit, or at the ball), which flies onto the wall as a postcard. Theme: midnight blue + silver, light / play of light (svetlohra). Visual polish and correct, sourced data both matter.
After the ball the wall moves permanently to the student lobby (vestibul): `/vestibul` is the same app on a database of its
own, running beside the ball (built 2026-10-27, see „Venues"; switched off for now). Before the ball the site shows only
/onboarding (guests confirm their attendance; the QR on the invitations and the table programmes) and a teaser
elsewhere; on the day of the ball the admin presses „Začať deň plesu" in /admin (every page opens, /onboarding leads
to /zapoj-sa, the screen in the hall, /stena without a login, shows the waiting picture) and later „Spustiť slávnostné
otvorenie": the ceremonial opening with music and narration, which turns into the ball by itself (see „The ball night
as a state machine" and „Ceremonial opening"). The wall alternates the 2D map and the 3D globe (see „Before the ball"
and „The wall").

- **Production = TUKE hosting** (Plesk for Windows on msweb.tuke.sk, live since 2026-10-20):
  web https://srdcom.tuke.sk, API https://api.srdcom.tuke.sk/app.js?/api (health with the deployed commit:
  https://api.srdcom.tuke.sk/app.js?/api/health; the API path in the query string since 2026-12-20), database
  Microsoft SQL Server 2022 on portal.msweb.tuke.sk (same machine).
- Git: `main` is the TUKE version (branch `mssql-tuke` merged 2026-10-20). Tags: `pred-mssql` = last Vercel/Postgres version,
  `pred-node18` = the Node 22 dependency set, `pred-casovou-osou` = the wall before the timeline opening,
  `pred-vestibulom` = the last single-database version (ff62be7), `pred-fotkami` = before the guests' photos (0ba788c),
  `pred-archivom` = before the archive photos (2b0220e), `pred-otvorenim` = before the ceremonial opening (2c9c3d9),
  `pred-automatom` = before the night state machine (9fee15f), `pred-dnom-plesu` = before the day of the ball and
  /stena (cdb84d4).
- Vercel (https://tuke-ples-27.vercel.app, Neon Postgres) is being retired: the user deletes the project himself. Until it is
  gone `vercel.json` keeps Git deployments off (`git.deploymentEnabled: false`); after that `vercel.json` can be deleted.
- Repo: https://github.com/MatusPohorenec/TUKE_PLES_27 (**public**: never commit secrets, personal data or the TUKE database
  and login names)
- Architecture document for reviewers (Slovak, private artifact): https://claude.ai/artifact/VvkL4spi4XUYJMMVuNB68A
- `README.md` (Slovak) = dev/deploy guide incl. the Plesk steps, `data/README.md` (Slovak) = data sources, pipeline, limits

## Working agreements

- Talk to the user in Slovak. UI texts are Slovak. Code, comments and commit messages are English.
- Flow: implement → `npm run typecheck` → verify locally (dev server + local SQL Server, browser pane, `tools/api-smoke.mjs`)
  → commit → push → `npm run build:tuke` → `npm run deploy:tuke`, with the user's OK `-- --go` (WinSCP, since 2026-12-22;
  without it the user uploads the zip(s) in Plesk) → check that
  https://api.srdcom.tuke.sk/app.js?/api/health (API) and https://srdcom.tuke.sk/build.txt (web) show the new commit →
  verify on production → short report. **A push deploys nothing**; only `deploy:tuke -- --go` or the zips in Plesk do.
- Push over HTTPS without prompts: `GCM_INTERACTIVE=never GIT_TERMINAL_PROMPT=0 git push`.
- Before big changes tag the current state (see the tags above).
- Never type passwords/secrets into anything (the production admin password included: the user tests /admin himself; the
  FTP accounts too: the user runs `deploy:tuke -- --accounts <file>`, Claude only uses the sites WinSCP then has).
  The user fills `App_Data\.env` on the server. Never print `MSSQL_PASSWORD`, `.env`, `.env.tuke` or `db_pass.txt`
  (repo root, excluded via .git/info/exclude); read them only from scripts.
- Never develop or experiment against the TUKE database; it is written only by `db:migrate` / `db:seed` with
  `--env .env.tuke`, and only with the user's OK. Test lights on production only with the user's OK (they show on the wall).
- Guest lights stay anonymous (device/IP only as HMAC hashes). The onboarding stores a name and an affiliation (personal
  data, the user's decision 2026-10-27) and since 2026-12-22 the guest's e-mail address: only in the ball's database, shown
  only in /admin (and its CSV), deleted after the ball, never linked to lights, never in the repo or in logs. Since
  2026-12-22 (the user's decision) the names also go to the organisers in the notification mails, and each guest gets a
  confirmation to that address. Nomination PDFs contain names/e-mails: store aggregates only.
  Guests' photos (faces) are personal data too: only in the venue's database, shown on the wall once approved (or at
  once in mode auto) and in /admin, metadata (EXIF/GPS) stripped, deleted after the ball („Zmazať všetky fotky").

## Layout

```
apps/web         Vite + React 19 + TypeScript; globe = globe.gl 2.46 + three r186 with own shaders
  src/pages        Wall.tsx (/ and /stena – the wall: the 2D/3D cycle, `?view=2d`/`?view=3d` keeps one), MapPage.tsx (/mapa),
                   Join.tsx (/zapoj-sa, + PhotoPanel), Onboarding.tsx (/onboarding), Teaser.tsx (closed pages, /stena's dark screen), Admin.tsx (/admin),
                   About.tsx (/o-projekte), Compare.tsx (/porovnanie – 3D and 2D side by side);
                   the routes are listed in src/main.tsx (ROUTES; build:tuke makes a folder per route, also under
                   /vestibul); every page also runs under /vestibul for the student lobby (lib/venue.ts)
  src/globe        core.ts (abstract WallScene: timeline, cooperation/guest state, country colours, counters, year, picking),
                   scene.ts (GlobeScene: globe.gl, rotation, title fit), map2d.ts (MapScene: Natural Earth map in an
                   orthographic three.js scene, d3-geo, camera that widens with the light), zoom.ts (the map's camera as
                   pure functions: fit, a point on screen, the ceremony's zoom; tested), arcs.ts (all cooperation arcs,
                   one mesh, time-driven shader; path function per view), stars.ts (StarLayer, GPU-timed births),
                   borders.ts (globe outlines, one LineSegments), useGlobeScene.ts (creates the 3D or 2D scene)
  src/components   PlaceSpotlight.tsx (cards on the wall; `Stage` shared with the photos), PhotoMoments.tsx (guests' photos
                   on the wall), PhotoPanel.tsx (photo upload on /zapoj-sa), AdminPhotos.tsx (photo moderation in /admin),
                   GuestEmail.tsx (a guest's address in /admin's list: the state of the mail, fill in, correct),
                   ArchiveMoments.tsx (archive photos in the opening) + postcard.ts (shared postcard layout: placeCard,
                   pictureSize, ringBox; tested), AdminArchive.tsx (archive photos in /admin),
                   CountUp.tsx (smooth counters), GlobeTooltip, QrCode (+ emblemQr.ts: the wall's QR in the shape of the
                   TUKE emblem, generated by qr/zdroj/wall_emblem.py), Starfield, FeedbackButton („Pripomienka"), PlaceSearch
  src/lib          api.ts (VITE_API_URL base + the venue prefix, credentials, fallback error messages), useGuests.ts
                   (summary + shared live feed), useArchive.ts (archive list + decoded images, holdsOf), usePoll.ts (pauses in hidden tabs), useGlobeData.ts, router.tsx (tiny
                   router, ignores a trailing slash; Link keeps paths inside the open venue; useVenue), venue.ts
                   (currentVenue, pageOf, venueHref), gate.ts (useGate, pageAllowed, refreshGate), format.ts (Slovak
                   plural, number format), device.ts, photo.ts (resize + re-encode a guest's photo in the browser),
                   show.ts (pure logic of the ceremony: showPhase, wallView, manifest, photo slots; tested), showAudio.ts
                   (Web Audio: music, sentences, ducking, fade), useShow.ts (the wall's phase from the event), redirect.ts
                   (redirectOf: / → /onboarding before the ball, /onboarding → /zapoj-sa from its start; tested), calendar.ts
                   (which way into a calendar fits the device: public/ples-tuke-2027.ics or Google's link; tested), feed.ts
                   (eventFromSummary, switchedOff: a 404 of the feed is a switched-off event, no backoff; tested),
                   writes.ts (writeGuard: the admin's 10 s reload never undoes a step on screen; tested), kiosk.ts
                   (useKiosk: wake lock + hidden cursor; wantsSound: /stena unless ?zvuk=0, or ?zvuk=1), awake.ts
                   (keepAwake: the wake lock asked again whenever the page is visible; tested), sent.ts (the guest
                   form's sent cards: on the day of the ball and during the opening „po slávnostnom otvorení"; tested)
apps/api         Hono 4 REST API under /api (routes: gate, globe, events, photos, gazetteer, admin, feedback), the same routes again
                 under /api/vestibul on the lobby's database; server.ts = the one entry (local port 8787, or the iisnode
                 named pipe in PORT; loads App_Data/.env under iisnode; routes /app.js?/<path>); app.ts (CORS by
                 WEB_ORIGIN, routes per venue, health); snapshot.ts = bundled dataset fallback when the DB is down;
                 lib/http.ts (CACHE headers, shared() = per-process cache of live and summary, 2 s), lib/security.ts
                 (HMACs, client IP = last X-Forwarded-For entry, admin cookie Path=/ SameSite=Strict), lib/venue.ts
                 (venueOf(c) from the path), lib/jpeg.ts (cleanJpeg: check a JPEG, drop its metadata), lib/photos.ts
                 (photo metadata for the wall, the live feed and the admin), lib/emailer.ts (client of TUKE's e-mail
                 service + collector: many events, few mails) + lib/notify.ts (which answers are mailed to the
                 organisers, the texts) + lib/guestmail.ts (the guest's own confirmation: its text and its queue, the
                 table itself); tested, app.test.ts sends requests through the whole API with an emailer of its own
packages/db      MS SQL Server via Kysely 0.27 + tedious 19: migrations/*.sql (T-SQL, GO batches, applied by
                 src/migrations.ts, recorded in dbo.schema_migrations), schema.ts (Kysely types = SQL names), client.ts
                 (per venue: MSSQL_* / MSSQL_VESTIBUL_* env, one pool each, withSchema('dbo'); createConnection, which
                 survives a lost connection, tested; loadEnv with --env, venueArg for --venue, applyEnvFile),
                 cli/migrate.ts, cli/seed.ts
packages/shared  constants.ts (ORIGIN, TUKE_FOUNDED, MILESTONES, VENUES, CATEGORY_GROUPS, CATEGORIES, LIMITS …), night.ts (the
                 ball night as a state machine: NIGHT, NIGHT_AUTO, nightState (by the clock), nightStep, nightMatches,
                 CEREMONY_SECONDS; re-exported by constants.ts; tested), calendar.ts (the ball as a calendar entry, for
                 the page and the guests' mail; `@ples/shared/calendar`), api.ts
                 (zod schemas, response types); `@ples/shared/constants` has no zod, for the browser bundle
data/            tuke_cooperation.json (+ .csv) = the versioned dataset (source of truth for hard facts), raw/, evidence/
                 otvaranie-texty.json (texts of the ceremony's sentences) + otvaranie-audio.lock.json (what was recorded)
scripts/         Python pipeline that builds the dataset (order in data/README.md)
tools/           dev.mjs (web + api), build-tuke.mjs (deploy/ + zips), deploy-tuke.mjs (deploy/ → TUKE over FTP with
                 WinSCP; pure parts tested), iis/iisnode.yml + iis/env.example (template of
                 App_Data/.env), mssql-dev-setup.mjs (local SQL Server login/database + .env), api-smoke.mjs,
                 otvaranie-audio.mjs (ElevenLabs: narration + music of the ceremonial opening), platno/ (the hall
                 screen's USB launcher: Spustit-platno.cmd + platno-pomocnik.ps1, section „The ball night"),
                 mail/hlavicka.html (source of the picture over the organisers' mails) + mail/potvrdenie.html (the
                 visual in the guests' mail)
qr/              invitation QR codes for https://srdcom.tuke.sk/onboarding/ (SVG + PNG: plain, TUKE emblem in the
                 centre, shaped as the emblem), A6 mockups navrhy/1–13, foil plates navrhy/tlac/*.svg (black = foil);
                 qr/zdroj = generators, own QR encoder, readers, stress test (Slovak CITAJ-MA.md: fix its paths first);
                 qr/final = the chosen plates qr-erb + qr-erb-negativ for the printer (PDF 1:1 100 % K, SVG, PNG, the
                 blue colour mockups, ZIP), made by qr/zdroj/final_print.py; qr/zdroj/wall_emblem.py = the same emblem
                 code for the wall's QR (writes apps/web/src/components/emblemQr.ts)
```

## Commands

```bash
npm install
npm run dev          # web http://localhost:5173 (proxies /api), api http://localhost:8787/api/health
npm run typecheck
npm test             # node:test unit tests (via tsx): src/**/*.test.ts of apps/api, apps/web, packages/db, packages/shared;
                     # tools/**/*.test.mjs
npm run db:migrate   # local SQL Server; add -- --env .env.tuke for the TUKE database (only with the user's OK)
npm run db:seed      # imports data/tuke_cooperation.json when it changed (--force re-imports, --if-needed, --env <file>)
                     # both take --venue vestibul: the lobby's database (MSSQL_VESTIBUL_*) instead of the ball's
npm run db:dev-setup # once per machine: .data/mssql-dev-setup.sql (SSMS, or sqlcmd in the Docker container) + MSSQL_* in .env
npm run build:tuke   # deploy/web, deploy/api, deploy/srdcom-web.zip, deploy/srdcom-api.zip (-- --api-url <url>)
npm run deploy:tuke  # only looks at the server; -- --go uploads, -- --back the previous API, -- --accounts <file> (the user)
node tools/api-smoke.mjs [api] [origin] [--venue vestibul]   # every API route against a LOCAL API (+ the lights stay in
                                          # their venue); with an origin also CORS everywhere; the ball's part
                                          # needs CEREMONY_SECONDS=3 in the env of the API and of the smoke; it
                                          # also plays the emailer (settings in its header) and refuses an API that
                                          # would mail anybody else
docker start ples-mssql                   # Docker PC only: the local SQL Server (Docker Desktop must be running)
```

## Local environment (two Windows PCs)

The user works on two Windows PCs and syncs them through GitHub (pull before work, push after; on 2026-10-27 the native PC
was 8 commits behind and on the stale branch `mssql-tuke`: switch to `main` and fast-forward first). Repo path: native PC
`D:\Projects\TUKE_PLES_27`, Docker PC `C:\Users\Matus\Desktop\Ples 2027`. Git-ignored files (`.env`, `.env.tuke`, `db_pass.txt`, `deploy/`, `.data/`,
`.claude/launch.json`) exist per PC. Check which PC this is before relying on the details below: `docker ps --filter
name=ples-mssql` (Docker PC) or `Get-Service MSSQLSERVER` (native PC); `git reflog` shows whether the latest commits came by pull.

- **Native PC** (the MS SQL port was made here; README variant A): Node 24.14.1 via nvm-windows (global), Node 18.20.6 (the
  server's version) in nvm for testing the API bundle: `/c/Users/matus/AppData/Local/nvm/v18.20.6/node.exe`. SQL Server 2025
  Developer (Microsoft retired the 2022 web installer; the winget package fails), default instance MSSQLSERVER (MSSQL17) on
  localhost:1433, TCP/IP on, Mixed Mode; Windows auth over shared memory works for the account `matus` (sysadmin), e.g.
  `"C:\Program Files\Microsoft SQL Server\Client SDK\ODBC\180\Tools\Binn\SQLCMD.EXE" -S localhost -E -C -b -i file.sql`.
- **Docker PC** (set up 2026-10-20; README variant B): Node 24.14.0 in `C:\Program Files\nodejs` (no nvm; Node 18 only as a Docker image).
  Docker Desktop (WSL 2) runs the container `ples-mssql`: image mcr.microsoft.com/mssql/server:2022-latest (Developer
  16.0.4305), published on 127.0.0.1:1433 only, volume `ples-mssql-data`, `--restart unless-stopped` (starts with Docker
  Desktop), server collation SQL_Latin1_General_CP1_CI_AI, MSSQL_MEMORY_LIMIT_MB=2048. The sa password exists only in the
  container env, so run sa scripts inside the container: `docker exec -i ples-mssql bash -c 'SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
  /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b' < file.sql`. In Git Bash prefix `MSYS_NO_PATHCONV=1`, otherwise
  it rewrites `/opt/…` to `C:/Program Files/Git/opt/…`. The TUKE VPN (Check Point Endpoint) is not always connected there.
- Both PCs: database and login `ples_dev` mirror the TUKE login (own default schema, db_ddladmin + db_datareader +
  db_datawriter, not db_owner; collation SQL_Latin1_General_CP1_CI_AI, compatibility level 160 = 2022, RCSI off), created by
  `npm run db:dev-setup` and its .sql file. Self-signed certificate → `MSSQL_TRUST_SERVER_CERTIFICATE=true` (also at TUKE).
  The lobby's database `ples_vestibul_dev` (same login and settings, `MSSQL_VESTIBUL_DATABASE` in .env): on the native PC
  since 2026-10-27 (created with sqlcmd, migrated, seeded); the Docker PC does not have it yet: rerun `npm run db:dev-setup`
  and its .sql in the container (both databases; ples_dev gets a new password, written into .env), then
  `npm run db:migrate -- --venue vestibul` and `npm run db:seed -- --venue vestibul`.
  Git Bash and PowerShell; Python 3 with requests, beautifulsoup4, lxml. Temp scripts go to the session scratchpad.
- After a pull that changes package-lock.json run `npm ci`: the Docker PC still had node_modules of the Postgres era
  (no kysely/tedious, @hono/node-server 2.x) until 2026-10-20.
- Env files (all git-ignored, per PC): `.env` = local (MSSQL_* of ples_dev, MSSQL_VESTIBUL_DATABASE=ples_vestibul_dev,
  ADMIN_PASSWORD, WEB_ORIGIN=http://localhost:4173); `.env.tuke` = the TUKE database (MSSQL_* only; MSSQL_VESTIBUL_* once
  the lobby's TUKE database exists), used only with `--env .env.tuke`; `db_pass.txt` = the TUKE DB password,
  listed in `.git/info/exclude` on each PC (that file is per PC too: check it, else `git add -A` would stage the password).
- Browser pane launch configs (`.claude/launch.json`, git-ignored): `app` = `npm run dev` (5173) on both PCs; on the native
  PC also `web-cross-origin` = `npm run preview -w @ples/web -- --port 4173 --strictPort` for the two-host setup like TUKE
  (build the web first with `VITE_API_URL=http://localhost:8787/api npm run build -w @ples/web`; the API allows 4173
  through WEB_ORIGIN in .env). On the Docker PC also `api` (`npm run dev -w @ples/api`) + `web-lan` (`npm run dev -w
  @ples/web -- --host 0.0.0.0 --strictPort`) for phones and a TV on the home network: http://192.168.1.123:5173 (the
  PC's Ethernet address; Node is allowed through the firewall on Private networks). Over plain http a page is no secure
  context: no wake lock, and `crypto.randomUUID` is missing (`newDeviceId` in lib/device.ts falls back to
  getRandomValues since 5d77292; before, a phone over the LAN could send nothing). Open the hall screen there by the
  LAN address, never localhost: the wall's QR is built from the page's own address.
- Local test lights: POST `/api/events/ples-2027/pins` with header `x-device-id: <16–64 hex chars>` and body
  `{"places":[{"countryCode":"NP"}],"visitKind":"erasmus_study"}`; undo with DELETE
  `/api/events/ples-2027/submissions/<submissionId>` and the same header. The lobby: `/api/vestibul/events/vestibul/…`.
  Lights need the status live (or the admin cookie while open); the wall is visible to visitors only while live/closed:
  for a local wall test begin the day (PATCH /api/admin/events/ples-2027 after login with `{"action":"day",
  "from":"before"}`: the wall waits; `{"action":"start","from":"day"}` plays the opening) and put it back with
  `{"action":"rewind","from":"ball"}` (or `"from":"ceremony"`) and `{"action":"reset","from":"day"}` (the lobby still
  takes `{"status":…}`). The API's `CEREMONY_SECONDS` env shortens the opening's state (the wall's ceremony is not).

## Production: TUKE hosting (Plesk for Windows)

**Deploy** (README „Nasadenie na TUKE" has the user's steps): `npm run build:tuke`, then `npm run deploy:tuke` (looks
only) and with the user's OK `-- --go`. Fallback: the user uploads in Plesk File Manager and extracts with overwrite
`deploy/srdcom-web.zip` → `httpdocs` of srdcom.tuke.sk, `deploy/srdcom-api.zip` → root of api.srdcom.tuke.sk (folder
`/api.srdcom.tuke.sk`). iisnode restarts the API by itself when app.js, api.mjs,
iisnode.yml or App_Data\.env change (otherwise Plesk → Node.js → Restart App). Check the commit on /app.js?/api/health and
/build.txt. Data changes: `npm run db:seed -- --env .env.tuke` (with OK; once the lobby's database exists also with
`--venue vestibul`, each venue has its own copy), then also redeploy the API (it carries the snapshot).
**deploy:tuke** (tools/deploy-tuke.mjs, 2026-12-22): WinSCP 6.7.2 scripting with the sites `ples-web` and `ples-api` in
`.data/winscp-tuke.ini` (git-ignored, per PC; passwords only obfuscated), made from the user's file by `--accounts`, which
tries both logins first. The two FTP accounts were made in Plesk (names not in the repo). The server is IIS FTP with
explicit TLS 1.2 and Plesk's own certificate, expired 2024-02-11, hence pinned by its SHA-256 in the script. It refuses a
build that is dirty or not of HEAD (commit first, then build), or holds web.config / .env. API: all files go up beside
the running version (`api.mjs.new`, its size checked), then two renames (IIS refuses a rename onto an existing file),
the previous one stays as `api.mjs.old`; no answer with the new commit within 60 s → the old one is put back. Web: the
files that differ byte for byte from what the site serves, assets → pages → build.txt, then compared again. Nothing is
downloaded over FTP, nothing deleted but its own .old/.new. Tested against a local stand-in for IIS FTP (TLS, DOS
listing, refused renames and uploads, an API that does not start, wrong password/certificate/account, no network).
First real use 2026-12-22 (0bc6866): 7 s in all; /health asked 3× a second meanwhile: 31 answers, all 200, the first one
of the new process after 1.2 s. Both accounts land in the folder of their site and may write (App_Data too).
**Migration 0006 first** (since the ceremonial opening): `db:migrate` must have applied 0006_show.sql on a database
before `db:seed` runs on it (the seed's MERGE names `show_state`, so it fails without the column) and before the new
web/API are used against it (the admin card's PATCH of `show` needs it). Both TUKE databases have it since 2026-12-09.
**Migration 0007** (the guests' addresses, two empty columns) before the API that mails the guests. Any time, also while
guests register: 04f167c runs on the migrated database (tested), and the new API without it takes registrations as
before, without the address, and starts to keep addresses by itself once the columns are there (`keepsEmails`).
Rehearsed 2026-12-29 on a local copy (40 registrations made by 04f167c on 0001–0006, then ten a second while 0007 ran and
the new API took over): 131 of 131 accepted, the slowest in 66 ms, the 40 the same in every column, mails only to those
who gave an address. On the ball's TUKE database since 2026-12-29 (all 35 registrations the same in every old column, the
live API answering meanwhile); the lobby's does not have it yet.
Backups: before the 2026-11-04 upload the user downloaded the running sites from Plesk into `deploy/backups`
(git-ignored, native PC): `backup-411_http.zip` (httpdocs incl. Plesk's web.config) and `backup-411-api.zip` (the API
site incl. App_Data with the production **`.env`** and iisnode logs), both acc353b. A rollback = upload a backup zip the
same way; the `.env` in it can restore lost keys (read it only from scripts, never print it). Those two zips are gone
(found 2026-12-08): build:tuke removed the whole deploy/ folder until the logging commit after 46f367f; since then it
removes only deploy/web, deploy/api and the two zips, so a new download into deploy/backups survives a build.

**What is on the server**
- srdcom.tuke.sk (`httpdocs`): static `deploy/web`; every page route has a folder with a copy of index.html (`/mapa` →
  301 → `/mapa/` → index.html; the query string survives, e.g. `/zapoj-sa?k=CODE`). Plesk's own web.config stays.
  Since 2026-12-20 every answer of the web carries `Cache-Control: no-cache` (Plesk → srdcom.tuke.sk → IIS Settings →
  Additional headers, set with the user's OK; Plesk keeps it in the server's IIS configuration, web.config unchanged,
  a deploy does not touch it): browsers revalidate each file (304 when unchanged), so an upload applies at the next
  load. Before, IIS sent no Cache-Control and browsers reused index.html and its bundle without asking for ~10 % of
  their age: after the API fix of e31fb4c pages cached during the outage kept the old bundle (and its dead API URL)
  until a reload. Revert: the same field back to Default. A copy of the unchanged web.config is in deploy/backups.
- api.srdcom.tuke.sk: `app.js` (CommonJS startup file for iisnode, imports `api.mjs`), `api.mjs` (the whole API, no
  node_modules), `tuke_cooperation.json` (snapshot), `iisnode.yml`, `package.json`, `build.txt`, and `App_Data\` with
  `api.mjs.map`, `.env.example`, the server-only **`.env`** (MSSQL_SERVER/DATABASE/USER/PASSWORD, MSSQL_ENCRYPT=true,
  MSSQL_TRUST_SERVER_CERTIFICATE=true, NODE_ENV=production, WEB_ORIGIN=https://srdcom.tuke.sk, ADMIN_PASSWORD, optional
  SESSION_SECRET – else generated into `app_settings`; MSSQL_VESTIBUL_DATABASE (+ _USER/_PASSWORD) once the lobby's
  database exists; EMAILER_URL, EMAILER_ACCOUNT, NOTIFY_ERRORS_TO, NOTIFY_ATTENDEES_TO for the notification mails,
  set since 2026-12-22, optional NOTIFY_GUESTS_REPLY_TO) and the iisnode logs (`App_Data\iisnode`). IIS never serves App_Data.
- Plesk Node.js settings of api.srdcom.tuke.sk: Application Root = Document Root = /api.srdcom.tuke.sk, startup file app.js,
  mode production. Never click NPM install or Auto-configure. Plesk Obsidian 18.0.83 (December 2026): the Node.js
  Toolkit page now shows Application Type „Server-side (Vanilla Node.js)", Run script and Auto-configure. The site's
  web.config holds only httpErrors (Plesk's error pages), tracing and the ASP.NET temp folder: the iisnode handler
  (`plesk-handler-iisnode`) and Plesk's URL Rewrite rules live in the server's own IIS configuration.
- Logs and certificates (checked 2026-12-08 in Plesk, read only; the user's Plesk login also shows 50+ other production
  apps: open only srdcom.tuke.sk = Plesk domain id 165 and api.srdcom.tuke.sk = id 166). iisnode logs: over FTP with
  WinSCP and the site ples-api (`get -latest "App_Data/iisnode/*stderr*"`, since 2026-12-22), or File Manager of
  id 166, `currentDir=/api.srdcom.tuke.sk/App_Data/iisnode`; a file's text comes from
  `/smb/file-manager/code-editor/domainId/166/?currentDir=…&file=…` (JSON, return only its `content`: the Chrome
  extension blocks output with query strings; close the editor with Cancel), or as raw text from
  `/smb/file-manager/download/domainId/165?currentDir=…&file=…` (fetch it in the Plesk tab, return only what is needed).
  IIS's detailed errors (module, notification, handler, physical path) come back for requests through Plesk's site
  preview `http://147.232.16.54/plesk-site-preview/api.srdcom.tuke.sk/<path>` (the dashboard's Preview button: a local
  request, plain HTTP without the SSL redirect): the way to see why IIS answers 404 (2026-12-20).
  Each start of Node (after the idle site's
  process was stopped; 11 starts on 2026-12-07/08) writes a stdout/stderr pair; with iisnode's defaults (20 files,
  1 MB in all) the logs reached back about a day. A normal start: stdout `[api] listening on \\.\pipe\… (iisnode
  0.2.21, node v18.20.6)`, stderr `DEP0005 Buffer() is deprecated` (not from api.mjs, which never calls Buffer()). No
  IIS access logs are kept for either site (Log Browser empty, `logs\iis\W3SVC154` and `155` hold only
  web_stat_executor.conf, `logs\FailedRequests` empty) and the ModSecurity audit.log of both sites is 0 B, so until
  the logging commit after 46f367f a refused request (400, 409, 429) left no trace anywhere. Since then app.ts writes
  one stderr line per rejected write (POST/PATCH/DELETE answered 4xx or 5xx) and per 5xx of any request:
  `[api] <ISO time> <status> <method> <path, ids as :id> <code>[(<field>:<zod issue>)] <ms>ms`, e.g.
  `400 POST /api/events/ples-2027/attendees invalid_input(companion:too_small) 8ms` (no address, device, name, body or
  query; the field comes from ApiFailure.detail, set by readJson); an unexpected error's stack at most once a minute
  per message; iisnode.yml keeps 1000 files and 10 MB in all (about six weeks at 22 files a day).
  Certificates: Let's Encrypt for both sites (SSL It!), renewed automatically on 2026-12-19 (web 07:46, API 12:47
  UTC), valid to 2027-03-19 (`openssl s_client … | openssl x509 -noout -dates`); the API's certificate now also names
  www.api.srdcom.tuke.sk. www.srdcom.tuke.sk resolves but has no certificate (not used anywhere).

**Server constraints and how the app works around them** (all verified 2026-10-20)
- **web.config of both sites is generated by Plesk and a deploy never changes it** (TUKE rule). Hence route folders on the
  web, settings in App_Data\.env (read by server.ts with `applyEnvFile`), iisnode settings in `iisnode.yml` (iisnode reads it
  next to app.js; enableXFF, devErrorsEnabled/debuggingEnabled off, logs in App_Data\iisnode, watchedFiles; it is honoured).
- **Node.js 18.20.6** server-wide (Plesk for Windows has one version per server; EOL). The API stays Node-18-compatible:
  kysely 0.27.6, tedious 19, @hono/node-server 1.19 (by their engines), esbuild target node18, no Node 20+ APIs (no
  process.loadEnvFile). Test bundle changes with the Node 18 binary. If TUKE upgrades to 22/24, the tag `pred-node18` has
  the newer set.
- **No rewrite to app.js, and no path info since Plesk 18.0.81 Update 5**: Plesk maps only the iisnode handler for
  app.js, so `/api/*` is a static 404. Until December 2026 IIS handed `/app.js/<path>` to iisnode (path info) and the
  web called `https://api.srdcom.tuke.sk/app.js/api`. Plesk Obsidian 18.0.81 Update 5 (change log: „IIS no longer
  directly serves files from the document root of a website with a Node.js application") brought a URL Rewrite rule
  that answers 404 at BeginRequest to every URL that maps to a file of the site except `/app.js` exactly: `/app.js/api/…`,
  `/build.txt`, `/tuke_cooperation.json` all 404, while `/`, `/app.js` and `/app.js?<anything>` reach Node. It took
  effect when Plesk regenerated the site's IIS configuration (server on 18.0.83; between 2026-12-17 09:06 and
  2026-12-20 09:52 UTC) and took the whole API down (History 2026-12-20). Since e31fb4c the web calls
  `https://api.srdcom.tuke.sk/app.js?/api` (build:tuke default) and server.ts routes the path in the query string
  (`/app.js?/api/gate` → `/api/gate`; `/app.js/<path>` is still accepted, e.g. locally); plain `/api/…` would work too
  if a rewrite were ever added. Every API URL of the web is base + path (+ its own `?query`), which keeps working with
  the `?` in the base; `new URL(base)` + searchParams would not (api.ts never does that).
- **Plesk custom error pages replace the body of every API error** (iisnode does not set fTrySkipCustomErrors); status and
  headers (CORS, nosniff) survive, so apps/web/src/lib/api.ts shows Slovak fallback messages by status and route.
  `existingResponse="PassThrough"` on the API site would keep the JSON bodies (admin change, optional).
- iisnode facts (from its source): require() of the startup file (hence CommonJS app.js + import()), PORT is a named pipe,
  `<appSettings>` would become env vars (ANSI only; unused), enableXFF appends the client IP to X-Forwarded-For (the last
  entry is trusted), Node gets the original URL (X-Original-URL), iisnode.yml keys = `<iisnode>` attributes (`key: value`).
- Cross-origin: the web sends `credentials: 'include'`; GETs carry no custom header (no preflight); writes send x-device-id
  (preflight → 204 from the API's CORS middleware, max-age 86400). The admin cookie is host-only on api.srdcom.tuke.sk,
  SameSite=Strict (same site tuke.sk), Path=/.
- No CDN: `shared()` computes /live and /summary once per 2 s per process; /globe is memoised for 60 s, and the web
  revalidates it at every load (`cache: 'no-cache'`, ETag → 304; its header's stale-while-revalidate=604800 let a
  browser that had loaded it within 7 days show the old dataset for one more load, found 2026-11-04). The two feeds
  carry no `stale-while-revalidate` and the web fetches them with `cache: 'no-store'`: with the old Vercel header
  (summary `stale-while-revalidate=30`) Chrome answered the wall's resync from its own cache, up to 30 s old.
- Rate limits per 10 min: lights 5 per browser and 2 000 per address (was 300 until 2026-10-27: the venue Wi-Fi puts
  ~450 guests behind one address), attendances 8 / 300. The per-address count is skipped when the address is unknown.
- TUKE database (names only in `.env.tuke`): the login has roles db_ddladmin + db_datareader + db_datawriter (not db_owner)
  and a default schema of its own → all tables live in `dbo` and every name is qualified. SQL Server 2022 Enterprise
  16.0.1160.1, collation SQL_Latin1_General_CP1_CI_AI, RCSI off, self-signed certificate. Migrated and seeded 2026-10-20;
  re-seeded the same evening with dataset 2026-10-20+aeb9797b (from the Docker PC over the TUKE VPN, 51 s; the seed adds
  the new import beside the old one and switches `is_current` in one UPDATE, so the API never sees half a dataset).
- Reachable from the TUKE network: 80, 443, FTP 21, Web Deploy 8172, Plesk 8443 (FTPS 990 not); SQL Server 1433 answered
  the native PC on 2026-10-20 (migrate + seed of the TUKE DB). From outside the TUKE network only 443 answers (checked
  2026-10-20 from the Docker PC: 1433, 8443, 21 and 8172 time out), so Plesk and every `--env .env.tuke` run need the TUKE
  network or the TUKE VPN (Check Point Endpoint). Deploy path: deploy:tuke over FTP from a dev PC, or the zips in Plesk;
  GitHub Actions + FTPS would need port 21 open from outside. Plesk Git (build on the server) was rejected.
- DNS: TUKE's resolver rs1.tuke.sk cached NXDOMAIN for srdcom.tuke.sk on 2026-10-20 (cleared the same day). Before the ball
  open the site from the TUKE network.
- The student lobby's TUKE database (since 2026-10-27; names only in `.env.tuke` as MSSQL_VESTIBUL_DATABASE/USER/PASSWORD –
  the user first wrote them as *_LOBBY, renamed): same server, its own login (db_ddladmin + db_datareader + db_datawriter,
  own default schema, HAS_DBACCESS to the ball's database = 0), same collation/level 160/RCSI off. Migrated + seeded
  2026-10-27 from the native PC (54.5 s): dataset 2026-10-20+aeb9797b, event `vestibul` open, no code, no lights.
  App_Data\.env has the MSSQL_VESTIBUL_* lines and SESSION_SECRET since 2026-10-27, so /vestibul is live (without them it
  would show the cooperation from the snapshot and collect nothing, health `databases.vestibul = not_configured`).
  Steps in README „Vestibul: druhá databáza".
- Editing App_Data\.env is risky: on 2026-10-27 the edit lost WEB_ORIGIN and ADMIN_PASSWORD. Without WEB_ORIGIN the API
  registers no CORS middleware: no Access-Control-Allow-Origin on any response, preflights 404 (carrying `nosniff`, so
  from Node), and the web shows no data in either venue. Without ADMIN_PASSWORD /admin/me returns 503 in both venues
  („Administrácia nie je zapnutá"). After any edit check health, a GET with `Origin: https://srdcom.tuke.sk` (header
  present), an OPTIONS preflight (204) and /app.js?/api/admin/me (401).

## Venues: the ball and the student lobby (built 2026-10-27)

The user wants the ball's data completely separate from the lobby's, both reachable at once: `/` = the ball, `/vestibul` =
the lobby. `VENUES` in packages/shared/constants.ts: `ples` (prefix '', event `ples-2027`) and `vestibul` (prefix
`/vestibul`, event `vestibul`, name „Vestibul TUKE", brand „TUKE · Vestibul").
- Database per venue: the ball MSSQL_*, the lobby MSSQL_VESTIBUL_*; only MSSQL_VESTIBUL_DATABASE is required, server/port/
  TLS/login fall back to the ball's (MSSQL_VESTIBUL_USER needs its own _PASSWORD). dbConfig refuses a lobby database equal
  to the ball's (same server + name → error, health `down`). One pool per venue (`getDb(venue)`).
- API: app.ts mounts every route twice, `/api/…` and `/api/vestibul/…`; handlers take the venue from the path
  (`venueOf(c)`), so a venue never reads or writes the other's database. Caches are keyed per venue (/live and /summary
  `${venue}/${slug}`, /globe memo, gazetteer countries). Health reports `venue`, `database` (that venue) and `databases`
  (all). The session secret comes from SESSION_SECRET, else app_settings of the first configured venue (the ball), so one
  admin login (cookie Path=/) opens both consoles; with SESSION_SECRET the lobby does not depend on the ball's database.
- Web: the router strips the venue prefix (`pageOf`), so every page also exists under /vestibul; `Link` keeps hrefs inside
  the open venue (`venueHref`); api.ts prefixes calls with the venue; the page is keyed by venue; document.title and the
  brand follow the venue; the wall's QR leads to `${prefix}/zapoj-sa`; localStorage globe cache and the sessionStorage
  access code are per venue; /admin and /vestibul/admin have a switch (plain links, full page load). Texts that say „ples"
  have lobby variants (403 hint, „Skús to neskôr", status labels, About sentence).
- build:tuke adds the folders `vestibul/` and `vestibul/<route>/` (prefixes parsed from constants.ts).
- Verified 2026-10-27 on the native PC: api-smoke passes for both venues on the dev API and on the Node 18 bundle (also
  `/app.js/api/vestibul/…`), incl. „the lights stay in this venue"; a light sent from /vestibul/zapoj-sa showed on /vestibul
  only; without the lobby database the bundle serves the ball normally and /vestibul from the snapshot (events, search,
  admin 503).

## Before the ball: gate and onboarding (built 2026-10-27, tag `pred-onboardingom` = before)

The user: before the ball everybody who types srdcom.tuke.sk gets only the onboarding (the invitations carry a QR code to
it); every other page is blocked with a playful, poetic hint of the ball; on the day of the ball the user opens it from
the phone (since 2026-12-09 evening „Začať deň plesu", section „The ball night as a state machine").
- The switch is the event status (`EVENT_STATUSES`), `gateOf()` in constants.ts maps it for visitors: draft → `off`
  (teaser only), open → `onboarding` (only /onboarding), live/closed → `open` (every page). GET `/api/gate` (per venue,
  no-store) returns `{ state, admin, status, changed }` (admin = valid session cookie; changed = events.updated_at, which
  every admin PATCH bumps; the event read is shared 2 s per venue and dropped by the PATCH, `forgetGate`). Every open
  page asks again every 10 s while it is in front and at once when it comes back (`useGate` in main.tsx with usePoll;
  the last answer kept in localStorage for an API hiccup at the ball), `pageAllowed()` decides, main.tsx shows the page,
  the Teaser, or replaces `/` with `/onboarding`; /admin is always open; `refreshGate()` after login/logout. So a switch
  in /admin reaches open pages by itself (the user, 2026-11-03: a phone with the onboarding open needed a manual reload):
  teaser ↔ page, the wall → /onboarding, and Join/Onboarding load the event again when `changed` changes (`GateContext`
  + `useEventVersion()`: closed, photos on/off, access code, the live link); typed fields stay. Verified locally
  2026-11-03 in the pane (phone size, temp servers): every case followed within 1–3 s, the 10 s poll is the upper bound. A logged-in admin sees what
  the guests see (until 2026-10-27 the admin saw every page, and the user, still logged in after switching „Pred
  plesom", took the map for a bug); every page only in the admin's **preview** (`usePreview` in gate.ts): „Náhľad
  stránky" in /admin opens `/?kiosk=0&nahlad=1` in a new tab, the flag lives in sessionStorage per venue (this tab only;
  „Ukončiť náhľad" or `?nahlad=0` ends it), and outside kiosk mode a golden pill (`PreviewBadge`) says „Náhľad pre
  admina. Hostia teraz vidia …". The screen in the hall needs no login (/stena, section „The ball night as a state
  machine"). The gate is a client-side curtain: the API's read endpoints stay public; lights are refused server-side unless
  live (or open + admin), attendance unless open (until 2026-12-09: open or live).
- Admin labels: the ball's night states (Admin.tsx `NIGHT_LABEL`): off „Vypnuté", before „Pred plesom", day „Deň plesu",
  ceremony „Slávnostné otvorenie", ball „Ples prebieha", after „Po plese"; the lobby's four status buttons (`LOBBY`): draft „Vypnutý",
  open „Pripravený", live „Zapnutý", closed „Len na pozeranie". The seed creates a new ball as open
  and a new lobby as draft. The lobby has no onboarding (`VENUES[…].onboarding`), so it shows the teaser unless live.
- Onboarding (/onboarding, Onboarding.tsx): name + e-mail (since 2026-12-22, section „Notification mails"; required in the
  form, optional in the API: a page opened before it still gets through) + affiliation (free text with a datalist: roles,
  faculties „FEI TUKE", partner, guest) + optional companion (the user, 2026-10-27: „nech vedia pridať aj doprovod"; pill „Prídem s
  doprovodom" reveals „Meno a priezvisko doprovodu", one companion per confirmation), button „Záväzne potvrdiť účasť",
  privacy line, thank-you card („… aj s doprovodom (…) je potvrdená. Uvidíme sa pod hviezdami."), „Potvrdiť účasť ďalšej
  osoby"; names confirmed from the browser are remembered (localStorage) until the organisers delete them: the page
  asks (GET `/api/events/:slug/attendees/mine` → `{ deleted }`) and then shows the empty form again (the user, 2026-12-29).
  Only a deletion on record counts (the admin's delete writes the device's HMAC into its audit row), never a device the
  database does not know: a lost SESSION_SECRET changes every HMAC, and no guest may lose a valid confirmation by it.
  From the start of the ball (gate open: live
  or closed) the web sends /onboarding to /zapoj-sa (next section); until 2026-12-09 it showed the form and a link.
  Ball info after confirming (the organisers via the user, 2026-12-01: confirm first, then the basics; spec and plan in
  docs/superpowers): `BALL_INFO` in constants.ts = Kedy „sobota 23. januára 2027", Príchod „od 18:15" (since 2026-12-29, before „medzi 18:30 a 18:45"), Kde
  „DoubleTree by Hilton Košice, Hlavná 1" (the user: „Hilton Košice"; address from hilton.com) + „Ukázať na mape →"
  (Google Maps), Dress code „black tie (smoking, dlhé večerné šaty)" (the hint is Claude's, accepted). Shown in the
  thank-you card; a browser with remembered names opens on „Účasť je potvrdená" (its names + the info), the form behind
  „Potvrdiť účasť ďalšej osoby"; hidden when closed, kept when the event cannot be loaded (fixed texts). Not secret
  (public repo and bundle), web only; a change of the texts = a new web zip. No start time given (only the arrival).
  Into the calendar (the user, 2026-12-22: for iOS, Android and every phone): under the dress code the button „Pridať do
  kalendára" (calendar.ts, no library): on Android Google's link (`render?action=TEMPLATE`, opens the Google Calendar
  app), on an iPhone or iPad the file. Only one button there since 2026-12-29 (the user; before, with a small link to the
  other way); a computer does not tell which calendar its owner uses, so it shows the file and „Google Kalendár" beside
  it. The file is a static `/ples-tuke-2027.ics` on purpose: Safari offers to add it, and Chrome and
  Firefox on an iPhone (read in their sources) hand only an http(s) address of the type `text/calendar` to Safari's
  view, no blob: or data:, and no `download` attribute. Times are in UTC (`BALL_INFO.starts`/`ends`: 18:15 to 5:00
  the next morning, the end from the user, 2026-12-22). The file is `BALL_ICS` (packages/shared/src/calendar.ts, made from
  BALL_INFO) byte for byte (npm test; CRLF, lines ≤ 75 bytes, `*.ics -text` in .gitattributes). After a change of BALL_INFO
  raise SEQUENCE and DTSTAMP there and write the file anew, from the repo root:
  `node --import tsx -e "import('@ples/shared').then(s => fs.writeFileSync('apps/web/public' + s.BALL_FILE, s.BALL_ICS))"`.
  An entry already added does not change by itself, only when the guest adds the file again (same UID). TUKE's IIS
  serves the file as `text/calendar` by itself. Google's link checked in Chrome on a computer (title, time, place and
  text filled in). On the user's iPhone the file works in Safari (2026-12-29). An iPhone that already has the ball
  shows the same view with „Delete Event" and no „Add to Calendar", which reads as a page that does not work: after the
  tap an iPhone or iPad says „Ponúka iPhone len vymazanie udalosti? Ples už v kalendári máš." (`savedHint`, tested).
  Tapped in an app instead of on a page in Safari (the guests' mail in Outlook on the user's iPhone, 2026-12-29), iOS
  hands the address, which ends in .ics, to its Calendar: „Add Subscription Calendar" (documented by Apple, read-only, it
  follows the file on the web). The user likes it, so it is the mail's way for an iPhone. A page in between (f9bb64b) was
  tried the same day and taken back: the user wants the calendar at once, not a page.
  Not tried on a real Android phone yet.
  With it (review findings): the greeting skips titles („Ing. Ján Novák, PhD." → „Ďakujeme, Ján!"), remembered names
  get a non-breaking space after one-letter words („s doprovodom") and no second full stop after „PhD.", and the form
  no longer overflows 24 px at 375 px (the companion pill's hidden checkbox took the text inputs' width: 100%).
  POST `/api/events/:slug/attendees` (only while the status is open, else 409 `onboarding_closed`; zod AttendeeSchema:
  name/companion 2–120, affiliation 2–160 chars, e-mail `EMAIL_PATTERN`; 8 per device and
  300 per IP per 10 min) → table `dbo.attendees` (migration 0002; `companion_name` from 0003; `email` and `mailed_at` from
  0007; device/IP as HMACs). Admin: GET/DELETE `/api/admin/attendees`, PATCH `/api/admin/attendees/:id` (the address),
  card „Potvrdená účasť (N osôb: X potvrdení, Y s doprovodom)" with the list (columns Doprovod, E-mail), „Stiahnuť CSV"
  (Meno;Príslušnosť;Doprovod;Osôb;Potvrdené;E-mail – semicolons, UTF-8 BOM, formula cells defused) and delete (audit
  with the device's HMAC, without the name or the address).
- Teaser (Teaser.tsx): breathing star, „Pst… ešte je zhasnuté.", the hint (remember every place you have been to, at the
  ball they become stars that accompany you through the night), button „Potvrdiť účasť na plese", „75 rokov TUKE · Do
  videnia pod hviezdami". The lobby's variant has no button. Unknown addresses (no route) get it too (`lost`): before the
  ball they look like any closed page; while open: „Sem svetlo nedoletelo." + the hint + „Na stenu". The old NotFound page
  is gone. On IIS an unknown address only reaches the SPA through the site's 404 error document: Plesk → Virtual
  Directories → Error Documents → 404 → Type URL → /index.html (set by the user 2026-10-27; web.config untouched; README
  step 3). Plesk made it a 302 to https://srdcom.tuke.sk/index.html (also for /vestibul/…), and /index.html is no route,
  so the SPA shows the lost teaser. Production CSS can load join.css after teaser.css: page rules need a second class
  (`.join.teaser`) to beat `.join`. Backgrounds (stage light, Starfield) sit outside `<main>`:
  `.join > *` would make the fixed canvas a full-screen grid item.
- api-smoke walks the states (open: visitor light 409, admin light 201, attendance; live; closed: 409s) and puts the
  starting status back; a random device per run keeps the rate limits clear.

## Notification mails (built, deployed and switched on 2026-12-22)

The user (2026-12-22, after the December outage): one address gets only errors („ked niekomu neprejde registracia a
podobne"), an organiser's address the successful registrations, through TUKE's e-mail service (the „emailer", a REST API
that queues a mail and sends it from an account of the university within about a minute). Both mails carry the guests'
names (the user: „oni su organizatori", the texts on the form stay). The recipients (since that day more than one for the
registrations), the emailer's address and the account code are not in this repo; they stand in App_Data\.env.
- Settings in App_Data\.env: EMAILER_URL (without /api), EMAILER_ACCOUNT, NOTIFY_ERRORS_TO, NOTIFY_ATTENDEES_TO
  (several addresses: `;` between them, none at the end; one invalid address and the emailer refuses the whole mail
  with 400). Unset = off, the API then behaves as before. `/health` → `notifications: { errors,
  attendees, guests }` says what is on, never to whom. Locally keep them unset (`.env`), otherwise a test sends real
  mails.
- What is mailed (lib/notify.ts): app.ts hands every answer it logs to `notifier.failure`: a refused POST attendees of
  the ball, whatever the status → „registrácia neprešla" with the guest's name from the request body (`guestsIn`), the
  time in Košice and the reason; any other 5xx, also the lobby's → „chyba servera"; refused lights, photos and logins
  stay in the log. routes/events.ts `announce`, after the insert and in the background → „nová registrácia (2 osoby)" with
  the names, the running total and a link to /admin/ (first WEB_ORIGIN). Names never go into a subject or the log.
- The picture over the registration mails (the organisers asked for the ball's logo, 2026-12-22; there is no logo of its
  own, so it is the TUKE emblem + the wall's title): apps/web/public/mail/hlavicka.jpg, 1200×300, made from
  tools/mail/hlavicka.html. The emailer sends files only as attachments, so the mail loads it from the web (first
  WEB_ORIGIN; without one there is no picture). A program that hides pictures shows a blue strip with „Ples TUKE 2027",
  Outlook on a computer its own white frame (drawn with Word, the engine it uses). The error mails have none.
- How often (lib/emailer.ts `collector`, three queues in memory): failed registrations and server errors each 10 s after
  the first one, then at most one mail per 10 min with counts (equal answers are one entry, ≤ 50 names); registrations at
  once, then at most one mail per minute. A mail that was not taken is tried again after 1, 2, 4 and then every 8 min
  (log: `… mail not sent: …`). A restart of the API forgets what waits.
- Limits: an outage that keeps requests from reaching the API (19–20 December) mails nothing, it takes a check from
  outside. The emailer keeps its mails, so deleting the names after the ball includes its database and the mailboxes.
- Found while testing: a lost database connection ended the whole API process (tedious emits „end", then „error"; Kysely
  0.27.6 stops listening at „end", so the error was unhandled; iisnode started a new process at the next request).
  `createConnection` in packages/db keeps a listener: `[db] <ISO> connection lost: …` in the log, the API runs on.
- Verified 2026-12-22 (Docker PC): npm test 104/104; api-smoke on the Node 18.20.6 bundle through /app.js?/api: 170 with
  the mails, 166 without; and the emailer's own code in a sealed Docker network (no way out, a mail catcher instead of
  SMTP) with the real form at 375 px: the mails came within a minute, each to its address only; the database stopped →
  the guest's error, a mail with the name and the reason, the API running on; the emailer stopped → 201 in 16 ms and
  the mail at the next try. Nothing was sent to anybody.
  Deferred minor: during a database outage Kysely logs every failed connection attempt (~20 lines each, up to 5 per
  second while requests wait), which can push older lines out of the 10 MB of iisnode logs.

**The guests' confirmation** (lib/guestmail.ts, built 2026-12-22, on production since 2026-12-29). The user: the bursar heard complaints that guests got
nothing official by e-mail, and „nie vsetci su z tuke pozyvame aj rektorov z Bratislavy"; the app is live, guests may
register at any moment. So nothing about the mail may stop or slow a registration.
- On whenever EMAILER_URL and EMAILER_ACCOUNT are set. One mail per guest from the same sender account: the ball's visual,
  „Potvrdzujeme účasť: …" with the companion, date, arrival, place + map, dress code, three ways into a calendar, signed
  by the organisers, formal („Vás") because rectors get it. NOTIFY_GUESTS_REPLY_TO set → the mail asks for an answer when
  something changes and the answers go there; unset → it says that it is automatic. The emailer knows no sender name and
  sends HTML only.
- Into a calendar (the user, 2026-12-29, after trying all of them on an iPhone; the labels are the user's): „Android" =
  Google Calendar's link; „iOS" = the .ics on the web (from an app a subscription, section „Before the ball"); for Outlook
  the same file as an attachment, „Ples TUKE 2027.ics", which its app on an iPhone opens in its own calendar. A mail with
  a file goes to the emailer as a form (`create-including-attachment`, one file per mail); the organisers' mails have none
  and stay JSON.
- The visual (approved by the bursar, 2026-12-29): apps/web/public/mail/potvrdenie.jpg, 1080×1678, made from
  tools/mail/potvrdenie.html (its comment says how). It carries the date, the arrival, the place and the dress code: redo
  it whenever BALL_INFO changes. Outlook on a computer hides pictures until asked and keeps a frame as high as the
  picture, so there (`[if mso]`) the letter comes first; it also needs the height (Word stretched the picture without
  one) and cuts pictures over 1728 px. The others get no height: where pictures are hidden, only a strip with the ball's
  name is left. Checked in Chrome (760 and 375 px, hidden pictures) and in Word (Outlook's engine).
- Queue = the table: a row with `email` and without `mailed_at` waits. The API looks after every registration, after a
  change in /admin and at its start; one mail at a time, the oldest first; after a problem again in 1, 2, 4 … 60 min
  (log: `guest mail not sent: …`). A refused address (4xx) does not hold the others up. A restart loses nothing; a guest may
  get a mail twice only when the emailer took it and its answer got lost.
- The form is public and mails any address typed into it, hence: a name goes into the mail only when it is made of a name's
  characters (no digits, `:`, `@`, `<`; a space after every dot, so no program makes a link of it), else a sentence
  without it; at most 300 mails a day and 20 to one address (`LIMITS`), the rest waits.
- /admin: the address with „odoslané 22. 12. 12:21" or „čaká na odoslanie", „Doplniť e-mail" (everybody who registered
  before the form asked) and „Zmeniť"; saving sends the mail there, also to the same address again. „odoslané" = the
  emailer took it: a bounce lands in the mailbox of its sender account, nobody here sees it.
- `EMAIL_PATTERN` (constants.ts, form + API) is stricter than the standard: the emailer refuses a local part that starts or
  ends with anything but a letter or a digit.
- Verified 2026-12-22 (Docker PC, the smoke's stand-in for the emailer, nothing sent to anybody): npm test 139/139; the
  form at 375 px (wrong address, a companion, an 87-character address: no overflow), the mail 40 ms after the 201; the
  emailer refusing + the API stopped and started → 201 in 95 ms and the mail at the start; the admin card at 1280 and
  375 px, the CSV; the mail in Chrome (wide, narrow, without pictures) and in Word (Outlook's engine). Not tried: delivery
  to a mailbox outside TUKE (SPF of tuke.sk ends in `-all` and covers Microsoft 365; no DKIM or DMARC record found).

## The ball night as a state machine (2026-12-09; specs + plans in docs/superpowers: `…-stavovy-automat`, `…-den-plesu`)

The user (2026-12-09): the invitation QR (/onboarding/) is also printed on the programmes on the tables, so from the
day of the ball it must lead to /zapoj-sa like the wall's QR; before the ball guests must not see the wall; the admin
runs the whole night from the phone and corrects states there. Before, status and show were two values with separate
buttons (any of 12 combinations). That morning's first machine (branch `stavovy-automat`, deployed as 79a851d, tag
`pred-automatom` = before it) had „Ples práve začína" from „Pred plesom", a rehearsal state („Skúška otvorenia" /
„Pripraviť znova") and the LED PC in the admin preview, logged in. The same evening, before the first full night
test, the user rejected both: no admin login on the PC that plays the screen at the Hilton (windows of a browser on the
projection would look unprofessional), the big screen opens srdcom.tuke.sk/stena and waits for the signal, and no
rehearsal states („nechcem tam skúška stavy… to ma len zbytočne bude mýliť"): tests run as the real night at an hour
when nobody registers. Rebuilt on branch `den-plesu` (tag `pred-dnom-plesu` = cdb84d4 = before).
- States (packages/shared/src/night.ts, derived from the stored `status` + `show_state` + `show_started_at` and the
  clock, no migration): off = draft; before = open; day = live + waiting; ceremony = live + started less than
  `CEREMONY_SECONDS` (370 s, the ceremony with the archive is ~365 s) ago; ball = live + started earlier (or show off,
  or no start time); after = closed. `nightState(status, show, startedAt, now, ceremonyMs)`. The opening turns into the
  ball by time (`NIGHT_AUTO` ceremony → ball), nothing is written. Steps (`NIGHT`; key order = the order of the admin's
  buttons): on off→before (open, waiting); day before→day (live, waiting); start day→ceremony (started,
  show_started_at = now); rewind ceremony/ball→day (waiting, start time null); close ball→after (closed); reset
  day/after→before (open, waiting); reopen after→ball (live; the show stays started, the ceremony does not play again).
  No step leads to off (the old „Vypnúť" is gone; off stays reachable only as stored data). Every flow state reaches
  every other (tested, NIGHT_AUTO included). `nightMatches(seen, now)`: a page that still shows the ceremony after it
  turned into the ball may send its step.
- API (routes/admin.ts): PATCH `/admin/events/:slug` of the ball takes `{ action, from }`: raw `status`/`show` → 400
  (`status:use_action` / `show:use_action`), an action without `from` → 400, an action of the old card (`rehearse`,
  `rearm`, `back`, `off`) → 400 (not in the enum), a stale `from` → 409 `state_changed`, a step the table does not list
  → 409 `transition_refused`; the state is counted at the request (`nightOf` in events.ts); the UPDATE is a
  compare-and-set (`WHERE status AND show_state` as read; no row → 409 `state_changed`), so two phones never apply a
  step twice. Writing show started sets `show_started_at` = sysutcdatetime(), other show values null; close and reopen
  keep both. Every event answer (EventInfo, also in /live) carries `night`, counted by the API; `CEREMONY_SECONDS` in
  the API's environment overrides 370 (local tests only). The lobby's PATCH with `action` or `show` → 400
  (`action:venue` / `show:venue`); its status stays a plain field. Attendance only while open (409
  `onboarding_closed`). DELETE `/admin/pins` = „Zmazať všetky svetlá": the venue event's submissions (pins cascade) and
  the photos of those pins in one transaction, only while the status is draft or open (else 409 `lights_in_use`),
  drops /live and /summary (`forgetFeeds`), audit `lights_delete_all` with the counts; ball photos stay.
- Web: the gate is unchanged (`gateOf`: live/closed → open), so from the day of the ball every page is open and
  `redirectOf` (lib/redirect.ts, tested) sends /onboarding to /zapoj-sa with the query (`?k=`), `<Waiting/>` meanwhile,
  within one gate poll (≤ 10 s); closed → the „zatvorené" notice of /zapoj-sa. The wall: live + waiting = the waiting
  picture for everyone (on `/` too: a phone that types srdcom.tuke.sk on the day sees it with its „Pridaj svoje
  svetlo" button, since the final review; only the QR panel waits for the ceremony's end; the QR codes lead to
  /zapoj-sa directly); the start plays the ceremony on a page that saw `waiting`; lights sent on the day are collected
  but drawn only at the ceremony's finale (the form says so: „Tvoje svetlo je pripravené" / „Na stene sa rozsvieti po
  slávnostnom otvorení plesu.", the photo card „… po slávnostnom otvorení plesu"; lib/sent.ts `waitsForOpening`: show
  waiting, or started less than CEREMONY_SECONDS ago by the browser's clock), and after the ceremony the
  newest 12 guests' photos approved before it count as new (`freshSince` 0 → PhotoMoments, `FRESH_CAP`), so they come
  one after another instead of one every 40 s.
- The screen /stena (route → Wall, kiosk; lib/kiosk.ts): `wantsSound(page)` = `?zvuk=1`, or /stena unless `?zvuk=0`;
  `useKiosk` (wake lock, asked again whenever the page is visible after being hidden: lib/awake.ts, since the final
  review; the browser drops it while hidden, e.g. a window over Chrome; cursor hidden from mount, shown 3 s after a
  move). Before the day (gate onboarding or off) the
  Teaser in its `screen` variant: star, brand, „Pst… ešte je zhasnuté.", the sign, no paragraph, no button, and „Zvuk:
  klikni na stenu" bottom left until the first click or key (`navigator.userActivation.hasBeenActive`). The click gives
  the document sticky activation and the SPA never navigates, so the AudioContext the wall creates in the waiting
  picture starts `running` (desktop Chrome's autoplay policy, document-user-activation-required: no flag, no login).
  A reload loses it: the wall's own hint then asks for a click again.
- Admin (NightCard in Admin.tsx): the row before · day · ceremony · ball · after (off first only when the event is
  off), labels Pred plesom, Deň plesu, Slávnostné otvorenie, Ples prebieha, Po plese; the state from `event.night`
  (fallback: nightState with the browser clock, for an API without it); a hint per state (what guests and the screen
  see); one button per step of `NIGHT[state]`: solid „Začať deň plesu", „Spustiť slávnostné otvorenie", „Ukončiť ples",
  „Znova otvoriť ples", „Zapnúť"; ghost „Vrátiť do dňa plesu", „Vrátiť pred ples"; every step but on asks in the page
  (Áno, začať / otvárame / ukončiť / vrátiť / otvoriť); every button off while a step is on its way (a double tap sends
  one PATCH). The start stays off 20 s after „Začať deň plesu" (`DAY_SETTLE_MS`: the screen sees the day within one
  gate poll ≤ 10 s and then loads 10 MB of sound) and 6 s after „Vrátiť do dňa plesu" (`SHOW_SETTLE_MS`: the wall polls
  /live every 2 s), with „Plátno sa pripravuje, tlačidlo sa o chvíľu zapne.". During the opening „Otvorenie spustené o
  HH:MM, potrvá asi do HH:MM, potom sa stav sám prepne na Ples prebieha." and a reload 1.5 s after its end (the card's
  `CEREMONY_SECONDS` is the shared 370, not the API's env). In before and day the screen's instructions
  (srdcom.tuke.sk/stena, F11, one click). A refused step shows the API's message (Plesk replaces error bodies: 409 on
  /admin/events → „Stav plesu sa medzitým zmenil. Pozri sa naň a skús to znova.") for 15 s and loads the event again;
  a periodic reload that started before a step's answer is dropped (writeGuard). The lights card has „Zmazať všetky
  svetlá" (`ClearLights`: in-page ask with the count, on only for draft/open, the reason otherwise once the event is
  known, „Zmazané: N svetiel."; Plesk's 409 fallback „Svetlá sa dajú zmazať len pred plesom…").
- The wall after the steps: rewind → the waiting picture (≤ 2 s), a later start plays the ceremony again; reopen keeps
  `started` (no ceremony); reset → the screen's dark teaser within one gate poll. While the ball is „Vypnuté" /live and
  /summary answer 404 and the feed keeps polling every 2 s (`switchedOff` in feed.ts).
- The hall screen's launcher (2026-12-09 evening, Docker PC; spec and plan `2026-12-09-platno-spustac`): the user,
  after a local night test where both screens (Chrome and a Samsung TV's browser) stayed silent: „nesmieme dopustiť,
  že to pôjde bez zvuku v sále plnej ľudí". Cause: no user gesture on those pages before the start (the same flow in a
  clicked tab played the music and every sentence); the README's one click is easy to miss or lose with an F5.
  `tools/platno/Spustit-platno.cmd` (copied to a USB stick with the whole folder, double-clicked on the hall PC; ASCII,
  CRLF via .gitattributes, messages in Slovak without diacritics): finds Chrome (Program Files, x86, LocalAppData, App
  Paths HKLM/HKCU), else Edge (often uninstalled in the EU: this PC has none), checks the page and
  `/audio/otvaranie/manifest.json` through `platno-pomocnik.ps1` (PowerShell 5.1, TLS 1.2, 10 s; on an error the reason
  and Enter to go on; without PowerShell „Siet: neoverena" and the screen opens anyway), asks which screen with 2+
  (numbered left to right, the window placed a quarter inside it by `--window-position`), and starts the browser in a
  profile of its own (`%LOCALAPPDATA%\PlesTUKE-platno\chrome|edge`: the switches apply although the user's Chrome
  runs, and rehearsal and night share the shader cache) with `--kiosk` (Edge also `--edge-kiosk-type=fullscreen`),
  `--autoplay-policy=no-user-gesture-required`, `--lang=sk` (Chrome 158 shows its translate bubble over the Slovak
  page despite `--disable-features=Translate`; a Slovak UI never offers it), `--no-first-run`,
  `--no-default-browser-check`, `--noerrdialogs`, `--disable-session-crashed-bubble`, `--hide-crash-restore-bubble`,
  `--disable-backgrounding-occluded-windows`, `--disable-renderer-backgrounding`, `--disable-background-timer-throttling`.
  Alt+F4 ends it; the first argument overrides the address (an access code goes into the variable at its top: ASCII
  letters and digits only, cmd reads the file in the console's code page and a changed code would refuse every
  light). It refuses to start while its own browser runs (`:bezi`: Chromium holds `<profile>\lockfile` open for
  writing; checked before the helper and again right before `start`; a lockfile left by a power cut is writable and
  does not block): a second start would only add a tab to the running screen, with two ceremonies and an echo. The
  manifest check requires JSON (the TUKE server answers a missing file with 302 to /index.html = 200 HTML). Test
  hooks: `PLATNO_PREHLIADAC=chrome|edge`, `PLATNO_PARAMETRE` (e.g. `--remote-debugging-port`), `PLATNO_OBRAZOVKA=<n>`.
  Verified on the Docker PC (Chrome 158, three screens; harness in that session's scratchpad, CDP + a screen grab):
  AudioContext `running` with no gesture (also after F5) while the user's own Chrome ran, the waiting picture without
  a sound hint, kiosk 1920×1080 on the chosen screen, an address with `?k=TEST&x=1` opened unchanged from a path with
  spaces and parentheses, no PowerShell, no Edge (message, exit 1), offline (message, Enter), no translate bubble
  (pixel check), a second run refused (the screen keeps one page), an HTML answer for the manifest reported, a stale
  lockfile, Chrome found through App Paths; no restore bubble after Chrome was killed uncleanly. A whole-branch review
  (opus) found the second run and the manifest's false OK (fixed, RED → GREEN). Not tested: Edge itself (none here),
  mixed DPI screens. Deferred minors: a missing helper is reported as missing PowerShell; `if not errorlevel 1` is
  also true for negative codes; a 32-bit cmd would miss 64-bit Chrome (`ProgramW6432`); the screen list does not say
  „left to right"; Chrome's EEA search-engine choice screen (`--disable-search-engine-choice-screen`) not passed. Researched
  alternatives: the enterprise policy `AutoplayAllowlist` (needs admin on a foreign PC; in the README as an option),
  OBS/vMix browser inputs (reported silent audio and sync problems). Left for later (the user's call): the wall never
  starting silent (hold the waiting picture until the sound is unlocked) and the screen's sound state in /admin.
- Cheat sheet for the organisers: the private artifact „Stavy plesu TUKE" (https://claude.ai/artifact/DtB7WLcGpDyitGYETYg7xx,
  file .data/stavy-plesu.html, git-ignored): the states, the buttons, the screen, the night test, the night's script
  and troubleshooting.
- Verified 2026-12-09 evening (native PC): npm test 62/62; api-smoke ball 166 / lobby 141 on the dev API
  (`CEREMONY_SECONDS=3`) and on the Node 18 bundle (/api and /app.js/api); a headless night walk (scratchpad
  stena/walk.mjs, CDP: the screen and a phone-sized admin in separate browser contexts, real clicks through Input
  events, Chrome's default autoplay policy pinned) on the web build + the Node 18 bundle with the 26 local archive
  photos and the real 370 s: 37/37, no console errors. Measured: /stena before = the dark teaser with the sound hint
  and the cursor hidden; one click, then „Začať deň plesu" → the waiting picture 7.0 s later, the AudioContext
  `running` without a click on the wall, 40 sound files in 8.6 s; a visitor's light and two photos (approved) hidden;
  the start unlocked at 20.3 s; the ceremony 0.8 s after the click, no guest light or photo during it; the card →
  „Ples prebieha" by itself 372.6 s after the start (API `night: ball`, nothing written); the light 0.8 s after the
  ceremony's end; both photos as new 8 s and 21 s after it; „Ukončiť ples" / „Vrátiť pred ples" (dark again 7.0 s
  later); „Zmazať všetky svetlá" with the count, the ball photo kept. Locally only 12 sentences spoke (the local
  archive ids differ from production's, so the photos stay silent by design). Run 1 found the delete-all reason
  showing while /admin still loaded the event (b2ede9f).
- Final review of the branch (opus, cdb84d4..22a3a3f): 0 Critical, 1 Important, 10 Minor. Fixed in ef9c96c with two
  findings re-graded by effect: the guest form promised „o pár sekúnd" on the day of the ball and during the opening
  (Important); a phone at `/` on the day had no join button (Minor → Important: a dead end through the whole Deň plesu
  window); the wake lock was never asked for again after the page was hidden (pre-existing, declined → Important: a
  brief switch on the hall PC let the display sleep). npm test 71/71; the pane in Deň plesu at 375 px (the light's
  card „Tvoje svetlo je pripravené", the photo card „… po slávnostnom otvorení plesu", the phone button tappable) and
  /stena at 1280 px (QR panel still hidden, no phone button). Deferred minors: the „Deň plesu" hint names the wall's
  QR (the hall screen shows none until the opening's end); the start's 20 s / 6 s hold lives in one card instance (a
  reload or a second phone enables it at once); the compare-and-set ignores show_started_at (two operators within
  one reload); show_started_at by SQL Server's clock, compared with Node's (same host on production); a cursor flash
  at the teaser → wall switch; the teaser's sound hint hides on any key, Escape too; DELETE /admin/pins' dead
  photo_mode guard and its status check outside the transaction; ClearLights' „100 a viac" with a 200 cap; no pure
  test for the fresh-photo pick or wantsSound.
- The first machine (stavovy-automat) was verified 2026-12-09 (npm test 56/56, api-smoke 154/140, the pane at 375 and
  1280 px) and reviewed (opus: 0 Critical, 1 Important (the feed's backoff in „Vypnuté", fixed), 6 Minor); its deferred
  minors: the new web on the old API gets 200 with nothing changed (only if one zip is uploaded without the other); a
  guest submitting the onboarding at the switch gets the 409 message and waits up to 10 s for the redirect; unused
  `.admin-show` rules in admin.css.

## Guests' photos (built 2026-10-27, tag `pred-fotkami` = before)

The user: guests who scan the QR may add a photo of themselves in a place they lit, or at the ball right now, and the
photos show live on the wall in popups.
- Form (PhotoPanel.tsx, a card „Pridaj fotku na stenu" under the lights on /zapoj-sa; the done card points to it):
  buttons „Práve na plese" (lobby: „Práve tu na TUKE") and one per light sent from this browser (localStorage
  `ples-lit-<venue>`, newest first, max 12; an undone light leaves). lib/photo.ts prepares the photo: `<img>.decode()`
  applies the EXIF orientation, a canvas scales it in two steps to 1280 px (+ a 360 px thumb), JPEG 0.82/0.72; the
  re-encode drops EXIF/GPS. The guest sees it as a postcard, ticks „Ľudia na fotke súhlasia…", sends (the card:
  „Fotka letí na stenu" or „Fotka čaká na schválenie"; on the day of the ball and during the opening „Fotka je
  pripravená" / „… po slávnostnom otvorení plesu", lib/sent.ts); „Zlá fotka? Zmazať ju" within 15 min. The file input is hidden; an option button calls `input.click()` inside the tap.
- API (routes/photos.ts, mounted under /events beside events.ts): POST `/events/:slug/photos`, multipart: `meta` =
  JSON of PhotoUploadSchema (kind place + pinId | ball, code), `photo` + `thumb` JPEG files. Accepted like lights (live,
  or open + admin), photo_mode not off, access code, 6 per device / 300 per IP per 10 min, 1 000 per event; hono/body-limit
  → 413. A place photo must name a light of the same browser (pins ⨝ submissions.device_hash), the place is copied
  from the pin. `cleanJpeg` walks the markers (progressive scans too), drops APP1–15 except APP14, COM and anything after
  EOI, and gives the size (≤ 2048 px, thumb ≤ 720). Status pending (review) or approved (auto). GET `/photos` = the
  wall's gallery (approved, shared 2 s); GET `/photos/:id[?size=thumb]` = the JPEG (approved and mode not off: public,
  `max-age=604800, immutable`; else only with the admin session, `private, no-store`); DELETE `/photos/:id` = the guest's
  undo. Undoing a submission deletes its pins' photos (photos.pin_id has no FK: one cascade path). /live carries
  `photos: { latest (newest 12 approvals), total }`. Without migration 0004 the API runs on: eventInfo says photos 'off',
  the feed is empty (photoFeed catches), the admin card shows an error.
- DB (migration 0004): events.photo_mode (off | review | auto, default review); dbo.photos: GUID id, kind, pin_id, place
  copy, status pending/approved/hidden, width/height, image + thumb VARBINARY(MAX), device/IP HMACs, created_at,
  reviewed_at (= approval time, the wall's order). About 150–300 kB per photo.
- Admin (AdminPhotos.tsx, right under the status card, polls every 4 s): modes Vypnuté / Po schválení / Hneď na stenu,
  tabs Čakajú / Na stene / Skryté with thumbnails (click = the full JPEG), Schváliť / Skryť / Zmazať, „Zmazať všetky
  fotky". API GET `/admin/photos`, PATCH/DELETE `/admin/photos/:id`, DELETE `/admin/photos` (the whole venue), EventPatch
  `photos`; audit photo_status, photo_delete, photos_delete_all.
- Wall (PhotoMoments.tsx + photo-moments.css): a silver postcard (kicker „Fotka hosťa", the place, country · visit kind;
  a ball photo: the venue's name and „Košice · HH:MM"), own slight tilt, gold glow. It flies out of its star (Web
  Animations, 1.2 s), a glint sweeps over it, it stays 9 s (a returning one 7 s) and flies back into the star where that
  is by then (0.8 s); the star flares (guest star by pinKey, a ball photo: 'origin'). **The globe never stops or turns
  for a photo** (since 2026-11-16; before, `showPlace` stopped it and turned to the place, and at the user's presentation
  the two production photos, Rabat and Košice, sent it back to Europe every ~50 s, so it never reached America and the
  3D phase dragged on): it turns on at ≤ 1.6× base while a photo is chosen or up (`setPhotoFocus`, like a card's
  `setFocus`). On the globe a photo comes only while its light faces the viewer (facing ≥ 0.3, on screen, not under
  a panel) and will still (≥ 0.15) when the postcard has flown back (`turnWhileFocused` over 3 s for a card to leave
  + 11 s); a new photo whose light is behind waits only while it comes round within 25 s of joining the queue (`turnIn`
  at the current speed), else it comes at once without the line; older photos come back only while their light is in
  view (ball photos when Europe passes). The flat map is unchanged (every light is in view). `placeCard` tries every
  position (16 px grid, scales 1–0.6), never over obstacles (title text, counters, QR, nav) or the light's ring along
  its way during the show (5 points); cost = 1000 × (1 − scale) + 15 per lit place covered
  (summed-area table, 24 px cells) + in the globe's disc 220 + 2.5/px + 0.1/px from the middle of its light's way.
  Globe: a gold line to the light; flat map: the ring only. Measured 2026-10-27: 2D 1920×1080 and 960×540 top left at
  scale 0.8 (the title text limits it; picture 576×384 unscaled at 1920), 3D 960×540 right of the globe with the line to
  Nepal; no long tasks. Measured 2026-11-16 (Docker PC, 1280×720, the production pair rebuilt locally: a Rabat place
  photo + a ball photo, 960×1280): `?view=3d` 158 s and `?cycle=fast` 2D → 3D → 2D with the camera azimuth logged every
  250 ms: no step back, latitude stays 38°; the 3D globe passed America ~25 s after the opening and made a full turn in
  ~118 s with three photos and cards; the ball photo came with the line as Košice came round (Δλ ≈ −78°), Rabat's
  photo as Rabat passed; a new photo whose light was behind came at once without the line; 2D unchanged.
- Order: the wall loads `/photos` once (approved in the last 3 min = new), new ids from /live queue up in approval order,
  a total that differs from the gallery reloads it (hidden/deleted photos leave, even while shown). With an empty queue
  an older photo returns every 40 s (least recently shown, the first 20 s after the page opens); nothing while busy()
  and 5 s after an opening. Mode off empties the gallery; switching back on shows every photo once more as new. `Stage`:
  while a photo comes or shows no place card starts and a shown card leaves after 2.5 s; a photo waits for a card to
  leave; on the globe cards go on while a new photo waits for its light. `?photos=0` keeps photos off the wall.
- Verified 2026-10-27 (native PC): api-smoke (+31 photo checks: review/approve/hide/off/auto, EXIF and GPS stripped,
  someone else's light 404, undone light → photo gone, 413, cut JPEG 400) passes for both venues on the dev API and on
  the Node 18 bundle (multipart via undici; Node 18 logs `ExperimentalWarning: buffer.File`, harmless); a 540 kB photo
  uploads in 64 ms locally. In the pane: the form on a phone (1500×2000 → 960×1280, preview, consent, sent, pending),
  the admin card, the wall in 2D and 3D and in the fast cycle. On production: a synthetic photo through the pane
  (2026-10-28) and the user's own phone (2026-11-03, „Ples prebieha" + „Hneď na stenu": a portrait ball photo stored as
  960×1280), both deleted afterwards. (iOS converts HEIC to JPEG in the picker; a browser that cannot decode a format
  shows an error.)

## Archive photos in the opening (built 2026-12-08, branch `archivne-fotky`; spec + plan in docs/superpowers)

The user (2026-12-08): the early decades of the timeline are empty („strašne hluché miesta"); when the year counter
reaches a year with a historical photo of TUKE, the timeline stops, the photo pops up, then the years run on; 2–3 of
the most important per year, one on screen at a time („nech toho nie je veľa na ploche"). Chosen: upload in /admin,
stored in the venue's database (approach A). TUKE's own photos are cleared (the user speaks for TUKE); photos of other
people (Facebook groups, TASR) need their author's permission first. Candidates: `.data/fotky-milniky-kandidati.md`
(git-ignored: names of private people).
- DB (migration 0005, purely additive): `dbo.archive_photos` (GUID id, event_id FK cascade, year, caption ≤ 200, credit,
  sort, hidden, width/height, image + thumb VARBINARY, created_at, updated_at = the image URL's `v`) and
  `events.archive_on` BIT default 1. Without 0005 the API runs on: the list is `{ on: false, photos: [] }`, eventInfo
  `archive: false`, the admin card shows an error.
- API (routes/archive.ts, both venues): GET `/events/:slug/archive` (public, shared 10 s per venue, dropped by every
  admin write: only visible photos, at most `ARCHIVE.perYear` = 3 per year by year/sort/created_at, empty when off);
  GET `/events/:slug/archive/:id?v=…[&size=thumb]` (visible + on: `public, max-age=604800, immutable`, else admin only,
  `private, no-store`); admin GET/POST `/admin/archive`, PATCH/DELETE `/admin/archive/:id` (multipart like the guests'
  photos through cleanJpeg, or JSON for fields only; 300 per venue → 409 `archive_full`); EventPatch `archive`; audit
  archive_add / archive_edit / archive_delete. „Zmazať všetky fotky" (guests') never touches the archive.
- Timeline: `planYears` in globe/timeline.ts (pure, `npm test`): a year with photos gets its places' part, then the hold
  (`ARCHIVE.photoSeconds` = 6 s per photo), with no milestone minimum; the counter stays on that year. `setYearHolds`
  before each `setCooperation`; `onHold(year)` fires once per year and opening.
- Wall: useArchive loads the list and decodes every image (8 s timeout, failed ones dropped, so a hold never waits for
  a picture that cannot appear); the first opening after the page loads (and the cycle) waits for it at most
  `ARCHIVE.firstWaitMs` = 5 s (API down: the opening as before after 5 s); the list is reloaded when the cycle starts
  its fade-out, so the next opening has the current one; a running opening never changes. `?archive=0` turns it off.
  ArchiveMoments: the postcard (kicker „✦ Z archívu TUKE", the year big, caption up to two lines, credit small; cool
  glow instead of the guests' gold) rises where `placeCard` finds room (no light, no line, no flight from a star: the
  globe never stops or turns for it), 1.2 s in, 3.5 s shown (minus its render delay), 0.8 s out, one size per opening;
  `stage.archive` makes place cards leave and guests' photos wait; fade-out, scene change or unmount remove it at once.
  Never over Košice's star (since feedback 2 fix (2026-12-08): on the 2D ceremony's zoomed map the 1952 and 1956
  postcards hid it, the only light there): `WallScene.originPoints()` = its point now (on the globe while it faces the
  viewer), on the flat map while the ceremony's zoom flies also 12 more along its way to where it lands (zoom.ts
  `toScreen`); each goes into the obstacles as a `ringBox` (postcard.ts, ±30 px, + the obstacles' 14 px), a hard
  exclusion that does not pull the postcard near Košice (unlike placeCard's `light`); the rest of the placement is as
  before. follow()'s later widening is not predicted (Košice moves while the light spreads).
- Admin (AdminArchive.tsx, under the guests' photos): „Archívne fotky v otváraní (N fotiek · M rokov · +X s)", switch
  „Zobrazovať v otváraní" / „Nezobrazovať", upload (file, Rok, Popis, Autor / zdroj, „Pridať"; resized like a guest's
  photo), list per year (↑/↓ renumbers the year's sort, Skryť/Zobraziť, Upraviť + „Vymeniť fotku", Zmazať with an
  in-page confirm; „Na stene sa ukážu len prvé 3." when a year has more).
- Verified 2026-12-08 (native PC): npm test 5/5; api-smoke (+archive checks: public/hidden, EXIF stripped, 413, cut
  JPEG 400, replace changes v, 3-per-year cap, off → empty, guests' delete-all keeps the archive) passes for both venues
  on the dev API and the Node 18 bundle; migration 0005 on ples_dev and ples_vestibul_dev left every count unchanged;
  in the pane with test photos (1966, 1970, 1972 ×3): 2D and 3D at 1280×720 and 1920×1080 one card at a time, none over
  the title text, counters or QR, the counter held on the photo's year, no guest photo or place card during the
  opening (the guest's photo came after it); `?cycle=fast` 2D → 3D, a photo hidden during 2D gone from the 3D opening;
  long tasks only at the view switch (WebGL, as before); archive request hanging → the opening after 5.1 s, no holds;
  the admin card at 375 px and 1280 px (add, edit, replace, reorder, hide, delete, switch, the lobby's own empty card).
  Deployed 2026-12-08 (section „Open questions").

## Ceremonial opening with music and narration (built 2026-12-08, branch `slavnostne-otvorenie`; spec + plan in docs/superpowers)

The user (2026-12-08, after the organisers asked for music and spoken info): one ceremonial opening at the start of the
ball, with epic music and one spoken sentence per milestone and per archive photo, each played exactly once; the rest of
the evening stays silent (a band plays in the hall). Before it the hall sees a calm waiting picture. Everything audible
is generated in advance and served as static files from the TUKE web server (the user: no dependence on ElevenLabs at
the ball). Merged into main and deployed on 2026-12-09 after a second whole-branch review (tag `pred-otvorenim` =
before; production in „Open questions / next").
Feedback round 1 (2026-12-08, the user watched a recording of the ceremony): the 3D globe faced „somewhere over the
Pacific the whole time", no QR code or guests' lights during the ceremony, open with a few general sentences about TUKE
before the years. Built as below; then the texts were rewritten with an intro and approved by the user and recorded
with eleven_v4 (38 clips), and from that recording („too many silent places") feedback 1b: a photo's sentence starts
with its postcard's fly-in. Feedback 2 (2026-12-08, the user): start on the 2D view, zoom in when the welcome begins
and out with the cooperation, the 2D/3D cycle only after the ceremony, and no guests' QR code before the ceremony has
ended: the waiting picture and the ceremony run on the flat map (`?view=3d` keeps the globe), see below.
- Show state: `ShowState` / `SHOW_STATES` (`off` | `waiting` | `started`) in packages/shared/constants.ts; migration 0006
  (`dbo.events.show_state` NVARCHAR(10) default 'off' + CHECK, `show_started_at` DATETIME2(3); purely additive; the
  UPDATE sets only `ples-2027` to `waiting`). The ball starts in `waiting`, the lobby stays `off`. EventInfo carries
  `show` (+ `showStartedAt`), so /live and the event bring it; since 2026-12-09 the ball's show changes only by a step of
  the night state machine (raw `show` → 400 `show:use_action`; the lobby's PATCH with `show` → 400 `show:venue`).
  Without 0006 the API runs on and the wall
  behaves as before (`show` missing = off), but `db:seed` fails (its MERGE names `show_state`) and a PATCH of `show`
  fails: run 0006 before seeding or using the new web/API.
- Admin: the ball's card „Stav plesu" (NightCard, section „The ball night as a state machine"): „Spustiť slávnostné
  otvorenie" starts the show from „Deň plesu" (asks „Áno, otvárame"), „Vrátiť do dňa plesu" puts the wall back to
  waiting (from the opening or the ball). The start time stays („Otvorenie spustené o HH:MM", with the date when not
  today, „8. 12. o 14:32": `startedAtLabel` in show.ts, tested). The settle: the start is off 20 s after „Začať deň
  plesu" (`DAY_SETTLE_MS`) and 6 s after „Vrátiť do dňa plesu" (`SHOW_SETTLE_MS`), with „Plátno sa pripravuje,
  tlačidlo sa o chvíľu zapne." (a start that a wall never saw as `waiting` plays no ceremony there). Until 2026-12-09
  the card „Slávnostné otvorenie" stood beside the four status buttons; that day's first machine had „Ples práve
  začína" from „Pred plesom" and „Skúška otvorenia" / „Pripraviť znova". The PATCH drops the shared /live entry
  (`forgetLive` in events.ts), so the wall follows within one poll (≤ 2 s; up to 4 s before).
- Phases (useShow.ts + `showPhase` in show.ts): `normal` | `waiting` | `ceremony`. closed → always normal; show
  waiting → waiting; show started → ceremony only in a page that has seen the waiting picture (`sawWaiting`, kept for
  the page's life), else normal: a reload after the start (or a page opened later) runs the normal wall. `known` is false
  until the first event arrives (or `ARCHIVE.firstWaitMs` 5 s passed: API down → normal), so a page opening in the
  waiting picture never starts the normal opening first. The waiting picture is the day of the ball (live + waiting)
  on every wall; in „Pred plesom" (open + waiting) only an admin preview shows it.
- Waiting picture (Wall.tsx `waiting`/`dark`; `WallScene.setWaiting`, overridden by both scenes): since feedback 2
  (2026-12-08) the flat map for the default wall and `?view=2d` (`wallView` in show.ts: `?view`, else '2d' while
  waiting, also in the first render, so no 3D scene is made for a frame; the waiting effect sets the cycle's view to
  '2d'): the whole world from above (MapScene's `world` box), still. `?view=3d` keeps the globe at base rotation speed
  (until feedback 2 the globe always, also over `?view=2d`). Nothing lit except Košice's star; counters, year, cards,
  archive and guest photos hidden, title visible, no QR (the QR rule under Ceremony); the guests' lights are collected
  (the form works) but not drawn (`setGuests([])`, so a light sent meanwhile stays hidden); the archive list is
  reloaded for the ceremony. A new map scene in the waiting picture starts on the whole world (`useGlobeScene({ wide
  })` → `new MapScene(…, { wide })`: not one frame of Europe close up, no zoom-out after load, also after the
  cross-fade from the globe); a map that has shown the evening or a ceremony („Vrátiť do dňa plesu"; `moved`) eases out to
  the world (`follow()`); an empty replay with R keeps it there. Waiting again after a start clears the scene from 3D or
  2D.
- The ceremony's start (`WallScene.faceStart`, since feedback 2): the map zooms from the whole world to `startBox()`
  around Košice over `START_ZOOM_MS` 6000 ms (map2d.ts; the maths in zoom.ts, tested: smoothstep easing, so it starts
  and lands standing still; the fitted scale geometric in the eased progress, about the one point that stays put on
  screen, so the zoom looks even and never kinks where the fit's binding axis changes; the stars' zoom geometric too).
  It rides the music's opening (3 s) into the first seconds of the intro sentence; the view then stays on the start box
  until the reveal widens it following the cooperation, as in every 2D opening. A reveal that begins during the zoom
  (the silent ceremony starts its timeline at once) does not reset the view: the zoom flies on and `follow()` widens
  from its end; „Vrátiť do dňa plesu" mid-zoom stops it where it is (`endFlight`) and eases out. No cross-fade delay and no
  `zoomIn` (`switched` is false). `?view=3d` keeps round 1's globe: it turns from wherever the waiting picture left it
  to `START_VIEW` (lat 38, lng 21 = the constructor's view: Košice in the middle, a little above the centre) in
  `START_TURN_MS` 2.5 s (`GlobeScene.faceStart`, during `holding` / the music's opening; a silent ceremony during its
  first seconds) and keeps still there (`parked`, not the waiting picture's base speed) until its reveal lets it turn
  (the rotation rule in „The wall"); `turnHome` brings auto-rotation back after the turn (`turnTo` still switches it off
  for good before the flat map). (Before round 1 the ceremony continued the turning globe and drifted ~0.8°/s from the
  start, so in a 3–5 min opening it showed the Pacific while only Central Europe was lit.) The cycle goes on from the
  map (until feedback 2 from the globe): the guests' finale, then the 2D hold (`CYCLE.holdMs`, counted from the
  ceremony's end as the globe's turns were), then the globe, as built. `?view=2d` and `?view=3d` keep their view after
  the ceremony (the `ceremonyPage` override, which sent a `?view=2d` page into the cycle after a ceremony on the globe,
  is gone).
- Ceremony (Wall.tsx; the one opening after the waiting picture, no cross-fade delay). The QR rule (since feedback 2,
  every view): the QR panel stays away from the waiting picture on until the guests' finale (`joinHidden` = `dark` ||
  `ceremonyRunning`; `.wall.waiting` / `.wall.ceremony`: 1 s fade, no pointer events, `aria-hidden`, no obstacle for
  cards or postcards: `joinAway`); a phone's „Pridaj svoje svetlo" button stays since the final review of 2026-12-09
  (guests send lights all through the day of the ball; it shows only at ≤ 760 px, never on the hall screen; until then
  it hid with the panel); „Vrátiť do dňa plesu" hides the panel again; a page in phase normal (reload after the start,
  status closed, a page that never saw the waiting picture) shows it as before; the technician's sound hint stays (round 1 hid them only during the
  ceremony). Since feedback round 1, from its start (`holding` included) until its end: no guest lights in the scene
  (useGuests gets no scene: the feed polls, nothing is drawn), the guests' counters (`.stat.guest`, both
  `LABELS.guests` Stats) at opacity 0 in their place, no guests' photos (PhotoMoments unmounted) and, since final
  review 2, no place cards (PlaceSpotlight unmounted while `dark` or `ceremonyRunning`; its 9 s first delay then keeps
  them off the guests' finale too: headless, the first card came 9.0 s after the end; before, one could come in the
  ceremony's tail, e.g. Quebec in video v3). It has ended when
  the timeline is through (`WallScene.timelineDone()`: the last year's slot with its archive photos, not only the last landing), the sentence
  speaking then has finished (`ShowAudio.speakingFor()` read once and capped at the longest sentence, `voiceWait`: the
  audio clock stops with a suspended context or a lost output, and a wait that read it until 0 never ended, which kept
  the guests, the QR panel and the cycle away for good) and `CEREMONY_TAIL` 1.5 s have passed. Then `armGuestFinale()`:
  the guests come with the summary (useGuests gets the scene; waited for at most `GUESTS_WAIT_MS` 4 s) and fly in at
  once as a finale of their own (`scheduleGuests(now)`: spread over `FINALE_SPAN` 6 s, stars ignite on landing,
  countries light up) while the QR panel and the counter fade in; guests' photos only after that finale. The cycle
  counts the map's hold from the end of the ceremony (the guests' finale flies at its start; on the globe it counted
  the turns). A silent ceremony keeps the same picture rules. With sound: music → `MUSIC_INTRO_MS` 3 s → the intro
  sentence (`manifest.intro`, once; also when it decoded only during the music's opening) → `SENTENCE_PAD` → the
  timeline (without an intro clip the timeline starts at 3 s as before; during the intro the map has zoomed in to
  Košice (the globe faces it) with only Košice's star: still `holding`, no counters, no year); a milestone year
  holds at least its clip + `SENTENCE_PAD` 0.6 s (`sentenceMinimum` → planYears
  minimum); an archive photo's sentence starts when its postcard starts to fly in (ArchiveMoments `onEnter`, right
  after the fly-in's `animate()`) and its slot = max(`ARCHIVE.photoSeconds`, clip + 0.6 s + leaveMs + gapMs) =
  `photoSlotSeconds` (a 3.95 s clip gives max(6, 5.85) = 6 s, a 7.12 s clip 9.02 s); the card is fully in for the slot
  − enterMs − leaveMs − gapMs (≥ 3.5 s; clamped at 0), so it leaves 0.6 s after its sentence (later at the floor),
  less the card's start delay. Silence between two photo sentences 1.9 s (more below a 4.1 s clip: the 6 s floor).
  Until feedback 1b the sentence started after `ARCHIVE.enterMs` and the slot counted enterMs too (7.05 / 10.22 s,
  3.1 s of silence). `yearHolds` sums the slots of the first 3 photos per year. A sentence plays only while the photo
  still has the caption it was recorded for (`sentenceFor`: a caption changed in /admin makes that photo
  silent until the audio is rebuilt). Each sentence and the music play once; later rounds (2D, 3D, the cycle) run silent
  with the normal timing. Music is lowered to 35 % (`DUCK`; down 0.3 s, up 0.8 s) while a sentence is spoken; it plays on
  under the guests' finale and fades out over `MUSIC_FADE_S` 3 s once that has landed (`GUEST_FINALE_SECONDS` =
  FINALE_SPAN + GUEST_LANDING = 7.82 s from the finale's start, and as long with no guests: `finaleSeconds` in show.ts,
  since 2026-12-09; before, a ceremony without guest lights faded right after the tail and cut the music's final chord;
  a fade never cuts a sentence: sentences bypass the fade node). Until feedback round 1 the guests were the
  reveal's finale and the music faded `FINALE_SECONDS` after the last landing (≈ 8.6 s, measured).
  If the audio is not unlocked at the start (Chrome without the flag, nobody clicked), the ceremony runs with today's
  silent timing instead of the show timing (no long silent holds). A start while the files still decode waits for them
  at most `SOUND_WAIT_MS` 4 s (the waiting picture stays, `holding`); the clips decoded by then set the timing and only
  they speak: a milestone or photo clip that decodes later stays silent (its slot was planned without it, so it could
  overlap the next sentence; until final review 2 it played), while the intro (it waits for its own length) and late
  music still play (late music fades in over 1 s, only before the reveal ends). No manifest or no decoded clip: silent
  timing.
- Sound on the screen /stena (unless `?zvuk=0`) and with `?zvuk=1` (`wantsSound` in lib/kiosk.ts; other pages never
  fetch audio). During the waiting picture the wall
  fetches `manifest.json` (`cache: 'no-cache'`) and decodes every clip (ShowAudio: one AudioContext, graph music →
  duck → fade → master, sentences → master; at most `MAX_TRACKS` 2 music tracks crossfaded 3 s). A click or key on
  the wall unlocks a suspended context. The technician's hint in the waiting picture (`.wall-sound-hint`, `soundHint`):
  „Zvuk: klikni na stenu" while the context is locked, „Zvuk: načítava sa…" while it runs and the files still load
  (since final review 2), „Zvuk: súbory sa nenačítali" when the manifest or every clip failed; no hint when all is
  well.
- Audio files: apps/web/public/audio/otvaranie/ (committed, ships in the web zip): `manifest.json` (`music: [{file,
  seconds}]`, optional `intro: {file, seconds, text}`, `milestones: { "<year>": {file, seconds, text} }`, `photos: {
  "<archive photo id>": {file, seconds, caption, text} }`; `parseManifest` drops entries without file/length,
  `keepClips` an intro that did not decode), `hudba-1.mp3`, `intro.mp3`, `m<year>.mp3`, one MP3 per photo. 38 sentence
  clips recorded with eleven_v4 on 2026-12-08 (1abaffb, 11ee17e; four again with the full name, see Texts): the intro
  17.76 s, 11 milestones 7.12–14.96 s, 26 photos 3.92–7.60 s, 4.31 MB; one per photo of the 26 production `/archive` listed at build time (27 were visible
  in /admin; /archive lists at most 3 per year and 1977 is at that cap; checked 2026-12-08: 26 listed in 20 years, all
  26 ids match the manifest). Photos added or captions changed in /admin later need a rebuild. `length` (offline, that
  production list of 2026-12-08) gives 365 s with the intro (3 + intro 18.4 + timeline 330.8 + tail 1.5 + guests'
  finale 7.82 + fade 3 = 364.5 s; 363 s before the full-name sentences, 394 s before feedback 1b, 269 s with the first
  texts, clips and end); the music (367.6 s, see Music) covers it: its final chord ends at ≈ 361.0 s, as the guests'
  stars land, and decays under the fade. A music shorter than the ceremony just ends early
  (silence under the rest).
- Texts: data/otvaranie-texty.json (voice, intro, milestones, photos by id with their caption; names included):
  rewritten and approved by the user 2026-12-08 (203b1c1: each milestone says its year in words and leads to the
  next, 2–3 sentences; the intro, 40 words, is the festive variant about TUKE's representative ball, 11ee17e).
  The lock data/otvaranie-audio.lock.json records which sentence was made from which text, so both PCs skip unchanged
  sentences. The voice spells abbreviations letter by letter (the user heard „T‑U‑K‑E" in the eleven_v4 recording,
  2026-12-08): the 2020 milestone and the photos of the library (60th anniversary), Brussels (Ulysseus) and the
  exhibition „Sedem desaťročí" say „Technická univerzita v Košiciach" instead (re-recorded the same day); write names
  out in full.
- Generator tools/otvaranie-audio.mjs (ElevenLabs; modes `voices`, `samples [--voices ids] [--model a,b] [--texts
  intro,1952,<photo id>]`, `build [--voice id] [--music file[,file]] [--force]`, `length [--archive url|file]`, `music
  --seconds n [--variants 3]`; header documents them). Key: `ELEVENLABS_API_KEY` only in the local `.env`, sent only in
  the `xi-api-key` header, never printed or committed. The key has no `voices_write`; library voices work by id. Speech
  is normalised to −16 LUFS, music to −20. Since feedback round 1: `build` renders the intro like a milestone to
  `intro.mp3` (+ `manifest.intro`); `length` = the music's opening + intro + pad + timeline + tail + guests' finale +
  fade, the wall's constants read from Wall.tsx and core.ts; `samples` renders each voice × each model × each text
  (`<n>-<voice>-<model>-<text>.mp3`, the texts file's voice settings); requests per model (checked in the ElevenLabs
  docs 2026-12-08, not by calling the API): eleven_multilingual_v2 as before (`language_code: sk`, which the docs say
  multilingual v2 ignores, + all settings), eleven_v3 `language_code` + only the stability snapped to its presets 0 / 0.5
  / 1 (Creative / Natural / Robust; similarity, speaker boost and speed are not available for v3; Slovak is one of its
  70+ languages; ≤ 5 000 characters); a with-timestamps request refused with 400/422 (not about the voice) falls back to
  the plain endpoint (speechEnd null). Testing without editing the texts file: a `--import` preload that patches
  `fs.readFileSync` (+ `syncBuiltinESMExports`) adds an intro in memory; `length --archive <file>` needs no network.
- Voice: Cassidy `56AoDkrOh6qfVPDXZ7Pt`. The user rejected Simona, Dušan and Andrej; Cassidy was found with
  `/v1/similar-voices` on a 36 s clip of last year's ball video (from 1:42), isolated with `/v1/audio-isolation`
  (Juniper `aMSt68OGf4xUZAnLpTU8` and Daniela `IZipF5JhqPlWzpduTV0E` were the next candidates). The user found the
  eleven_multilingual_v2 narration robotic (2026-12-08), compared samples of v2, v3 and v4 and chose eleven_v4:
  `voice.model` = eleven_v4 (sent like v2, its settings not handled specially; the model is in the lock's hash, so a
  change of model generates every sentence again).
- Music: Eleven Music, 3 variants asked for 280 s; the user chose variant 2 (`.data/otvaranie-hudba/
  hudba-202612081452-2-280s.mp3`, git-ignored, native PC; 260 s, 3/4 time at ≈ 81 beats/min, a bar = 2.229 s). It was
  first slowed by 6 % to 276.6 s (atempo 0.94); since the eleven_v4 narration (ceremony 363–365 s) it is lengthened by
  repeating whole phrases instead (2026-12-08, tools/otvaranie-hudba.py, numpy + scipy: `analyse` lists the smoothest
  bar-aligned jumps by the junction's novelty percentile and loudness step, `extend` jumps back with a one-bar
  equal-power crossfade). Two passages play twice (43.2–109.7 s: the first rise, build and breakdown; 160.9–198.8 s:
  the sustained part before the climax), the finale stays at the end, and atempo 0.9913 puts the final chord (it ends
  at 253.5 s of the original) at ≈ 361.0 s of the ceremony (`length` 364.5 − 3.5): `python tools/otvaranie-hudba.py
  extend <variant-2>.mp3 <out>.wav --bar 2.229 --jump 109.67:43.24 --jump 198.83:160.87 --tempo 0.9913` (260.05 →
  367.64 s; it was 0.9955 → 366.09 s for the 363 s ceremony before the full-name sentences), then
  `node tools/otvaranie-audio.mjs build --music <out>.wav`. Both junctions measure as ordinary moments of the track
  (novelty at its 47th and 61st percentile). For another ceremony length: `analyse <variant-2>.mp3 --gain <s>` suggests
  jump pairs; aim the final chord at `length` − 3.5 s (the fade starts at `length` − 3 s).
- Change a sentence, the intro or a photo: edit data/otvaranie-texty.json (a photo's caption there must equal its
  caption in /admin), `node tools/otvaranie-audio.mjs build` (only changed sentences are generated and cost credits),
  check `length` against the music, commit the files, `npm run build:tuke`, the user uploads the web zip (no API
  change, no migration).
- Verified 2026-12-08 (native PC, pane at 1280×720, `/?nahlad=1&zvuk=1&cycle=fast`, local DB; placeholder tones first,
  then the real audio with 4 local archive photos): manifest + MP3 200 during waiting; waiting shows only the globe and
  Košice, a light sent meanwhile not drawn; start → opening within ~1 s, camera continuous; music 1.7 s after the start
  (the 1952 sentence 3 s later), 11 milestone clips once each at their year, ducking 0.35 / 1 per sentence, fade ramp at
  97.8 s ≈ 8.6 s after the last landing, later rounds with no new sources; a photo's postcard entered at 10.96 s with
  its sentence at 12.16 s and left at 17.5 s (clip 3.95 + pad + leave; the timing before feedback 1b); a photo with an
  edited caption silent; a milestone and a photo sentence never overlap; waiting again from 3D and from 2D clears the
  globe; started + reload → 2D normal opening; manifest removed → „Zvuk: súbory sa nenačítali"; no long tasks at the
  start (one 59 ms mid-opening). The „klikni na stenu" hint could not be tested (the pane's AudioContext runs without a
  gesture).
  Real gaps were shorter than planned only where the pane dropped frames (22 fps).
- Deferred minors: smoke restore reads `show` from an earlier ev; the admin time uses the browser's time zone;
  useShow reuses `ARCHIVE.firstWaitMs`; `R` during waiting replays an empty reveal (on
  the map it keeps the world); hidden counters follow /live totals; a late postcard (> 0.6 s) can cut a sentence;
  no Web Audio → the hint never hides; Wall.tsx holds ~110 lines of sound state (could be a `useShowSound` hook);
  a duplicated sleep helper; ShowAudio untested; a manifest fetch slower than 4 s → silent ceremony without late music;
  a partly decoded music set plays only the decoded tracks; a redundant fadeOut(1) on cleanup; the texts file's
  `music[0].seconds` is unused; `length` ignores `--voice`; a music-only lock change was not re-measured; the
  `ShowManifest.music` type is not a 1–2 tuple. From feedback round 1: in the `live` scene the places/countries
  counters (guest totals there) stay visible during the ceremony (only the `LABELS.guests` ones hide); the QR panel
  fades in over 0.7 s (its own transition) and out over 1 s; a summary that never arrives leaves the finale armed (the
  guests fly in whenever it comes); `R` during the ceremony re-plans its end; a second `setGuests` during the guests'
  own finale lights everything at once; the guests' wait counts loop iterations, not time; the opening effect is
  ~100 lines with the ceremony state in 8 names (could be a `useCeremony` hook); no unit test for `timelineDone` /
  `armGuestFinale` / the armed `setGuests`; `const now = this.finaleArmed` naming; `firstFarLanding` counts places
  hidden by a group filter (round 1, its fix round and 1b were verified in videos v2/v3, „Open questions"). From
  feedback 2: the first archive postcard of a page stalls the picture ~0.5 s in a fresh Chrome profile (GPU shader
  compile, ~0.09 s warm; rehearse in the night's profile); the map's first frame is placed before `attachTitle` (one
  frame 57 px off at load or after the globe) and after the globe the map's area uses the globe's title fit (24 units
  higher; both pre-existing); the reveal's widening starts at full speed (`follow()` is exponential; pre-existing);
  the status set to closed during the waiting picture opens with a jump from the world to the start box (like `R`);
  „Pripraviť znova" mid-zoom steps the stars' size; `clamp()`'s local `fit` in map2d.ts shadows zoom.ts `fit`;
  show.ts type-imports `View` from the hook module useGlobeScene.ts; MapScene's waiting/moved/flight state,
  `follow()`'s flight branch and `MapScene.originPoints` have no automated test (headless probes only); on a phone the
  Košice exclusion can push a postcard down to scale 0.6 for the whole opening. From final review 2 (2026-12-09): a
  silent ceremony takes the archive as decoded when the waiting began (only the sound path reloads it at the start);
  in „Pred plesom" the red rehearsal line shows beside the disabled „Pripraviť znova" during the 6 s settle (gone
  with the rehearsal states, 2026-12-09 evening).

## The wall (/) – behaviour as built

**The cycle** (default without `?view`; Wall.tsx `CYCLE`, on site `?hold=<min>`, `?turns=<n>`, test `?cycle=fast` = 15 s
hold, 0.3 turns, 9 s fade): 2D opening → 2D hold 30 min → `fadeOut(20)` → cross-fade to the globe → 3D opening → 3 turns
(`GlobeScene.turns()`, counted from the camera azimuth after the opening) → `fadeOut` → `turnTo(Košice)` 2.5 s → cross-fade
to the flat map, which starts on the whole world and flies in to Košice (`zoomIn`, opening `delay` 4 s; the globe's 2.4 s)
→ again. useGlobeScene puts each scene into its own `.scene-layer` (base.css): on a view change the new one fades in
(2D→3D: the map shrinks to 0.8, the globe settles from 1.12; 3D→2D: 1.08 / from 0.92) and the old one is disposed after
`CROSSFADE_MS` (2.6 s); disposal calls `forceContextLoss()` (a new WebGL context every round). The QR panel fades out
before the view changes (`.wall.switching`), because 2D and 3D place it differently. `fadeOut` = the timeline backwards:
places go out in reverse landing order over 70 % of the duration (arc withdraws from Košice to the place, `aDeath` in
arcs.ts, then the star dims and shrinks, `aDeath` in stars.ts, then the country darkens), the guests' gold lights in the
last third; Košice's star stays; counters count down; `busy()` (revealing or fading/dark) keeps cards away. The guests'
lights are the finale of every opening: `setGuests` during a reveal (and `setCooperation` with reveal) schedules their
beams 0.8 s after the last landing, all within 6 s (`scheduleGuests`), stars ignite on landing (per-star delay from
`guestLanding`), countries follow via `nextGuestEvent` (the ceremonial opening keeps the guests away and flies them in
after its end instead: `armGuestFinale`, section „Ceremonial opening"). Verified 2026-10-27 at 1280×720: the whole fast cycle (2D → 3D →
2D), finale, fade schedule (832 → 0 on time), zoom-in (2000 → 240 units); a pane without focus runs at 1 fps, so counters
lag there (the playback PC's browser must stay in front).

Opening = **timeline 1952 → 2027** (~30 s), `GlobeScene.setCooperation(places, { reveal: true })`:
- Every year from `TUKE_FOUNDED` to max(current year, latest `since`) gets a slot: empty 0.09 s, else 0.16 s + 0.018 s per new
  place (max 1.6 s); milestone years at least 2.4 s (1.8 s until 2026-11-04). A place lands in the year of `since` (earliest dated cooperation),
  nearest first within a year; places without a year land in the last year. Beam launch = landing − travel
  (`beamSeconds = 0.6 + km/8000`); a beam may leave at most 3 timeline years before its landing year
  (`LAUNCH_WINDOW`: the year before is held longer), else far beams would fly through decades of quiet years.
  Total ≈ 54 s (≈ 37 s until the 1966–1989 milestones and the longer hold of 2026-11-04). If no place has a year, the
  reveal falls back to distance order over 24 s.
- Year counter + milestone caption (`MILESTONES` in packages/shared/constants.ts, sources in its comment: 1952 VŠT, 1966
  main building begun, 1969 Elektrotechnická fakulta, 1972 main building with the aula, 1977 Stavebná fakulta (1976 until 2026-12-08), 1985 first
  robotized workplace in ČSSR, 1989 students' strike, 1991 TUKE, 2004 EU, 2020 Ulysseus, 2027 75 rokov; each ~2.6 s on
  screen, 3 lines at 1280×720) at the top of the counters column (`.wall-year` inside `.wall-stats`); captions carry their own year
  („2004 · …") and stay 3.2 s; on phones only the year, top right. It fades 3 s after the last landing and leaves the layout.
- A beam flies on the GPU (arcs.ts): bright head with tail; when it lands the star flares (StarLayer birth time), the country
  fades in over 0.8 s, the counters (CountUp, eased every frame) follow the landings (scene notifies at most every 150 ms).
- After landing, light flows **both ways** (cooperation is mutual): first a pulse back to Košice, then out again, repeating.
- Rotation: during every reveal on the globe (a 3D ceremony and the cycle's 3D openings; since 2026-12-08, feedback round
  1) the target speed is 0 while every place landed so far lies within `NEAR_KM` 3000 km of Košice (Europe: before 1990
  only Miskolc, Praha, Budapest, Jena) and 30 % of base (`REVEAL_SPEED`) from `LEAD` 2 s before the first farther
  landing (`firstFarLanding` in timeline.ts, tested; eased as before); a replay (`R`), or a globe that turned more than
  10° while waiting for its data, first turns back to `START_VIEW` in 2.5 s. Until then it turned at 30 % from the start
  (~0.8°/s), which in a 3–5 min opening ended over the Pacific. After the reveal it eases up; afterwards up to 3× base
  over empty areas (Pacific), base where a few dozen lit places face the viewer, at most 1.6× while a card is shown. Base
  autoRotateSpeed 0.45. The flat map does not turn.
- Cards (PlaceSpotlight.tsx): none during the reveal; first card 4.5 s after the last landing; one per ~10 s (7 s shown) for
  a central place that stays visible; placement modes `margin` (free space next to the globe, preferred), `beside`,
  `above`/`below` (phones). Cards never cover the title text, counters, QR panel, buttons or their own place; coop cards show
  country, distance, institutions/links and the top 3 partners; guest cards the guest count. (The 2D map docks them, below.)
- Countries: per-country MeshBasicMaterial with fades; palette blue only: scene subject `[86,128,255,.42]`, other layer
  `[86,128,255,.2]`, unlit `[14,26,78,.55]`, Slovakia white `.55`. (A warm tint at low alpha rendered grey: don't.)
- Scenes (admin): `cooperation` (arcs + coop stars, guests beside) and `live` (cooperation arcs fade out, coop stars dimmed,
  guest countries lit); the guest arcs stay in both.
- Guest lights are gold, `GUEST_COLOR` `#ffb52e` in core.ts = `--warm` in base.css (the cooperation colours are all cool).
  Every guest place keeps a golden arc from Košice in its own ArcLayer (`guestArcs`, one draw call; `GUEST_ARC_STYLE`: steady
  light 0.35 instead of 0.02, gold from 6 % of the way instead of 30 %). A new light (live feed, max 8 animated per poll,
  450 ms apart) sends a beam along its arc (1.82 s, also for a known place); then the star ignites and the country tints,
  and light flows both ways. Places from the summary (page load, resync) get their arc without a beam, each at its own point
  of the pulse round (`spread(key)`). Guest stars: `whiteCore` 0.3 (stay gold), size 26 + 8·√count. Before 2026-10-20 the
  arrival was a 2.6 s globe.gl dash that vanished, which read as "no connection".
- Live feed: wall polls `/live` every 2 s (map 5 s), shared newest 60; own cursor; resync from `/summary` after a gap
  bigger than the window, every 5 min, and as soon as `live.totals.pins` differs from the lights the wall counted (summary
  count + new feed lights): a guest's undo or an admin's hide/show shows within seconds, and names that left the feed leave
  the „recent" list (useGuests.ts). Polling pauses in hidden tabs (`document.hidden`; override it when testing in the pane).
  Once the feed has answered, the counters and the event follow `/live` only (a resync's summary may be a moment older,
  so the counters never step back). A country chosen as a whole sits on its capital, so the summary can list two places
  with one key (Island + Reykjavík): `setGuests` adds their counts into one star.
- Guest form (/zapoj-sa): after sending, the main action is „Pridať ďalšie miesta"; undo is a text link „Zrušiť toto svetlo"
  (it deletes the lights, 15 min, same browser) followed by a notice in the form. It used to be a button „Vrátiť späť",
  which read as "back" (the user lost lights that way, 2026-10-20). The sent card says „Tvoje svetlo letí na stenu" /
  „… o pár sekúnd sa rozsvieti.", and on the day of the ball and during the opening „Tvoje svetlo je pripravené" /
  „Na stene sa rozsvieti po slávnostnom otvorení plesu." (lib/sent.ts, since the final review of 2026-12-09).
- Counters: the label's Slovak form follows the number on screen (CountUp `onShow`), e.g. 1 krajina, 3 krajiny, 86 krajín,
  1 svetlo hosťa.
- Layout: title fitted above the globe and faded when the globe is zoomed into it. The wall is a kiosk by default
  (`kioskMode()` in router.tsx, since 2026-10-27 when the user saw the top bar on the live production wall): no links,
  no comment button, no tooltips, cursor hides, screen stays awake; `?kiosk=0` shows the bar (other pages are kiosks only
  with `?kiosk`). `R` replays the opening. Phones (≤760 px): counters in one row with short labels, globe sized to end
  above them; in kiosk mode a full-width „Pridaj svoje svetlo" button (`.wall-join-phone`, while collecting) replaces the
  hidden QR panel, with `?kiosk=0` one row of buttons. The comment button („Pripomienka") shows only to a logged-in admin.
- The QR panel's code is the TUKE emblem like on the invitation (since 2026-11-16, the user: „tento QR kód ešte chceme do
  TUKE loga tak ako máme na pozvánke"): QrCode looks up the address in emblemQr.ts (made offline by
  qr/zdroj/wall_emblem.py for https://srdcom.tuke.sk/zapoj-sa/ and …/vestibul/zapoj-sa/; on localhost it shows the
  production code), silver gradient #fff → #ccd6f4 on the dark panel like the foil, min(1.6 × size, 22vh): 238 px at
  1920×1080 (2D panel scale 0.95 → 226 px, ~3.9 px per module; 3D 41 px clear of the globe), 158 px at 1280×720 (2D
  scale 0.75). The join URL now ends in a slash (`/zapoj-sa/`, no IIS redirect). An address with `?k=CODE` gets the
  plain code (generate an emblem for it with wall_emblem.py once the code is known), and `?qr=plain` forces the plain
  code (bigger modules) if the emblem reads badly from the hall. jsQR reads the wall look down to 105 px; OpenCV reads no
  emblem code (not even the invitation's).

## 2D view (`?view=2d`, added 2026-10-07 to compare readability; decision pending)

- MapScene draws the same wall on a Natural Earth projection (Antarctica left out): per-country meshes (triangulated from
  d3-geo projected rings, holes handled) using the shared country materials, outlines as one LineSegments, arcs bowing
  northwards (quadratic, same ArcLayer shader), stars with the same StarLayer (`sphere: false`), the golden guest arcs as on
  the globe (width 2.2; guest stars shrink less with zoom, ×1.5). The sea is a lon/lat grid whose vertex alpha fades out at
  the antimeridian and the far north/south, so the map floats in the night (the user disliked the hard cut-out edge:
  "okliestené").
- Europe must not burn white on the whole-world view: stars scale with zoom (`setSizeScale`, 0.55·zoom^0.4), rays 0.45
  (`setRays`), stars with many neighbours (within 16 units) are dimmer (`starDim`, faded out by `setDimAmount` when zoomed
  in), short arcs keep less steady light after landing (`arcGlow` 0.2 → 1 between 400 and 3 500 km; the beam stays full).
- No rotation. During the opening the view starts on Central Europe (12 % of the world's width) and only widens to hold
  Košice and every place whose beam is a third of the way there (+18 % padding), then shows the whole world. (The
  ceremonial opening's waiting picture shows the whole world and its start zooms in to that start over `START_ZOOM_MS`,
  section „Ceremonial opening".)
- Layout differences: on the flat map the bottom right is Australia, so the QR panel sits top right as a row (QR beside
  the text, `.wall.view-2d .wall-join`), beside the title and above the map's northern edge. How much room that corner has
  depends on the screen, so once the light has spread Wall.tsx scales the panel (`--join-scale`, 1 → 0.5 in 0.05 steps,
  transform-origin top right) until no lit place (coop + guests via `screenPoint`), the title text or a button lies under
  it (+8 px); it re-checks every 2 s and on resize, never during the opening. Measured 2026-10-20 (Russia shown): scale 1 at
  1920×1080, 0.95 at 1536×730 kiosk, 0.8 / 0.85 at 1280×720 kiosk / not (QR 120 / 95 px), nothing covered, also with three
  guest names in the list. (The old narrow column covered Yakutsk, Beijing, Kitami, Tokyo … below 1920×1080.)
  Since the title's capital R (2026-11-04, 8 px wider at 1280×720) 1280×720 kiosk gives 0.75; 1920×1080 stays 1
  (132 px between the title and the panel).
- Cards never cover the map (the user: cards over half the map). Like TV lower thirds / docked map panels
  (Flightradar24, Esri dock, Datawrapper callouts), `MapScene.cardDock()` offers the empty southern ocean south of 38° S
  between 52° W and 138° E (stars there narrow it); the card docks there as wide as the band (`--dock-w`) and the place gets
  a name tag (`.spot-chip`) instead of a leader line. PlaceSpotlight measures and steps down: `dock` (two lines: group,
  name, country / numbers, top partners; 1920×1080, 1280×720) → `compact` (one line; 1536×730) → `tag` (name tag with the
  main number only; `cardsFloat() = false` on the map, phones). The globe keeps floating cards (`cardDock() = null`).
- The nav has a 2D/3D switch (full page load). `/porovnanie` shows both in 1920×1080 iframes, scaled, restartable together.
- Measured: 2D p95 frame 4.3 ms, longest 8.4 ms (lighter than the globe).

## Performance lessons (measured 2026-10-06)

- Never re-colour countries with `globe.polygonCapColor(...)` during animation: globe.gl rebuilds all polygons (50–60 ms long
  tasks). Use the per-country materials in scene.ts.
- Never add arcs one by one through `globe.arcsData` during the reveal (one mesh each, frame spikes). Cooperation arcs live in
  ArcLayer (one draw call), the guest arcs in a second one; globe.gl's own arc layer is unused.
- Result: draw calls 2 221 → 568, triangles 700k → 114k, longest frame 92 ms → 13 ms, no long tasks during the opening.
- Guest arcs (2026-10-20, 300 guest places): +1 draw call, rebuild on an arrival 1 ms, summary load 5 ms, render CPU 4 ms
  (globe) / 2.4 ms (map).
- Load test 2026-10-27 (native PC; script in the session scratchpad: 450 simulated guests start within 20 s, each opens
  the gate and the event, searches 2× per place, sends 1–3 places, ~700 lights): every request answered (no 4xx/5xx),
  POST /pins p50 23 ms / p95 52 ms / max 83 ms warm (p95 1.3–2.1 s while the 3D wall rendered on the same PC), peak 75–141
  lights per 2 s. The wall (3D, 1920×1080) stayed at 48–69 fps without long tasks: `setGuests` 8–9 ms, `renderGuestArcs`
  ≤ 7 ms; bursts over the 60-light window resync from the summary (lights appear at once, no beams). Production reads
  (read only): 50–90 parallel requests (gate, event, live, search) p95 ≤ 241 ms. The guest form loads ~75 kB (brotli);
  the globe chunk (0.8 MB) only on the wall and /mapa. Not tested: writes on the TUKE server itself.
- Gate polling (every open page every 10 s while in front, since acc353b), measured on production 2026-11-03 (read only,
  from the native PC on the TUKE network, scratchpad gate_load.mjs): 100 req/s for 30 s (= 1 000 open pages) and
  250 req/s for 15 s (= 2 500): every answer 200, p50 2 ms, p95 3 ms, p99 18 / 22 ms, max 99 / 144 ms, health fine after.
  The database sees at most one event read per 2 s per venue whatever the number of pages; hidden tabs and locked
  phones do not ask; after a switch each open form/onboarding loads the event once (spread over the 10 s).

## Verifying in the browser pane

- The pane is portrait (~560–690 px wide), so its native size gets the phone layout. Use `resize_window` (1280×720, 1536×730 =
  laptop at 125 %, 1920×1080 = wall); large emulated sizes come back as tiny screenshots, so check layout numerically
  (`getBoundingClientRect`, `Range` rects of the title text) rather than by eye.
- If the pane is hidden, rAF drops to ~1 fps and live timing tests are meaningless: measure fps first. Workaround: replace
  `requestAnimationFrame`/`cancelAnimationFrame` with 16 ms timeouts, then remount the wall by SPA navigation
  (`history.pushState` + `popstate` to `/o-projekte` and back) so the new scene uses them. A hidden pane also delivers no
  ResizeObserver callbacks: after `resize_window` call `renderer.setSize(el.clientWidth, el.clientHeight)` + `placeCamera()`.
  On 2026-10-27 the pane reported `document.hidden` whenever no tool was acting on it and throttled page timers to 1 s:
  a dedicated Worker (`setInterval` → `postMessage`) drove timers and rAF at full speed, but rendering the 3D wall that way
  in the hidden pane hung the renderer after a few minutes (close the tab). Do not dispatch `visibilitychange` after
  patching the timers: usePoll then starts a second poll chain (its old timer cannot be cleared).
- Visual check without screenshots: render the scene, draw the canvases into a 2D canvas, add the DOM as an SVG
  `foreignObject` clone with inlined computed styles (remove `<style>` from the clone, else CSS animations keep cards at
  opacity 0; skip animation/transition/opacity/filter/backdrop-filter) and POST the JPEG to a tiny local receiver
  (python http.server on 127.0.0.1). Web fonts fall back there, so text may overlap in the picture but not on screen.
- Reach the scene from JS: walk React fibers from `#root`'s `__reactContainer$…` key and pick the object having
  `coopStars`, `guestStars` and `globe` (production minifies class names). Perf: rAF frame-time stats +
  `PerformanceObserver({ type: 'longtask' })` + `scene.globe.renderer().info.render.calls`.

## Data (data/README.md has the details)

- Dataset 2026-11-04+6a6c8a7d (= 2026-10-20+aeb9797b plus the 1966 Miskolc agreement): 832 places (cities merged within
  15 km), 2 118 institutions, 2 559 links, 86 countries on the globe. A full build_dataset.py run on the native PC differs
  from the published file in 16 unrelated links (12 institutions, 5 cities: KU Leuven, Tallinn, Turku …; the published
  file was built on the Docker PC), so the Miskolc link was patched into the published JSON exactly as the builder writes
  it (city links, stats, generated; CSV regenerated by the builder's own code: one new row). Find the cause before the
  next full rebuild. Russia and Belarus are shown since 2026-10-20 (the user's decision; 43 institutions, 24 places; until then they
  were hidden as politically sensitive): `HIDDEN_COUNTRIES` in scripts/build_dataset.py is empty. The DB column
  `countries.is_hidden` and the API filters on it exist but the seed never sets it.
- build_dataset.py checks source coordinates: points shared by institutions of different cities, far from other
  institutions of the same city or from the cached city are re-geocoded; a point > 50 km from its city is replaced when
  confirmed (another institution of the city nearby, or a default point far from 2+ of its cities). 25 fixed on 2026-10-20,
  e.g. Tashkent for 4 Russian partners of one Erasmus+ KA2 project, a Greek federation in India, Purdue in Louisiana,
  Luleå/Umeå at Stockholm, DLR Köln at Berlin, Milano/Bologna at Rome. Place name = the most common city regardless of
  spelling, written with diacritics when any source has them (München, Poznań, Łódź); Italian province suffixes dropped.
- `since` (start year) on 2 326 links / 782 places, 1966–2027: first joint publication (OpenAlex, all years, works with
  ≤ 15 institutions; scripts/openalex_first_years.py), start of the earliest shared EU project (CORDIS), first Erasmus
  nomination (agreements themselves are undated), dates from contracts/projects/CEEPUS. It is the earliest evidence, not
  necessarily the true start. Earliest: Miskolc 1966 (the first agreement, signed by both rectors; University of Miskolc
  press release of 19 Nov 2015, in researched_manual), Praha 1980, Budapest 1982, Jena 1984. Nothing else before 1980 found
  online (searched 2026-11-04); the printed anniversary books and the TUKE archive may have more.
- Rebuild: run the scripts in the order in data/README.md, then `python scripts/build_dataset.py`; then import it with
  `npm run db:seed -- --env .env.tuke` (nothing imports on deploy any more) and redeploy the API (it carries the snapshot).
  Sources and tricks: Wayback snapshots of erasmus.tuke.sk, EWP HEI registry, CORDIS CSV, OpenAlex `I183764125`,
  crz.gov.sk, keep.eu, ceepus.info.

## History

- 2026-10-06: 0c71d06–9e728a4 initial app on Vercel + Neon; 38ffaa8 live feed, place cards, faster rotation over oceans;
  7484cb4/a900948 card placement, blue guest countries; bcbc65a smooth GPU reveal, mutual light; 630c781 count-up counters;
  09d2c0f no cards during the opening; 1eb2faa phone layout (tag `pred-casovou-osou`); 1c00003 start years in the dataset;
  bebc50d opening as the 1952–2027 timeline; c5e0f22 this file; f9744e8 2D view + /porovnanie.
- 2026-10-07: 2D calmer (soft sea edge, dimmer dense Europe, short arcs glow less), cards docked as a lower third,
  `setCooperation` always clears star births, year counter box fits the year (96b7446 = tag `pred-mssql`).
- 2026-10-20: the user moved the official deployment to TUKE (hosting requested from TUKE IT; Plesk sites + MS SQL database).
  0b4d69d MS SQL port (Kysely + tedious, T-SQL migration, MERGE seed, CORS, Vercel Git deploys off); 1684f04 IIS build;
  0628a06 docs; de9b76e api-smoke; TUKE DB migrated + seeded; 9d0a37c no web.config dependency (route folders,
  App_Data\.env, iisnode.yml); f980fd7 Node 18 + /app.js path info; 9a3e639 fallback error messages; then docs. Production
  went live the same evening (verified: health up, CORS, preflight, wall timeline, place detail, search). Branch merged to main.
  Later that evening the second PC (Docker PC) pulled it: `npm ci`, local SQL Server 2022 in the Docker container
  `ples-mssql`, ples_dev migrated + seeded, api-smoke passes; README got the Docker variant (B), this file the two-PC notes.
  Then, at the user's request, Russia and Belarus went on the map (the About page no longer says they are left out), with a
  coordinate check and diacritic place names in build_dataset.py: dataset 2026-10-20+aeb9797b (832 places, 86 countries).
  The 2D QR panel became a row that scales itself so no lit place lies under it on smaller screens. Guest lights became
  gold with a lasting golden arc from Košice (beam on arrival, then light both ways) on the globe and the map.
  00f355d deployed the same evening (API + web; verified: health and /build.txt 00f355d, /globe 2026-10-20+aeb9797b from the
  DB, new snapshot served, bundle has the fallback messages, `--join-scale`, the gold and the guest arcs, About text without
  RU/BY, wall 3D + 2D running with API 200 and no console errors). The user then tested guest lights on production:
  the golden arc to Niger worked, but „Vrátiť späť" deleted the light and the wall kept showing undone lights until the
  5-minute resync; fixed (undo link + notice, resync on a count mismatch, counter grammar).
- 2026-10-27 (native PC, after fast-forwarding main from 5a9dd1f to ff62be7): the user asked how the database stands and
  decided the ball's data must stay completely separate from the lobby's, with the lobby at /vestibul. Tag `pred-vestibulom`,
  then the venues (section above): second database per venue in the API, /vestibul pages, `--venue` for migrate/seed/smoke,
  db:dev-setup with both databases, README „Vestibul: druhá databáza". Local ples_dev re-seeded (dataset 2026-10-20+aeb9797b),
  ples_vestibul_dev created. Production still ran 00f355d (6abb1f4 had never been uploaded), so the next upload carries both.
  8c9a61e pushed, zips built. The user then created the lobby's TUKE database with its own login (keys in .env.tuke); a
  read-only check passed, the keys were renamed to MSSQL_VESTIBUL_*, and with the user's OK it was migrated and seeded.
  The user uploaded both zips and added the lobby lines + SESSION_SECRET to App_Data\.env; that edit dropped WEB_ORIGIN
  and ADMIN_PASSWORD (web without data, admin 503), both restored. Verified on production: health 8c9a61e with both
  databases up; CORS and preflights (204) in both venues; /vestibul ran the whole timeline (86 countries, 832 places,
  2 118 institutions; QR → /vestibul/zapoj-sa); /vestibul/zapoj-sa loads the event and searches places; the ball's wall and
  form; /admin and /vestibul/admin show the login (401).
  Then the user asked for the pre-ball onboarding + gate (section „Before the ball"), the 2D/3D cycle as the ball's
  default wall (section „The wall") and the lobby switched off. Tag `pred-onboardingom`; built and verified locally
  (api-smoke both venues, the gate as visitor and as admin, onboarding submit, teaser, the fast cycle in the pane).
  Later the same day, at the user's request, 361 test lights went to production (170 submissions from the pane, 120
  places; the wall kept 60 fps at 1920×1080) to be deleted when the user says so. The user then asked whether ~450 guests
  at once would bring the site down: load test (section „Performance lessons"). It found the browser answering the wall's
  resync with a summary up to 30 s old (`stale-while-revalidate`): during the burst the counter fell from 484 to 261 and
  lights left the wall for a while. Fixed (no SWR on the feeds, `cache: 'no-store'`, summary shared 2 s instead of 5 s,
  counters follow /live), the light limit per address 300 → 2 000, and a country's lights now add up with its capital's.
  b643def deployed and verified. The user then switched „Pred plesom" and still saw the map on srdcom.tuke.sk until
  deleting cookies: the admin session opened every page. Since then the admin sees what the guests see, every page only
  in the opt-in preview from /admin (section „Before the ball").
  Then the user asked for guests' photos on the form and as popups on the wall (section „Guests' photos"): tag
  `pred-fotkami`, migration 0004 on ples_dev and ples_vestibul_dev, built and verified locally; 23b7721 pushed, zips built.
- 2026-10-28: with the user's OK migration 0004 on both TUKE databases (production kept running on API b643def); the
  user uploaded 23b7721 (API + web), verified on production (section „Open questions").
- 2026-11-03: the user tested a photo from the phone on production; then, at the user's request, every guest light (362)
  and photo (1) of the ball was deleted on production (attendance kept). Then, at the user's request, open pages follow a
  switch in /admin without a reload (the gate polled every 10 s, section „Before the ball"): acc353b, uploaded by the user
  and verified the same day (health and /build.txt acc353b, both databases up; /app.js/api/gate and /vestibul/gate carry
  `status` and `changed` with CORS and `no-store`; the production onboarding in the pane asked /gate at 8 s and 18 s,
  200, no console errors). Production then: „Pred plesom", photos „Hneď na stenu", no lights, no photos.
  Then the invitation QR codes (folder qr/): the printer's first draft of the invitation pointed to tuke.sk/ples. Codes
  for https://srdcom.tuke.sk/onboarding/: plain, with the emblem in the centre, and shaped as the TUKE emblem (QR v5-L on
  the emblem's 19×19 grid at 3 modules per cell, the emblem's lines solved into the code over GF(2), the rest of the
  shield filled with decorative modules, fake finders rejected); 13 A6 mockups, foil plates, a stress test with jsQR
  and ZXing (black emblem 11 of 13 conditions, foil 8–9, plain QR 12). Sent to the organisers for the printer.
  The user then chose qr-erb and qr-erb-negativ as final: qr/final has them as vector PDF 1:1 (100 % K, written from
  the SVG paths), SVG and PNG (2730 px), with the colour mockups on the blue card and a ZIP for the printer's chat.
  Checked: Poppler's render of the PDF = the grid, both readers at 200–2730 px, narrowest gap 0.37 mm at 50 mm.
  A variant for the main page https://srdcom.tuke.sk/ was generated that afternoon but dropped: the printer had
  already got the /onboarding/ codes (the user, 2026-11-04), so qr/ holds exactly the printed version.
- 2026-11-04: the user scanned the main-page variant with „Ples prebieha" and saw the map with „Pridaj svoje svetlo",
  and took it for the printed code. Checked locally (status live, phone size): the printed /onboarding/ shows the
  attendance form, and the link „Ples práve prebieha: pridaj aj svoje svetlo →" only at the bottom; / shows the wall.
  The user keeps it as it is (no redirect /onboarding → /); qr/final and its scripts committed.
  Then text edits from the organisers' consultation: the wall's title „Rozsvieťme mapu sveta" (capital R), the
  onboarding's heading „Potvrď svoju účasť na plese TUKE 2027" and intro „Z Košíc sa už 75 rokov šíri svetlo ku
  všetkým miestam sveta, s ktorými TUKE spolupracuje a v túto noc sa rozsvietia aj miesta, kde si bol/a ty." (no
  comma after „spolupracuje"; non-breaking spaces after its one-letter words, the first in the app). Checked locally:
  phone 375 px (heading 2 lines, no one-letter word at a line end), wall title 1 line on the phone.
  53bdb76 uploaded by the user (web and API; the API code is unchanged since acc353b) and verified: /build.txt and
  health 53bdb76, both databases up; the production onboarding at 375 px shows the new heading (2 lines) and intro
  (3 lines, no one-letter word at a line end), /gate and /events 200, no console errors; the Wall chunk carries
  „Rozsvieťme mapu sveta" (the wall itself is hidden from visitors while „Pred plesom").
  Then, at the user's request, the user's test light on production was deleted (Moscow, 2026-11-03 09:21 UTC; a
  script with `--env .env.tuke`: dry run first, then that one submission by id in one transaction, audit
  `lights_delete`); the ball photo of 2026-11-03 09:15 UTC and the 2 attendances stay. /summary and /live: 0 lights.
  At that moment the ball was „Ples prebieha" (the user switched it at 08:15 UTC), photos „Hneď na stenu".
  Then, at the user's request, that ball photo too (dry run, then by id in one transaction, audit `photo_delete`):
  gallery 0, /live photos 0, its JPEG and thumb 404. Production then: no lights, no photos, 2 attendances.
  Then, to fill the empty years (the user: „strašne hluché miesta"; only Praha 1980, Budapest 1982 and Jena 1984 lit
  before 1990): two research rounds (no freely licensed historical photos online; TUKE's own sets, see Open questions),
  milestones 1966, 1969, 1972, 1976 (now 1977), 1985 and 1989 with sources, MILESTONE_HOLD 2.4 s, and the 1966 Miskolc agreement as
  the first light (dataset 2026-11-04+6a6c8a7d, patched in). Local wall test (2D, 1280×720): Miskolc lands first (1966;
  Hungary lit, 1 country / 1 place / 10 institutions by 1972), each milestone ~2.6 s on screen, the opening ≈ 54 s. The
  first run showed the old dataset: the browser answered /globe from its cache (stale-while-revalidate), so the web now
  revalidates /globe at every load. fee9789: both TUKE databases seeded with the user's OK (2026-11-04+6a6c8a7d, ~55 s
  each; the seed left the event status alone) and both zips uploaded by the user. Verified: /build.txt and health
  fee9789 with both databases up, /globe 2026-11-04+6a6c8a7d (before 1990: Miskolc 1966, Praha, Budapest, Jena), CORS
  and preflight 204, /admin/me 401, the bundle carries the milestones and fetches /globe with no-cache. The wall itself
  stays hidden while „Pred plesom" (the pane has no admin login; the user can look through „Náhľad stránky").
- 2026-11-16 (Docker PC, after fast-forwarding main from ff62be7 to 45c9d42): the user presented the live site
  (production „Ples prebieha" since 13:52 UTC with two photos: a place photo in Rabat, Maroko, and a ball photo) and
  found the 3D globe bad: right after its opening a photo came and the globe went back to the start, again and again,
  never reaching America (2D was fine). Cause: `showPlace` stopped the globe and turned it to each photo's place
  (Europe / North Africa), then restarted it from speed 0; with an older photo every 40 s it never got round, and the
  3D phase lasted far longer than its 3 turns (turns() counted only the auto-rotation). Fixed in the web only (section
  „Guests' photos": the globe never stops or turns for a photo, photos wait for their light to come round). Verified
  locally; the Docker PC's ples_dev got migrations 0002–0004 and dataset 2026-11-04+6a6c8a7d that day.
  4c1551c deployed by the user and verified (section „Open questions"). Then the user asked to purge the production
  entries and switch to „Pred plesom" (handed to its own session: the TUKE SQL Server needs the VPN from the Docker PC)
  and for the wall's QR in the TUKE emblem like the invitation (section „The wall", Layout).
  The purge (with the user's OK, after the user connected the TUKE VPN; dry run first, script in that session's
  scratchpad, nothing committed): one transaction on the ball's TUKE database deleted the 1 guest light (Maroko), the
  2 photos (Maroko and the ball) and the 2 attendance confirmations (of 2026-10-27 and 2026-11-03, test entries), wrote
  4 audit rows, and set the status to open („Pred plesom", 18:17 UTC); feedback (0) and the older audit stay, photo
  mode stays auto („Hneď na stenu", the user's choice). The lobby was left alone (switched off; this PC's .env.tuke
  has no MSSQL_VESTIBUL_* keys, so its content was not read). Then 4088419 (the emblem QR) uploaded by the user.
- 2026-12-01 (native PC, after fast-forwarding main from 45c9d42 to 3b7d187): the organisers asked (forwarded by the
  user) that a guest who confirms attendance then sees the basics of the ball; the user gave the facts (Hilton Košice,
  23 January, black tie; arrival 18:30–18:45 from the organisers). Built as the ball info on /onboarding (section
  „Before the ball"): 01c99c7, plus ac3b319 with the fixes from an independent review (titles in the greeting,
  one-letter words, „PhD..", a 24 px overflow of the form at 375 px). Verified locally in the pane (375 px: first visit,
  confirmation, remembered browser, closed, live, API down); the user uploaded both zips (section „Open questions").
- 2026-12-08 (native PC): the first invitations had gone out; the user asked whether everything works and whether the
  logs are fine. Read-only check, nothing changed: health and /build.txt ac3b319 with both databases up, gate
  `onboarding`, CORS and preflight 204, /admin/me 401, the invitation's /onboarding/ 200 (without the slash and over
  http 301), DNS A + AAAA, complete certificate chains; the production onboarding in Chrome without console errors
  (form not sent). The ball's TUKE database (SELECT only, aggregates only, scratchpad script): see „Open questions";
  admin logins on 7 and 8 December, no failed login since 2026-11-16. Plesk (the user logged in, „only srdcom"):
  iisnode logs without errors, no IIS access logs, both certificates renew automatically (section „Production").
  Then, at the user's request, the API logs rejected writes and server errors (one line each, section „Production"),
  iisnode.yml keeps the logs about six weeks, and build:tuke no longer deletes deploy/backups (the November backups
  were already gone). Verified locally: api-smoke passes for both venues on the source API and on the Node 18 bundle
  (also /app.js/api), the log lines carry no address, device or name; a thrown error logs its stack once a minute and
  a line per request, a GET 503 a line. 8790f46 uploaded by the user and verified (section „Open questions").
  Then the Stavebná fakulta milestone moved to 1977 („Vzniká Stavebná fakulta"; the faculty turns 50 in 2027, fcc88c5).
  Then, at the user's request, historical photos for the empty years: research on Facebook/Instagram/LinkedIn (the
  user's login), Haló TU, faculty pages (candidates in `.data/fotky-milniky-kandidati.md`), and the archive photos
  feature (section „Archive photos in the opening") on branch `archivne-fotky`.
  Then, at the user's request (organisers wanted music and spoken info), the ceremonial opening with music and
  narration (section „Ceremonial opening with music and narration") on branch `slavnostne-otvorenie`: the waiting
  picture + „Ples práve začína" in /admin (migration 0006), narration (voice Cassidy, 37 clips) and music generated
  with ElevenLabs and served as static files; built and verified locally, not deployed yet.
  Then the user watched a recording of it (feedback round 1, code only): the ceremony turns to Košice at its start and
  every 3D reveal stays on Europe while the light is near; no QR panel, guests' lights, counter or photos until the
  ceremony has ended, then the guests fly in as its finale; a slot for an intro sentence before the timeline; the
  generator takes the intro and eleven_v3 (`samples --model … --texts …`); the admin hint mentions the QR code.
  Then the texts were rewritten with an intro and approved by the user, and the narration recorded with eleven_v4
  (38 clips; 203b1c1, 1abaffb, 11ee17e). Then a fix round (the wait for the last sentence read once and capped,
  `voiceWait`) and feedback 1b (the user: „too many silent places"): a photo's sentence starts with its postcard's
  fly-in, `length` 394 → 363 s. Then the music (variant 2) lengthened to 366.1 s by repeating two phrases
  (tools/otvaranie-hudba.py) instead of the 6 % slowdown. Then video v2 of the whole ceremony (local, the 26 photos;
  timing as planned, see „Open questions"); the user heard „TUKE" spelled letter by letter in four sentences: they say
  the full name now (re-recorded, +1.8 s), and the music was re-fitted (atempo 0.9913, 367.6 s); video v3 sent.
  Then feedback 2 (the user, after video v3): the waiting picture and the ceremony on the flat map (the whole world
  from above, the zoom in to Košice at the welcome, widening with the cooperation), the 2D/3D cycle only after the
  ceremony, no guests' QR code before its end (1cf8dcb, 7a5a435; the admin hint's verb ca4e2a1). Headless probes
  of the build found archive postcards over Košice's star on the zoomed map (the only light there until 1966):
  they keep clear of it now, also of its way during the zoom (0d02e6f). Then video v4 (see „Open questions").
- 2026-12-09 (native PC): the user asked to prepare the deployment („Áno, priprav"). A second whole-branch review
  (opus, 2c9c3d9..ad752d7: 0 Critical, 0 Important, 8 Minor) found one realistic chain for the night: a rehearsal
  left in `started`, a hurried „Pripraviť znova" + „Ples práve začína" (or a double-click), then late audio → no
  ceremony, or two voices at once. Its Minors 1–3 were fixed as Important, with 5–8, in 8d620f8 (the admin card's 6 s
  settle and its rehearsal line, /live dropped on the PATCH, only planned clips speak, no place cards during the
  ceremony, „Zvuk: načítava sa…"); a scoped re-review found nothing new. Checked on the dev server with headless
  Chrome (the card, real double-clicks, a silent ceremony) and api-smoke (142 / 138). Merged into main (fast-forward,
  tag `pred-otvorenim`). With the user's OK migration 0006 then ran on both TUKE databases (counts unchanged; the
  ball's event `waiting`, the lobby's `off`) and the user uploaded 2dc62ca: verified on production, the sound also in
  a real Chrome (section „Open questions").
  Then the user asked whether the app has a state machine (no formal one: status and show were two values with
  separate buttons) and decided on one: the invitation QR is also printed on the table programmes, so from the start
  of the ball it must lead to /zapoj-sa; before the ball guests must not see the wall; on the phone only „Ples práve
  začína". Built as the night state machine (section „The ball night as a state machine") on branch `stavovy-automat`
  (spec and plan in docs/superpowers), with the cheat sheet „Stavy plesu TUKE" rewritten for it. A whole-branch
  review (opus) found that a preview wall in „Vypnuté" backed off to 30 s and so could miss `waiting` before a start
  soon after „Zapnúť"; fixed together with two Minors re-graded by effect (72676b0). Merged into main (fast-forward,
  tag `pred-automatom` = 9fee15f = before) and the user uploaded 79a851d: verified on production (section „Open
  questions"); the cheat sheet „Stavy plesu TUKE" republished for it. Then the first „Skúška otvorenia" on
  production: silent for the user, with sound in the user's Chrome (section „Open questions"). It showed the music
  fading early without guest lights: fixed with `finaleSeconds` (the music keeps the finale's 7.82 s). 43d1db9
  (web only) uploaded by the user and verified the same day (the „Production" bullet in „Open questions").
  That evening the user planned the first full night test and rejected two parts of the machine: no admin login on
  the PC that plays the screen at the Hilton (the big screen opens srdcom.tuke.sk and waits for the signal from the
  phone) and no rehearsal states (tests run as the real night at an hour when nobody registers). Rebuilt as the day
  of the ball and the screen /stena (section „The ball night as a state machine"; spec and plan
  `2026-12-09-den-plesu`, branch `den-plesu`, tag `pred-dnom-plesu` = cdb84d4 = before): eed71f3, b2ede9f. A
  whole-branch review (opus) found the guest form promising „o pár sekúnd" on the day of the ball; fixed together
  with two findings re-graded by effect, the phone's join button on `/` and the wake lock after a hidden page
  (ef9c96c).
  Later that evening (Docker PC, main fast-forwarded from 3b7d187 to c939e0a, 77 commits): migrations 0005 + 0006 on
  the Docker PC's ples_dev (the seed was up to date), and the 26 archive photos of production's public `/archive`
  copied into ples_dev with their production ids (scratchpad script; the manifest keys the photo sentences by id, so
  the local ceremony speaks all 38 sentences). The user tested the whole night locally over the home network (phones,
  the PC's Chrome, a Samsung TV's browser): the device-id fix for plain http (5d77292); both screens silent at the
  start (no gesture on the page), the same flow with a click played everything; hence the USB launcher (section „The
  ball night", branch `platno-spustac`, merged into main as f9b55bb). The user uploaded both zips of f9b55bb (with it
  the rebuilt night, which had not been on production yet): verified (the „Production" bullet in „Open questions").
- 2026-12-20 (Docker PC): the user found the production onboarding showing „Server je nedostupný" and the console
  reporting a missing Access-Control-Allow-Origin on /app.js/api/gate and the event. Every URL of api.srdcom.tuke.sk
  answered Plesk's 404 page (12 579 B, no nosniff, so not from Node), its static files included; the web was fine. In
  Plesk (the user's Chrome, read only): the files of f9b55bb in place, hosting settings unchanged (document root
  /api.srdcom.tuke.sk, SSL + redirect), IIS settings without IP restrictions, Node.js „Running", iisnode logs with
  normal starts until 09:50 UTC that day. Plesk's site preview (a local request: IIS shows detailed errors) named the
  cause, 404.0 from RewriteModule at BeginRequest for /app.js/api/health and for existing files, and the Plesk change
  log the rule (18.0.81 Update 5, section „Production"). The logs also showed the server's maintenance of 2026-12-17
  (08:41 UTC SQL Server „script upgrade mode", 09:06 UTC no connection: ~25 min of 500s, then fine); the last logged
  /app.js/api request is from then, so the outage began between 2026-12-17 09:06 and 2026-12-20 09:52 UTC (most
  likely with the certificate renewal of 2026-12-19, when Plesk rewrites the site's configuration; not proven).
  Guests could not confirm attendance meanwhile. Fixed in e31fb4c without a server change (the API path in the query
  string): api-smoke 166/166 locally through /app.js?/api and /app.js/api on the dev API and on the bundle (Node 24,
  no Node 18 on this PC), the web built with that base in the pane (gate, event, preflight 204, attendance 201). The
  user uploaded both zips the same day: verified (section „Open questions").

- 2026-12-22 (Docker PC): the user asked for notification mails (section „Notification mails") through TUKE's emailer,
  tested locally first; then for the guests' names in them. On the way the API got a fix for a crash on a lost database
  connection. Then the user installed WinSCP, made two FTP accounts and asked to deploy with them: deploy:tuke (section
  „Production"). The user saved the accounts with it and 0bc6866 went up that way (section „Open questions").
  Then the user had the notice about the outage taken off the onboarding again (e8a191b, deployed the same way), and
  switched the mails on (App_Data\.env); both kinds arrived.
  Then the organisers asked for the ball's logo in the mails and the user for the ball in the guests' calendars:
  f492799, deployed the same way (sections „Notification mails" and „Before the ball"). The entry ended at 23:59 until
  the user gave the end of the ball, about 5 in the morning (04f167c, on production six minutes later).
  Then guests asked for something official: the e-mail address in the form and a confirmation to every guest (section
  „Notification mails", „The guests' confirmation"; migration 0007).
- 2026-12-29 (Docker PC): the bursar wrote that the calendar does not work on their iPhone. Production served the file
  correctly; on the user's iPhone the view showed only „Delete Event", because the ball was already in that calendar
  (confirmed by the user, adding it works in Safari). Hence the hint (section „Before the ball"). What the bursar saw
  is not known. The bursar also wants the guests to come from about 18:15 (see „Open questions").
  Then the user got two test mails of the guests' confirmation, the second one with a page between the mail and the
  calendar, which the user did not like: the calendar link leads to the file again (section „Before the ball"). A third
  one carried the ball as an attachment: Outlook opened it in its own calendar. So the mail has one way for each: Google's
  link, the .ics link for an iPhone, the attachment for Outlook. npm test 144/144; api-smoke on the Node 18.20.6 bundle 189
  with the mails, 175 without; the letter in Chrome (760 and 375 px) and in Word.
  Then one calendar button on phones (the user: recognise the device; the page always had, the small link to the other
  way went), and with the user's OK everything to production: migration 0007 and eb4b686 (section „Open questions"). At
  the user's request their test registration of 22 December was deleted there and made anew through the production form,
  to try the whole flow. Then the same for the bursar (id 38), whose phone was to forget its confirmation too: ebe22d9,
  a browser forgets what the organisers have deleted (section „Before the ball").

## Open questions / next

- Arrival: from 18:15 everywhere on production since 2026-12-29 (the bursar's time, the user's go; the bursar still
  wanted to agree it with the organisers). Another time: BALL_INFO, SEQUENCE + DTSTAMP and the .ics (section „Before the
  ball"), a new picture for the mail (tools/mail/potvrdenie.html), then deploy. A calendar subscribed through the mail's
  „iOS" link follows the file; guests who added the ball itself before keep 18:30. The user's three test mails of that
  day load their picture from the branch `mail-vizual` on GitHub (merged; deleting it empties them).
- The guests' confirmation (section „Notification mails"): on production since 2026-12-29, /health says `guests: true`. The
  first real one belongs to the registration the user asked for (through the production form, to a tuke.sk address): 201,
  taken by the emailer 0.4 s after the row, nothing about mails in the API's log; it and the organisers' mail came to the
  user's mailbox. Still to see: whether one arrives in a mailbox outside TUKE (inbox or spam). The 34 who registered before have no address: „Doplniť e-mail" in /admin sends
  theirs. Open: whose address goes into NOTIFY_GUESTS_REPLY_TO. The lobby's TUKE database gets 0007 from the native PC
  (this PC's .env.tuke has no MSSQL_VESTIBUL_*); it has no onboarding and runs without it.
- Notification mails: on since 2026-12-22 08:16 UTC (the user added the four lines to App_Data\.env: the emailer's
  production address and the account TUKE's other apps use, both confirmed by its author). Checked after the edit:
  `notifications` true/true, both databases up, CORS in both venues, preflight 204, /admin/me 401. Proven on
  production the same day with two registrations the user asked for: a valid one with a companion (201) and one without
  an affiliation (400, nothing stored); both mails came to the user's mailbox, no „mail not sent" in the API's log
  (whether the other recipients got theirs was not asked). The valid one (id 34) was deleted on 2026-12-29 at the user's
  request (by id in one transaction, audit `attendee_delete`).
- Night state machine (section above): the first machine deployed 2026-12-09 (web + API 79a851d; the web 43d1db9
  since that afternoon, the „Production" bullet below); its „Skúška otvorenia" / „Pripraviť znova" ran there that
  day. The rebuilt night (Deň plesu, /stena, no rehearsal states; branch `den-plesu`) needs both zips (no migration),
  uploaded while nobody has /admin open (an old admin tab's steps get 400 and change nothing). Then the user's night
  test (README „Test celej noci", the cheat sheet): /stena on the TV, one click, Začať deň plesu → Spustiť slávnostné
  otvorenie → Ples prebieha by itself → Ukončiť ples → Vrátiť pred ples; a light and a photo from a phone; afterwards
  „Zmazať všetky svetlá" and the test photos in /admin, the attendance kept. Organisers: no step closes the
  confirmations while staying „Pred plesom" (the old „Vypnúť" is gone); add one if they want the confirmations
  closed some days before the ball.
- Ceremonial opening: deployed 2026-12-09 (web + API 2dc62ca, the „Production" bullet below). Since the rebuilt night
  the waiting picture belongs to „Deň plesu" and „Spustiť slávnostné otvorenie" starts the show. The screen's PC
  (README „Plátno na plese (PC pri plátne, bez prihlásenia)") and a night test with the hall's PA (levels of music vs.
  sentences; „Vrátiť do dňa plesu" brings the waiting picture back and the next start speaks everything again) are
  still to do, on the PC of the night in its Chrome profile: in a fresh profile the first archive postcard stalls the
  picture once for ~0.5 s (the GPU compiles its shaders; measured headless 144 + 350 ms, ~0.09 s with a warm
  profile). If archive photos change before the ball, rebuild the audio (a changed caption silences its photo).
  First whole ceremony with sound on production 2026-12-09 (the user's Chrome, a wall tab `/?nahlad=1&zvuk=1` kept in
  front, „Skúška otvorenia" pressed in the admin tab): the music 1.5 s after the click, the intro 3 s later, the 38
  clips each once, the last sentence ended 350.3 s after the music started (as in v3/v4), the QR back at 353.9 s;
  AudioContext running on the default output, peak 0.82, ≈ −16 dBFS RMS; all 26 photos of /archive have their clip;
  then „Pripraviť znova" (the wall back to waiting within the 2 s poll, the 6 s settle shown). The user's own tries
  were silent: the first through „Náhľad stránky" (no `zvuk=1`, by design), the second most likely because the
  wall's sound was still locked at the start (no click on the wall page; a click after the start adds nothing, Wall.tsx
  reads `unlocked()` once at the start) or because the wall was a background tab beside the admin (no poll while
  hidden; a wall that missed the waiting picture plays the normal opening, silent). Test on one PC with the wall in a
  window of its own. README „PC pri LED stene" step 1 then started the kiosk on the preview (it had said `/?zvuk=1`,
  which shows the attendance form before the ball, and a kiosk cannot type an address), logged in; that evening the
  rebuilt night replaced it with /stena and no login (README „Plátno na plese"). The rehearsal also showed that with no
  guest lights the music faded right at the ceremony's end (353.96 s after the music started; v4 with guests
  361.76 s), cutting its final chord (≈ 361.0 s), and at the ball's start there will usually be no lights yet. Fixed
  the same day: with the music the finale lasts its 7.82 s also when nobody flies in (`finaleSeconds` in show.ts,
  tested). Checked locally in headless Chrome (`/?nahlad=1&zvuk=1&archive=0`, no lights, the 12 sentences): the fade
  began 7.90 s after the ceremony's end (QR back at 168.3 s, fade at 176.2 s after the music started). On
  production since web 43d1db9 (2026-12-09); not heard there yet (it needs a rehearsal with sound, ~6 min).
  Feedback round 1 + 1b verified 2026-12-08 in a recording of the whole ceremony (video v2: local, a scratch build of
  fb2c43f, the 26 production archive photos copied into ples_dev, page clock slowed to 0.4): the waiting picture with
  the QR; from the start no QR and, during the intro, no counters; the 38 clips each once (the intro 3.00 s after the
  music, 1952 at 21.39 s); a photo's sentence with its postcard's fly-in (no card at +0.01 s, half-transparent at
  +0.11 s); 1.9–2.4 s between two photo sentences of a year; the last sentence ended 348.5 s after the music started,
  the QR, the guests' counter and their finale came ≈ 352 s, the fade ramp at 359.89 s (`length` planned 359.7 s).
  Music alone plays where the light flies through years without a milestone or photo (1992–2003 7.5 s, 2005–2011
  5.9 s, 2013–2017 6.0 s, 2023–2026 5.5 s); a cooperation card (Quebec) shows during the guests' finale (the old
  rule: 4.5 s after the last landing; no more since final review 2). Not covered: „Pripraviť znova" during the ceremony, a reload after the start.
  Video v3 (a build of 1240ac4: the full-name sentences, the re-fitted music) sent the same day: the 38 clips each
  once, the last sentence ended at 350.26 s, the fade ramp at 361.74 s after the music started (`length` planned
  361.5 s; the final chord ends ≈ 0.7 s before it). Videos and the recording scripts stay off the repo (`.data/`,
  the session scratchpad).
  Feedback 2 verified 2026-12-08 with headless Chrome probes (builds of ca4e2a1 and 0d02e6f, the local test API with
  the 26 archive photos; the camera sampled every frame, the DOM every 100 ms; scripts in the session scratchpad): the
  default wall and `?view=2d` wait on the whole world from the first frame, without QR, counters or the phone's button
  (`aria-hidden`, out of the tab order); the start zooms in over 5.99 s without a frame gap; the QR and the guests'
  counter come back with the finale (62.7 s into a silent ceremony; `--join-scale` 0.75 at 1280×720); then the 2D
  hold → the globe (parked at START_VIEW until the far landings) → the 2D zoom-in; `?view=2d` and `?view=3d` keep
  their view after the ceremony, and `?view=3d` faces Košice in 2.5 s; „Pripraviť znova" in the 2D hold, after a
  second start, in the 3D phase and mid-zoom → the dark world map without QR or counters within the 2 s poll; a phone
  (375×812) the same; no console errors. Archive postcards (0d02e6f): no sample within 24 px of Košice at 1280×720
  or 1920×1080, the 1952 card full size right of Košice; at 1920×1080 the 1969 and 1970 cards sit right of the title
  text (≈ 15 px clear).
  Video v4 (a build of 0d02e6f with sound, the 26 photos, page clock slowed to 0.4; the camera and the DOM logged)
  sent the same day: the waiting picture = the dark world map with Košice, no QR; the zoom from −0.01 to +6.00 s after
  the music's start (2128 → 362 units wide), the intro at +3.00 s; the map stays on the start box until ~233 s
  (1989/1990), then widens with the 1990s beams to the whole world (~290 s); 26 archive postcards, Košice clear of
  them except 0.5 s at 233.5 s while the 1989 card leaves during that widening (follow() is not predicted); the 38
  clips each once, the last sentence ended at 350.27 s; the QR and the guests' counter fade in at 353.9–354.7 s with
  the guests' finale; the fade ramp at 361.76 s (as in v3). (The first take stopped at +305 s: the recorder sent its
  whole growing camera log in one message once a minute and the connection closed; the wall ran smoothly.)
- Production: web + API ebe22d9 since 2026-12-29 13:27 UTC (deploy:tuke; no migration): a browser forgets a confirmation
  the organisers have deleted (GET …/attendees/mine). Before the upload npm test 145/145, the page against the local API
  in headless Chrome (register, delete in /admin, open again: the empty form; no answer from the API: the card stays), and
  api-smoke on the exact deploy/api (Node 18.20.6) 194 with the mails, without them 176 and 4 skipped (a light left in the
  local database; they passed in the other run). /health answered 200 throughout (21×, the slowest in 1.2 s). Verified
  after it: health ebe22d9 with both databases up and all three kinds of mail on; all 87 files of the web byte-identical
  to the build; the preflight of the new GET 204, an unknown browser `deleted: false`, no x-device-id 400; /gate with
  CORS; /admin/me 401; a browser with a confirmation nobody deleted keeps its card (headless and the user's Chrome).
  Then the bursar's registration (id 38, two persons) was deleted at the user's request, its audit row with the device,
  so their phone gets the empty form; 34 registrations = 67 persons until they register again.
- Before: web + API eb4b686 since 2026-12-29 13:09 UTC (migration 0007, then deploy:tuke, 7 s): the e-mail address in
  the form, the confirmation to every guest with the visual and the ball for their calendar, arrival from 18:15, one
  calendar button on phones with the hint on an iPhone. Before the upload npm test 145/145 and api-smoke on the exact
  deploy/api (Node 18.20.6) 189 with the mails, 175 without. Asked four times a second meanwhile, /health answered 200
  every time (28×, the slowest in 1.1 s). Verified after it: health and /build.txt eb4b686 with both databases up and all
  three kinds of mail on; all 87 files of the web byte-identical to the build; /gate `onboarding` with CORS and no-store,
  the lobby `off`; the preflight for attendees 204; /admin/me 401; 26 archive photos; the .ics 200 text/calendar from
  18:15; both pictures of the mails 200 image/jpeg. Then the user's own registration with a companion through the form in
  Chrome: 201, the card with the address and 18:15, no console errors; the other 34 rows the same as before.
- Before: web + API 04f167c since 2026-12-22 11:00 UTC (deploy:tuke; no migration): the calendar entry ends at 5:00,
  nothing else changed. npm test 117/117, api-smoke 170/170 on the exact deploy/api (Node 18.20.6). Verified after it:
  health and /build.txt 04f167c with both databases up and both mails on; all 86 files of the web byte-identical to the
  build; the .ics 200 text/calendar with the new end; /gate `onboarding` with CORS; the preflight for attendees 204;
  /admin/me 401.
- Before: web + API f492799 since 2026-12-22 10:54 UTC (deploy:tuke; no migration): „Pridať do kalendára" on the
  confirmation card and the picture over the registration mails. Before the upload npm test 117/117, the exact deploy/api
  passed api-smoke 170/170 on Node 18.20.6, and the .ics went up alone first to see which type IIS gives it. Verified
  after it: health and /build.txt f492799 with both databases up and both mails on; all 86 files of the web
  byte-identical to the build; /mail/hlavicka.jpg 200 image/jpeg; /ples-tuke-2027.ics 200 text/calendar (also with the
  user agents of an iPhone and an Android phone); /gate `onboarding` with CORS; the preflight for attendees 204;
  /admin/me 401; the card with both links in Chrome without console errors (a test name put into localStorage and
  removed again, form not sent). Not seen yet: a real mail with the picture (the next registration sends the first one).
- Before: web + API e8a191b since 2026-12-22 08:05 UTC (deploy:tuke, 5 s; no migration): the apology for the
  outage of 19–20 December is off /onboarding again (the user's decision), nothing else changed (api.mjs differs from
  0bc6866 only in the commit). Verified after it: health and /build.txt e8a191b with both databases up; all 84 files of
  the web byte-identical to the build, the notice in none of them; /gate `onboarding` with CORS; the preflight for
  attendees 204; /admin/me 401; the onboarding in Chrome without the notice and without console errors (form not sent).
- Before: web + API 0bc6866 since 2026-12-22 08:01 UTC (the first upload with deploy:tuke, from the Docker PC; no
  migration): the apology for the outage of 19–20 December on /onboarding, the fix of the crash on a lost database
  connection, the notification mails (still off: `notifications` false/false in /health). Before the upload the exact
  deploy/api passed api-smoke 170/170 on Node 18.20.6. Verified after it: health and /build.txt 0bc6866 with both
  databases up; all 84 files of the web byte-identical to the build; /gate (`onboarding`) and /vestibul/gate (`off`) 200
  with CORS and no-store; the event `night: before`, show waiting, 26 archive photos; the preflight for attendees 204;
  /admin/me 401; api.mjs, api.mjs.old, iisnode.yml and App_Data/.env 404 from outside; the onboarding with the apology
  in Chrome without console errors (form not sent).
- Before: web + API e31fb4c since 2026-12-20 (the API through `/app.js?/api`, section „Production"; built on the
  Docker PC; no migration). Verified after the upload: /build.txt and health e31fb4c with both databases up; /gate,
  /vestibul/gate, the event (`night: before`, show waiting, photos auto, archive on) and /archive (26 photos) 200 with
  CORS and nosniff; a thumbnail 200 `public, max-age=604800, immutable`; /photos and /live 200; the preflight for
  attendees 204; /admin/me 401 in both venues; the old /app.js/api/health still 404 (Plesk). In Chrome the production
  onboarding loaded index-DT6oyGy4.js and asked /app.js?/api/gate and the event (200), no console errors (form not
  sent). Open: the confirmations lost in the outage (/admin shows the last one before it; tell the organisers);
  this bundle was not run on Node 18 (the change is a string slice). The user's own browser still showed „Server je
  nedostupný" after the upload (a page cached during the outage: IIS sent no Cache-Control); a reload fixes it, and
  since then the web sends `Cache-Control: no-cache` (section „Production"); copies cached before that expire within
  about a day.
- Before: web + API f9b55bb since 2026-12-09 evening (the user uploaded both zips, built on the Docker PC): the
  rebuilt night (Deň plesu, /stena, no rehearsal states; cdb84d4..c939e0a) and the device id without
  `crypto.randomUUID` (5d77292); no migration. Verified after the upload (read-only): /build.txt and health f9b55bb
  with both databases up; the ball's event `night: before` (open, show waiting, photos auto, archive on, 26 archive
  photos), gate `onboarding` with CORS and no-store, preflight for attendees 204, /admin/me 401, the lobby `off`;
  /stena → /stena/ 200, the sound manifest 200 application/json and hudba-1.mp3 200 audio/mpeg (5.9 MB); the served
  main script index-CFfZ4_MC.js (the local build's) carries the getRandomValues fallback; the launcher's helper
  against production „stena OK, zvuk OK"; in Chrome /stena shows the dark teaser with „Zvuk: klikni na stenu" (no
  launcher flags there) and /onboarding the form (/gate and /events 200), no console errors. The API bundle was not
  run on Node 18 on the Docker PC (none installed; the same API code passed api-smoke on the native PC's Node 18
  bundle). The night itself was not stepped on production.
- Before: web 43d1db9 + API 79a851d since 2026-12-09 afternoon (web only: the ceremony's music keeps the
  guests' finale also without guest lights, `finaleSeconds`; the API code is unchanged). Verified after the upload:
  /build.txt 43d1db9, health 79a851d with both databases up; every index.html and asset of the web (42 files) and
  the 40 files of /audio/otvaranie (manifest + 39 MP3s, 10.2 MB, `application/json` / `audio/mpeg`) byte-identical
  to the build; the 26 photos of the public /archive match the manifest (no photo silent); the ball's gate
  `onboarding` (status open) with CORS and no-store, its event and /live `show: 'waiting'`, `showStartedAt: null`,
  0 lights; the lobby `off`; preflight 204, /admin/me 401; /onboarding 301 → /onboarding/ 200. State: „Pred
  plesom", show `waiting`.
- Before: web + API 79a851d since 2026-12-09 (the night state machine; tag `pred-automatom` = 9fee15f = before;
  no migration). Verified after the upload: health and /build.txt 79a851d with both databases up; the ball's gate
  `onboarding` (status open), its event and /live `show: 'waiting'`, `showStartedAt: null` (night state „Pred
  plesom"), 0 lights; the lobby `off` (draft); CORS on /gate, preflights 204 for PATCH /admin/events and POST
  attendees, /admin/me 401 in both venues; /onboarding 301 → /onboarding/ 200; every index.html and asset of the web
  (42 files) byte-identical to the build. In the user's Chrome (the session had expired, the user logged in himself):
  / → the onboarding form without the live link, /zapoj-sa/ the teaser, and /admin the card „Stav plesu" with
  „Pred plesom" marked, its hint, the buttons „Ples práve začína", „Skúška otvorenia" (ghost) and „Vypnúť" (ghost),
  no start time, the LED PC hint „až popoludní v deň plesu"; no console errors; no step was pressed. State: „Pred
  plesom", photos „Hneď na stenu", show `waiting`, 7 attendance confirmations (14 persons), 33 archive photos, the
  lobby „Vypnutý".
- Before: web + API 2dc62ca since 2026-12-09 (the ceremonial opening; tag `pred-otvorenim` = 2c9c3d9 = before;
  it carries 8a8da52 too). Before the upload, with the user's OK, migration 0006 ran on both TUKE databases:
  read-only counts before/after identical (ball: 7 attendances, 33 archive photos, 0 lights/photos/feedback; lobby
  empty), the ball's event `waiting`, the lobby's `off`; the old API b96d03d answered normally on the migrated
  databases (checked right after the migration). Verified after the upload: health and /build.txt 2dc62ca with both
  databases up; the event and /live carry `show: 'waiting'`, `showStartedAt: null`; gate `onboarding`, the lobby
  `off`; CORS, preflight 204 and /admin/me 401 in both venues; index.html, its assets and the Wall, Admin and show
  chunks byte-identical to the build; `/audio/otvaranie/manifest.json` 200 `application/json` and all 39 MP3s 200
  `audio/mpeg`, byte-identical (10.2 MB); the 26 photos of the public /archive match the manifest's ids and captions
  (no photo silent). In the user's Chrome (the user's admin login): /admin shows the card „Slávnostné otvorenie" with
  the waiting hint and „Ples práve začína"; `/?nahlad=1` the waiting picture (the dark world map, only Košice lit, no
  QR, counters hidden, no console errors); `/?nahlad=1&zvuk=1` fetched the manifest and the 39 MP3s (all 200) and
  showed „Zvuk: klikni na stenu", and after one click on the wall no hint (sound unlocked, every file decoded: the
  first real test of that hint); the tab was closed before anything could play. State: „Pred plesom", photos „Hneď
  na stenu", show `waiting`, the lobby „Vypnutý".
- Before: web + API b96d03d since 2026-12-08 (archive photos; merged to main, tag `pred-archivom` = 2b0220e =
  before). With the user's OK migration 0005 ran on both TUKE databases; read-only counts before/after identical
  (ball: 6 attendances, 0 lights/photos/feedback, 111 audit rows, „Pred plesom" + photos auto; lobby: empty, draft,
  5 audit rows), archive_photos empty, archive_on 1 in both. The old API 8790f46 ran on the migrated databases until
  the upload. Verified: health and /build.txt b96d03d with both databases up; /events/ples-2027/archive 200
  `{on:true, photos:[]}` with CORS; the event carries `archive: true`; preflight 204; /admin/archive and /admin/me
  401; unknown archive JPEG 404; the lobby's archive 404 like its event (switched off); the served Admin and Wall
  chunks are byte-identical to the build. The same day (the user: every author has agreed) Claude uploaded 26
  archive photos to the ball's /admin through the user's Chrome (the user logged in): TUKE's own (Haló TU, FEI, SvF,
  the first rector), Facebook groups of old Košice, IMA (Smena 1970, Architektura ČSR 1975), TASR via the ÚPN book
  (1. 12. 1989); 20 visible in 15 years (+120 s, the opening ≈ 3 min), 6 hidden extras (1965, 1972, 1974, 3 × 1977);
  the TASR 1951 photo sits at 1952 (the timeline starts there, the caption says 1951). Captions/credits name the
  authors; the prepared files and their list stay off the repo (session scratchpad, `.data/` candidates file).
  Checked: public /archive lists the 20 with CORS, a JPEG without EXIF, the 2D preview shows 1952 and 1956 postcards.
  Later that day 6 more (the user: events and visits, not only buildings), all from Haló TU: 2012 the 60th
  anniversary, 2018 President Kiska in the Aula Maxima, 2020 Ulysseus (Brussels) and President Čaputová in TECHNICOM,
  2022 Expo Dubai and the 70th anniversary assembly; then for 2027 the #tuke sign at sunset (Haló TU 2022/23 cover,
  caption „… dnes – 75 rokov od založenia“; swap it for an official 75th visual if TUKE makes one): 27 visible in
  20 years (+162 s; the dataset's latest `since` is 2027, so the timeline reaches 2027 even in 2026). Too small in Haló TU (ask TUKE for
  originals): NASA astronaut D. Metcalf-Lindenburger at LF (Oct 2017), Ivan Bella (2018), President Schuster at SvF
  (18. 4. 2023). 8a8da52 (web only, never uploaded on its own; in 2dc62ca): the 2D camera no longer eases out to the world while the wall
  waits for its data and the archive, so the first opening no longer jumps back in to Košice. Videos of the opening:
  record with the page clock slowed (scratchpad record_slow.mjs: performance.now/rAF/timers scaled, CDP
  Animation.setPlaybackRate) and speed the frames up again; in real time the screencast drops to 7–20 fps.
  Facebook photo pages: Chrome blocks repeated `<a download>`; fetching from the fbcdn image page itself works.
  Deferred minors from the final review (2026-12-08): a transient DB error in GET /archive is cached 10 s as empty;
  years past the timeline counted in +X s; the JPEG route ignores ?v; an interrupted play() leaves a pending
  promise; archive_edit audit rows store caption/credit; the admin count includes hidden photos.

- Guests' photos (section above) deployed 2026-10-28: migration 0004 on both TUKE databases with the user's OK (read-only
  check: 0001–0004 recorded, ples-2027 open + photo_mode review, vestibul draft + review, dbo.photos empty; the old API
  b643def kept running), then the user uploaded both zips of 23b7721. Verified: health and /build.txt 23b7721 with both
  databases up; /events/ples-2027 has `photos: review`, /live has `photos {latest: [], total: 0}`, /photos `[]`, all with
  CORS; preflight for POST photos 204 (x-device-id); a 1 MB visitor upload reaches Node through IIS and is refused 409
  („Pred plesom"), 3 MB → 413, unknown photo 404, bad id 400, /admin/photos 401, lobby (off) 404; the web bundle has
  the form card, the consent, the admin card, the postcard and the 413 message; / → /onboarding, /zapoj-sa → teaser;
  /admin (the user logged in in the pane) shows „Fotky hostí (0 čaká · 0 na stene · 0 skrytých)" under the status card,
  mode „Po schválení". Then, with the user's OK, a real test in the pane (the user's admin login, preview): a synthetic
  „Práve na plese" photo (1600×1067 canvas, labelled TEST) sent from /zapoj-sa → 201 in 417 ms, pending; visitors 404;
  /admin showed it in „Čakajú" with its thumbnail (360×240, admin cookie across hosts); „Schváliť" → public JPEG 200,
  1280×854, 33.7 kB, no EXIF, `public, max-age=604800, immutable`; /live total 1; the 2D wall (`/?nahlad=1&view=2d`,
  960×540) showed the postcard top left („✦ PRÁVE NA PLESE · Ples TUKE 2027 · Košice · 08:40", ring at Košice);
  „Zmazať" → 404, list [], /live 0. Lights (362) and status („Pred plesom") untouched; the tab's preview ended. Organisers: who moderates during the ball (review is the default), the
  consent and privacy wording, deleting the photos after the ball, whether the lobby wants photos (mode off there?),
  the size limit of the TUKE database (~300 kB per photo, max 1 000 per event).

- Web 8e73e5e deployed and verified 2026-10-27 (the admin preview; API stays b643def): /build.txt 8e73e5e; with a
  valid admin session (pane) and „Pred plesom" srdcom.tuke.sk → /onboarding, /mapa → teaser; /admin shows „Náhľad
  stránky" (/?kiosk=0&nahlad=1, new tab); the preview shows the wall with the bar and the golden pill, /?nahlad=1 the
  kiosk wall without pill or comment button, /mapa the map with the pill; „Ukončiť náhľad" → teaser, / → /onboarding.
- Before: web + API 8790f46 since 2026-12-08 (the API logs rejected writes and server errors, iisnode.yml keeps
  the logs longer; the web code is the same as ac3b319). Verified: health and /build.txt 8790f46 with both databases
  up, gate `onboarding` with CORS, preflight 204, /admin/me 401, /onboarding/ 200 with the same assets; one invalid
  attendance (`{}` → 400, nothing stored: still 6 confirmations) wrote `[api] … 400 POST
  /api/events/ples-2027/attendees invalid_input(name:invalid_type) 13ms` to the new process's stderr file; the
  server's iisnode.yml has maxLogFiles 1000 and maxTotalLogFileSizeInKB 10240, and the restart deleted no old log
  file (24 kept; with the defaults every start had trimmed them back to 22).
- Before: web + API ac3b319 since 2026-12-01 (the ball info on /onboarding; the API code is still the same as
  fee9789). Verified: /build.txt and health ac3b319 with both databases up, gate `onboarding` (status open, CORS,
  no-store); the served chunks carry BALL_INFO, the card texts, the .ball-info styles and the fixed checkbox selector;
  in Chrome the production /onboarding showed the form without the info on a first visit and, with test names put
  into localStorage (removed again; that browser had none), „Účasť je potvrdená" with the four rows, the Maps link
  (a Maps tab opened on the hotel during the check), no „PhD..", the non-breaking spaces; no console errors.
  Nothing was written to the TUKE database. Browsers that confirmed before now open on their confirmation card.
- Before: web + API 4088419 since 2026-11-16 evening (the wall's QR as the TUKE emblem; the API code is still the
  same as fee9789). Verified: /build.txt and health 4088419 with both databases up, the served Wall chunk is
  byte-identical to the local build and holds both emblem codes (ball and lobby form). The wall itself is hidden from
  visitors while „Pred plesom": look at it through „Náhľad stránky" in /admin. State for the ball: „Pred plesom" since
  2026-11-16 18:17 UTC (gate `onboarding`), photos „Hneď na stenu", the ball's database empty (0 lights, 0 photos,
  0 attendances; /live, /summary, /photos verified), lobby „Vypnutý".
- Before: web + API 4c1551c (the 3D photo fix; the user uploaded both zips, the API code is the
  same as fee9789). Verified: /build.txt and health 4c1551c with both databases up, the served Wall chunk has
  setPhotoFocus/turnIn and no showPlace; the production wall `?view=3d` in the user's Chrome (2560×1215, camera logged
  every 250 ms for 160 s): no step back, latitude 38°, Rabat's photo with the line 5 s after the opening while the
  globe turned on, America at 53–80 s, Asia at 88–100 s, the ball photo with the line as Košice came round (102 s),
  Rabat's again at 153 s; turn rate = 6 × autoRotateSpeed °/s (OrbitControls with damping 0.1); no console errors.
  Production status then: „Ples prebieha" since 2026-11-16 13:52 UTC (the user's presentation), photos on, 2 photos
  and 1 light (all purged that evening, see History 2026-11-16).
- Before: web + API fee9789 since 2026-11-04 (53bdb76 that morning; before: acc353b, kept in deploy/backups). Earlier: API b643def (web
  b643def until 8e73e5e) (the load-test fixes, deployed and verified 2026-10-27: health b643def with both
  databases up, /build.txt b643def, /live and /summary `public, max-age=0, s-maxage=2` with CORS, preflight 204,
  /admin/me 401, the web bundle fetches both feeds with `no-store`; the 3D wall in the pane: counter 362 lights /
  120 places / 57 countries, the scene's stars hold the same 362 lights on 119 stars (a country merged with its
  capital), no failed request). Before it: web 5ddcd1f (unknown addresses → 302 → /index.html → the centred teaser),
  068c935 (the kiosk wall), API 62362ab.
- Real data since 2026-11-27: the invitations went out and guests confirm attendance on production (2026-12-08: 6
  confirmations, all with a companion = 12 persons, from 6 devices and addresses, no duplicates, diacritics fine;
  2026-12-09: 7; 2026-12-29: 35 = 69 persons).
  Never delete or purge attendees without the user's explicit OK. Status then: „Pred plesom" (since 2026-11-16 20:25
  CET, after a live/open toggle), photos „Hneď na stenu", no lights, no photos; the lobby „Vypnutý" and empty.
- Ball status (2026-11-16 evening): „Pred plesom", database empty (until the first confirmations on 2026-11-27),
  photos „Hneď na stenu" (the user's choice; the
  advice for the ball is „Po schválení"). Older notes: the production light test (10:48–10:51 UTC) ran while the ball was „Pred plesom" (lights from the admin
  session only); at the b643def check the ball was „Ples prebieha" (live: visitors see every page and may send lights),
  switched in /admin after the test. Before the ball it must be „Pred plesom" again (the user's call). Check the status
  in /admin (or /app.js?/api/gate) before assuming it. The lobby is „Vypnutý" (gate `off`). On 2026-11-03 after the
  user's phone test: „Pred plesom", photos „Hneď na stenu" (auto; the default and the advice for the ball is
  „Po schválení").
- 2026-11-03, at the user's request: every guest light and photo of the ball deleted on the TUKE database (a script with
  `--env .env.tuke`, one transaction: 171 submissions = 362 lights, all of 2026-10-27, pins cascaded, and 1 photo; audit
  rows lights_delete_all + photos_delete_all; the attendance confirmation (1) kept; the lobby had none). Verified:
  /summary, /live (lights and photos) and /photos show 0. A write load test on the TUKE server itself (with the user's
  OK) is still open.

- Deployed 62362ab (API + web, 2026-10-27): both TUKE databases migrated with 0002 + 0003 (with the user's OK).
  Verified: health 62362ab with both databases up, web /build.txt 62362ab, CORS + preflight 204 (also attendees), gate
  ball `onboarding` for visitors, POST attendees `{}` → 400 (nothing stored), admin routes 401 without login; in the pane
  (which holds the user's admin login, so the gate lets it see every page) the admin console shows „Stav plesu: Pred
  plesom" and „Potvrdená účasť (0 osôb…)", and the production build with a visitor's gate sends / to /onboarding (form
  with „Prídem s doprovodom") and shows the teaser on /mapa. The lobby is „Vypnutý" (draft) since 2026-10-27: gate `off`,
  its event 404 for visitors, /vestibul shows the lobby teaser without a button. After the upload
  production (status open) shows visitors only /onboarding and the teaser; the wall only to a logged-in admin until
  „Ples prebieha". Check: /app.js/api/gate (`onboarding`), srdcom.tuke.sk → /onboarding, /mapa → teaser, an attendance
  (then delete it in /admin), /admin card „Potvrdená účasť". The user sets the lobby to „Vypnutý" in /vestibul/admin.
- Production checks only the user can do: log in at /admin and /vestibul/admin (one password); the wall cycle on the LED
  wall PC (browser in front; `?hold`, `?turns`); a guest light from a phone during a test with „Ples prebieha" (golden arc,
  „Zrušiť toto svetlo": the 6abb1f4 fix); hide/show a light; scene switch.
- Organisers: the onboarding and teaser texts, the privacy line of the onboarding (TUKE's data protection), whether names
  are deleted right after the ball, the hold time and number of turns of the cycle.
- Docker PC: create ples_vestibul_dev (see Local environment).
- Vercel retirement (the user, in the Vercel dashboard): copy any reviewer comments from https://tuke-ples-27.vercel.app/admin
  (Pripomienky) first, then delete the project tuke-ples-27 and its Neon database. Afterwards delete `vercel.json` and the
  Vercel paragraph in README.md.
- Docker PC, bundle on Node 18: no local install needed, the image node:18.20.6-slim runs it (2026-12-22): mount the
  folder with api.mjs, pass the MSSQL_* of .env with MSSQL_SERVER = the address of the container ples-mssql, publish 8787.
- TUKE IT (optional): Node.js 22/24 LTS instead of 18 (then restore the newer dependencies from tag `pred-node18`);
  `existingResponse="PassThrough"` on the API site; a rewrite of all URLs to app.js would allow plain /api.
- The architecture document (v0.2) still says env.config / web.config, /api and Node 22: refresh it to App_Data\.env,
  iisnode.yml, /app.js?/api, Node 18 and the two venues/databases (Artifact read by its URL, edit the saved file, publish
  with `url` set).
- Organisers: 3D globe or 2D map for the wall (compare on /porovnanie), what „kde si bol/a" means for guests, guest light
  colour (gold since 2026-10-20, one constant + `--warm`), milestones wording, confirmation of the Erasmus list by the
  international office (OZVaM).
- On site: LED wall resolution and playback PC test (dedicated GPU, `tools/platno/Spustit-platno.cmd` from a USB stick
  (an access code goes into its address as `?k=CODE`), no login; the manual fallback: Chrome F11 on `/stena` and one
  click for the sound), the night test with the hall's PA. Test the launcher there and on the native PC with Edge
  (untested: the Docker PC has no Edge) and on screens with different scaling (`--window-position` with mixed DPI is
  untested); update the cheat sheet „Stavy plesu TUKE" (it still says F11 + one click). Scan the wall's emblem QR from the hall with several phones (iPhone and Android; it is light on
  dark like the old plain one); if it reads badly, open the wall with `?qr=plain`. A `?k=CODE` wall shows the plain
  code unless an emblem was generated for that address (qr/zdroj/wall_emblem.py).
- Invitations (printer): final plates qr-erb + qr-erb-negativ (the user, 2026-11-03; qr/final). Scan a test print
  with several phones (iPhone and Android) before the whole run; the emblem-shaped code ≥ 45–50 mm on matte foil
  (it fails moderate blur). The printed QR leads to /onboarding/: during the ball it shows
  the attendance form with the link to /zapoj-sa only at the bottom (checked 2026-11-04); the user keeps it so
  (2026-11-04: no redirect /onboarding → /). If the URL changes, regenerate every design from qr/zdroj and rerun
  qr/zdroj/final_print.py.
- English version of the guest form; polish of /mapa on phones. For the ball night: an access code (`?k=CODE` on the
  wall's QR) keeps strangers from sending lights now that the per-address limit is loose.
- Student lobby: wording of the lobby texts (name „Vestibul TUKE", status labels) and whether its QR needs an access code.
- Older cooperation (before 1980): only Miskolc 1966 found online; more would need the printed anniversary books („VŠT
  Košice 1952–1972" and the faculties') or the TUKE archive. Undated places (50) light up in the last year.
- Historical photos for the empty years (the user, 2026-11-04): no freely licensed ones online; TUKE has a 2017 gallery
  „História TUKE v obrázkoch" (≥ 43 black-and-white photos, 70.tuke.sk, now behind the TUKE login) and the archive photos
  of the 2022 exhibition „Sedem desaťročí TUKE" (TUKE's photographer; ask through the rector's office). An /admin upload
  (year, caption, credit; stored in the venue's database, not in the public repo) with the timeline holding those years
  was proposed for when they arrive.
