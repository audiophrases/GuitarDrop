@echo off
rem GuitarDrop Studio: Singing's Karaoke Studio, preset to isolate the guitar.
rem It watches the songs folder you choose and saves
rem "Song (Guitar).mp3" and "Song (No Guitar).mp3" next to each song.
rem It remembers its own folder, so it never makes karaoke versions on start.
rem Close this window to stop the server.

setlocal
for %%I in ("%~dp0..\singing") do set "SINGING=%%~fI"
set "SONGHAVEN=D:\SongHaven - SONGS"
if defined GUITARDROP_TABS_DIR set "SONGHAVEN=%GUITARDROP_TABS_DIR%"
if not exist "%SINGING%\lab\karaoke.html" goto missing
cd /d "%SINGING%"
set "PORT=8080"
set "URL=http://localhost:%PORT%/lab/karaoke.html?studio=guitardrop"

echo.
echo   GuitarDrop Studio:  %URL%
echo   Folder to watch:    %SONGHAVEN%
echo.
echo   The first time, choose the folder above under "Watch the Songhaven folder".
echo   Use Chrome or Edge (they have WebGPU). Keep this window open while it works;
echo   close it to stop.
echo.

rem Karaoke Studio's server may already be running: same port, same model cache.
curl.exe -fs -m 2 "http://localhost:%PORT%/lab/karaoke.html" 2>nul | find "GuitarDrop Studio" >nul 2>nul
if not errorlevel 1 (
  echo   Karaoke Studio's server is already running, so this window is not needed.
  if not "%NOBROWSER%"=="1" start "" "%URL%"
  exit /b 0
)

rem Pick a web server: Python if installed, otherwise Node's npx http-server.
set "SERVER="
where python >nul 2>nul && set "SERVER=python -m http.server %PORT% --bind 127.0.0.1"
if not defined SERVER where py >nul 2>nul && set "SERVER=py -m http.server %PORT% --bind 127.0.0.1"
if not defined SERVER where npx >nul 2>nul && set "SERVER=npx --yes http-server -p %PORT% -a 127.0.0.1 -c-1 ."
if not defined SERVER (
  echo Neither Python nor Node.js is installed, so there is no web server to run.
  echo Install one of them ^(python.org or nodejs.org^) and try again.
  pause
  exit /b 1
)

rem Open the browser once the server has had a moment to start.
if not "%NOBROWSER%"=="1" start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" "%URL%""

%SERVER%
exit /b 0

:missing
echo GuitarDrop Studio runs the Karaoke Studio from the Singing project,
echo which was not found at %SINGING%
echo Put the singing folder next to GuitarDrop and try again.
pause
exit /b 1
