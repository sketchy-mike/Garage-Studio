"""Hosted UI preview only: never expose the local save engine to the internet."""
import base64
import hmac
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

password = os.environ.get("GARAGE_STUDIO_PASSWORD", "")
if len(password) < 24:
    raise SystemExit("Set GARAGE_STUDIO_PASSWORD to a strong generated secret (24+ characters).")
expected = ("Basic " + base64.b64encode(("garage:" + password).encode()).decode()).encode()
root = Path(__file__).resolve().parent.parent / "ui"

class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def allowed(self):
        path = urlsplit(self.path).path
        if path == "/healthz":
            self.send_response(200)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return False
        if not hmac.compare_digest(self.headers.get("Authorization", "").encode(), expected):
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Garage Studio", charset="UTF-8"')
            self.send_header("Content-Length", "0")
            self.end_headers()
            return False
        if path.startswith("/api/"):
            self.send_error(503, "Save engine unavailable in hosted UI preview")
            return False
        return True

    def list_directory(self, path):
        self.send_error(404)
        return None

    def do_GET(self):
        if self.allowed():
            if urlsplit(self.path).path == '/':
                self.path = '/hosted.html'
            super().do_GET()

    def do_HEAD(self):
        if self.allowed():
            if urlsplit(self.path).path == '/':
                self.path = '/hosted.html'
            super().do_HEAD()

    def do_POST(self):
        self.send_error(405)

ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "10000"))), Preview).serve_forever()
