@echo off
rem Installs the Billqt Print Helper for this Windows user: copies it to %LOCALAPPDATA%\BillqtPrintHelper,
rem starts it with Windows (Startup folder) and starts it now. Run it once per shop PC. No admin rights needed.
setlocal
rem The helper used to be called Slipzen Print Helper: stop and remove that one first (it uses the same port).
del /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Slipzen Print Helper.vbs" 2>nul
powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*SlipzenPrintHelper.ps1*' -or $_.CommandLine -like '*BillqtPrintHelper.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
rmdir /S /Q "%LOCALAPPDATA%\SlipzenPrintHelper" 2>nul

set "DEST=%LOCALAPPDATA%\BillqtPrintHelper"
if not exist "%DEST%" mkdir "%DEST%"
copy /Y "%~dp0BillqtPrintHelper.ps1" "%DEST%\" >nul
copy /Y "%~dp0Start-BillqtPrintHelper.vbs" "%DEST%\" >nul
if exist "%~dp0allowed-origins.txt" copy /Y "%~dp0allowed-origins.txt" "%DEST%\" >nul

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
copy /Y "%DEST%\Start-BillqtPrintHelper.vbs" "%STARTUP%\Billqt Print Helper.vbs" >nul

wscript.exe "%DEST%\Start-BillqtPrintHelper.vbs"
echo.
echo  Billqt Print Helper is installed and running.
echo  Bills now print straight to your default printer without the print window.
echo  Make sure your receipt printer (e.g. POS80) is the Windows default printer.
echo.
pause
