@echo off
rem Installs the Slipzen Print Helper for this Windows user: copies it to %LOCALAPPDATA%\SlipzenPrintHelper,
rem starts it with Windows (Startup folder) and starts it now. Run it once per shop PC. No admin rights needed.
setlocal
set "DEST=%LOCALAPPDATA%\SlipzenPrintHelper"
if not exist "%DEST%" mkdir "%DEST%"
copy /Y "%~dp0SlipzenPrintHelper.ps1" "%DEST%\" >nul
copy /Y "%~dp0Start-SlipzenPrintHelper.vbs" "%DEST%\" >nul
if exist "%~dp0allowed-origins.txt" copy /Y "%~dp0allowed-origins.txt" "%DEST%\" >nul

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
copy /Y "%DEST%\Start-SlipzenPrintHelper.vbs" "%STARTUP%\Slipzen Print Helper.vbs" >nul

wscript.exe "%DEST%\Start-SlipzenPrintHelper.vbs"
echo.
echo  Slipzen Print Helper is installed and running.
echo  Bills now print straight to your default printer without the print window.
echo  Make sure your receipt printer (e.g. POS80) is the Windows default printer.
echo.
pause
