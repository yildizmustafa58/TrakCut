param(
  [Parameter(Mandatory = $true)][string]$NodePath,
  [ValidateRange(1, 65535)][int]$Port = 4173,
  [ValidateSet('127.0.0.1', '0.0.0.0')][string]$ListenAddress = '127.0.0.1'
)

$ErrorActionPreference = 'Stop'
$installRoot = $PSScriptRoot
$logDir = Join-Path $installRoot 'logs'
$cacheDir = Join-Path $installRoot 'data\cache'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null

$env:HOST = $ListenAddress
$env:PORT = [string]$Port
$env:TRAKCUT_CACHE_DIR = $cacheDir
$logPath = Join-Path $logDir 'server.log'
$serverPath = Join-Path $installRoot 'server.js'
Set-Location -LiteralPath $installRoot

while ($true) {
  ('{0} Starting TrakCut on {1}:{2}' -f (Get-Date -Format o), $ListenAddress, $Port) | Out-File -FilePath $logPath -Append -Encoding utf8
  & $NodePath $serverPath 2>&1 | Out-File -FilePath $logPath -Append -Encoding utf8
  $exitCode = $LASTEXITCODE
  ('{0} TrakCut exited with code {1}; retrying in 30 seconds.' -f (Get-Date -Format o), $exitCode) | Out-File -FilePath $logPath -Append -Encoding utf8
  Start-Sleep -Seconds 30
}
