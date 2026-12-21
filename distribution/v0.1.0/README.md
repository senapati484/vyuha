# Vyuha v0.1.0 — Distribution Manifest

All release installers and standalone engine binaries for **Vyuha `0.1.0`**. Because this folder already carries the version (`v0.1.0`), installer filenames omit the version number.

> **Binary storage note:** Large installer binaries inside `distribution/v0.1.0/` are gitignored to keep repository clones fast and lightweight. Fetch them locally anytime from a GitHub Actions run with:
> ```bash
> make dist-fetch RUN_ID=<run-id>
> ```
> Or download them directly from [GitHub Releases](https://github.com/senapati484/vyuha/releases) once tag `v0.1.0` is published.

## Platform Installers

| Platform | Architecture | Files | Install Notes |
| --- | --- | --- | --- |
| **macOS** | Apple Silicon (`arm64`) | `vyuha-mac-arm64.dmg`, `vyuha-mac-arm64.app.tar.gz` | Open `.dmg` and drag **Vyuha** to **Applications**. Ad-hoc sealed (`codesign --verify --deep --strict` clean); first launch: right-click → **Open**, or run `xattr -cr /Applications/Vyuha.app`. |
| **macOS** | Intel (`x64`) | `vyuha-mac-x64.dmg`, `vyuha-mac-x64.app.tar.gz` | Same as above. |
| **Windows** | `x64` | `vyuha-win-x64.exe`, `vyuha-win-x64.msi` | Run `.exe` (NSIS, current-user) or `.msi` (WiX). SmartScreen: **More info → Run anyway** until Authenticode-signed. |
| **Windows** | `ARM64` | `vyuha-win-arm64.exe`, `vyuha-win-arm64.msi` | Native ARM64 build for Windows on ARM devices. |
| **Linux** | `x64` | `vyuha-linux-x64.AppImage`, `vyuha-linux-x64.deb`, `vyuha-linux-x64.rpm` | `chmod +x vyuha-linux-x64.AppImage && ./vyuha-linux-x64.AppImage`, or `sudo apt install ./vyuha-linux-x64.deb`, or `sudo dnf install ./vyuha-linux-x64.rpm`. |
| **Linux** | `ARM64` | `vyuha-linux-arm64.deb`, `vyuha-linux-arm64.rpm` | Native `aarch64` Linux packages. |
| **Android** | Universal (4 ABIs) | `vyuha.apk`, `vyuha.aab` | `zipalign`'d + `v1/v2/v3` signed with Vyuha adaptive + monochrome launcher icons. Enable **Install unknown apps** to sideload `vyuha.apk`. Set `ANDROID_KEYSTORE_*` GitHub Secrets for persistent upgrade keys. |
| **iOS** | `arm64` | `vyuha.ipa` | Unsigned device bundle with RGB Vyuha icons; sideload via **AltStore** / **Sideloadly**. |
| **UCI Engine** | All 6 desktop targets | `vyuha-engine-{mac,win,linux}-{arm64,x64}.{tar.gz,zip}` | Standalone CLI UCI engine (Gen-2 NNUE + Lazy SMP). Add to CuteChess, En Croissant, Nibbler, or Arena. |
| **Web (Static)** | Any browser | `vyuha-web.zip` | Serve statically (e.g., `npx serve .` or Firebase Hosting). |

> **Online multiplayer in CI builds:** Add the 8 `NEXT_PUBLIC_FIREBASE_*` keys as GitHub Repository Secrets so CI-built installers include Firebase Auth & Realtime Database credentials.

## Verify Checksums

```bash
cd distribution/v0.1.0
shasum -a 256 -c SHA256SUMS.txt
```
