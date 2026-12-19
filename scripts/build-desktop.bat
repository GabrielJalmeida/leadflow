@echo off
setlocal
pushd "%~dp0..\frontend" || exit /b 1
if not exist "node_modules\.bin\vite.cmd" (
    echo Dependencias locais nao encontradas. Execute o setup original do LeadFlow.
    popd
    pause
    exit /b 1
)
set "VITE_LEADFLOW_API=/api/v1"
call npm run build
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" (
    echo Build falhou. Nao inicie a versao integrada ate corrigir o erro.
    pause
    exit /b %RESULT%
)
echo Build concluido. Execute scripts\start-desktop.bat.
pause
