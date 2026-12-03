@echo off
rem Gelistirme/sorun giderme: Defteri konsol penceresiyle tarayicida acar.
cd /d "%~dp0"
py -3 sunucu.py 2>nul || python sunucu.py
pause
