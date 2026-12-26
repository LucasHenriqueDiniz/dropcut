# winget

The files that describe DropCut to `winget`, one folder per version. They are ready to send, and **nothing was sent yet**: that is a pull request to [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs), under `manifests/l/LucasHenriqueDiniz/DropCut/<version>/`, and the first one asks the author to sign Microsoft's contributor agreement.

To try them on a Windows PC:

```powershell
winget validate --manifest winget\0.3.0
winget settings --enable LocalManifestFiles   # as administrator, once
winget install --manifest winget\0.3.0
```

For a new version, copy the folder and change `PackageVersion`, `ReleaseDate`, `InstallerUrl`, `InstallerSha256` and `ReleaseNotesUrl`. The link has to be the file with the version in its name, because `DropCut-setup.exe` is another file in each release. The SHA-256 is the one GitHub shows beside it.
