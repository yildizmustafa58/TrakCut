#Requires -RunAsAdministrator
param(
  [ValidateRange(10, 120)][int]$HealthTimeoutSeconds = 45
)

$ErrorActionPreference = 'Stop'
Import-Module ScheduledTasks -ErrorAction Stop

$sourceRoot = $PSScriptRoot
$installRoot = Join-Path $env:ProgramData 'TrakCutPilot'
$webTaskName = 'TrakCut-Pilot-Web'
$taskNames = @($webTaskName, 'TrakCut-Pilot-Health', 'TrakCut-Pilot-Upstreams')
$relativeFiles = @(
  'index.html', 'app.js', 'styles.css', 'server.js', 'package.json',
  'README.md', 'Install-TrakCutPilot.ps1', 'Update-TrakCutPilot.ps1',
  'Run-TrakCutPilot.ps1', 'Measure-TrakCutPilot.ps1', 'Uninstall-TrakCutPilot.ps1',
  'assets\offline-variants.json', 'assets\rebase-enzymes.json',
  'assets\zerossl-ecc-dv-ssl-ca-2.pem',
  'assets\trackcut.ico', 'assets\trackcut.png'
)

if (-not (Test-Path -LiteralPath $installRoot -PathType Container)) {
  throw "Pilot installation not found in $installRoot. Run Install-TrakCutPilot.ps1 instead."
}
$icaclsPath = Join-Path $env:SystemRoot 'System32\icacls.exe'
& $icaclsPath $installRoot /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' /T /C | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'Could not secure the pilot folder permissions. No update files were changed.'
}
if ([IO.Path]::GetFullPath($sourceRoot).TrimEnd('\') -ieq [IO.Path]::GetFullPath($installRoot).TrimEnd('\')) {
  throw 'Run this updater from a newly extracted pilot ZIP, not from the installed folder.'
}
foreach ($relativePath in $relativeFiles) {
  if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot $relativePath) -PathType Leaf)) {
    throw "Missing update package file: $relativePath"
  }
}
foreach ($taskName in $taskNames) {
  if (-not (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)) {
    throw "Existing pilot task '$taskName' was not found. No installation files were changed."
  }
}

$webTask = Get-ScheduledTask -TaskName $webTaskName
$webArgs = [string]$webTask.Actions[0].Arguments
$runnerPath = Join-Path $installRoot 'Run-TrakCutPilot.ps1'
$serverPath = Join-Path $installRoot 'server.js'
if ($webTask.Actions.Count -ne 1 -or $webArgs.IndexOf($runnerPath, [StringComparison]::OrdinalIgnoreCase) -lt 0) {
  throw 'The web task does not point to this pilot installation. No files were changed.'
}
if ($webArgs -notmatch '(?i)(?:^|\s)-Port\s+(\d+)(?:\s|$)') {
  throw 'The web task port could not be determined. No files were changed.'
}
$port = [int]$Matches[1]
$oldVersion = [string](Get-Content -LiteralPath (Join-Path $installRoot 'package.json') -Raw | ConvertFrom-Json).version
$newVersion = [string](Get-Content -LiteralPath (Join-Path $sourceRoot 'package.json') -Raw | ConvertFrom-Json).version
if (-not $oldVersion -or -not $newVersion) {
  throw 'The installed or update package version is missing. No files were changed.'
}

function Stop-PilotWeb {
  $task = Get-ScheduledTask -TaskName $webTaskName
  if ($task.State -eq 'Running') {
    Stop-ScheduledTask -TaskName $webTaskName
  }
  for ($attempt = 0; $attempt -lt 15; $attempt++) {
    if ((Get-ScheduledTask -TaskName $webTaskName).State -ne 'Running') { break }
    Start-Sleep -Seconds 1
  }
  if ((Get-ScheduledTask -TaskName $webTaskName).State -eq 'Running') {
    throw 'The web task did not stop.'
  }

  $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
  foreach ($processId in @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction Stop
    if (-not $process -or $process.Name -ine 'node.exe' -or
        [string]::IsNullOrWhiteSpace([string]$process.CommandLine) -or
        $process.CommandLine.IndexOf($serverPath, [StringComparison]::OrdinalIgnoreCase) -lt 0) {
      throw "Port $port belongs to another process; it was not stopped."
    }
    Stop-Process -Id $processId -Force -ErrorAction Stop
  }
  for ($attempt = 0; $attempt -lt 15; $attempt++) {
    if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { return }
    Start-Sleep -Seconds 1
  }
  throw "Port $port is still in use."
}

