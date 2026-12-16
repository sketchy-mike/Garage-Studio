# Garage Studio

A vehicle-focused GTA VI story-mode save editor for PS5 and decrypted save files, designed for desktop and mobile browsers.

**Development preview. Always keep an untouched backup of your saves.**

## Features

- Garage management and vehicle catalog
- Interactive 3D vehicle customization and part previews
- Wheel swaps, staggered wheels, fitment and suspension tuning
- Paint, body modifications and part copying
- GarlicSaves integration
- Responsive browser interface and Windows desktop builds

## Roadmap

- GTA-style camera presets and improved 3D presentation
- Advanced independent front and rear wheel fitment
- Air suspension customization and visualization
- Garage unlocking
- Private HTTPS hosting for Android and desktop Chrome

Roadmap features are not yet confirmed working.

## Development builds

Garage Studio development takes place on the [development branch](https://github.com/sketchy-mike/Garage-Studio/tree/development).

Successful [Windows baseline builds](https://github.com/sketchy-mike/Garage-Studio/actions/workflows/windows-baseline.yml) provide installer artifacts. Automatic updates are disabled in development builds.

See the [private browser preview instructions](https://github.com/sketchy-mike/Garage-Studio/blob/development/docs/web-preview.md). The preview requires a host computer on a trusted private network. Online hosting and Android compatibility have not yet been validated.

## Build from source

On the development branch, run `scripts\build_windows.bat` with Python and Inno Setup 6 available. Output: `build_out\installer\GarageStudio-<version>-Setup.exe`.

## Credits and license

**Based on Save Garage by NotHGM (https://github.com/NotHGM/save-garage)**

Garage Studio is a modified version of Save Garage, not the official one. NotHGM does not make, check or support it.

This project also builds on the work of [Predatuh and contributors](https://github.com/Predatuh/Predatuh-Leoniduh-Edituh). Existing copyright and third-party notices are retained.

GNU GPL v3 with the additional terms in [NOTICE](NOTICE). See [LICENSE](LICENSE) and [CREDITS.md](CREDITS.md). Support the original Save Garage project at https://savegarage.dev/support.

Garage Studio is a fan-made tool, not affiliated with or endorsed by Rockstar Games or Take-Two Interactive.
