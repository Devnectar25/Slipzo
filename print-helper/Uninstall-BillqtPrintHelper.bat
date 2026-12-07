@echo off
rem Stops the Billqt Print Helper and removes it (Billqt then prints through the print window again).
del /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Billqt Print Helper.vbs" 2>nul
powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { ($_.CommandLine -like '*BillqtPrintHelper.ps1*' -or $_.CommandLine -like '*SlipzenPrintHelper.ps1*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
rmdir /S /Q "%LOCALAPPDATA%\BillqtPrintHelper" 2>nul
rem the older Slipzen Print Helper too, if this PC still has it
del /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Slipzen Print Helper.vbs" 2>nul
rmdir /S /Q "%LOCALAPPDATA%\SlipzenPrintHelper" 2>nul
echo Billqt Print Helper removed.
pause
