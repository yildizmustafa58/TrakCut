param(
  [ValidateRange(1, 65535)][int]$Port = 4173,
  [ValidateSet('Health', 'Full')][string]$Mode = 'Health'
)

$ErrorActionPreference = 'Stop'
$baseUrl = "http://127.0.0.1:$Port"
$metricsPath = Join-Path $PSScriptRoot 'data\pilot-metrics.csv'
New-Item -ItemType Directory -Path (Split-Path -Parent $metricsPath) -Force | Out-Null
$errors = New-Object System.Collections.Generic.List[string]
$row = [ordered]@{
  utc_time = (Get-Date).ToUniversalTime().ToString('o')
  mode = $Mode
  health_ok = $false
  health_ms = ''
  version = ''
  memory_mb = ''
  process_cpu_seconds = ''
  rebase_ok = ''
  enzyme_count = ''
  ncbi_ok = ''
  ensembl_ok = ''
  error = ''
}

try {
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  $health = Invoke-RestMethod -Uri "$baseUrl/api/health" -TimeoutSec 15
  $timer.Stop()
  $row.health_ms = [math]::Round($timer.Elapsed.TotalMilliseconds, 1)
  $row.health_ok = $health.ok -eq $true
  $row.version = [string]$health.version
  if (-not $row.health_ok) { $errors.Add('Health response did not report ok=true.') }
} catch {
  if ($timer) { $timer.Stop() }
  $errors.Add("Health: $($_.Exception.Message)")
}

try {
  $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
  if ($listener) {
    $serverProcess = Get-Process -Id $listener.OwningProcess -ErrorAction Stop
    $row.memory_mb = [math]::Round($serverProcess.WorkingSet64 / 1MB, 1)
    $row.process_cpu_seconds = [math]::Round($serverProcess.CPU, 1)
  }
} catch {
  $errors.Add("Process: $($_.Exception.Message)")
}

if ($Mode -eq 'Full' -and $row.health_ok) {
  try {
    $rebase = Invoke-RestMethod -Uri "$baseUrl/api/rebase/enzymes" -TimeoutSec 45
    $row.enzyme_count = [int]$rebase.count
    $row.rebase_ok = $row.enzyme_count -gt 0
  } catch {
    $row.rebase_ok = $false
    $errors.Add("REBASE: $($_.Exception.Message)")
  }
  try {
    $ncbi = Invoke-RestMethod -Uri "$baseUrl/api/ncbi/refsnp/8179090" -TimeoutSec 45
    $row.ncbi_ok = $ncbi.id -eq 'rs8179090'
    if (-not $row.ncbi_ok) { $errors.Add('NCBI rs8179090 response had an unexpected ID.') }
  } catch {
    $row.ncbi_ok = $false
    $errors.Add("NCBI: $($_.Exception.Message)")
  }
  try {
    $ensembl = Invoke-RestMethod -Uri "$baseUrl/api/ensembl/variation/human/rs8179090" -TimeoutSec 45
    $row.ensembl_ok = $ensembl.name -eq 'rs8179090'
    if (-not $row.ensembl_ok) { $errors.Add('Ensembl rs8179090 response had an unexpected ID.') }
  } catch {
    $row.ensembl_ok = $false
    $errors.Add("Ensembl: $($_.Exception.Message)")
  }
}

$row.error = $errors -join ' | '
$result = [pscustomobject]$row
if (Test-Path -LiteralPath $metricsPath) {
  $result | Export-Csv -LiteralPath $metricsPath -Append -NoTypeInformation -Encoding utf8
} else {
  $result | Export-Csv -LiteralPath $metricsPath -NoTypeInformation -Encoding utf8
}
$result
