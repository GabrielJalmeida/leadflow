@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv
  if errorlevel 1 goto pythonerr
)
".venv\Scripts\python.exe" -c "import fastapi,uvicorn,leadflow_agent.api" >nul 2>&1
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install ".[api]"
  if errorlevel 1 goto pythonerr
)
:launch
set "VIRTUAL_ENV=%CD%\.venv"
call scripts\start-desktop.bat
popd
exit /b %errorlevel%
:pythonerr
echo Verifique Python 3.12 x64, o launcher py e a conexao para instalar as dependencias.
pause
popd
exit /b 1
