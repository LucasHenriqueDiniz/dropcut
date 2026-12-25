<p align="center">
  <img src=".github/banner.png" alt="DropCut" width="100%" />
</p>

# DropCut

DropCut is a local Windows video compressor and trimmer built with Tauri, React, and FFmpeg.

## Download

Download the latest Windows build from GitHub Releases:

https://github.com/LucasHenriqueDiniz/dropcut/releases/latest

## Features

- Compress videos locally with built-in FFmpeg.
- Trim clips before exporting.
- Use Discord-ready presets.
- Process files offline with no account or telemetry.
- Add Windows Explorer context menu shortcuts.

## Development

```bash
npm install
npm run tauri dev
```

## Release

Pushing a `v*` tag runs the GitHub Actions release workflow, which builds the Windows installers and attaches them to a **draft** release. Nobody is offered the new version until the draft is published by hand.

```bash
git tag v0.1.4
git push origin v0.1.4
```

1. Download the installer from the draft and try it on a real Windows PC.
2. Publish the draft from the GitHub Releases page.
