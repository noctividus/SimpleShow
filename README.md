# SimpleShow

SimpleShow is presentation software for output, media, slides and stage displays, maintained by Rich Mayfield.

Based on [FreeShow](https://github.com/ChurchApps/FreeShow) by ChurchApps, licensed under GPL-3.0. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) for attribution and modifications.

Source is at https://github.com/noctividus/SimpleShow. When distributing binaries, provide recipients the corresponding source for that build under GPL-3.0, including modifications and build instructions. Ensure recipients can access the source even if the repository is private.

Update checks, analytics and automatic crash reporting are disabled. SimpleShow keeps using the existing FreeShow application-data folder and Documents/FreeShow content so settings and shows remain available. Back up those shared folders before switching versions; avoid running both applications against the same data at once.

## Development and building

1. Clone this repository and install Node.js 22.12 or newer.
2. Install Python 3.12 and setuptools for native dependencies.
3. On Windows, install Visual Studio with Desktop development with C++ and the Windows 10 SDK. On Debian/Ubuntu, install the native prerequisites: `sudo apt-get install build-essential pkg-config libfontconfig1-dev libudev-dev libusb-1.0-0-dev`.
4. Run `npm ci` to install dependencies and build native modules. Installing with `--ignore-scripts` supports static checks but does not prepare native modules for running or packaging the application.
5. Run `npm start` for development.
6. Run `npm run build` for a production build, or `npm run release:local` to build and package locally without publishing. Signing must be configured separately for distribution.

Static checks: `npm exec --offline -- tsc --noEmit --p config/typescript/tsconfig.electron.json` and `npm run test:svelte`.

The existing FreeShow icons are temporary and must be replaced before public distribution. Functional integrations remain available; disabling telemetry does not disable their network access.
