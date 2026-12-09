# The hall screen's launcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A USB script that opens https://srdcom.tuke.sk/stena/ full screen on the hall PC with the ceremony's sound unlocked from the start.

**Architecture:** `Spustit-platno.cmd` finds Chrome (else Edge) and launches it in a profile of its own with kiosk and
autoplay switches; it works alone. A helper `platno-pomocnik.ps1` beside it checks the network and picks the screen
(PowerShell keeps that readable; cmd quoting of URLs and pipelines would not); if the helper is missing or PowerShell is
blocked, the cmd says so and launches anyway. A throwaway Node harness (session scratchpad, not committed) runs the cmd
with the test hooks and checks the launched browser over the DevTools protocol.

**Tech Stack:** Windows cmd, Windows PowerShell 5.1, Chrome/Edge command-line switches; Node 24 (harness only).

**Spec:** `docs/superpowers/specs/2026-12-09-platno-spustac-design.md`

## Global Constraints

- Files ASCII only, CRLF (`.gitattributes`: `*.cmd text eol=crlf`, `*.ps1 text eol=crlf`); messages Slovak without diacritics.
- Default address `https://srdcom.tuke.sk/stena/` in a variable at the top of the cmd; the first argument overrides it.
- Browser order: Google Chrome, then Microsoft Edge; each looked up in `%ProgramFiles%`, `%ProgramFiles(x86)%`,
  `%LOCALAPPDATA%` (`...\Google\Chrome\Application\chrome.exe`, `...\Microsoft\Edge\Application\msedge.exe`), then App
  Paths in HKLM and HKCU.
- Profile `%LOCALAPPDATA%\PlesTUKE-platno\chrome` or `...\edge`.
- Switches: `--kiosk` (Edge also `--edge-kiosk-type=fullscreen`), `--autoplay-policy=no-user-gesture-required`,
  `--no-first-run`, `--no-default-browser-check`, `--lang=sk` (ruled in Task 1: replaces `--disable-features=Translate`,
  which Chrome 158 ignores for the translate bubble), `--noerrdialogs`,
  `--disable-session-crashed-bubble`, `--hide-crash-restore-bubble`, `--disable-backgrounding-occluded-windows`,
  `--disable-renderer-backgrounding`, `--disable-background-timer-throttling`, `--user-data-dir=<profile>`, plus
  `--window-position=<x>,<y>` when a screen was chosen, plus `%PLATNO_PARAMETRE%`.
- Test hooks: `PLATNO_PREHLIADAC=chrome|edge`, `PLATNO_PARAMETRE`, `PLATNO_OBRAZOVKA=<n>`.
- No admin rights, no installation, no change to Windows settings.

## Review Focus

