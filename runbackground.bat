@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "SRC=%ROOT%\src"
set "PID_REGISTRY=%SRC%\bot_processes.pid"

echo Starting bot in background...
echo.

REM Clear old PID registry
if exist "%PID_REGISTRY%" del "%PID_REGISTRY%" 2>nul

REM Get current node.exe PIDs before starting
set "BEFORE_PIDS="
for /f "tokens=2" %%i in ('tasklist /FI "IMAGENAME eq node.exe" 2^>nul ^| find "node.exe"') do (
    set "BEFORE_PIDS=!BEFORE_PIDS! %%i"
)

REM Start the bot
cscript //nologo "%SRC%\run_hidden.vbs" "%SRC%\run_launcher.ps1" -Mode Background

REM Wait for bot to start
timeout /t 3 /nobreak >nul

REM Get current node.exe PIDs after starting
set "AFTER_PIDS="
for /f "tokens=2" %%i in ('tasklist /FI "IMAGENAME eq node.exe" 2^>nul ^| find "node.exe"') do (
    set "AFTER_PIDS=!AFTER_PIDS! %%i"
)

REM Create PID registry file
echo # Bot Process Registry > "%PID_REGISTRY%"
echo # Created: %date% %time% >> "%PID_REGISTRY%"
echo. >> "%PID_REGISTRY%"

REM Register cmd_background.pid
if exist "%SRC%\cmd_background.pid" (
    set /p BG_PID=<"%SRC%\cmd_background.pid"
    echo CMD_BACKGROUND=!BG_PID! >> "%PID_REGISTRY%"
    echo [REGISTERED] Background CMD: !BG_PID!
)

REM Register launcher.pid
if exist "%SRC%\launcher.pid" (
    set /p LAUNCHER_PID=<"%SRC%\launcher.pid"
    echo LAUNCHER=!LAUNCHER_PID! >> "%PID_REGISTRY%"
    echo [REGISTERED] Launcher: !LAUNCHER_PID!
)

REM Register cmd.pid
if exist "%SRC%\cmd.pid" (
    set /p CMD_PID=<"%SRC%\cmd.pid"
    echo CMD=!CMD_PID! >> "%PID_REGISTRY%"
    echo [REGISTERED] CMD: !CMD_PID!
)

REM Register new node.exe PIDs
echo. >> "%PID_REGISTRY%"
echo # Node.js Processes >> "%PID_REGISTRY%"
for %%P in (%AFTER_PIDS%) do (
    set "IS_NEW=1"
    for %%B in (%BEFORE_PIDS%) do (
        if "%%P"=="%%B" set "IS_NEW=0"
    )
    if "!IS_NEW!"=="1" (
        echo NODE=%%P >> "%PID_REGISTRY%"
        echo [REGISTERED] Node.js: %%P
    )
)

echo.
echo ====================================================
echo [SUCCESS] Bot started in background!
echo ====================================================
echo.
echo PID Registry: %PID_REGISTRY%
echo.
echo Use 'run.bat' option [3] to stop the bot.
echo.

exit /b 0
