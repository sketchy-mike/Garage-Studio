"""Predatuh Leoniduh Edituh's desktop app itself: the engine's local service in this process, shown in a window of its
own (pywebview, Microsoft Edge WebView2 on Windows), with the app's updater and its live-code switch.

engine/desktop.py (the .exe's built-in start-up code) loads this module, from the project folder when live code is on
(see desktop.py), so changes here take effect on the app's next start without a rebuild.

The service listens on a free port of this computer only, with a random token the window carries as a cookie, so no
other program or web page can use it. Closing the window ends the service and its helpers; while a save is being sent
to the PS5 the app asks first.
"""
import json
import os
import secrets
import socket
import sys
import threading
import time

import desktop as boot                  # the start-up code: FROZEN, BUNDLE, live-code settings, restart

FROZEN = boot.FROZEN
UP = False                              # True once the window is up (desktop.py falls back to the built-in code
                                        # only for a failure before then)

DEV = bool(getattr(boot, 'DEV_COPY', False))     # the dev copy (desktop.py; an installed .exe's desktop.py has none)
# held while the app runs, so a second start shows a message instead of a second copy; the dev copy has its own, so it
# runs next to the copy installed from GitHub
INSTANCE_PORT = 47384 if DEV else 47383


def _info():
    """The installed app's own ple.json (its version is what the GitHub updater compares)."""
    try:
        with open(os.path.join(boot.BUNDLE, 'ple.json'), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _single_instance():
    # after a restart the old copy may still be closing: keep trying for a few seconds
    tries = 60 if os.environ.pop('PLE_RESTART', '') else 1
    for i in range(tries):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind(('127.0.0.1', INSTANCE_PORT))
            s.listen(1)
            return s
        except OSError:
            s.close()
            if i + 1 < tries:
                time.sleep(0.25)
    return None


def _free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _message(title, text):
    if os.name == 'nt':
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, title, 0x40)
    elif sys.platform == 'darwin':                          # a packed Mac app has no terminal to print to
        import subprocess
        esc = lambda t: str(t).replace('\\', '\\\\').replace('"', '\\"')
        try:
            subprocess.run(['osascript', '-e', 'display dialog "%s" with title "%s" buttons {"OK"} default button 1'
                            % (esc(text), esc(title))], timeout=120)
        except Exception:
            print('%s: %s' % (title, text))
    else:
        print('%s: %s' % (title, text))


def _wait_up(port, token, timeout=30):
    import urllib.request
    op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    end = time.time() + timeout
    while time.time() < end:
        try:
            req = urllib.request.Request('http://127.0.0.1:%d/api/state' % port, headers={'X-SaveGarage-Token': token})
            with op.open(req, timeout=2):
                return True
        except Exception:
            time.sleep(0.2)
    return False


_diag_lock = threading.Lock()

