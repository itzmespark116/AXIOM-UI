
import subprocess
import sys
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = Path(__file__).resolve().parent
PORT = 5500

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)

import threading
threading.Thread(target=server.serve_forever, daemon=True).start()

url = f"onframer://http://127.0.0.1:{PORT}/index.html"

command = f'''
Set-Location "{ROOT}"
Write-Host "OnFramer project: {ROOT}" -ForegroundColor Cyan
Write-Host "Launching..." -ForegroundColor Green
Start-Process "{url}"
'''

try:
    subprocess.run(
        ["powershell.exe", "-NoExit", "-Command", command],
        cwd=ROOT
    )
finally:
    server.shutdown()
    server.server_close()
