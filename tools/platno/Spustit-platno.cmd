@echo off
rem Platno plesu TUKE 2027: opens the hall screen (/stena) full screen in Google Chrome, else Microsoft Edge, with the
rem ceremony's sound unlocked from the start (--autoplay-policy=no-user-gesture-required), in a browser profile of its
rem own on this PC, so the switches apply even when the browser already runs. Copy the whole folder tools\platno to a
rem USB stick and double-click this file on the hall PC; Alt+F4 ends the screen.
rem   Spustit-platno.cmd [address]      the address overrides the one below (local tests)
rem Test hooks: PLATNO_PREHLIADAC=chrome or edge, PLATNO_PARAMETRE=more switches, PLATNO_OBRAZOVKA=screen number.
setlocal EnableExtensions DisableDelayedExpansion

rem The screen's address. An access code for the guests' lights goes here as ?k=CODE, made of ASCII letters and digits
rem only: cmd reads this file in the console's code page, so letters with diacritics (or a %) would arrive changed and
rem the wall's QR would carry a code that refuses every guest's light.
set "ADRESA=https://srdcom.tuke.sk/stena/"
if not "%~1"=="" set "ADRESA=%~1"
set "TU=%~dp0"
rem From here on variables are read with ! (safe with the & ? ( ) of addresses and paths).
setlocal EnableDelayedExpansion

echo Platno plesu TUKE 2027
echo Adresa:     !ADRESA!

rem ---- the browser: Google Chrome, else Microsoft Edge (both Chromium: the same switches)
set "PREHLIADAC="
if /i "!PLATNO_PREHLIADAC!"=="edge" goto :edge
call :hladaj "Google\Chrome\Application\chrome.exe" chrome.exe
if defined PREHLIADAC (
  set "MENO=Google Chrome"
  set "DRUH=chrome"
  goto :mame
)
if /i "!PLATNO_PREHLIADAC!"=="chrome" (
  echo CHYBA: Google Chrome sa nenasiel.
  goto :chyba
)
:edge
call :hladaj "Microsoft\Edge\Application\msedge.exe" msedge.exe
if defined PREHLIADAC (
  set "MENO=Microsoft Edge"
  set "DRUH=edge"
  goto :mame
)
if /i "!PLATNO_PREHLIADAC!"=="edge" (
  echo CHYBA: Microsoft Edge sa nenasiel.
  goto :chyba
)
echo CHYBA: Nenasiel sa Google Chrome ani Microsoft Edge. Nainstaluj Google Chrome a spusti skript znova.
:chyba
pause
exit /b 1

:mame
echo Prehliadac: !MENO!
set "PROFIL=!LOCALAPPDATA!\PlesTUKE-platno\!DRUH!"
rem The screen never runs twice: a second start would only add a tab to the running screen (its switches ignored, two
rem ceremonies and an echo in the hall). Checked now and again right before the start (a second console may wait at
rem the screen question meanwhile). The running one is never closed from here: a stray run must not end the screen.
call :bezi && goto :uz_bezi

rem ---- the network and the screen: the PowerShell helper next to this file (optional; without it the screen opens anyway)
set "POZICIA="
set "POZICIA_SUBOR=!TEMP!\platno-pozicia-!RANDOM!!RANDOM!.txt"
set "KONTROLA=0"
if exist "!TU!platno-pomocnik.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "!TU!platno-pomocnik.ps1" -Url "!ADRESA!" -Vystup "!POZICIA_SUBOR!" 2>nul
  if not errorlevel 1 set "KONTROLA=1"
)
if "!KONTROLA!"=="0" echo Siet:       neoverena (PowerShell nie je dostupny)
if "!KONTROLA!"=="1" if exist "!POZICIA_SUBOR!" set /p POZICIA=<"!POZICIA_SUBOR!"
if exist "!POZICIA_SUBOR!" del "!POZICIA_SUBOR!" >nul 2>&1

rem ---- the launch: kiosk, sound without a click, nothing over the projection (crash or first-run bubbles; a Slovak
rem browser never offers to translate the Slovak page: --disable-features=Translate no longer hides that bubble, Chrome
rem 158), and no throttling when another window covers the screen (the ceremony's timeline must keep its pace)
set PARAMETRE=--kiosk --autoplay-policy=no-user-gesture-required --lang=sk --no-first-run --no-default-browser-check --noerrdialogs --disable-session-crashed-bubble --hide-crash-restore-bubble --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling
if "!DRUH!"=="edge" set PARAMETRE=!PARAMETRE! --edge-kiosk-type=fullscreen
if defined POZICIA set PARAMETRE=!PARAMETRE! --window-position=!POZICIA!
if defined PLATNO_PARAMETRE set PARAMETRE=!PARAMETRE! !PLATNO_PARAMETRE!
call :bezi && goto :uz_bezi
echo Spustam... Ukoncenie platna: Alt+F4
start "" "!PREHLIADAC!" --user-data-dir="!PROFIL!" !PARAMETRE! "!ADRESA!"
rem a moment to read the lines above (ping also works where timeout refuses redirected input)
ping -n 6 127.0.0.1 >nul
exit /b 0

:uz_bezi
echo CHYBA: Platno uz bezi. Zatvor ho klavesmi Alt+F4 na obrazovke s platnom a spusti skript znova.
goto :chyba

rem ---- :bezi: errorlevel 0 while the profile's browser runs. Chromium keeps <profile>\lockfile open for writing
rem (shared for reading only) and deletes it when it ends; a lockfile left by a power cut can be written to again.
:bezi
if not exist "!PROFIL!\lockfile" exit /b 1
2>nul (>>"!PROFIL!\lockfile" type nul) && exit /b 1
exit /b 0

rem ---- :hladaj <path under Program Files or LocalAppData> <App Paths name>: sets PREHLIADAC when the browser is found
:hladaj
set "PREHLIADAC="
for %%K in ("!ProgramFiles!" "!ProgramFiles(x86)!" "!LOCALAPPDATA!") do (
  if not defined PREHLIADAC if exist "%%~K\%~1" set "PREHLIADAC=%%~K\%~1"
)
if defined PREHLIADAC exit /b 0
call :register "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~2"
if defined PREHLIADAC exit /b 0
call :register "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~2"
exit /b 0

rem ---- :register <key>: the key's default value (REG_SZ or REG_EXPAND_SZ) when that file exists
:register
set "RIADOK="
for /f "delims=" %%L in ('reg query "%~1" /ve 2^>nul ^| findstr /c:"REG_"') do set "RIADOK=%%L"
if not defined RIADOK exit /b 0
set "HODNOTA=!RIADOK:*REG_=!"
for /f "tokens=1,*" %%A in ("!HODNOTA!") do set "HODNOTA=%%~B"
call set "HODNOTA=%HODNOTA%"
if exist "!HODNOTA!" set "PREHLIADAC=!HODNOTA!"
exit /b 0