class Api:
    def studio_diagnostic(self, event):
        """Local diagnostic only; never record asset URLs, tokens or save data."""
        try:
            import psutil
            from pathlib import Path
            path = Path(os.environ.get('LOCALAPPDATA', os.path.expanduser('~'))) / 'GarageStudio' / 'diagnostics.jsonl'
            path.parent.mkdir(parents=True, exist_ok=True)
            proc = psutil.Process()
            processes = [proc] + proc.children(recursive=True)
            samples = []
            for p in processes:
                try:
                    samples.append({'pid': p.pid, 'name': p.name(), 'rss': p.memory_info().rss})
                except psutil.Error:
                    pass
            allowed = ('stage', 'model', 'parts', 'geometries', 'textures', 'programs', 'heap', 'message')
            clean = {k: event[k] for k in allowed if k in event}
            with _diag_lock:
                if path.exists() and path.stat().st_size > 10 * 1024 * 1024:
                    os.replace(path, path.with_suffix('.previous.jsonl'))
                with path.open('a', encoding='utf-8') as f:
                    f.write(json.dumps({'time': time.time(), 'event': clean, 'processes': samples}) + '\n')
                    f.flush()
                    os.fsync(f.fileno())
            return True
        except Exception:
            return False

    """What the page can ask the app itself (window.pywebview.api): the updater, links, quitting."""

    def __init__(self, updater, app_mod):
        # private (underscore): pywebview exposes every public attribute to the page, walking into each object it
        # finds; the window and the updater must not be walked (it broke the page's API: buttons did nothing)
        self._updater, self._app, self._window = updater, app_mod, None
        self._port, self._token = 0, ''

    def info(self):
        i = _info()
        return {'name': i.get('name'), 'version': i.get('version'), 'desktop': True, 'frozen': FROZEN}

    def code_status(self):
        """Where the app's code comes from: the project folder (live) or what's built into the .exe."""
        return boot.code_status()

    def code_settings(self, folder=None, live=None):
        try:
            return {'ok': True, 'code': boot.save_code_settings(folder, live)}
        except ValueError as e:
            return {'ok': False, 'error': str(e)}

    def restart(self):
        """Close and start again, picking up code changes (the engine and the page)."""
        if self._app.JOB['status'] == 'running':
            return {'ok': False, 'error': 'Wait until the current task has finished.'}
        threading.Thread(target=lambda: (time.sleep(0.2), _restart(self._app)), daemon=True).start()
        return {'ok': True}

    def update_status(self):
        return self._updater.status()

    def update_settings(self, repo=None, token=None, auto=None, alpha=None):
        try:
            return {'ok': True, 'settings': self._updater.save_settings(repo, token, auto, alpha)}
        except ValueError as e:
            return {'ok': False, 'error': str(e)}

    def update_check(self):
        threading.Thread(target=self._updater.check, daemon=True).start()
        return self._updater.status()

    def update_now(self):
        if not FROZEN:
            return {'ok': False, 'error': 'Updates install only in the installed app, not when running from source.'}
        if self._app.JOB['status'] == 'running':
            return {'ok': False, 'error': 'Wait until the current task has finished.'}

        def go():
            st = self._updater.check()
            if st['status'] != 'available':
                return
            try:
                setup = self._updater.download()
            except Exception:
                return
            if self._updater.install(setup) is False:   # a Mac copy that can't be replaced where it is: status says why
                return
            time.sleep(1.5)
            _quit(self._app)
        threading.Thread(target=go, daemon=True).start()
        return {'ok': True}

    def save_download(self, path, name):
        """Save one of the engine's downloads (an /api/ path, such as /api/local-export?…) where the player picks, with
        Windows' (or macOS') own Save dialog. {'ok', 'path'}, {'ok': False, 'cancelled': True} or {'ok': False, 'error'}."""
        if not isinstance(path, str) or not path.startswith('/api/') or '\n' in path or '\r' in path:
            return {'ok': False, 'error': 'Not a download of this app.'}
        name = os.path.basename(str(name or 'save')) or 'save'
        import webview
        try:
            picked = self._window.create_file_dialog(webview.SAVE_DIALOG, directory=os.path.join(os.path.expanduser('~'), 'Downloads'),
                                                     save_filename=name)
        except Exception as e:
            return {'ok': False, 'error': 'The Save dialog didn’t open: %s' % e}
        if not picked:
            return {'ok': False, 'cancelled': True}
        dest = picked if isinstance(picked, str) else picked[0]
        import urllib.error
        import urllib.request
        op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        req = urllib.request.Request('http://127.0.0.1:%d%s' % (self._port, path), headers={'X-SaveGarage-Token': self._token})
        try:
            with op.open(req, timeout=120) as r:
                data = r.read()
        except urllib.error.HTTPError as e:
            try:
                err = json.loads(e.read().decode('utf-8'))
            except Exception:
                err = {}
            return {'ok': False, 'error': err.get('detail') or err.get('error') or 'HTTP %d' % e.code, 'code': err.get('error')}
        except Exception as e:
            return {'ok': False, 'error': str(e)}
        tmp = dest + '.part'
        try:
            with open(tmp, 'wb') as f:
                f.write(data)
            os.replace(tmp, dest)
        except OSError as e:
            return {'ok': False, 'error': 'Couldn’t write %s: %s' % (dest, e)}
        return {'ok': True, 'path': dest, 'size': len(data)}

    def show_file(self, path):
        """Open the folder of a file this app saved, with the file selected."""
        if not isinstance(path, str) or not os.path.isfile(path):
            return False
        import subprocess
        if os.name == 'nt':
            subprocess.Popen(['explorer', '/select,', os.path.normpath(path)])
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', '-R', path])
        return True

    def open_url(self, url):
        if isinstance(url, str) and url.startswith(('https://', 'http://')):
            import webbrowser
            webbrowser.open(url)
        return True

    def quit(self):
        threading.Thread(target=lambda: (time.sleep(0.2), _quit(self._app)), daemon=True).start()
        return True


