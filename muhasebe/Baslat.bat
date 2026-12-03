@echo off
title Defter - On Muhasebe
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 sunucu.py
  goto son
)
where python >nul 2>nul
if %errorlevel%==0 (
  python sunucu.py
  goto son
)
echo.
echo Python bulunamadi. https://www.python.org/downloads/ adresinden kurun.
echo Kurulumda "Add python.exe to PATH" kutusunu isaretleyin.
:son
pause
