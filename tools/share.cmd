@echo off
rem Share the game with friends via a temporary URL (runs tools\share.ps1).
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0share.ps1" %*
pause