def _restart(app_mod):
    boot.relaunch()
    _quit(app_mod)


def _quit(app_mod):
    try:
        app_mod.kill_proc()
        app_mod.cleanup_session_pairings()
    except Exception:
        pass
    os._exit(0)


def main():
    global UP
    info = _info()
    name = info.get('name') or 'Predatuh Leoniduh Edituh'
    if DEV:
        name += ' — DEV COPY'
    guard = _single_instance()
    if guard is None:
        _message(name, '%s is already open.' % name)
        return
    port, token = _free_port(), secrets.token_urlsafe(32)
    os.environ.update({'GARAGE_STUDIO_WORKBENCH': '1', 'SAVEGARAGE_DESKTOP': '1', 'SAVEGARAGE_NO_BROWSER': '1', 'SAVEGARAGE_PORT': str(port),
                       'SAVEGARAGE_TOKEN': token, 'SAVEGARAGE_SHELL': '%s/%s' % (sys.platform, info.get('version', ''))})
    try:
        import app                                              # reads the settings above at import
        import pleupdate
        import webview
    except BaseException:
        guard.close()                                           # so the built-in code can start instead
        raise

    threading.Thread(target=app.main, daemon=True, name='engine').start()
    if not _wait_up(port, token):
        _message(name, 'The editor’s engine didn’t start. Close other copies of the app and try again.')
        os._exit(1)
    UP = True

    upd = pleupdate.Updater(app.DATA, info.get('version', '0.0.0'), info.get('repo', ''), info.get('exe', ''))
    api = Api(upd, app)
    url = 'http://127.0.0.1:%d/?sg_token=%s' % (port, token)
    win = webview.create_window(name, url, js_api=api, width=1440, height=920, min_size=(1100, 700),
                                background_color='#07050f', text_select=True)
    api._window, api._port, api._token = win, port, token

    def on_closing():
        # while a save is going to the PS5, keep the window open and let the page ask (no dialog from this handler:
        # it runs while the window's own thread waits for it)
        if app.JOB['status'] == 'running' and app.JOB['stage'] in ('console_connected', 'transferring', 'waiting_receipts'):
            threading.Thread(target=lambda: win.evaluate_js('window.PLE && PLE.closeBlocked()'), daemon=True).start()
            return False
        return True

    win.events.closing += on_closing
    win.events.closed += lambda: _quit(app)

    def started():
        time.sleep(3)                                       # let the page come up first, then check for an update
        if False:                                           # Garage Studio development: no inherited automatic updates
            upd.run_auto(can_install=lambda: app.JOB['status'] != 'running', quit_app=lambda: _quit(app))

    webview.settings['OPEN_EXTERNAL_LINKS_IN_BROWSER'] = True
    webview.settings['ALLOW_DOWNLOADS'] = True
    webview.start(started, private_mode=False, storage_path=str(app.DATA / 'webview'))
    _quit(app)
