# Design: the ball night as a state machine

2026-12-09. Status: the user asked for it and approved building it on 2026-12-09 (quotes below). The calls marked
„my call" are Claude's and are listed at the end for the user to check.

## Intent

The QR code on the invitations leads to https://srdcom.tuke.sk/onboarding/, and the same code is printed on the
programmes on the tables (the user, 2026-12-09). During the ball it should behave like the wall's QR code and take the
guest to /zapoj-sa (add a light or a photo). Today /onboarding shows the attendance form during the ball, with a small
link to /zapoj-sa at its bottom. The user also wants the night to be a state machine: „aby som ja tie stavy vedel
korigovat respektive ak to uz raz cele spustim stavy sa budu regulovat sami. az pokial neuzavriem ples cez admina".

The user's clarifications the same day:
- before the ball the guests must not see the wall: „este pred plesom by nemali ani stenu vidiet. az jak sa to cele
  rozbehne tak by to malo pointovat na zapoj sa";
- the wall in the hall shows the waiting picture while everyone waits: „no ja potrebujem pustit stenu tu kde cakame";
- at the start the user only switches on the phone: „a na mobile len prepnem ze zaciname ples".

## Today

- Each venue stores two values in dbo.events, changed only by PATCH /admin/events/:slug: `status` (draft „Vypnuté",
  open „Pred plesom", live „Ples prebieha", closed „Po plese") and, for the ball, `show_state` (off, waiting, started).
  Any value can be set from any value. Nothing checks the order, and nothing stops a page that shows an old state.
- What visitors see follows the status (`gateOf`): open shows only /onboarding, live and closed show every page. The
  wall's phase follows status and show (`showPhase`): the waiting picture, the ceremony (only in a page that saw the
  waiting picture), the normal wall. The ceremony, the guests' finale and the evening cycle already run by themselves.
- The only order is in /admin's buttons: the ceremony card shows in open and live, „Ples práve začína" starts the show,
  „Pripraviť znova" puts it back, and a 6 s settle keeps a hurried restart away.
- So the night takes two switches today („Ples prebieha", then „Ples práve začína"). Between them the guests' phones
  show the waiting picture at / and /zapoj-sa accepts lights.

## Goals

1. One switch starts the ball: „Ples práve začína" in /admin (on the phone) sets the status live and starts the show
   in one step.
2. Before that, guests see what „Pred plesom" shows them today: /onboarding, the teaser on every other page, never the
   wall. The LED wall shows the waiting picture in the admin's preview on its PC (logged in, `/?nahlad=1&zvuk=1`), as
   the cheat sheet „Stavy plesu TUKE" already describes.
3. From the start, and after the ball, /onboarding sends the guest on to /zapoj-sa, so the printed codes behave like
   the wall's.
4. The states form a machine with named steps. The admin can correct a state; a step that changes what guests see asks
   first. Apart from those steps only the wall's phases change, by themselves, as built.
5. The server enforces the machine: only the steps in the table, and only from the state the admin's page showed
   (compare and set). A stale phone or a double tap gets a refusal (409) instead of a wrong state.

## Non-goals

- No migration and no new column: the machine is a function of the two stored values.
- The wall's ceremony logic stays as built (`showPhase`, the `sawWaiting` latch, the opening effect).
- The student lobby keeps its four status buttons. It has no show and no onboarding.
- The server does not learn when the ceremony ends.

## Anti-goals

- A guest's phone showing the wall or the waiting picture before the start.
- A start that no wall saw as waiting (no ceremony on the LED wall) after a hurried or stale tap.
- Losing attendance data: nothing here deletes confirmations.

## The machine (ball only)

States, derived from the stored values (`nightState` in packages/shared):

| State | status | show | Guests' phones | LED wall (admin preview) |
|---|---|---|---|---|
| off „Vypnuté" | draft | any | teaser | waiting picture or normal wall |
| before „Pred plesom" | open | waiting (or off) | /onboarding, teaser elsewhere | waiting picture |
| rehearsal „Pred plesom · skúška" | open | started | as before | the ceremony, then the evening |
| ball „Ples prebieha" | live | any | every page, /onboarding → /zapoj-sa | the ceremony, then the evening |
| after „Po plese" | closed | any | every page read only, /onboarding → /zapoj-sa | normal wall |

