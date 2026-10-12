#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
Import-Module ScheduledTasks -ErrorAction Stop

foreach ($taskName in @('TrakCut-Pilot-Web', 'TrakCut-Pilot-Health', 'TrakCut-Pilot-Upstreams')) {
  $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if ($task) {
    if ($task.State -eq 'Running') {
      Stop-ScheduledTask -TaskName $taskName
    }
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  }
}

Write-Output 'TrakCut pilot scheduled tasks were removed.'
Write-Output "Pilot files, cache, and measurements remain in $(Join-Path $env:ProgramData 'TrakCutPilot')."
