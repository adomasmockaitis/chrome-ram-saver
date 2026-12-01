@echo off
setlocal
title RAM Guard - 1-Klick-Installer & Updater
echo.
echo   RAM Guard wird geladen und eingerichtet...
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; " ^
  "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; " ^
  "$repo = 'adomasmockaitis/chrome-ram-saver'; " ^
  "$installDir = Join-Path $env:LOCALAPPDATA 'RAM-Guard'; " ^
  "$headers = @{ 'User-Agent' = 'RAM-Guard-Installer'; 'Accept' = 'application/vnd.github+json' }; " ^
  "Write-Host '1/4 Suche neueste Version auf GitHub...'; " ^
  "$rel = Invoke-RestMethod -Uri ('https://api.github.com/repos/' + $repo + '/releases/latest') -Headers $headers -TimeoutSec 30; " ^
  "$asset = $rel.assets | Where-Object { $_.name -like 'ram-guard-*.zip' } | Select-Object -First 1; " ^
  "if (-not $asset) { throw 'Kein ram-guard-*.zip Release gefunden.'; } " ^
  "$tmpDir = Join-Path $env:TEMP ('ramguard-inst-' + [Guid]::NewGuid().ToString('N')); " ^
  "New-Item -ItemType Directory -Path $tmpDir | Out-Null; " ^
  "try { " ^
  "  $zipPath = Join-Path $tmpDir 'ramguard.zip'; " ^
  "  $extDir = Join-Path $tmpDir 'extract'; " ^
  "  Write-Host ('2/4 Lade ' + $asset.name + ' herunter...'); " ^
  "  Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing -Headers $headers -TimeoutSec 120; " ^
  "  Expand-Archive -LiteralPath $zipPath -DestinationPath $extDir -Force; " ^
  "  if (-not (Test-Path -LiteralPath (Join-Path $extDir 'manifest.json'))) { throw 'manifest.json fehlt im Archiv.'; } " ^
  "  if (-not (Test-Path -LiteralPath $installDir)) { New-Item -ItemType Directory -Path $installDir -Force | Out-Null; } " ^
  "  Write-Host ('3/4 Entpacke nach ' + $installDir + '...'); " ^
  "  Get-ChildItem -LiteralPath $extDir -Force | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $installDir -Recurse -Force }; " ^
  "} finally { " ^
  "  Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue; " ^
  "} " ^
  "Write-Host '4/4 Registriere Native-Messaging-Updater & oeffne Anleitung...'; " ^
  "$utf8 = New-Object System.Text.UTF8Encoding($false); " ^
  "$tplPath = Join-Path $installDir 'updater\com.ramguard.updater.json.template'; " ^
  "$hostBat = Join-Path $installDir 'updater\host.bat'; " ^
  "$nmJson = Join-Path $installDir 'updater\com.ramguard.updater.json'; " ^
  "if (Test-Path -LiteralPath $tplPath) { " ^
  "  $tpl = [IO.File]::ReadAllText($tplPath, $utf8); " ^
  "  $escaped = $hostBat.Replace('\', '\\'); " ^
  "  [IO.File]::WriteAllText($nmJson, $tpl.Replace('__HOST_BAT_PATH__', $escaped), $utf8); " ^
  "  foreach ($regRoot in @('HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts')) { " ^
  "    $keyPath = Join-Path $regRoot 'com.ramguard.updater'; " ^
  "    if (-not (Test-Path -LiteralPath $keyPath)) { New-Item -Path $keyPath -Force | Out-Null; } " ^
  "    Set-ItemProperty -LiteralPath $keyPath -Name '(Default)' -Value $nmJson; " ^
  "  } " ^
  "} " ^
  "Set-Clipboard -Value $installDir; " ^
  "$guidePath = Join-Path $installDir 'install-guide.html'; " ^
  "$guideUri = ([Uri]$guidePath).AbsoluteUri; " ^
  "$chromeCandidates = @( " ^
  "  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'), " ^
  "  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'), " ^
  "  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe') " ^
  "); " ^
  "$chromeExe = $chromeCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1; " ^
  "if ($chromeExe) { Start-Process -FilePath $chromeExe -ArgumentList $guideUri; } else { Start-Process $guideUri; }"

if errorlevel 1 (
  echo.
  echo   FEHLER bei der Installation. Bitte Internetverbindung pruefen.
  pause
  exit /b 1
)
exit /b 0
