@echo off
rem Defteri konsol penceresi olmadan, kendi penceresinde acar.
cd /d "%~dp0"
where pyw >nul 2>nul
if %errorlevel%==0 (
  start "" pyw -3 "%~dp0defter.pyw"
  exit /b
)
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "%~dp0defter.pyw"
  exit /b
)
echo.
echo Python bulunamadi. https://www.python.org/downloads/ adresinden kurun
echo ve kurulumda "Add python.exe to PATH" kutusunu isaretleyin.
echo Python kurmadan kullanmak icin Defter.exe surumunu indirin (README).
pause
