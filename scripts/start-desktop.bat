@echo off
setlocal
pushd "%~dp0.." || exit /b 1
set "LF_PYTHON="
if defined VIRTUAL_ENV if exist "%VIRTUAL_ENV%\Scripts\python.exe" set "LF_PYTHON=%VIRTUAL_ENV%\Scripts\python.exe"
if not defined LF_PYTHON if exist ".venv\Scripts\python.exe" set "LF_PYTHON=%CD%\.venv\Scripts\python.exe"
if not defined LF_PYTHON (
    where python >nul 2>nul
    if errorlevel 1 (
        echo Python nao encontrado. Instale Python 3.11 ou superior ou ative o ambiente do LeadFlow.
        popd
        pause
        exit /b 2
    )
    set "LF_PYTHON=python"
)
"%LF_PYTHON%" -c "import sys; raise SystemExit(sys.version_info < (3, 11))"
if errorlevel 1 (
    echo O Python selecionado precisa ser 3.11 ou superior.
    popd
    pause
    exit /b 2
)
"%LF_PYTHON%" -m leadflow_agent.desktop %*
set "LF_RESULT=%ERRORLEVEL%"
popd
if not "%LF_RESULT%"=="0" pause
exit /b %LF_RESULT%
