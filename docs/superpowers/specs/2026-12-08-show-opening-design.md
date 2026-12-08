# The ball's ceremonial opening with music and narration – design

2026-12-08. Status: approved 2026-12-08, built on branch slavnostne-otvorenie. ElevenLabs: Creator plan (bought by the user 2026-12-08: commercial
use, API access incl. Eleven Music, ~124 k credits a month).
Feedback round 1 (2026-12-08, the user watched a recording): the globe faced „somewhere over the Pacific the whole
time", no QR code or guests' lights during the ceremony, a few general sentences about TUKE before the years. The
sketch and the goals below follow it (marked „round 1").
Feedback 2 (2026-12-08, the user): start on the 2D view and only then switch to the globe; zoom in when the welcome
begins and out following the cooperation; the 2D/3D cycle only after the ceremony; no guests' QR code before the
ceremony has ended. So the waiting picture is the dark world map from above (still, only Košice lit, no QR), the
ceremony runs on it (a 6 s zoom in to Košice at its start, then the 2D reveal widens it), the QR comes with the guests'
finale, and the cycle goes on from the map's hold; `?view=3d` keeps the globe for both (marked „feedback 2" below).

## Intent

The wall's opening (timeline 1952 → 2027 with milestones and archive photos) is silent. After the first feedback from
the organisers (a colleague, forwarded by the user: „doplníme nejakú hudbu v pozadí … plus možno nejaké hovorené info
k tomu … fotky sú úžasné") the user wants **one ceremonial opening at the start of the ball**: epic background music
that fits the ball's theme (light, „Rozsvieťme mapu sveta", 75 years of TUKE) and a spoken sentence (ElevenLabs voice)
at every milestone and every archive photo, **each played exactly once**. During the rest of the evening the wall
cycles 2D ↔ 3D as today, with the photos, but silent (the user: „potom počas večera … to bude ticho, len tie fotky
ukáže"; a band plays in the hall).

Before the opening the hall needs a calm waiting picture: the user: „keď už bude prebiehať ples, tak bude zatiaľ iba
rotujúca mapa sveta bez ničoho, potom ako prepnem, že ples práve začína, tak by sa to celé spustilo". The trigger is
in /admin.

Everything audible is **generated once in advance and served as static files from the TUKE web server** (the user:
„nechcem riskovať, že vypadne server ElevenLabs … raz to vygenerujme a máme pokoj"). Nothing at the ball depends on
ElevenLabs or on any service except the TUKE server.

## The evening

```
„Pred plesom"          as today: visitors see only /onboarding
   │  admin: „Ples prebieha" (status live) — the show is „waiting"
WAITING                the wall: the dark globe turns slowly, nothing lit, no counters, no year, no cards or photos,
                       title and QR visible; guests can already send lights (they are collected, not shown); silent
                       feedback 2: the dark world map from above instead, still, only Košice lit, no QR
                       (?view=3d: the globe)
   │  admin: „Ples práve začína" (show → started)
CEREMONIAL OPENING     the QR panel fades out; the globe turns to Košice (~2.5 s) and keeps still; music → a few
                       words about TUKE (intro) → timeline 1952 → 2027 on the globe, which stays on Europe while the
                       light is near; a sentence at each milestone and archive photo; no guests' lights, counter or
                       photos; each sound exactly once                                                   (round 1)
                       feedback 2: on the map, which zooms in to Košice over 6 s (the music's opening) and widens
                       with the light; ?view=3d: the globe as above
   │  the timeline through (last year's photos too) + the last sentence + 1.5 s
GUESTS' FINALE         the guests' gold lights fly in, the QR panel and the guests' counter fade in; the music plays
                       on and fades out once the lights have landed (no guests: right away)              (round 1)
   │
EVENING                the usual cycle (3 turns, fade, 2D, hold, fade, 3D …), openings with photos, silent
                       feedback 2: from the map's hold (hold, fade, 3D, 3 turns, fade, 2D …)
```

## Goals

- /admin (the ball's status card) gets a show control while the status is live: „Čaká na začiatok" (waiting) /
  „Ples práve začína" (start) and, for rehearsals, „Pripraviť znova" (back to waiting). The wall follows within ~2 s.
- WAITING as sketched above. The QR panel and the guest form work; lights are stored as now but the wall shows none
  of them until the ceremonial opening has ended (round 1: then they fly in as its own finale; feedback 2: the QR panel
  stays hidden until then too, the form still works for anyone who has its address).
- The ceremonial opening runs once, on the globe (round 1: it turns from the waiting picture's position to the globe's
  start view over Košice in ~2.5 s and keeps still; every 3D reveal keeps still while the places landed so far lie
  within 3000 km of Košice and turns slowly from 2 s before the first farther landing; feedback 2: on the flat map,
  zooming in from the whole world to Košice over 6 s, the globe only with `?view=3d`), with:
  - one music track (generated with Eleven Music) for the whole opening, lowered while a sentence is spoken, faded out
    after the guests' finale;
  - round 1: an intro, a few general sentences about TUKE after the music's opening and before the timeline (its text
    is approved by the user before it is generated);
  - one sentence per milestone (`MILESTONES`, 11 today) when its year is reached, and one per archive photo shown in
    that opening, while its postcard is on screen;
  - round 1: no QR panel, guests' lights, guests' counter or guests' photos from its start until its end (the timeline
    through, the sentence speaking then finished, + 1.5 s); then the guests' lights fly in while the QR panel and the
    counter fade in; a silent ceremony follows the same picture rules;
  - the timeline waits for each sentence: a milestone year holds at least as long as its sentence (+ ~0.6 s), a photo's
    sentence starts as its postcard starts to fly in (feedback 1b: „too many silent places") and the postcard stays up
    as long as its sentence (+ ~0.6 s) instead of the fixed 3.5 s.
- After the ceremonial opening the normal cycle runs exactly as today (silent, normal timing).
- **Rehearsal before the ball** (Claude's call; the user did not object): the whole show (WAITING → opening with
  sound → „Pripraviť znova") also works while the status is open („Pred plesom"), but only in the admin preview
  (`/?nahlad=1&zvuk=1` on a logged-in browser); visitors keep seeing /onboarding and the teaser. So the LED and sound
  rehearsal in the hall needs no live status.
- **Length**: no limit from the organisers; aim at 4–5 min for the ceremonial opening (sentences short). If the music
  must be longer than one Eleven Music track allows, two tracks are crossfaded.
- The texts are written by Claude from the milestones and the photo captions (Slovak, short: ~8–18 words, one
  sentence), approved by the user (and the organisers) before generating; the voice is chosen by the user from 2–3
  samples; the music from 2–3 generated variants.
- All audio files are committed to the repo and shipped in the web zip (`deploy/srdcom-web.zip`), served by IIS from
  srdcom.tuke.sk. A change of a text or photo = regenerate locally + new web zip.

## Non-goals

- No server-side generation, no ElevenLabs key on the TUKE server, no audio in the database, no editing of texts in
  /admin.
- No sound in the silent openings of the cycle, on /mapa, /vestibul or in the admin preview unless asked (`?zvuk=1`).
- No narration of the guests' lights or their photos.
- /mapa and the other pages are not curtained during WAITING (the QR leads to /zapoj-sa; only someone typing /mapa
  could see the map early). Claude's call after the builder check.
- The student lobby (`/vestibul`) gets nothing of this (its event has no show control).

## Anti-goals (would make it a failure even if it technically works)

- The opening stalls or goes silent mid-way because a sound file is missing or slow: a missing or failed sentence
  simply leaves its year/photo with the normal silent timing; missing music = the opening runs without music.
- The wall plays the narration a second time (e.g. after a browser reload, or in the next round of the cycle).
- Sound starts in the evening cycle over the band.
- The waiting picture shows half-lit data or guests' lights before the opening (spoils the reveal).
- A sentence and a photo do not match (a sentence of a hidden or replaced photo plays over another photo).

## Constraints

- Production: Plesk/IIS for the web (static files only; web.config untouched), Node 18 API (CLAUDE.md „Production").
  MP3 is served by IIS out of the box (check the MIME type on the first deploy).
- Browser autoplay: Chrome blocks audio without a user gesture. The playback PC starts Chrome with
  `--autoplay-policy=no-user-gesture-required` (README step for the LED PC). Fallback: during WAITING any click or key
  on the wall unlocks audio; while audio is still locked the waiting picture shows a small hint („Zvuk: klikni na
  stenu") so the technician sees it before the start.
- Public repo: the texts and audio are public content (no personal data beyond names already public in the captions).
- The ElevenLabs key stays in the local `.env` (git-ignored); the generator script reads it, never prints it.
- Archive photos can still change in /admin after generating.
  A sentence belongs to a photo **id and its caption text** (not `v`: every admin edit, even ↑/↓ reorder or
  hide/show, bumps `v`). If the shown photo has no sentence for exactly this id + caption (new photo, edited caption),
  it shows silently with normal timing; a replaced image with the same caption keeps its sentence (the sentence is
  written from the caption). Hidden photos are simply not shown. (Claude's call after the builder check.)
- Performance: decoding ~40 short MP3s + one ~4–6 MB track must not delay WAITING; load them during WAITING.

## Approaches considered

- **A. Everything generated in advance, static files in the web build** (chosen by the user): no dependency on
  ElevenLabs or on the server's outbound internet at the ball; texts not editable in /admin; changes need Claude + a
  web zip.
- B. Server-side generation from /admin (text field + „Vygenerovať hlas", MP3 in the database): editable by the
  organisers, but needs the key on the TUKE server and outbound access to api.elevenlabs.io. Rejected by the user
  (risk at the ball).
- C. Text + MP3 upload in /admin, generated locally by Claude: key stays local, but the audio lives in the database and
  every edit goes through Claude anyway. Not chosen (A is simpler for the same workflow).

## The parts already decided

- **Show state** is part of the event (ball only): `waiting` | `started` with the start time. Set from /admin
  (EventPatch, audit row), returned by `/live` (polled by the wall every 2 s) and by the event endpoint. Changing the
  status away from live keeps it; the seed creates `waiting`.
- **The wall's phases** come from (status, show state, the page's own memory):
  - status live + `waiting` → WAITING;
  - `started` and this page saw the switch from `waiting` (it was open in WAITING) → CEREMONIAL OPENING (with sound),
    then the cycle;
  - `started` when the page loads (reload during or after the opening) → the normal cycle, silent, from its start.
  - „Pripraviť znova" → back to WAITING (for rehearsals; the next start plays the sound again).
  - **Sound only where the address asks for it: `?zvuk=1`** (the LED playback PC opens `/?zvuk=1`, kiosk). Every other
    page, including guests who open `/` on a phone, stays silent and shows no unlock hint; they still see WAITING and
    the opening. (Claude's call after the builder check: `/` is a kiosk page for everyone, so a kiosk rule would not
    single out the LED PC.)
- **Audio files** live in `apps/web/public/audio/otvaranie/` with a manifest `manifest.json`:
  `{ music: { file, seconds }, intro?: { file, seconds, text } (round 1), milestones: { [year]: { file, seconds, text } },
  photos: { [photoId]: { caption, file, seconds, text } } }`. The wall fetches the manifest during WAITING.
- **Texts** live in `data/otvaranie-texty.json` (milestone year / photo id → sentence), edited in the repo;
  `tools/otvaranie-audio.mjs` (Node 24 locally) reads it, calls ElevenLabs (text-to-speech for sentences, Eleven Music
  for the track), writes the MP3s and the manifest with durations; regenerates only changed entries.
- **Music**: one track, generated with Eleven Music to match the expected length of the ceremonial opening (computed
  from the timeline with the sentences' holds); an instrumental, epic but light, rising to the finale; faded out over
  ~3 s after the guests' finale.
- **Ducking**: Web Audio API; music at full level, lowered to ~35 % while a sentence plays, restored after.

## Left to the builder

- How WAITING renders the globe (a scene mode, or `setCooperation([])` plus hidden counters/year/cards), as long as
  nothing lit or counted shows and the switch to the opening is smooth (no camera jump; the opening starts from the
  globe's current position).
- How the timeline gets the sentence lengths (e.g. extended `holds` per year from the manifest, and per-photo show time
  in ArchiveMoments), and where the milestone sentence starts within its year.
- What exactly bumps an archive photo's `v` and whether a caption edit must also invalidate its sentence (pick the safe
  behaviour: when in doubt, silent).
- The voice settings (model, stability), loudness normalisation of the clips (similar levels), file bitrate.
- The exact /admin wording and layout of the show control (in the status card, visible only while live).
- Tests: the phase logic and the timing plan as pure functions (`npm test`), api-smoke for the show state.
