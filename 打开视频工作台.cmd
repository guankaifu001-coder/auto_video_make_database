@echo off
setlocal
chcp 65001 >nul
set "studio_pwsh=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not exist "%studio_pwsh%" set "studio_pwsh=pwsh.exe"
"%studio_pwsh%" -NoLogo -NoProfile -File "%~dp0启动工作台.ps1" %*
if not errorlevel 1 exit /b 0
if /I not "%~1"=="-NoOpen" pause
exit /b 1
