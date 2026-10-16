#Requires -RunAsAdministrator
param(
  [ValidateRange(1, 65535)][int]$Port = 4173,
  [ValidateSet('127.0.0.1', '0.0.0.0')][string]$ListenAddress = '127.0.0.1'
)

$ErrorActionPreference = 'Stop'
Import-Module ScheduledTasks -ErrorAction Stop

$sourceRoot = $PSScriptRoot
$installRoot = Join-Path $env:ProgramData 'TrakCutPilot'
$webTaskName = 'TrakCut-Pilot-Web'
$healthTaskName = 'TrakCut-Pilot-Health'
$upstreamTaskName = 'TrakCut-Pilot-Upstreams'
$taskNames = @($webTaskName, $healthTaskName, $upstreamTaskName)

foreach ($taskName in $taskNames) {
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    throw "A task named '$taskName' already exists. The existing pilot installation was not changed."
  }
}
if (Test-Path -LiteralPath $installRoot) {
  throw "The installation folder already exists: $installRoot. The existing data was not changed."
}

$requiredFiles = @(
  'index.html', 'app.js', 'styles.css', 'server.js', 'package.json',
  'README.md', 'Install-TrakCutPilot.ps1', 'Update-TrakCutPilot.ps1',
  'Run-TrakCutPilot.ps1', 'Measure-TrakCutPilot.ps1', 'Uninstall-TrakCutPilot.ps1',
  'assets\offline-variants.json', 'assets\rebase-enzymes.json',
  'assets\zerossl-ecc-dv-ssl-ca-2.pem',
  'assets\trackcut.ico', 'assets\trackcut.png'
)
foreach ($relativePath in $requiredFiles) {
  if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot $relativePath) -PathType Leaf)) {
    throw "Missing package file: $relativePath"
  }
}

$nodePath = Join-Path $env:ProgramFiles 'nodejs\node.exe'
if (-not (Test-Path -LiteralPath $nodePath -PathType Leaf)) {
  throw 'Install Node.js 24 LTS or newer for all users before running this installer.'
}
$nodeVersion = & $nodePath --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+\.\d+\.\d+)$') {
  throw 'Node.js version could not be checked.'
}
$parsedNodeVersion = [version]$Matches[1]
if ($parsedNodeVersion -lt [version]'24.0.0') {
  throw "Node.js 24 LTS or newer is required; found $nodeVersion."
}
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
  throw "Port $Port is already in use. Choose another port with -Port."
}

New-Item -ItemType Directory -Path $installRoot -ErrorAction Stop | Out-Null
$icaclsPath = Join-Path $env:SystemRoot 'System32\icacls.exe'
& $icaclsPath $installRoot /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'Could not secure the pilot folder permissions. No scheduled tasks were created.'
}
New-Item -ItemType Directory -Path (Join-Path $installRoot 'assets') | Out-Null
New-Item -ItemType Directory -Path (Join-Path $installRoot 'data') | Out-Null
New-Item -ItemType Directory -Path (Join-Path $installRoot 'logs') | Out-Null
foreach ($relativePath in $requiredFiles) {
  Copy-Item -LiteralPath (Join-Path $sourceRoot $relativePath) -Destination (Join-Path $installRoot $relativePath) -ErrorAction Stop
}

$powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$runnerPath = Join-Path $installRoot 'Run-TrakCutPilot.ps1'
$measurePath = Join-Path $installRoot 'Measure-TrakCutPilot.ps1'
$quote = [char]34
$principal = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$webArgs = "-NoProfile -ExecutionPolicy Bypass -File $quote$runnerPath$quote -NodePath $quote$nodePath$quote -Port $Port -ListenAddress $ListenAddress"
$webAction = New-ScheduledTaskAction -Execute $powershellPath -Argument $webArgs -WorkingDirectory $installRoot
$webSettings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew -StartWhenAvailable
Register-ScheduledTask -TaskName $webTaskName -Action $webAction -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $webSettings -Principal $principal -Description 'Runs the local TrakCut web pilot at Windows startup.' | Out-Null

$healthArgs = "-NoProfile -ExecutionPolicy Bypass -File $quote$measurePath$quote -Port $Port -Mode Health"
$healthAction = New-ScheduledTaskAction -Execute $powershellPath -Argument $healthArgs -WorkingDirectory $installRoot
$healthTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 365)
$probeSettings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -MultipleInstances IgnoreNew -StartWhenAvailable
Register-ScheduledTask -TaskName $healthTaskName -Action $healthAction -Trigger $healthTrigger -Settings $probeSettings -Principal $principal -Description 'Records TrakCut availability, response time, and memory every five minutes.' | Out-Null

$upstreamArgs = "-NoProfile -ExecutionPolicy Bypass -File $quote$measurePath$quote -Port $Port -Mode Full"
$upstreamAction = New-ScheduledTaskAction -Execute $powershellPath -Argument $upstreamArgs -WorkingDirectory $installRoot
Register-ScheduledTask -TaskName $upstreamTaskName -Action $upstreamAction -Trigger (New-ScheduledTaskTrigger -Daily -At '03:00') -Settings $probeSettings -Principal $principal -Description 'Checks one rsID and REBASE through TrakCut every day.' | Out-Null

Start-ScheduledTask -TaskName $webTaskName
Start-Sleep -Seconds 3
$firstCheck = & $measurePath -Port $Port -Mode Health
if (-not $firstCheck.health_ok) {
  throw "Pilot tasks were installed, but the server did not answer. Inspect $(Join-Path $installRoot 'logs\server.log')."
}
Write-Output "Installed in $installRoot"
Write-Output "Local URL: http://127.0.0.1:$Port/index.html"
Write-Output "Measurements: $(Join-Path $installRoot 'data\pilot-metrics.csv')"
Write-Output "Server log: $(Join-Path $installRoot 'logs\server.log')"
