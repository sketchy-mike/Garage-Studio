"""Predatuh’s Leoniduh Edituh's updater: checks the app's own GitHub repository for a newer release and installs it.

Every push to the repository's main branch that raises "version" in ple.json makes GitHub Actions build the installer
and publish it as the release v<version> (.github/workflows/release.yml). On every start the desktop app asks GitHub
for the latest release; when its version is newer than this one it downloads the release's *-Setup.exe and runs it
silently, which closes the app, installs the new version over it and starts it again.

A public repository needs no token. A private one needs a fine-grained personal access token with read-only access to
"Contents" of that one repository. It is kept in update.json in the app's data folder (never in the repository or the
program), set from the app's Settings page: {"repo": "Owner/Name", "token": "github_pat_...", "auto": true}.

ALPHA CHANNEL (Dec 15, Tanner: "I want him to have an alpha version that has fixes or additions before they go public. But
I want his to auto update like the public one"): a copy with "alpha": true also takes the test builds (pre-releases,
which /releases/latest skips): it updates to whichever is newest, a test build or a release. A copy joins by itself the
first time it finds it is a test build (its version is newer than the latest release: it was installed from a test
build's link), unless it was switched off before; Settings → Updates shows the switch on copies that are in it.

MAC (Dec 15, Tanner: "can i setup support for macs so it works on them?"): every release also carries
GarageStudio-<v>-macOS-AppleSilicon.dmg and -macOS-Intel.dmg (release.yml, scripts/build_macos.sh). A Mac
copy takes the one for its chip (an Intel copy running under Rosetta takes Apple Silicon), and installs it by a small
script that waits for this app to close, copies the .app out of the disk image over this one and opens it again. It
can't when the app runs from the disk image or from where macOS moved it to check it (App Translocation): it says to
drag the app into Applications first.
"""
import json
import os
import platform
import re
import shlex
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

API = 'https://api.github.com'
UA = 'GarageStudio-updater'
_VER = re.compile(r'^v?(\d+)\.(\d+)\.(\d+)$')


def parse(v):
    m = _VER.match(str(v or '').strip())
    return tuple(int(x) for x in m.groups()) if m else None


def _rosetta():
    """True when this (Intel) copy runs on an Apple Silicon Mac through Rosetta."""
    try:
        out = subprocess.run(['sysctl', '-n', 'sysctl.proc_translated'], capture_output=True, text=True, timeout=5).stdout
        return out.strip() == '1'
    except Exception:
        return False


def asset_suffix(plat=None, machine=None, rosetta=None):
    """The end of this computer's download's name (lower case): Windows' installer, or the Mac disk image for its
    chip; None where there is no download (Linux)."""
    plat = plat or sys.platform
    if plat.startswith('win'):
        return 'setup.exe'
    if plat == 'darwin':
        machine = (machine or platform.machine() or '').lower()
        arm = machine in ('arm64', 'aarch64') or (rosetta if rosetta is not None else _rosetta())
        return '-macos-applesilicon.dmg' if arm else '-macos-intel.dmg'
    return None


def mac_app_path(executable=None):
    """The .app this copy runs from (…/X.app/Contents/MacOS/X → …/X.app), or None."""
    p = Path(executable or sys.executable).resolve()
    for q in [p] + list(p.parents):
        if q.suffix == '.app':
            return q
    return None


