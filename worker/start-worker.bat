@echo off
rem Starts the Lesson Studio video maker. Double-click this file, and leave the window open while you use the app.
cd /d "%~dp0"
"%USERPROFILE%\.lesson-studio\venv\Scripts\python.exe" -m render.worker
echo.
echo The video maker has stopped. Press any key to close this window.
pause >nul
