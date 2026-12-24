@echo off
setlocal
cd /d "%~dp0"
echo Checking the Paani Alert pilot...
call npm.cmd run pilot:check
if errorlevel 1 (
  echo Checking the local API and restoring the temporary tunnel if needed...
  call npm.cmd run pilot:restore
)
if errorlevel 1 (
  echo Could not start the pilot. See docs\PILOT.md.
  pause
  exit /b 1
)
echo Keep the backend PC awake and online throughout the demo.
echo https://paani-alert-karachi.vercel.app/dashboard
pause
