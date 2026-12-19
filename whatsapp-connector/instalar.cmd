@echo off
setlocal
pushd "%~dp0"
set PUPPETEER_SKIP_DOWNLOAD=true
call npm ci --omit=optional --ignore-scripts --no-fund --no-audit
if errorlevel 1 exit /b 1
call npm test
popd
