<p align="center">
  <img src=".github/banner.png" alt="DropCut" width="100%" />
</p>

# DropCut

DropCut is a local Windows video compressor and trimmer built with Tauri, React, and FFmpeg.

## Download

Download the latest Windows build from GitHub Releases:

https://github.com/LucasHenriqueDiniz/dropcut/releases/latest/download/DropCut-setup.exe

The installer is not signed, so Windows shows a warning: click **More info**, then **Run anyway**. Every version is on the [releases page](https://github.com/LucasHenriqueDiniz/dropcut/releases).

## Features

- Compress videos locally with built-in FFmpeg.
- Trim clips before exporting.
- Use Discord-ready presets.
- Everything happens on your PC: no account, no telemetry, and the video never leaves the computer.
- Tells you when there is a new version. Once a day it asks GitHub which one is the latest, sends nothing about you, and can be turned off in the settings.
- Add Windows Explorer context menu shortcuts.

## Development

```bash
npm install
npm run tauri dev
```

## Release

Pushing a `v*` tag runs the GitHub Actions release workflow, which builds the Windows installer and attaches it to a **draft** release, as `DropCut_<version>_x64-setup.exe` and as `DropCut-setup.exe`. The second name never changes, so download links keep working. Nobody is offered the new version until the draft is published by hand.

```bash
git tag v0.3.0
git push origin v0.3.0
```

1. Download the installer from the draft and try it on a real Windows PC.
2. Publish the draft from the GitHub Releases page. From then on the app tells people with an older version about it.

The text of the release comes from `docs/releases/<version>.md`. The app shows the first three items of the list in its language.

## License

DropCut is under the [MIT license](LICENSE).

The installer also carries FFmpeg, a separate program under the GNU GPL version 3. Its license, the exact build and where to get its source code are in [src-tauri/licenses](src-tauri/licenses) and in the `licenses` folder of the installed app.
