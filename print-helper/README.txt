SLIPZEN PRINT HELPER - print bills on a cable / USB receipt printer without the print window

Setup (once per shop PC, no admin needed):
  1. Install the receipt printer's Windows driver and make it the DEFAULT printer
     (Settings > Bluetooth & devices > Printers & scanners > POS80 > Set as default).
  2. If Slipzen opens from your own web address (not localhost / *.vercel.app), add it to allowed-origins.txt.
  3. Double-click Install-SlipzenPrintHelper.bat.
  4. In Slipzen choose "Cable / USB printer". Bills now print straight away.
     The first time, Chrome may ask to allow access to "devices on your local network": press Allow.

It starts by itself when Windows starts. If it is not running, Slipzen uses the normal print window.
Remove it: double-click Uninstall-SlipzenPrintHelper.bat.

Check it is running: open http://127.0.0.1:17777/status in the browser.
