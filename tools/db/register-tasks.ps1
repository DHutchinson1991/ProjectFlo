# Registers the Project Flo database jobs in Windows Task Scheduler for the current user.
#   ProjectFlo-DB-Monitor  every 10 minutes   tools\db\monitor.js --quiet
#   ProjectFlo-DB-Backup   daily at 02:00     tools\db\backup.js --kind daily --scheduled
# No credentials appear in task arguments: the scripts read the DPAPI store themselves.
# Tasks run while the user is logged on, start late if the machine was off, and never overlap.
# Agent 3 only. Re-running replaces the tasks with the same definition.

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$runner = Join-Path $PSScriptRoot 'run-hidden.vbs'
$user = "$env:USERDOMAIN\$env:USERNAME"

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

$monitorAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$runner`" monitor.js --quiet" -WorkingDirectory $repo
$monitorTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName 'ProjectFlo-DB-Monitor' -Description 'Project Flo PostgreSQL 17 health monitor (read-only). Owner: Agent 3. See docs/database-operations.md.' -Action $monitorAction -Trigger $monitorTrigger -Settings $settings -Principal $principal -Force | Out-Null

$backupAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$runner`" backup.js --kind daily --scheduled" -WorkingDirectory $repo
$backupTrigger = New-ScheduledTaskTrigger -Daily -At '02:00'
Register-ScheduledTask -TaskName 'ProjectFlo-DB-Backup' -Description 'Project Flo nightly pg_dump with restore verification and copy to M:. Owner: Agent 3. See docs/database-operations.md.' -Action $backupAction -Trigger $backupTrigger -Settings $settings -Principal $principal -Force | Out-Null

Get-ScheduledTask -TaskName 'ProjectFlo-DB-*' | ForEach-Object { "{0} {1} next={2}" -f $_.TaskName, $_.State, ($_ | Get-ScheduledTaskInfo).NextRunTime }
