"""Hosted UI preview only: never expose the local save engine to the internet."""
import base64
import hmac
import os
import sys
import json
import threading
import time
import tempfile
import re
import hashlib
import socket
import uuid
import urllib.request
import urllib.error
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
import garlicstats

public_stats = garlicstats.Stats(garlic.Garlic())

lock = threading.Lock()
state = {"status": "idle"}
credentials = None
stop = threading.Event()
last_start = 0
job = {'status': 'idle'}
last_job = 0
boot_id = uuid.uuid4().hex
job_id = None
save_client = None

def diagnostic(event):
    print('Garage Studio: ' + event, flush=True)

diagnostic('server started')

def decrypt_save(data, name, creds):
    global job, save_client
    diagnostic('decryption worker started')
    try:
        with tempfile.TemporaryDirectory(prefix='garage-') as tmp:
            path = Path(tmp) / name
            path.write_bytes(data)
            del data
            if save_client is None:
                save_client = garlic.Garlic(key=creds['worker_key'], install_id=creds.get('installation_id'))
            client = save_client
            client.queue_wait = 1800
            # Stop on a refused submission rather than repeatedly retrying a persistent limit.
            def trouble(exc):
                if isinstance(exc, garlic.RateLimited):
                    diagnostic('GarlicSaves refusal; retry-after seconds: ' + str(exc.retry_after))
                    raise exc
            def progress(info):
                phase = info.get('status', '') if isinstance(info, dict) else ''
                if phase not in ('sending', 'queued', 'running', 'done', 'completed', 'pending', 'limited'):
                    return
                with lock:
                    if phase == 'limited' or info.get('limited') is not None:
                        phase = 'limited'
                        job['retryAt'] = time.time() + max(0, float(info.get('limited') or 0))
                    else:
                        job.pop('retryAt', None)
                    if job.get('phase') != phase:
                        job['phase'] = phase
                        diagnostic('job phase: ' + phase)
            top = Path(client.decrypt(str(path), str(Path(tmp) / 'decoded'), on_progress=progress, on_trouble=trouble))
            files = [p for p in top.rglob('*') if p.is_file()] if top.is_dir() else [top]
            result = [{'name': p.name, 'size': p.stat().st_size} for p in files[:100]]
        with lock:
            job = {'status': 'done', 'files': result}
        diagnostic('decryption completed; temporary files removed')
    except garlic.RateLimited as exc:
        diagnostic('decryption rate limited; retry-after seconds: ' + str(exc.retry_after))
        with lock:
            wait = max(900, int(__import__('math').ceil(exc.retry_after or 60)))
            job = {'status': 'error', 'error': f'GarlicSaves rate limit. Automatic retries stopped. Wait at least {wait} seconds and check service/account availability before retrying.', 'retryAt': time.time() + wait}
    except Exception as exc:
        diagnostic('decryption exception: ' + type(exc).__name__)
        with lock:
            job = {'status': 'error', 'error': type(exc).__name__}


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
        if path.startswith("/api/") and path not in ("/api/hosted/auth", "/api/hosted/decrypt", "/api/hosted/stats", "/api/hosted/assets-check"):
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
            if urlsplit(self.path).path == '/api/hosted/assets-check':
                # Standard GET diagnostic: inspect headers and close without consuming the body.
                req = urllib.request.Request('https://savegarage.dev/assets3d/manifest.json', method='GET', headers={'Origin': 'https://' + os.environ.get('RENDER_EXTERNAL_HOSTNAME', '')})
                try:
                    with urllib.request.urlopen(req, timeout=12) as response:
                        self.reply({'method': 'GET', 'status': response.status, 'length': response.headers.get('Content-Length'), 'encoding': response.headers.get('Content-Encoding'), 'cors': response.headers.get('Access-Control-Allow-Origin')})
                except urllib.error.HTTPError as exc:
                    self.reply({'method': 'GET', 'status': exc.code, 'cors': exc.headers.get('Access-Control-Allow-Origin'), 'server': exc.headers.get('Server'), 'mitigated': exc.headers.get('cf-mitigated')})
                except (OSError, urllib.error.URLError) as exc:
                    self.reply({'error': type(exc).__name__})
                return
            if urlsplit(self.path).path == '/api/hosted/stats':
                self.reply(public_stats.get())
                return
            if urlsplit(self.path).path == '/api/hosted/decrypt':
                with lock:
                    value = dict(job, boot=boot_id, id=job_id)
                self.reply(value)
                return
            if urlsplit(self.path).path == '/api/hosted/auth':
                with lock:
                    value = dict(state, boot=boot_id)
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
        global state, credentials, last_start, job, last_job, job_id
        if urlsplit(self.path).path == '/api/hosted/decrypt':
            if not self.allowed():
                return
            origin = 'https://' + os.environ.get('RENDER_EXTERNAL_HOSTNAME', '')
            name = self.headers.get('X-Save-Name', '')
            digest = self.headers.get('X-Save-SHA256', '')
            request_id = self.headers.get('X-Job-ID', '')
            if self.headers.get('Origin') != origin or self.headers.get('X-Garage-Studio') != '1' or not re.fullmatch(r'sdimg_SAVEDATASARC[0-9]{4}', name) or not re.fullmatch(r'[0-9a-f]{32}', request_id) or not re.fullmatch(r'[0-9a-f]{64}', digest) or self.headers.get('Content-Length') != '8388608' or self.headers.get('Transfer-Encoding'):
                self.send_error(400)
                return
            stats = public_stats.get()
            with lock:
                if stats.get('ok') and (stats.get('closed') is True or stats.get('cooldown') is True or stats.get('workers') == 0):
                    self.reply({'error':'GarlicSaves free queue is closed or workers unavailable'}, 409)
                    return
                if credentials is None or job['status'] == 'running' or time.monotonic()-last_job < 30 or time.time() < job.get('retryAt', 0):
                    self.reply({'error':'Connect GarlicSaves or wait for current job'}, 409)
                    return
                creds = dict(credentials)
                job_id = request_id
                job = {'status':'running', 'phase':'uploading'}
                diagnostic('upload started')
                last_job = time.monotonic()
            try:
                self.connection.settimeout(60)
                data = self.rfile.read(8388608)
                if len(data)!=8388608 or hashlib.sha256(data).hexdigest()!=digest:
                    raise ValueError('Upload integrity mismatch')
                diagnostic('upload verified')
                threading.Thread(target=decrypt_save,args=(data,name,creds),daemon=True).start()
            except (OSError, ValueError):
                diagnostic('upload interrupted or invalid')
                with lock:
                    job = {'status':'error','error':'Upload failed integrity check'}
                self.reply(job,400)
                return
            self.reply({'status':'running','boot':boot_id,'id':job_id},202)
            return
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
