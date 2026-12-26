# winget

The files that describe DropCut to `winget`, one folder per version. Sending them is a pull request to [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs), under `manifests/l/LucasHenriqueDiniz/DropCut/<version>/`, one version at a time. The first one asks the author to sign Microsoft's contributor agreement. Only the author can do that.

To try them on a Windows PC:

```powershell
winget validate --manifest winget\0.3.0
winget settings --enable LocalManifestFiles   # as administrator, once
winget install --manifest winget\0.3.0
```

Tried on Windows Server 2025 with winget 1.11.510: `validate` passes, it installs without opening the app, and it updates a 0.2.3. Two things to know:

- A file tried from this folder shows the blue SmartScreen warning, because the installer is not signed. winget marks a file as trusted when it comes from its own list, [after the checks there](https://github.com/microsoft/winget-cli/blob/v1.11.510/src/AppInstallerCLICore/Workflows/DownloadFlow.cpp#L585-L595), so the warning should not show up then. Nobody has seen that yet.
- `winget uninstall --silent` opens the uninstall window instead of removing the app: [#37](https://github.com/LucasHenriqueDiniz/dropcut/issues/37).

For a new version, copy the folder and change `PackageVersion`, `ReleaseDate`, `InstallerUrl`, `InstallerSha256` and `ReleaseNotesUrl`. The link has to be the file with the version in its name, because `DropCut-setup.exe` is another file in each release. The SHA-256 is the one GitHub shows beside it.
