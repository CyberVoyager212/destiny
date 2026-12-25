param(
    [string]$Mode = "Foreground"
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location -LiteralPath $root

$launcherPidPath = Join-Path $root 'launcher.pid'
$cmdPidPath = Join-Path $root 'cmd.pid'
$stopFlagPath = Join-Path $root 'launcher.stop'
$watchIntervalMs = 500
$maxStopWaitSec = 8

function Write-Pid([string]$path, [int]$id) {
    try { $id | Out-File -FilePath $path -Encoding ascii -Force -ErrorAction Stop } catch {}
}
function Remove-FileSafe([string]$path) {
    try { Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue } catch {}
}
function Get-ProcessSafe([int]$id) {
    try { return Get-Process -Id $id -ErrorAction Stop } catch { return $null }
}
function Stop-ProcessSafe([int]$id) {
    $p = Get-ProcessSafe -id $id
    if (-not $p) { return $true }
    try { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } catch {}

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $maxStopWaitSec) {
        if (-not (Get-ProcessSafe -id $id)) { return $true }
        Start-Sleep -Milliseconds 200
    }
    return (-not (Get-ProcessSafe -id $id))
}

function Start-CmdNode([string]$windowStyle) {
    try {
        $proc = Start-Process -FilePath "cmd.exe" -ArgumentList "/c node index.js" -WorkingDirectory $root -PassThru -WindowStyle $windowStyle -ErrorAction Stop
        Write-Pid -path $cmdPidPath -id $proc.Id
        return $proc
    } catch {
        return $null
    }
}

function Render-UI([System.Diagnostics.Process]$proc, [datetime]$startTime, [string]$lastAction, [datetime]$lastEventTime, [string]$statusMsg) {
    Clear-Host
    $cols = [Console]::WindowWidth
    if ($cols -lt 40) { $cols = 40 }
    Write-Host ("=" * ($cols - 1))
    Write-Host "  DESTINY LAUNCHER - AUTORESTART  "
    Write-Host ("=" * ($cols - 1))
    Write-Host ""

    $running = $false
    $procIdDisplay = '-'
    if ($proc -and (Get-ProcessSafe -id $proc.Id)) {
        $running = $true
        $procIdDisplay = $proc.Id
    }

    $uptime = (Get-Date) - $startTime
    $uptimeStr = $uptime.ToString('dd\.hh\:mm\:ss')

    if ($running) { $statusText = "RUNNING" } else { $statusText = "STOPPED" }

    Write-Host ("Status       : " + $statusText)
    Write-Host ("Cmd PID      : " + $procIdDisplay)
    Write-Host ("Launcher PID : " + $PID)
    Write-Host ("Uptime       : " + $uptimeStr)
    Write-Host ("Last event   : " + $lastAction + " @ " + ($lastEventTime.ToString('yyyy-MM-dd HH:mm:ss')))
    if ($statusMsg) { Write-Host ("Message      : " + $statusMsg) }
    Write-Host ""
    Write-Host ""
    Write-Host ("-" * ([Math]::Min(80, $cols - 1)))
    Write-Host ""
}

# Run Mode Logic
if ($Mode -eq "Background") {
    Write-Pid -path $launcherPidPath -id $PID
    Remove-FileSafe $stopFlagPath

    $existingPid = $null
    if (Test-Path -LiteralPath $cmdPidPath) {
        try { $existingPid = [int](Get-Content -LiteralPath $cmdPidPath -ErrorAction SilentlyContinue) } catch { $existingPid = $null }
    }

    $cmdProc = $null
    if ($existingPid -and (Get-ProcessSafe -id $existingPid)) {
        try { $cmdProc = Get-Process -Id $existingPid -ErrorAction Stop } catch { $cmdProc = $null }
    }

    if (-not $cmdProc) {
        $cmdProc = Start-CmdNode -windowStyle "Hidden"
    }

    while ($true) {
        try {
            if (Test-Path -LiteralPath $stopFlagPath) {
                Remove-FileSafe $stopFlagPath
                if ($cmdProc) { Stop-ProcessSafe -id $cmdProc.Id | Out-Null }
                Remove-FileSafe $cmdPidPath
                Remove-FileSafe $launcherPidPath
                exit 0
            }

            if (-not $cmdProc -or -not (Get-ProcessSafe -id $cmdProc.Id)) {
                Remove-FileSafe $cmdPidPath
                $cmdProc = Start-CmdNode -windowStyle "Hidden"
            }
        } catch {}

        Start-Sleep -Milliseconds $watchIntervalMs
    }
} else {
    # Foreground Mode
    $StartTime = Get-Date
    $LastAction = "Launcher started"
    $LastEventTime = Get-Date
    $StatusMessage = ""

    $existingPid = $null
    if (Test-Path $cmdPidPath) {
        try { $existingPid = [int](Get-Content $cmdPidPath -ErrorAction SilentlyContinue) } catch { $existingPid = $null }
    }

    $cmdProc = $null
    if ($existingPid -and (Get-ProcessSafe -id $existingPid)) {
        try {
            $cmdProc = Get-Process -Id $existingPid -ErrorAction Stop
            $StatusMessage = "Existing cmd claimed."
        } catch { $cmdProc = $null }
    }

    if (-not $cmdProc) {
        $cmdProc = Start-CmdNode -windowStyle "Normal"
        if ($cmdProc) { $LastAction = "Node baslatildi (PID $($cmdProc.Id))"; $LastEventTime = Get-Date }
    }

    while ($true) {
        try {
            Render-UI -proc $cmdProc -startTime $StartTime -lastAction $LastAction -lastEventTime $LastEventTime -statusMsg $StatusMessage

            if (-not $cmdProc -or -not (Get-ProcessSafe -id $cmdProc.Id)) {
                $LastAction = "cmd not running, starting new cmd"
                $LastEventTime = Get-Date
                Remove-FileSafe $cmdPidPath
                $StatusMessage = "Restarting cmd because it exited."
                $cmdProc = Start-CmdNode -windowStyle "Normal"
                if ($cmdProc) {
                    $LastAction = "Node started (PID $($cmdProc.Id))"
                    $LastEventTime = Get-Date
                    $StatusMessage = "Node baslatildi."
                } else {
                    $StatusMessage = "Node baslatilamadi; tekrar deneniyor."
                }
            }
        } catch {
            Write-Warning "Loop error: $_"
            $StatusMessage = "Error: $($_.Exception.Message)"
        }

        Start-Sleep -Milliseconds $watchIntervalMs
    }
}