function Start-And-CheckPilotWeb([string]$expectedVersion) {
  Start-ScheduledTask -TaskName $webTaskName
  $deadline = (Get-Date).AddSeconds($HealthTimeoutSeconds)
  do {
    try {
      $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 5
      if ($health.ok -eq $true -and [string]$health.version -eq $expectedVersion) { return }
    } catch { }
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)
  throw "The server did not report a healthy version $expectedVersion on port $port."
}

$stageRoot = Join-Path $installRoot ('.update-stage-' + [guid]::NewGuid().ToString('N'))
$backupRoot = Join-Path $installRoot ('backups\' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N'))
$previousFiles = New-Object System.Collections.Generic.List[string]
$addedFiles = New-Object System.Collections.Generic.List[string]
$webStopAttempted = $false
$filesChanged = $false

try {
  New-Item -ItemType Directory -Path $stageRoot -ErrorAction Stop | Out-Null
  New-Item -ItemType Directory -Path $backupRoot -ErrorAction Stop | Out-Null
  foreach ($relativePath in $relativeFiles) {
    $stagePath = Join-Path $stageRoot $relativePath
    New-Item -ItemType Directory -Path (Split-Path -Parent $stagePath) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $sourceRoot $relativePath) -Destination $stagePath -ErrorAction Stop

    $installedPath = Join-Path $installRoot $relativePath
    if (Test-Path -LiteralPath $installedPath -PathType Leaf) {
      $backupPath = Join-Path $backupRoot $relativePath
      New-Item -ItemType Directory -Path (Split-Path -Parent $backupPath) -Force | Out-Null
      Copy-Item -LiteralPath $installedPath -Destination $backupPath -ErrorAction Stop
      $previousFiles.Add($relativePath)
    } else {
      $addedFiles.Add($relativePath)
    }
  }
  [pscustomobject]@{
    old_version = $oldVersion
    new_version = $newVersion
    created_utc = (Get-Date).ToUniversalTime().ToString('o')
    previous_files = @($previousFiles.ToArray())
    added_files = @($addedFiles.ToArray())
  } | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $backupRoot 'manifest.json') -Encoding utf8

  $webStopAttempted = $true
  Stop-PilotWeb
  $filesChanged = $true
  foreach ($relativePath in $relativeFiles) {
    $installedPath = Join-Path $installRoot $relativePath
    New-Item -ItemType Directory -Path (Split-Path -Parent $installedPath) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $stageRoot $relativePath) -Destination $installedPath -Force -ErrorAction Stop
  }
  Start-And-CheckPilotWeb $newVersion
  Write-Output "Updated TrakCut pilot from $oldVersion to $newVersion."
  Write-Output "Local URL: http://127.0.0.1:$port/index.html"
  Write-Output "Previous application files: $backupRoot"
  Write-Output 'Data, cache, logs, and the three scheduled task definitions were kept.'
} catch {
  $updateError = $_.Exception.Message
  $rollbackError = $null
  try {
    if ($filesChanged) {
      Stop-PilotWeb
      foreach ($relativePath in $previousFiles) {
        Copy-Item -LiteralPath (Join-Path $backupRoot $relativePath) -Destination (Join-Path $installRoot $relativePath) -Force -ErrorAction Stop
      }
      foreach ($relativePath in $addedFiles) {
        $installedPath = Join-Path $installRoot $relativePath
        if (Test-Path -LiteralPath $installedPath -PathType Leaf) {
          Remove-Item -LiteralPath $installedPath -Force -ErrorAction Stop
        }
      }
    }
    if ($webStopAttempted) { Start-And-CheckPilotWeb $oldVersion }
  } catch {
    $rollbackError = $_.Exception.Message
  }
  if ($rollbackError) {
    throw "Update failed: $updateError. Automatic rollback or restart also failed: $rollbackError. Backup: $backupRoot"
  }
  throw "Update failed: $updateError. The previous version was restored. Backup: $backupRoot"
} finally {
  $fullStagePath = [IO.Path]::GetFullPath($stageRoot)
  $fullInstallPath = [IO.Path]::GetFullPath($installRoot).TrimEnd('\') + '\'
  if ($fullStagePath.StartsWith($fullInstallPath, [StringComparison]::OrdinalIgnoreCase) -and
      (Test-Path -LiteralPath $stageRoot -PathType Container)) {
    try { Remove-Item -LiteralPath $stageRoot -Recurse -Force -ErrorAction Stop }
    catch { Write-Warning "Could not remove update staging folder: $stageRoot" }
  }
}
