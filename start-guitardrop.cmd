@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or later to run GuitarDrop.
  pause
  exit /b 1
)
node --input-type=module -e "try {const r=await fetch('http://127.0.0.1:4321/',{signal:AbortSignal.timeout(1500)});process.exit((await r.text()).includes('<title>GuitarDrop')?0:1)} catch {process.exit(1)}"
if not errorlevel 1 (
  start "" "http://127.0.0.1:4321"
  exit /b 0
)
if not exist node_modules\vite\bin\vite.js (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run dev -- --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo GuitarDrop could not start. Check the message above.
pause
exit /b 1

