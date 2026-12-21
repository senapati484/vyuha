# Vyuha v0.1.0 — Distribution Manifest

All release installers and standalone engine binaries for **Vyuha `0.1.0`**, built from commit `3394c92` via GitHub Actions run [`50738423306`](https://github.com/senapati484/vyuha/actions/runs/50738423306) (`15 / 15` passing).

> **Binary storage note:** Large installer binaries inside `distribution/v0.1.0/` are gitignored to keep repository clones fast and lightweight. Fetch them locally anytime with:
> ```bash
> make dist-fetch RUN_ID=50738423306
> ```
> Or download them directly from [GitHub Releases](https://github.com/senapati484/vyuha/releases) once tag `v0.1.0` is published.

## Platform Installers

| Platform | Architecture | Files | Install Notes |
| --- | --- | --- | --- |
| **macOS** | Apple Silicon (`arm64`) | `Vyuha_0.1.0_aarch64.dmg`, `Vyuha_0.1.0_macOS-arm64.app.tar.gz` | Open `.dmg` and drag **Vyuha** to **Applications**. First launch (unsigned): right-click → **Open**, or run `xattr -cr /Applications/Vyuha.app`. |
| **macOS** | Intel (`x64`) | `Vyuha_0.1.0_x64.dmg`, `Vyuha_0.1.0_macOS-x64.app.tar.gz` | Same as above. |
| **Windows** | `x64` | `Vyuha_0.1.0_x64-setup.exe`, `Vyuha_0.1.0_x64_en-US.msi` | Run `.exe` (NSIS, current-user) or `.msi` (WiX). SmartScreen: **More info → Run anyway** until signed. |
| **Windows** | `ARM64` | `Vyuha_0.1.0_arm64-setup.exe`, `Vyuha_0.1.0_arm64_en-US.msi` | Native ARM64 build for Windows on ARM devices. |
| **Linux** | `x64` | `Vyuha_0.1.0_amd64.AppImage`, `Vyuha_0.1.0_amd64.deb`, `Vyuha-0.1.0-1.x86_64.rpm` | `chmod +x *.AppImage && ./Vyuha_*.AppImage`, or `sudo apt install ./*.deb`, or `sudo dnf install ./*.rpm`. |
| **Linux** | `ARM64` | `Vyuha_0.1.0_arm64.deb`, `Vyuha-0.1.0-1.aarch64.rpm` | Native `aarch64` Linux packages. |
| **Android** | Universal (4 ABIs) | `Vyuha_0.1.0_android-unsigned.apk` | Unsigned until keystore secrets are configured; re-sign for device install. *(AAB build step runs on `build-android.yml` / `v*` tag releases.)* |
| **iOS** | `arm64` | `Vyuha_0.1.0_iOS-unsigned.ipa` | Unsigned device bundle; sideload via **AltStore** / **Sideloadly**. |
| **UCI Engine** | All 6 desktop targets | `vyuha-engine_0.1.0_{macOS,Windows,Linux}-{arm64,x64}.{tar.gz,zip}` | Standalone CLI UCI engine (Gen-2 NNUE + Lazy SMP). Add to CuteChess, En Croissant, Nibbler, or Arena. |
| **Web (Static)** | Any browser | `Vyuha_0.1.0_web-static.zip` | Serve statically (e.g., `npx serve .` or Firebase Hosting). |

## Verify Checksums

```bash
cd distribution/v0.1.0
shasum -a 256 -c SHA256SUMS.txt
```
