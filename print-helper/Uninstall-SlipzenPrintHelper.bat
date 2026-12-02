@echo off
rem Stops the Slipzen Print Helper and removes it (Slipzen then prints through the print window again).
del /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Slipzen Print Helper.vbs" 2>nul
powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*SlipzenPrintHelper.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
rmdir /S /Q "%LOCALAPPDATA%\SlipzenPrintHelper" 2>nul
echo Slipzen Print Helper removed.
pause
