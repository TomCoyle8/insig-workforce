"""Local helper: serves the insig folder and lets a page in it save build output into insig/build/.
Only accepts PUT /__save/<plain-file-name>. Listens on localhost only."""
import http.server, os, re, sys, functools

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 5179
OUT = os.path.join(ROOT, 'build')
os.makedirs(OUT, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def do_PUT(self):
        m = re.fullmatch(r'/__save/([A-Za-z0-9._-]+)', self.path)
        if not m:
            self.send_error(404); return
        n = int(self.headers.get('Content-Length', 0))
        data = self.rfile.read(n)
        with open(os.path.join(OUT, m.group(1)), 'wb') as f:
            f.write(data)
        self.send_response(200); self.end_headers(); self.wfile.write(b'saved %d' % len(data))

http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=ROOT)).serve_forever()
