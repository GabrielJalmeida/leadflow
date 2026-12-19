@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "CONN=_internal\whatsapp-connector"
if not exist "%CONN%\package-lock.json" set "CONN=whatsapp-connector"
if not exist "%CONN%\package-lock.json" (
 echo Coloque este arquivo ao lado de LeadFlow.exe na pasta extraida e abra de novo.
 goto erro
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>&1
if errorlevel 1 goto node
where npm.cmd >nul 2>&1
if errorlevel 1 goto node
set "STATE=%LOCALAPPDATA%\LeadFlow"
if defined LEADFLOW_STATE_DIR set "STATE=%LEADFLOW_STATE_DIR%"
set "RUNTIME=%STATE%\connector-runtime"
if not exist "%RUNTIME%" mkdir "%RUNTIME%"
for %%F in (index.cjs package.json package-lock.json) do (
 copy /Y "%CONN%\%%F" "%RUNTIME%\%%F" >nul
 if errorlevel 1 goto erro
)
pushd "%RUNTIME%" || goto erro
echo Preparando WhatsApp. Mantenha esta janela aberta...
call npm.cmd ci --ignore-scripts --no-fund --no-audit --omit=optional
if errorlevel 1 goto falha
node -e "require('whatsapp-web.js');require('qrcode')"
if errorlevel 1 goto falha
popd
echo Tudo pronto. Volte ao LeadFlow e clique em Conectar ou restaurar sessao.
pause
exit /b 0
:node
echo Instale Node.js LTS 22 ou superior com npm. Reabra o LeadFlow e execute este reparo novamente.
start "" "https://nodejs.org/pt-br/download"
goto erro
:falha
echo Falha na instalacao. Confira a internet e se a pasta permite gravacao.
:erro
pause
exit /b 1
