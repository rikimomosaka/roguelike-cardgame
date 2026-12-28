@echo off
setlocal
cd /d "%~dp0.." || exit /b 1
set "REVISION="
for /f %%i in ('git rev-parse HEAD') do set "REVISION=%%i"
node tools\e2e-core.mjs "%REVISION%"
exit /b %errorlevel%
