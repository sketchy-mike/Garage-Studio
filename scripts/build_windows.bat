@echo off
rem Builds Predatuh Leoniduh Edituh for Windows:
rem   build_out\dist\GarageStudio\GarageStudio.exe        the app (a folder; runs as it is)
rem   build_out\installer\GarageStudio-<version>-Setup.exe          the installer (needs Inno Setup 6)
rem Needs Python 3.10+ (python.org recommended; Anaconda works too). The rest goes into .venv on the first run.
rem GitHub Actions runs this too, with CI=true: no pauses, and any failure fails the build.
setlocal EnableDelayedExpansion
cd /d "%~dp0.."
set "ROOT=%CD%"
set "PAUSE=pause"
if /i "%CI%"=="true" set "PAUSE=echo."

where python >nul 2>nul || (echo Python was not found. Install Python 3.12 from python.org and tick "Add python.exe to PATH". & %PAUSE% & exit /b 1)
if not exist .venv\Scripts\python.exe (
  echo Creating the build environment...
  python -m venv .venv || (%PAUSE% & exit /b 1)
)
.venv\Scripts\python -c "import psutil, cryptography, PyInstaller, webview" 2>nul
if errorlevel 1 (
  echo Installing what the build needs...
  .venv\Scripts\python -m pip install --no-cache-dir --upgrade pip >nul
  .venv\Scripts\python -m pip install --no-cache-dir -r requirements.txt -r requirements-desktop.txt || (%PAUSE% & exit /b 1)
)
for /f "delims=" %%V in ('.venv\Scripts\python -c "import json; print(json.load(open('ple.json'))['version'])"') do set "APPVER=%%V"
echo Predatuh Leoniduh Edituh %APPVER%

rem Anaconda/conda Python keeps sqlite3.dll, OpenSSL and a few other DLLs in <env>\Library\bin, which PyInstaller
rem doesn't look in from a venv. Put that folder on PATH and add the DLLs by hand so the .exe gets them.
for /f "delims=" %%B in ('.venv\Scripts\python -c "import sys; print(sys.base_prefix)"') do set "PYBASE=%%B"
set "EXTRA="
for %%L in ("%PYBASE%\Library\bin" "%PYBASE%\DLLs") do (
  if exist "%%~L" (
    set "PATH=%%~L;!PATH!"
    for %%D in (sqlite3.dll libcrypto-3-x64.dll libssl-3-x64.dll ffi.dll ffi-8.dll liblzma.dll LIBBZ2.dll libexpat.dll) do (
      if exist "%%~L\%%D" set EXTRA=!EXTRA! --add-binary "%%~L\%%D;."
    )
  )
)

rem Live code: the app remembers this project folder and runs its engine and page from here, so later changes need
rem no rebuild (see engine\desktop.py). Not for GitHub builds: that folder is gone once the build ends.
if exist build_out\ple-build.json del build_out\ple-build.json
if not exist build_out mkdir build_out
set "BUILDINFO="
if /i not "%CI%"=="true" (
  .venv\Scripts\python -c "import json, os; json.dump({'devFolder': os.getcwd()}, open(os.path.join('build_out', 'ple-build.json'), 'w'))" && set BUILDINFO=--add-data "%ROOT%\build_out\ple-build.json;."
)
rem Data files the engine reads next to its own modules (engine\bodysliders.json, ...): a packed app has no engine
rem folder, so each goes beside the modules ("."), or the downloaded copy quietly loses what it's for (Dec 13).
for %%F in ("%ROOT%\engine\*.json") do set EXTRA=!EXTRA! --add-data "%%~F;."
echo Building the app...
.venv\Scripts\python -m PyInstaller "%ROOT%\engine\desktop.py" --name GarageStudio --noconsole --onedir --noconfirm --clean ^
  --icon "%ROOT%\assets\icon.ico" ^
  --distpath "%ROOT%\build_out\dist" --workpath "%ROOT%\build_out\work" --specpath "%ROOT%\build_out" ^
  --paths "%ROOT%\engine" ^
  --add-data "%ROOT%\vendor;vendor" --add-data "%ROOT%\ui;ui" --add-data "%ROOT%\engine\workers;engine\workers" ^
  --add-data "%ROOT%\engine\xbox_cloud\windows;xbox_cloud/windows" --add-data "%ROOT%\ple.json;." !BUILDINFO! ^
  --add-data "%ROOT%\NOTICE;." --add-data "%ROOT%\LICENSE;." --add-data "%ROOT%\CREDITS.md;." --add-data "%ROOT%\README.md;." ^
  --hidden-import main --hidden-import app --hidden-import pleshell --hidden-import pleupdate --hidden-import money --hidden-import garlic --hidden-import selftest ^
  --hidden-import savedit --hidden-import statnames --hidden-import community --hidden-import mybuilds --hidden-import premades --hidden-import difflib --hidden-import vehicleshare ^
  --hidden-import sqlite3 --hidden-import ipaddress --hidden-import select --hidden-import uuid --hidden-import hashlib ^
  --hidden-import tempfile --hidden-import argparse --hidden-import contextlib --hidden-import stat --hidden-import zipfile ^
  --hidden-import runpy --hidden-import urllib.parse ^
  --hidden-import xbox_cloud.controller --hidden-import xbox_cloud.native_bridge --hidden-import xbox_cloud.storage --hidden-import xbox_cloud.transport ^
  --collect-all cryptography --collect-all psutil --collect-all webview --collect-all clr_loader --collect-all pythonnet --hidden-import clr !EXTRA!
if errorlevel 1 (echo. & echo The build failed. Scroll up for the first error. & %PAUSE% & exit /b 1)
set "APPDIR=%ROOT%\build_out\dist\GarageStudio"
if exist "%APPDIR%\_internal\_sqlite3.pyd" if not exist "%APPDIR%\_internal\sqlite3.dll" (
  echo WARNING: sqlite3.dll is not in the build, so the app will fail to start.
)

echo Building the installer...
set "ISCC="
for %%I in ("%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" "%ProgramFiles%\Inno Setup 6\ISCC.exe" "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe") do if exist %%I set "ISCC=%%~I"
if not defined ISCC if /i not "%CI%"=="true" (
  echo Inno Setup 6 isn't installed. Installing it with winget...
  winget install -e --id JRSoftware.InnoSetup --scope user --silent --accept-package-agreements --accept-source-agreements >nul 2>nul
  for %%I in ("%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" "%ProgramFiles%\Inno Setup 6\ISCC.exe" "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe") do if exist %%I set "ISCC=%%~I"
)
if not defined ISCC (
  echo Inno Setup 6 wasn't found, so only the app folder was built. Get it from jrsoftware.org/isdl.php and run this again.
  if /i "%CI%"=="true" exit /b 1
  explorer "%APPDIR%"
  %PAUSE%
  exit /b 0
)
"%ISCC%" /Q /DAppVersion=%APPVER% "/DSourceDir=%APPDIR%" "/DOutDir=%ROOT%\build_out\installer" "%ROOT%\installer\ple.iss"
if errorlevel 1 (echo The installer build failed. & %PAUSE% & exit /b 1)

echo.
echo Done:
echo   Installer: %ROOT%\build_out\installer\GarageStudio-%APPVER%-Setup.exe
echo   App folder (runs without installing): %APPDIR%
if /i not "%CI%"=="true" explorer "%ROOT%\build_out\installer"
%PAUSE%
