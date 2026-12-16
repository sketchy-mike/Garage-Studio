"""Predatuh Leoniduh Edituh's desktop app: start-up code built into the .exe.

    GarageStudio.exe              the app
    GarageStudio.exe --mod <m>    a helper module, as engine/main.py runs them (the engine starts its
                                            transfer and worker helpers this way: a packaged build has no python.exe)

Live code. A build made on this computer remembers the project folder it was built from (ple-build.json, written by
scripts/build_windows.bat). When that folder is still there, the app runs the engine, the page and engine/pleshell.py
(the window, the updater) from it rather than from the copies inside the .exe, so a change to the project's files
shows up the next time the app starts (or with Settings > Restart) with no rebuild or reinstall. Settings can switch
it off or point it at another folder (%LOCALAPPDATA%/GarageStudio/code.json). If the folder's code fails to
start, the app starts with its built-in code instead and says why.

Only this file stays fixed in the .exe: a change to it, to the build script, or to the Python packages the app needs
(requirements*.txt) still needs a rebuild.
"""
import importlib.abc
import importlib.machinery
import json
import os
import subprocess
import sys

sys.modules.setdefault('desktop', sys.modules[__name__])     # pleshell imports this module as `desktop`

FROZEN = getattr(sys, 'frozen', False)
BUNDLE = getattr(sys, '_MEIPASS', None) or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE_ERROR = os.environ.pop('PLE_LIVE_ERROR', '')            # set by a fallback start (see _start)
# the dev copy (Predatuh, Dec 13): this project folder run from source with dev-copy.json in it (scripts\run_dev_copy.bat).
# Its own data folder and window, so it runs next to a copy installed from GitHub (app.DEV_COPY). Never an installed copy.
DEV_COPY = not FROZEN and os.path.isfile(os.path.join(BUNDLE, 'dev-copy.json'))
_RESERVED = ('desktop', '__main__')                          # never taken from the folder


def _data_dir():                                             # the same folder as app.DATA
    if sys.platform == 'darwin':
        base = os.path.join(os.path.expanduser('~'), 'Library', 'Application Support')
    elif os.name == 'nt':
        base = os.environ.get('LOCALAPPDATA') or os.path.expanduser('~')
    else:
        base = os.environ.get('XDG_DATA_HOME') or os.path.join(os.path.expanduser('~'), '.local', 'share')
    return os.path.join(base, 'GarageStudio-Dev' if DEV_COPY else 'GarageStudio')


CODE_FILE = os.path.join(_data_dir(), 'code.json')


def _read_json(path):
    try:
        with open(path, encoding='utf-8') as f:
            v = json.load(f)
        return v if isinstance(v, dict) else {}
    except (OSError, ValueError):
        return {}


def _check_folder(folder):
    """None when `folder` holds the app's code, otherwise what's missing."""
    if not folder:
        return 'No folder set.'
    for rel in ('engine/app.py', 'engine/pleshell.py', 'ui/index.html', 'ple.json'):
        if not os.path.isfile(os.path.join(folder, *rel.split('/'))):
            return 'The folder has no %s.' % rel
    return None


def code_status():
    """What the app's code-source settings are and where the running code came from."""
    s, build = _read_json(CODE_FILE), _read_json(os.path.join(BUNDLE, 'ple-build.json'))
    folder = s.get('folder') or build.get('devFolder') or ''
    root = os.environ.get('PLE_ROOT', '')
    return {'frozen': FROZEN, 'live': bool(s.get('live', True)), 'folder': folder,
            'buildFolder': build.get('devFolder') or '', 'running': 'folder' if root else 'built-in',
            'runningFrom': root or BUNDLE, 'problem': _check_folder(folder) if folder else None,
            'version': _read_json(os.path.join(root or BUNDLE, 'ple.json')).get('version', ''),
            'builtVersion': _read_json(os.path.join(BUNDLE, 'ple.json')).get('version', ''),
            'error': LIVE_ERROR}


