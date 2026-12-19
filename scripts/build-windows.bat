@echo off
setlocal
pushd "%~dp0.." || exit /b 1
where py >nul 2>nul
if errorlevel 1 goto python_missing
py -3.12 -c "import sys; raise SystemExit(sys.maxsize <= 2**32)" >nul 2>nul
if errorlevel 1 goto python_missing
where npm >nul 2>nul
if errorlevel 1 (
    echo Instale Node.js 22 LTS com npm para gerar o pacote.
    goto failed
)
if not exist "build\windows\venv\Scripts\python.exe" (
    py -3.12 -m venv "build\windows\venv"
    if errorlevel 1 goto failed
)
set "LF_BUILD_PYTHON=%CD%\build\windows\venv\Scripts\python.exe"
"%LF_BUILD_PYTHON%" -m pip install -r packaging\windows\requirements.txt
if errorlevel 1 goto failed
"%LF_BUILD_PYTHON%" -m pip check
if errorlevel 1 goto failed
"%LF_BUILD_PYTHON%" packaging\windows\build_release.py
if errorlevel 1 goto failed
popd
exit /b 0

:python_missing
echo Instale Python 3.12 x64 com o Python Launcher ("py") para gerar o pacote.
:failed
echo A geracao do pacote Windows nao foi concluida.
popd
exit /b 1