def mac_install_problem(app):
    """Why the update can't replace this .app, in words for the player, or None."""
    if app is None:
        return 'This copy isn’t a Mac app bundle.'
    s = str(app)
    if '/AppTranslocation/' in s or s.startswith('/Volumes/'):
        return ('Drag Predatuh’s Leoniduh Edituh into your Applications folder and open it from there, then it can update '
                'itself (right now it runs from the disk image or from where macOS checks new apps).')
    if not os.access(str(app.parent), os.W_OK):
        return 'This Mac user can’t change %s. Download the new version from the release page and replace the app.' % app.parent
    return None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """GitHub answers an asset download with a redirect to its storage, which must be fetched without the token."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Updater:
    def __init__(self, data_dir, current, default_repo, exe_name):
        self.path = Path(data_dir) / 'update.json'
        self.current = current
        self.default_repo = default_repo
        self.exe_name = exe_name
        self.lock = threading.Lock()
        self.suffix = asset_suffix()
        self.st = {'status': 'idle', 'current': current, 'latest': None, 'error': None, 'progress': None,
                   'total': None, 'checked': None, 'notes': None, 'testBuild': False}

    # ---- settings
    def settings(self):
        try:
            d = json.loads(self.path.read_text('utf-8'))
        except (OSError, ValueError):
            d = {}
        alpha = d.get('alpha')
        return {'repo': d.get('repo') or self.default_repo, 'token': d.get('token') or '', 'auto': d.get('auto', True) is not False,
                'alpha': alpha if isinstance(alpha, bool) else None}

    def public_settings(self):
        s = self.settings()
        t = s['token']
        return {'repo': s['repo'], 'auto': s['auto'], 'alpha': s['alpha'] is True, 'hasToken': bool(t), 'tokenHint': (t[:11] + '…' + t[-4:]) if len(t) > 20 else ('set' if t else '')}

    def save_settings(self, repo=None, token=None, auto=None, alpha=None):
        s = self.settings()
        if repo is not None:
            repo = str(repo).strip()
            if repo and not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
                raise ValueError('The repository must look like Owner/Name.')
            s['repo'] = repo or self.default_repo
        if token is not None:
            token = str(token).strip()
            if token and not re.fullmatch(r'[A-Za-z0-9_]{20,255}', token):
                raise ValueError('That doesn’t look like a GitHub token.')
            s['token'] = token
        if auto is not None:
            s['auto'] = bool(auto)
        if alpha is not None:
            s['alpha'] = bool(alpha)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(s, indent=2), 'utf-8')
        try:
            os.chmod(self.path, 0o600)
        except OSError:
            pass
        return self.public_settings()

    def status(self):
        with self.lock:
            return dict(self.st, settings=self.public_settings())

    def _set(self, **kw):
        with self.lock:
            self.st.update(kw)

    # ---- GitHub
    def _get(self, url, token, accept='application/vnd.github+json', redirects=True):
        h = {'User-Agent': UA, 'Accept': accept, 'X-GitHub-Api-Version': '2022-11-28'}
        if token:
            h['Authorization'] = 'Bearer ' + token
        req = urllib.request.Request(url, headers=h)
        opener = urllib.request.build_opener() if redirects else urllib.request.build_opener(NoRedirect)
        return opener.open(req, timeout=20)

    def check(self):
        """Ask GitHub for the latest release. Sets status: no_token, up_to_date, available or error."""
        self._set(status='idle', error='Updates disabled in Garage Studio development builds.')
        return self.status()
        s = self.settings()
        self._set(status='checking', error=None)
        try:
            with self._get('%s/repos/%s/releases/latest' % (API, s['repo']), s['token']) as r:
                rel = json.loads(r.read().decode('utf-8'))
        except urllib.error.HTTPError as e:
            if e.code == 404 and not s['token']:        # a private repository (or no release yet): a token is needed to see it
                self._set(status='no_token', error=None, checked=time.time())
                return self.status()
            why = {401: 'GitHub refused the token (it may have expired).', 403: 'GitHub refused the token or is limiting requests.',
                   404: 'No release found. Check the repository name, that the token can read it, and that a release exists.'}
            self._set(status='error', error=why.get(e.code, 'GitHub answered HTTP %d.' % e.code), checked=time.time())
            return self.status()
        except (OSError, ValueError) as e:
            self._set(status='error', error='Couldn’t reach GitHub (%s).' % type(e).__name__, checked=time.time())
            return self.status()
        public, cur = parse(rel.get('tag_name') or ''), parse(self.current)
        test_build = bool(public and cur and cur > public)
        if test_build and s['alpha'] is None:          # installed from a test build's link: it's an alpha tester's copy
            try:
                self.save_settings(alpha=True)
                s['alpha'] = True
            except (OSError, ValueError):
                pass
        if s['alpha']:
            rel = self._newest(s, rel)
        tag = rel.get('tag_name') or ''
        asset = self._asset(rel)
        latest = parse(tag)
        # a TEST BUILD (Dec 14): this copy is newer than the latest release, so it's a pre-release nobody updates to yet
        # (release.yml publishes test builds as pre-releases; /releases/latest skips them). The page shows ALPHA for it,
        # and it goes away by itself once that build is promoted (the same Setup.exe becomes the latest release)
        info = {'latest': tag.lstrip('v') or None, 'notes': rel.get('html_url'), 'checked': time.time(), 'error': None,
                'testBuild': test_build, 'alpha': bool(s['alpha']), 'prerelease': bool(rel.get('prerelease')),
                'asset': {'url': asset['url'], 'name': asset['name'], 'size': asset.get('size')} if asset else None}
        if latest and cur and latest > cur and asset:
            self._set(status='available', **info)
        elif latest and cur and latest > cur:
            what = 'a Mac download' if sys.platform == 'darwin' else 'a Setup.exe' if self.suffix else 'a download for this computer'
            self._set(status='error', **dict(info, error='Release %s has no %s attached yet (GitHub may still be building it).' % (tag, what)))
        else:
            self._set(status='up_to_date', **info)
        return self.status()

    def _asset(self, rel):
        """This computer's download in a release (see asset_suffix), or None."""
        if not self.suffix:
            return None
        return next((a for a in rel.get('assets') or [] if str(a.get('name', '')).lower().endswith(self.suffix)), None)

    def _newest(self, s, public_rel):
        """The alpha channel: the newest of the latest release and the test builds (pre-releases) that have this
        computer's download (Setup.exe, or the Mac disk image for its chip)."""
        try:
            with self._get('%s/repos/%s/releases?per_page=30' % (API, s['repo']), s['token']) as r:
                rels = json.loads(r.read().decode('utf-8'))
        except (OSError, ValueError):
            return public_rel
        best, best_v = public_rel, parse(public_rel.get('tag_name') or '')
        for x in rels if isinstance(rels, list) else []:
            v = parse(x.get('tag_name') or '')
            if not v or x.get('draft') or not self._asset(x):
                continue
            if best_v is None or v > best_v:
                best, best_v = x, v
        return best

    def download(self):
        """Download the available release's installer into a temp folder; returns its path."""
        with self.lock:
            asset = self.st.get('asset')
        if not asset:
            raise RuntimeError('No update to download.')
        s = self.settings()
        self._set(status='downloading', progress=0, total=asset.get('size'))
        try:
            r = self._get(asset['url'], s['token'], accept='application/octet-stream', redirects=False)
        except urllib.error.HTTPError as e:            # 302: the asset's storage address, fetched without the token
            if e.code not in (301, 302, 303, 307, 308) or not e.headers.get('Location'):
                self._set(status='error', error='The download failed (HTTP %d).' % e.code)
                raise
            r = urllib.request.build_opener().open(urllib.request.Request(e.headers['Location'], headers={'User-Agent': UA}), timeout=60)
        dest = Path(tempfile.mkdtemp(prefix='ple-update-')) / re.sub(r'[^A-Za-z0-9._-]', '_', asset['name'])
        done = 0
        with r, open(dest, 'wb') as f:
            while True:
                chunk = r.read(1 << 16)
                if not chunk:
                    break
                f.write(chunk)
                done += len(chunk)
                self._set(progress=done)
        if asset.get('size') and done != asset['size']:
            self._set(status='error', error='The download was cut short. It will try again next time.')
            raise RuntimeError('short download')
        self._set(status='downloaded')
        return dest

    def install(self, setup):
        """Windows: run the installer silently on its own; it closes this app (CloseApplications), installs and starts it
        again. Mac: install_mac. Returns False when it can't install (status error says why)."""
        if sys.platform == 'darwin':
            return self.install_mac(setup)
        self._set(status='installing')
        flags = 0
        if os.name == 'nt':
            flags = 0x00000008 | 0x00000200          # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
        subprocess.Popen([str(setup), '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS', '/RESTARTAPPLICATIONS'],
                         creationflags=flags, close_fds=True)
        return True

    def install_mac(self, dmg, app=None, pid=None, run=True):
        """Start a script that waits for this app (pid) to close, copies the .app from the disk image over this one
        (app) and opens it again. The app must quit right after (run_auto / update_now do). Returns False, with the
        reason in status error, when this copy can't be replaced; with run=False returns the script's text."""
        app = app or mac_app_path()
        why = mac_install_problem(app) if run else None
        if why:
            self._set(status='error', error=why)
            return False
        self._set(status='installing')
        q = shlex.quote
        log = Path(dmg).parent / 'install.log'
        script = '\n'.join([
            '#!/bin/bash',
            '# Predatuh’s Leoniduh Edituh: installs the downloaded update over the app once it has closed',
            'exec >>%s 2>&1' % q(str(log)),
            'APP=%s; DMG=%s; PID=%d' % (q(str(app)), q(str(dmg)), pid or os.getpid()),
            'for i in $(seq 1 120); do kill -0 "$PID" 2>/dev/null || break; sleep 0.5; done',
            'MNT=$(mktemp -d /tmp/ple-update-mnt.XXXXXX)',
            'hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$MNT" "$DMG" || { open "$APP"; exit 1; }',
            'SRC=$(find "$MNT" -maxdepth 1 -name "*.app" -print -quit)',
            'rm -rf "$APP.new"',
            'if [ -n "$SRC" ] && ditto "$SRC" "$APP.new"; then',
            '  rm -rf "$APP.old"; mv "$APP" "$APP.old" && mv "$APP.new" "$APP" && rm -rf "$APP.old" || { rm -rf "$APP.new"; [ -d "$APP" ] || mv "$APP.old" "$APP"; }',
            'fi',
            'hdiutil detach -quiet "$MNT" || hdiutil detach -force -quiet "$MNT"',
            'rmdir "$MNT" 2>/dev/null; rm -f "$DMG"',
            'open "$APP"',
            ''])
        if not run:
            return script
        sh = Path(dmg).parent / 'install.sh'
        sh.write_text(script, 'utf-8')
        os.chmod(sh, 0o700)
        subprocess.Popen(['/bin/bash', str(sh)], close_fds=True, start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True

    def run_auto(self, can_install=lambda: True, quit_app=lambda: None):
        """On start: check, and with automatic updates on, download and install a newer release."""
        st = self.check()
        if st['status'] != 'available' or not self.settings()['auto'] or not getattr(sys, 'frozen', False):
            return st
        try:
            setup = self.download()
        except Exception:
            return self.status()
        if not can_install():                         # a transfer started meanwhile: install on the next start
            self._set(status='waiting', error='The update is downloaded and installs when nothing is running.')
            return self.status()
        if self.install(setup) is False:
            return self.status()
        time.sleep(1.5)
        quit_app()
        return self.status()
