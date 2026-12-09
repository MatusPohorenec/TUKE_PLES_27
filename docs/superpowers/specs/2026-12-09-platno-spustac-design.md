# The hall screen's launcher (USB script) – design

Approved by the user on 2026-12-09 (short design: a small change).

## Intent

The ceremonial opening must never run silent in a hall full of people (the user, 2026-12-09: „nesmieme dopustiť, že to
pôjde bez zvuku v sále plnej ľudí"). Today the screen (`/stena`) needs one click before the start: the browser keeps
Web Audio suspended until a user gesture, and a ceremony started while it is suspended runs silent by design. In the
local night test of 2026-12-09 both screens (the user's Chrome and a Samsung TV's browser) stayed silent; the same flow
in a tab that had been clicked played the music and every sentence. The hall is driven by one Windows PC.

## Goal

A script on a USB stick: run it on the hall PC and the screen opens https://srdcom.tuke.sk/stena full screen with the
sound unlocked from the start (no click, survives F5), in whichever supported browser the PC has.

Non-goals: changing the wall or the API (the wall never starting silent, and the screen reporting its sound state to
/admin, were proposed as B and C and left for later); Firefox; locking down the PC (Windows kiosk / assigned access);
changing Windows settings (power, notifications).

Anti-goals: a launcher whose flags are silently ignored (another Chrome already running), a translate or crash bubble
over the projection, a script that needs installation, admin rights or PowerShell to work.

## Approaches

- A: a launcher with Chrome's `--autoplay-policy=no-user-gesture-required` in a profile of its own (chosen, as a
  portable .cmd at the user's suggestion). Google documents the flag (mainly for testing) and recommends the enterprise
  policies for kiosks; verified on Chrome 158 on the Docker PC: with the flag a new AudioContext is `running` without a
  gesture at http://192.168.1.123:5173, without it `suspended`.
- The enterprise policy `AutoplayAllowlist` (HKLM registry): applies to every Chrome window on the PC but needs admin
  rights on a PC that is not ours and marks Chrome as managed. Left as an option in the README.
- OBS / vMix browser inputs (what AV crews use for HTML graphics): another layer with reported silent-audio and sync
  problems; rejected.
- B (the wall waits for the sound instead of starting silent) and C (the screen's sound state in /admin): later, if the
  user wants them.

## Design

`tools/platno/Spustit-platno.cmd`, plain cmd (ASCII only, CRLF; `.gitattributes` keeps `*.cmd` CRLF):

1. The address: `https://srdcom.tuke.sk/stena/` in a variable at the top (an access code goes there as `?k=CODE`);
   the first argument overrides it (local tests).
2. The browser: Google Chrome (Program Files, Program Files (x86), LocalAppData, App Paths in the registry), else
   Microsoft Edge (the same places; present on every Windows 10/11). Both are Chromium and take the same switches.
3. The network check (PowerShell, skipped with a note if PowerShell is blocked): the address and the sound manifest
   (`<origin>/audio/otvaranie/manifest.json`) must answer 200; otherwise the reason (e.g. a hotel Wi-Fi asking for a
   login in a normal browser) and the browser starts only after a key press.
4. The screen: with two or more screens the script lists them and asks which one; the window is placed inside it
   (`--window-position`) before kiosk mode makes it full screen. One screen: no question.
5. The launch, in a profile of its own on that PC (`%LOCALAPPDATA%\PlesTUKE-platno\<browser>`): the switches apply even
   when the browser already runs with the user's own profile, and the rehearsal and the night share the profile (its
   GPU shader cache: in a fresh profile the first archive postcard stalls ~0.5 s). Switches: `--kiosk` (Edge also
   `--edge-kiosk-type=fullscreen`), `--autoplay-policy=no-user-gesture-required`, `--no-first-run`,
   `--no-default-browser-check`, `--lang=sk` (a Slovak browser never offers to translate the Slovak page; the planned
   `--disable-features=Translate` no longer hides that bubble in Chrome 158, seen in the verification), `--noerrdialogs`,
   `--disable-session-crashed-bubble`,
   `--hide-crash-restore-bubble`, and the background throttling switches (`--disable-backgrounding-occluded-windows`,
   `--disable-renderer-backgrounding`, `--disable-background-timer-throttling`: a window over the screen, e.g. a
   notification, must not slow the ceremony's timeline).
6. Alt+F4 ends it (the script says so).

Test hooks (environment variables, for the local verification): `PLATNO_PREHLIADAC=chrome|edge` forces a browser,
`PLATNO_PARAMETRE` adds switches (e.g. `--remote-debugging-port`), `PLATNO_OBRAZOVKA=<n>` answers the screen question.

## Left to the builder

Messages in Slovak without diacritics (cmd on a foreign PC often garbles them); the README section „Plátno na plese"
gets the script as the main way (the manual Chrome + F11 + click stays as the fallback); CLAUDE.md records it.