- The user's own Chrome already runs: the kiosk instance must still get the switches (own `--user-data-dir`).
- An address with `?k=CODE&...`: the browser must open it unchanged (cmd treats `&` specially).
- The script runs from a USB folder whose path has spaces and parentheses (`E:\Ples TUKE (USB)\`).
- PowerShell blocked or missing: the screen still opens, the console says the check was skipped.
- No supported browser (this PC has no Edge: EU users may uninstall it): a clear message, exit code 1, nothing launched.

---

### Task 1: The launcher and its helper

**Files:**
- Create: `tools/platno/Spustit-platno.cmd`, `tools/platno/platno-pomocnik.ps1`, `.gitattributes`
- Test: `<scratchpad>/platno-test.mjs` (not committed)

**Interfaces:**
- `Spustit-platno.cmd [address]`: exit 0 after launching, 1 when no browser is found. Console lines (exact):
  `Platno plesu TUKE 2027`, `Adresa:     <address>`, `Prehliadac: Google Chrome` | `Prehliadac: Microsoft Edge`,
  `CHYBA: Nenasiel sa Google Chrome ani Microsoft Edge. Nainstaluj Google Chrome a spusti skript znova.` (forced Edge:
  `CHYBA: Microsoft Edge sa nenasiel.`), `Siet:       neoverena (PowerShell nie je dostupny)`,
  `Spustam... Ukoncenie platna: Alt+F4` (then the window closes after 5 s).
- `platno-pomocnik.ps1 -Url <address> -Vystup <file>`: prints `Siet:       stena OK, zvuk OK` or
  `Siet:       stena CHYBA (<reason>), zvuk ...` + `Skontroluj internet. Hotelova Wi-Fi moze chciet prihlasenie v beznom
  prehliadaci.` and waits for Enter (`Stlac Enter pre spustenie aj tak, alebo zatvor toto okno.`); with 2+ screens
  prints `Obrazovky:  1) 1920x1080   2) 2560x1440 (hlavna) ...` (left to right) and asks
  `Na ktorej obrazovke ma bezat platno? [1-N]` (`PLATNO_OBRAZOVKA` answers it: `Obrazovka:  <n> (PLATNO_OBRAZOVKA)`);
  writes `<x>,<y>` (a point a quarter inside the chosen screen) or nothing to `<file>`; exit 0. TLS 1.2 forced,
  10 s timeout per request, the reason without characters cmd would choke on.
- The cmd runs the helper with `powershell -NoProfile -ExecutionPolicy Bypass -File`; exit 0 = read the position,
  anything else (missing file, 9009, policy) = the `neoverena` line.

- [ ] **Step 1: Write the harness** `platno-test.mjs`: runs `cmd /d /c <cmd> <address>` with the hooks, captures stdout and
  the exit code, waits for `http://127.0.0.1:<port>/json/list`, evaluates in the page, reads the browser's command line
  (`Get-CimInstance Win32_Process`), then `Browser.close`. Cases and assertions (state of the local night: `day`):
  1. `chrome-lan`: Chrome, `PLATNO_OBRAZOVKA` = the left screen, address `http://192.168.1.123:5173/stena`; stdout has
     `Prehliadac: Google Chrome` and `stena OK, zvuk OK`; `new AudioContext().state === 'running'`,
     `navigator.userActivation.hasBeenActive === false`, `.wall-sound-hint` gone within 20 s (the wall's own audio runs),
     `screenX` inside the left screen and `innerWidth`/`innerHeight` = its size; the command line has
     `--autoplay-policy=no-user-gesture-required` and `PlesTUKE-platno\chrome`.
  2. `url-usb`: the folder copied to `<scratchpad>\USB test (E)\`, address
     `http://192.168.1.123:5173/o-projekte?k=TEST&x=1`; `location.href` equals it.
  3. `no-powershell`: `PATH=C:\Windows\System32`; stdout has the `neoverena` line; the page still opens.
  4. `edge-missing`: `PLATNO_PREHLIADAC=edge`; stdout has `CHYBA: Microsoft Edge sa nenasiel.`, exit code 1, no
     DevTools port opens within 5 s.
  5. `offline`: address `http://192.168.1.123:5999/stena`, stdin `\r\n`; stdout has `stena CHYBA` and the Wi-Fi line;
     the page opens after the Enter.
- [ ] **Step 2: Run it:** `node <scratchpad>/platno-test.mjs` → every case FAILS (the cmd does not exist).
- [ ] **Step 3: Write `Spustit-platno.cmd`, `platno-pomocnik.ps1` and `.gitattributes`** per the Interfaces.
- [ ] **Step 4: Run it again** → 5/5 PASS; also double-click run of the cmd against the local wall (manual look: no
  translate or crash bubble, cursor hidden, kiosk). Edge itself cannot run here (not installed): note it for the
  native PC or the hall PC rehearsal.
- [ ] **Step 5: Commit** `tools/platno/*`, `.gitattributes`, the spec and this plan:
  `Hall screen launcher: kiosk Chrome/Edge with the sound unlocked (USB script)`.

### Task 2: The README and CLAUDE.md

**Files:**
- Modify: `README.md` (section „Plátno na plese": the script from USB as step 1, the manual Chrome + F11 + click as the
  fallback; the `AutoplayAllowlist` policy as an option for an admin; Alt+F4; Edge may be missing on EU PCs)
- Modify: `CLAUDE.md` (Layout `tools/platno`, the screen section: the launcher, profile, switches, hooks, the local
  verification and its gap)

- [ ] **Step 1: Write both sections.**
- [ ] **Step 2: Check:** `git diff --stat` shows only the two files; README renders (no broken table/list).
- [ ] **Step 3: Commit** `Docs: the hall screen's USB launcher`, then push
  (`GCM_INTERACTIVE=never GIT_TERMINAL_PROMPT=0 git push`).
