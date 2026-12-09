# Deň plesu: the ball night without rehearsal states and without a login on the screen (design)

Approved by the user on 2026-12-09 („Áno, postav to"), after the first production rehearsal.

## Intent

At the Hilton nobody logs in on the PC that drives the projector, and no browser windows are shown there: the
technician opens one address once, and the user controls the whole night from the phone. The rehearsal states
(„Pred plesom · skúška") confuse; the user tests by walking through the real states at night, when nobody registers.
The night test must be the ball as it will run: the screen without a login, music, guests' lights and photos.

## States (the admin's card, left to right)

| State | Stored (status + show) | The screen (/stena) | Guests (QR of the invitations and programmes) |
|---|---|---|---|
| Pred plesom (`before`) | open | dark screen with the star (the teaser without its button) | only the attendance confirmation |
| Deň plesu (`day`) | live + waiting | the waiting picture (dark world map, only Košice) | /onboarding → /zapoj-sa, lights and photos accepted |
| Slávnostné otvorenie (`ceremony`) | live + started, less than `CEREMONY_SECONDS` since the start | the narrated opening | lights and photos accepted |
| Ples prebieha (`ball`) | live + started (later), or live + off | the evening by itself (map and globe) | lights and photos accepted |
| Po plese (`after`) | closed | the wall to look at | read only |

`Vypnuté` (`off`, status draft) leaves the flow: no step leads there; a database in draft shows it with „Zapnúť".

Steps (buttons; the confirming ones ask in the page first):
- Pred plesom: „Začať deň plesu" → Deň plesu (live, waiting).
- Deň plesu: „Spustiť slávnostné otvorenie" → Slávnostné otvorenie (started now); ghost „Vrátiť pred ples" → Pred plesom.
- Slávnostné otvorenie: none of its own; it becomes Ples prebieha by itself `CEREMONY_SECONDS` (370 s: the ceremony with
  sound is 364.5 s from the music, plus the wall's moment to notice the start) after the start; ghost „Vrátiť do dňa
  plesu" → Deň plesu (the screen waits again, a later start plays the ceremony again).
- Ples prebieha: „Ukončiť ples" → Po plese; ghost „Vrátiť do dňa plesu".
- Po plese: „Znova otvoriť ples" → Ples prebieha (the ceremony does not replay); ghost „Vrátiť pred ples" → Pred plesom
  (after a night test the attendance confirmation works again).

## The screen: /stena

The existing route /stena (an alias of the wall since the first version, kiosk) becomes the screen's address: kiosk,
with the ceremony's sound (as `?zvuk=1`), no login, never redirected to the onboarding. Before Deň plesu it shows the
teaser without its button; it turns into the waiting picture by itself when the gate opens. The ceremony plays only if
the screen showed the waiting picture before the start (as today). One click on the screen after opening unlocks the
sound (the browser's rule), or Chrome runs with `--autoplay-policy=no-user-gesture-required`.

## Guests' lights and photos during Deň plesu

Accepted (status live). The screen collects them without drawing them (as the waiting picture does today): the lights
fly in as the ceremony's finale, the photos come after the finale as new ones, one after another (the newest 12; older
ones return in the usual rotation).

## Deleting test lights

/admin gets „Zmazať všetky svetlá" (like „Zmazať všetky fotky"), allowed only while guests cannot send lights (status
draft or open, for the ball: Pred plesom). It deletes the venue's submissions (their lights by cascade) and the place
photos of those lights; audit `lights_delete_all`.

## Approaches

- The end of the opening by time on the server (chosen): the night state is read from the stored values and the start
  time; nothing has to report the end. The screen is not logged in (it cannot write), and if it fails the night still
  moves on.
- The screen reports the end: needs a public write or a login on the screen, and stops when the screen is off.
- The admin presses „Ples prebieha": the user wants it automatic.
- A stored new state (migration 0007 on both TUKE databases): no gain over reading live + waiting as Deň plesu.

## Constraints

No migration (the states come from status, show_state and show_started_at). The API stays Node-18-compatible. Every
step stays a compare-and-set from the state the admin's page showed (`from`); a page that still shows Slávnostné
otvorenie when the server already counts Ples prebieha is the same stored state and is accepted. Plesk replaces error
bodies: the web needs fallback messages for new refusals. Upload the web and API zips together (the old card's actions
are refused by the new API and the other way round).

## Non-goals

Rehearsal states. The www certificate (a Plesk setting). The admin's preview (`?nahlad=1`) stays for development but is
no longer part of the night.

## Left to the builder

Action names, the settle time after a step into Deň plesu (the screen's gate poll is 10 s), the texts of hints and
confirmations, how the server exposes the night state (the card must not need its own clock), a way to shorten the
opening for local smoke tests.
