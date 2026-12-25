# Building and updates

## Requirements

- Node.js 22.12 or newer
- Python 3.12 and setuptools, for native dependencies
- **Windows:** Visual Studio with "Desktop development with C++" and the Windows 10 SDK
- **Debian/Ubuntu:** `sudo apt-get install build-essential pkg-config libfontconfig1-dev libudev-dev libusb-1.0-0-dev`
- Git

## Get the source

```bash
git clone https://github.com/noctividus/SimpleShow.git
cd SimpleShow
npm ci
```

`npm ci` installs dependencies and builds native modules. Installing with `--ignore-scripts` is enough for static checks but does not prepare native modules for running or packaging.

## Run in development

```bash
npm start
```

## Production build

```bash
npm run build
```

## Package locally

```bash
npm run release:local
```

This builds and packages the app without publishing. On Windows the results go to `dist\`:

- Installer: `dist\SimpleShow-<version>-x64.exe`
- Unpacked app: `dist\win-unpacked\SimpleShow.exe`

If packaging fails while rebuilding the optional `@discordjs/opus` native module because Visual Studio is not installed, package without rebuilding native modules:

```bash
npx electron-builder --config config/building/electron-builder.local.yaml --publish never -c.npmRebuild=false
```

Code signing must be set up separately for distribution.

## Checks

```bash
npm exec --offline -- tsc --noEmit --p config/typescript/tsconfig.electron.json
npm run test:unit
npm run test:svelte
```

## Updates from GitHub Releases

SimpleShow is set up to publish releases on GitHub at [noctividus/SimpleShow releases](https://github.com/noctividus/SimpleShow/releases).

How updates work:

1. On startup (unless disabled in Settings) or via **About → Look for updates**, SimpleShow checks GitHub Releases for a newer semver release.
2. If a newer version is available, a popup shows the version and release notes with **Update now** and **Later**.
3. Only after you click **Update now** does it download the installer, show progress, and silently install and relaunch. Nothing is downloaded or installed without your confirmation.

For self-updates to work on installed copies, the repository (or release host) must be public, and each release should use a semver tag (for example 1.6.9 or 1.6.9-beta.1) with SimpleShow-<version>-x64.exe, its .blockmap file, and latest.yml attached.

Your shows and settings live in the shared FreeShow data folders (`Documents\FreeShow` and the FreeShow application-data folder), so updating the app does not remove them. Back them up before updating anyway.

## License

SimpleShow is based on [FreeShow](https://github.com/ChurchApps/FreeShow) by ChurchApps and is licensed under GPL-3.0. When distributing builds, provide the corresponding source under GPL-3.0. See [LICENSE](../LICENSE) and [NOTICE.md](../NOTICE.md).
