@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "SRC=%ROOT%\src"

:menu
cls
echo ====================================================
echo            DESTINY BOT - LAUNCHER MENU
echo ====================================================
echo  [1] Start Bot (Foreground - Console visible)
echo  [2] Start Bot (Background - Hidden process)
echo  [3] Stop Background Bot
echo ====================================================
set /p secim= Choice (1-3): 

if "%secim%"=="1" goto start_fg
if "%secim%"=="2" goto start_bg
if "%secim%"=="3" goto stop_bg
goto menu

:start_fg
echo.
echo Starting bot in foreground...
powershell -ExecutionPolicy Bypass -File "%SRC%\run_launcher.ps1" -Mode Foreground
exit /b 0

:start_bg
echo.
echo Starting bot in background...
call "%ROOT%\runbackground.bat"
exit /b 0

:stop_bg
echo.
echo ====================================================
echo         STOPPING BACKGROUND BOT PROCESS
echo ====================================================
echo.

set "PID_REGISTRY=%SRC%\bot_processes.pid"

REM Check if bot is running
if not exist "%PID_REGISTRY%" (
    echo [WARNING] No bot process registry found!
    echo Bot may not be running or was not started via runbackground.bat
    echo.
    echo Searching for node.exe processes...
    tasklist /FI "IMAGENAME eq node.exe" 2>nul | find /I "node.exe" >nul
    if errorlevel 1 (
        echo [INFO] No Node.js processes found.
        echo.
        pause
        goto menu
    ) else (
        echo.
        echo Found Node.js processes:
        tasklist /FI "IMAGENAME eq node.exe"
        echo.
        set /p kill_all="Kill all Node.js processes? (Y/N): "
        if /I "!kill_all!"=="Y" (
            taskkill /F /IM node.exe >nul 2>&1
            echo [OK] All Node.js processes terminated!
        )
        echo.
        pause
        goto menu
    )
)

echo [OK] Found bot process registry
echo.
echo Creating shutdown signal...
type nul > "%SRC%\launcher.stop" 2>nul
if errorlevel 1 (
    echo [ERROR] Could not create launcher.stop file!
    pause
) else (
    echo [OK] launcher.stop created successfully
)

echo.
echo Waiting for graceful shutdown (3 seconds)...
timeout /t 3 /nobreak >nul

echo.
echo ====================================================
echo Reading PID Registry and Force Killing Processes
echo ====================================================
echo.

set "KILLED_COUNT=0"

REM Read and kill each PID from registry
for /f "usebackq tokens=1,2 delims==" %%A in ("%PID_REGISTRY%") do (
    set "KEY=%%A"
    set "PID=%%B"
    
    REM Skip comments and empty lines
    echo !KEY! | findstr /B "# " >nul
    if errorlevel 1 (
        if not "!PID!"=="" (
            echo [KILL] !KEY!: PID !PID!
            taskkill /F /PID !PID! >nul 2>&1
            if errorlevel 1 (
                echo       ^> Process not found or already terminated
            ) else (
                echo       ^> Process terminated successfully
                set /a KILLED_COUNT+=1
            )
        )
    )
)

echo.
echo [INFO] Cleaned !KILLED_COUNT! processes

REM Clean up PID files
echo.
echo Cleaning up PID files...
del "%SRC%\launcher.pid" 2>nul
del "%SRC%\cmd.pid" 2>nul
del "%SRC%\cmd_background.pid" 2>nul
del "%PID_REGISTRY%" 2>nul
echo [OK] Cleanup complete

REM Final check
echo.
echo Final verification...
tasklist /FI "IMAGENAME eq node.exe" 2>nul | find /I "node.exe" >nul
if errorlevel 1 (
    echo [OK] No Node.js processes running
) else (
    echo [WARNING] Some Node.js processes still running:
    tasklist /FI "IMAGENAME eq node.exe"
    echo.
    set /p force_kill="Force kill remaining Node.js? (Y/N): "
    if /I "!force_kill!"=="Y" (
        taskkill /F /IM node.exe >nul 2>&1
        echo [OK] All Node.js processes terminated
    )
)

echo.
echo ====================================================
echo [SUCCESS] Bot shutdown complete!
echo ====================================================
echo.
pause
goto menu