Steps (`NIGHT` table): action, from → to, what is written. „Asks" = an in-page confirmation in /admin.

| Action | Button | From → to | Writes | Asks |
|---|---|---|---|---|
| on | Zapnúť | off → before | status open, show waiting, start time cleared | no |
| start | Ples práve začína | before → ball | status live, show started, start time now | yes |
| rehearse | Skúška otvorenia | before → rehearsal | show started, start time now | no |
| rearm | Pripraviť znova | rehearsal → before | show waiting, start time cleared | no |
| close | Ukončiť ples | ball → after | status closed | yes |
| back | Vrátiť pred ples | ball → before | status open, show waiting, start time cleared | yes |
| reopen | Znova otvoriť ples | after → ball | status live | yes |
| off | Vypnúť | before, rehearsal, after → off | status draft | yes |

- No start from a rehearsal: „Pripraviť znova" first. Today a red line in /admin asks for it; the machine makes it
  impossible to forget.
- Start and rehearsal stay disabled for 6 s after a step into „before" (the settle, client side, as today).
- „Znova otvoriť ples" does not replay the ceremony: the wall takes a ceremony only as the first opening after a
  waiting picture (`ceremonyNext`), which a reopen does not set.
- Attendance is accepted only in open (before, rehearsal); today also in live. Lights and photos stay as they are
  (live, or open with the admin's session).

## API

PATCH /admin/events/:slug on the ball takes `action` and `from` (the state the page showed). `status` or `show` in
the body → 400 for the ball. The server reads status and show; `from` differs from the current state → 409
`state_changed`; the action is not in the table for that state → 409 `transition_refused`; the UPDATE carries
`WHERE status = <read> AND show_state = <read>`, and no row → 409 `state_changed`. Then as today: forgetGate,
forgetArchive, forgetLive, audit `event_update`. The lobby: `action` → 400, `status` as today. Other fields of the
PATCH (scene, code, photos, archive) are unchanged and may come with an action.

Plesk replaces error bodies, so the web needs a fallback message for 409 on /admin/events: „Stav plesu sa medzitým
zmenil. Pozri sa naň a skús to znova." The admin page loads the event again after a refused step.

## Web

- main.tsx: one pure rule, `redirectOf` in lib/redirect.ts (tested): gate onboarding + / (page not allowed) →
  /onboarding (as today); gate open + /onboarding on the ball → /zapoj-sa, the query string kept. While it redirects
  the page shows the stage light, so the form never flashes.
- Onboarding accepts only in open, like the server; its link to /zapoj-sa during the ball goes (unreachable now).
- Admin, ball: the „Stav plesu" card shows the machine: the four states in a row with the current one marked (the
  rehearsal as „Pred plesom · skúška"), a line on what the guests and the wall see now, buttons for the steps allowed
  now, the in-page confirmation, the settle, and every button off while a step is on its way. The ceremony card
  becomes part of it. The preview link stays.
- Admin, lobby: unchanged.

## Approaches

- A, chosen: keep the two stored values and add the machine as a shared table with named actions that the server
  enforces. No migration, the wall unchanged, web and API zips only.
- B: one stored night state in a new column. Needs a migration and changes in the wall six weeks before the ball, and
  the server would still not know when the ceremony ends.
- C: only the redirect (/onboarding → /zapoj-sa while live) with the two switches as today. Leaves the misclicks and
  the stale-page races, and between the two switches the guests' phones would see the waiting picture, which the user
  does not want.

## My calls

- „Ples práve začína" asks once more („Áno, začíname"), so a pocket tap cannot start the ball.
- The rehearsal gets its own button, „Skúška otvorenia".
- „Vrátiť pred ples" is the correction for an early start; it replaces „Pripraviť znova" during the ball.
- After the ball /onboarding also goes to /zapoj-sa (its closed thank-you note).
- Attendance is refused during the ball (the form cannot be reached then anyway).
- „Vypnúť" asks first: it hides the onboarding from invited guests.

## Left to the builder

Names, CSS, the test layout, how api-smoke walks the table.

## Known limits

- The LED PC must hold a valid admin session (12 h cookie) until the start: a login more than 12 h before the start
  ends the preview, and the wall goes to /onboarding. Log in on the day (the cheat sheet's afternoon step).
- The settle is client side: a second phone could start within 6 s of another phone's „Pripraviť znova".