def save_code_settings(folder=None, live=None):
    s = _read_json(CODE_FILE)
    if folder is not None:
        folder = os.path.abspath(os.path.expanduser(folder.strip().strip('"'))) if folder.strip() else ''
        if folder:
            bad = _check_folder(folder)
            if bad:
                raise ValueError('That isn’t the app’s project folder. ' + bad)
        s['folder'] = folder
    if live is not None:
        s['live'] = bool(live)
    os.makedirs(os.path.dirname(CODE_FILE), exist_ok=True)
    with open(CODE_FILE, 'w', encoding='utf-8') as f:
        json.dump(s, f, indent=2)
    return code_status()


def _live_root():
    if not FROZEN or os.environ.get('PLE_SAFE'):
        return None
    root = os.environ.get('PLE_ROOT')                        # a helper (--mod) of an app already on live code
    if root:
        return root if not _check_folder(root) else None
    st = code_status()
    if not st['live'] or not st['folder'] or st['problem']:
        return None
    return os.path.abspath(st['folder'])


class _FolderFirst(importlib.abc.MetaPathFinder):
    """Takes the app's own modules from the project folder ahead of the copies built into the .exe (PyInstaller's
    importer comes first on sys.meta_path, so sys.path alone wouldn't do it). Anything the folder doesn't have, such
    as Python's own modules and the packages from requirements.txt, still comes from the .exe."""

    def __init__(self, dirs):
        self.dirs, self.mine = dirs, set()

    def find_spec(self, name, path=None, target=None):
        top = name.partition('.')[0]
        if top in _RESERVED:
            return None
        if '.' in name:                                       # a submodule of a package taken from the folder
            if top not in self.mine:
                return None
            parent = sys.modules.get(name.rpartition('.')[0])
            return importlib.machinery.PathFinder.find_spec(name, getattr(parent, '__path__', None) or [])
        spec = importlib.machinery.PathFinder.find_spec(name, self.dirs)
        if spec is not None:
            self.mine.add(name)
        return spec


def _use_folder(root):
    dirs = [os.path.join(root, 'engine', 'workers'), os.path.join(root, 'engine'), os.path.join(root, 'vendor')]
    sys.meta_path.insert(0, _FolderFirst(dirs))
    for p in reversed(dirs):
        if p not in sys.path:
            sys.path.insert(0, p)
    os.environ['PLE_ROOT'] = root                             # app.ROOT, helpers and the page files follow this


def _use_bundle():
    for p in (os.path.join(BUNDLE, 'engine'), os.path.join(BUNDLE, 'engine', 'workers'), os.path.join(BUNDLE, 'vendor')):
        if p not in sys.path:
            sys.path.insert(0, p)


def relaunch(extra_env=None, safe=False):
    """Start a new copy of the app (it waits for this one to close)."""
    env = {k: v for k, v in os.environ.items() if not k.startswith(('SAVEGARAGE_', 'PLE_'))}
    env['PLE_RESTART'] = '1'
    if safe:
        env['PLE_SAFE'] = '1'
    env.update(extra_env or {})
    flags = 0
    if os.name == 'nt':
        flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    args = [sys.executable] if FROZEN else [sys.executable, os.path.abspath(__file__)]
    subprocess.Popen(args, env=env, close_fds=True, creationflags=flags,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _start():
    root = _live_root()
    if root:
        _use_folder(root)
    _use_bundle()
    import main as entry                     # engine/main.py: the same stdio fix and helper-module runner
    entry._fix_stdio()
    if len(sys.argv) >= 3 and sys.argv[1] == '--mod':
        import runpy
        mod = sys.argv[2]
        sys.argv = [mod] + sys.argv[3:]
        runpy.run_module(mod, run_name='__main__', alter_sys=True)
        return
    try:
        import pleshell
        pleshell.main()
    except BaseException as e:
        if isinstance(e, SystemExit) and not e.code:
            raise
        shell = sys.modules.get('pleshell')
        if not root or (shell is not None and getattr(shell, 'UP', False)):
            raise
        # the project folder's code didn't start: start again on the code built into the .exe, and say why
        import traceback
        msg = 'The code in %s didn’t start, so the app is using its built-in code. %s' % (
            root, ''.join(traceback.format_exception_only(type(e), e)).strip())
        relaunch({'PLE_LIVE_ERROR': msg[:1500]}, safe=True)
        os._exit(1)


if __name__ == '__main__':
    _start()
