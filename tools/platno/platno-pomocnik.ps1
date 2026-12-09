# Platno plesu TUKE 2027: the helper of Spustit-platno.cmd (optional: without it the screen opens anyway).
# Checks that the screen's address and the ceremony's sound answer (a hall's Wi-Fi may still want a login) and, with two
# or more screens, asks which one the screen runs on. Writes "<x>,<y>" (a point a quarter inside that screen, for the
# browser's --window-position) or nothing to -Vystup and exits 0. Windows PowerShell 5.1; ASCII only.
# PLATNO_OBRAZOVKA=<n> answers the screen question (tests).
param(
  [Parameter(Mandatory = $true)][string]$Url,
  [Parameter(Mandatory = $true)][string]$Vystup
)
$ErrorActionPreference = 'Stop'

# a short reason for the console: the HTTP status, else the error's message without odd characters
function Get-Dovod([System.Management.Automation.ErrorRecord]$e) {
  $code = 0
  try { $code = [int]$e.Exception.Response.StatusCode } catch { }
  if ($code) { return "HTTP $code" }
  $m = ($e.Exception.Message -replace '[^\p{L}\p{N} .,:/-]', ' ' -replace '\s+', ' ').Trim()
  if ($m.Length -gt 70) { $m = $m.Substring(0, 70) + '...' }
  return $m
}

# -Json: the answer must be JSON too (the TUKE server answers a missing file with 302 to /index.html, which is 200 HTML)
function Test-Adresa([string]$u, [switch]$Json) {
  try {
    $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 10 -MaximumRedirection 5
    if ($r.StatusCode -ne 200) { return "CHYBA (HTTP $($r.StatusCode))" }
    if ($Json) {
      try { $null = $r.Content | ConvertFrom-Json } catch { return 'CHYBA (subor nie je manifest)' }
    }
    return 'OK'
  } catch {
    return "CHYBA ($(Get-Dovod $_))"
  }
}

# ---- the network: the screen's page and the sound's manifest
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }
try {
  $povod = ([Uri]$Url).GetLeftPart([UriPartial]::Authority)
  $stena = Test-Adresa $Url
  $zvuk = Test-Adresa ($povod + '/audio/otvaranie/manifest.json') -Json
} catch {
  $stena = 'CHYBA (zla adresa)'
  $zvuk = 'CHYBA (zla adresa)'
}
Write-Host ('Siet:       stena {0}, zvuk {1}' -f $stena, $zvuk)
if ($stena -ne 'OK') {
  Write-Host 'Skontroluj internet. Hotelova Wi-Fi moze chciet prihlasenie v beznom prehliadaci.'
} elseif ($zvuk -ne 'OK') {
  Write-Host 'Zvukove subory chybaju: otvorenie by bezalo bez zvuku. Skontroluj nasadenie webu.'
}
if ($stena -ne 'OK' -or $zvuk -ne 'OK') {
  Write-Host 'Stlac Enter pre spustenie aj tak, alebo zatvor toto okno.'
  [void][Console]::In.ReadLine()
}

# ---- the screen: numbered left to right; the browser's window is placed inside the chosen one before kiosk mode
$pozicia = ''
try {
  Add-Type -AssemblyName System.Windows.Forms
  $obrazovky = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
  if ($obrazovky.Count -ge 2) {
    $zoznam = for ($i = 0; $i -lt $obrazovky.Count; $i++) {
      $b = $obrazovky[$i].Bounds
      $hlavna = if ($obrazovky[$i].Primary) { ' (hlavna)' } else { '' }
      '{0}) {1}x{2}{3}' -f ($i + 1), $b.Width, $b.Height, $hlavna
    }
    Write-Host ('Obrazovky:  ' + ($zoznam -join '   '))
    $n = 0
    if ([int]::TryParse("$env:PLATNO_OBRAZOVKA", [ref]$n) -and $n -ge 1 -and $n -le $obrazovky.Count) {
      Write-Host "Obrazovka:  $n (PLATNO_OBRAZOVKA)"
    } elseif ([Console]::IsInputRedirected) {
      $n = 0 # nobody to ask: the browser opens where it likes
    } else {
      do {
        $odpoved = Read-Host ('Na ktorej obrazovke ma bezat platno? [1-{0}]' -f $obrazovky.Count)
      } until ([int]::TryParse($odpoved, [ref]$n) -and $n -ge 1 -and $n -le $obrazovky.Count)
    }
    if ($n -ge 1) {
      $b = $obrazovky[$n - 1].Bounds
      $pozicia = '{0},{1}' -f ($b.X + [int][Math]::Floor($b.Width / 4)), ($b.Y + [int][Math]::Floor($b.Height / 4))
    }
  }
} catch {
  Write-Host 'Obrazovky:  nezistene (okno sa otvori na hlavnej obrazovke)'
}
Set-Content -LiteralPath $Vystup -Value $pozicia -Encoding Ascii
exit 0
