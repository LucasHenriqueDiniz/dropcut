<p align="center">
  <img src=".github/banner.png" alt="DropCut: any video in the Discord limit. Right-click, 20 MB, done." width="100%" />
</p>

# DropCut

**[Download for Windows](https://github.com/LucasHenriqueDiniz/dropcut/releases/latest/download/DropCut-setup.exe)** · [dropcut.lucashdo.com](https://dropcut.lucashdo.com)

Discord refused your video? Right-click the file, pick 20 MB, done. DropCut is a free app that cuts and compresses videos on your own PC.

The installer is not signed, so Windows shows a warning: click **More info**, then **Run anyway**. Every version is on the [releases page](https://github.com/LucasHenriqueDiniz/dropcut/releases).

## What it does

- **Right-click a video**, or many at once, and pick “Compress for Discord (20 MB)”. A small window in the corner shows how much is left. In Windows 11 the entry is inside “Show more options”.
- **Paste it.** The finished video is already copied: press Ctrl+V in the chat, or drag it from the small window.
- **Cut it first**, if you want: open the video in the app, pull the ends of the timeline and pick a size. The app says how the quality will come out before you compress.
- 10, 20, 50 and 500 MB, or any other number.
- **Works without a mouse**, and with a screen reader. In the timeline, the arrow keys move one frame, or one second with Shift, Space plays, and I and O start and end the clip at the white line.
- Everything happens on your PC: no account, no telemetry, and the video never leaves the computer.
- Tells you when there is a new version. Once a day it asks GitHub which one is the latest, sends nothing about you, and can be turned off in the settings.
- In English, Portuguese and Spanish.

## How it was made

The window is React in [Tauri](https://tauri.app), the part that talks to Windows is Rust, and FFmpeg does the compression.

To run it, on Windows with Node and Rust:

```bash
npm install
npm run tauri dev
npm test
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
