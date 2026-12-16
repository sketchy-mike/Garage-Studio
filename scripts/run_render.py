"""Hosted UI preview only: never expose the local save engine to the internet."""
import base64
import hmac
import os
import sys
import json
import threading
import time
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

password = os.environ.get("GARAGE_STUDIO_PASSWORD", "")
if len(password) < 24:
    raise SystemExit("Set GARAGE_STUDIO_PASSWORD to a strong generated secret (24+ characters).")
expected = ("Basic " + base64.b64encode(("garage:" + password).encode()).decode()).encode()
root = Path(__file__).resolve().parent.parent / "ui"

sys.path.insert(0, str(root.parent / "engine"))
import garlic

lock = threading.Lock()
state = {"status": "idle"}
credentials = None
stop = threading.Event()
last_start = 0

def sign_in():
    global credentials, state
    def code(user_code, link, seconds):
        u = urlsplit(link)
        if u.scheme != "https" or u.hostname != "garlicsaves.com" or u.username or u.password:
            raise ValueError("Unexpected verification URL")
        with lock:
            state.update(status="waiting", code=user_code, link=link)
    try:
        got = garlic.Garlic().sign_in(code, stop, name="Garage Studio")
        with lock:
            credentials = got
            state = {"status": "connected"}
    except Exception:
        with lock:
            state = {"status": "cancelled" if stop.is_set() else "error"}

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
        if path.startswith("/api/") and path != "/api/hosted/auth":
            self.send_error(503, "Save engine unavailable in hosted UI preview")
            return False
        return True

    def list_directory(self, path):
        self.send_error(404)
        return None

    def reply(self, value, status=200):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.allowed():
            if urlsplit(self.path).path == '/api/hosted/auth':
                with lock:
                    value = dict(state)
                self.reply(value)
                return
            if urlsplit(self.path).path == '/':
                self.path = '/hosted.html'
            super().do_GET()

    def do_HEAD(self):
        if self.allowed():
            if urlsplit(self.path).path == '/':
                self.path = '/hosted.html'
            super().do_HEAD()

    def do_POST(self):
        global state, credentials, last_start
        if urlsplit(self.path).path != "/api/hosted/auth":
            self.send_error(405)
            return
        if not self.allowed():
            return
        origin = "https://" + os.environ.get("RENDER_EXTERNAL_HOSTNAME", "")
        if self.headers.get("Origin") != origin or self.headers.get("X-Garage-Studio") != "1" or self.headers.get("Content-Length", "0") != "0":
            self.send_error(403)
            return
        with lock:
            if state["status"] in ("starting", "waiting", "connected"):
                value = dict(state)
            elif time.monotonic() - last_start < 30:
                value = {"status": "retry_later"}
            else:
                last_start = time.monotonic()
                stop.clear()
                state = {"status": "starting"}
                threading.Thread(target=sign_in, daemon=True).start()
                value = dict(state)
        self.reply(value)

ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "10000"))), Preview).serve_forever()
