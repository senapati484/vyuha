# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Vyuha (Firebase Realtime Database rules, OAuth callback handling, Tauri capabilities/CSP, or engine input parsing), **please do not open a public issue**.

Report it privately via:
- GitHub **Security → Advisories → Report a vulnerability** on `senapati484/vyuha`.

Include:
1. Affected component (`engine/`, `src-tauri/`, `web/`, or `database.rules.json`).
2. Steps to reproduce or minimal proof-of-concept.
3. Potential impact and suggested fix (if known).

## Security Architecture Highlights

- **Firebase RTDB Rules (`database.rules.json`):** Finished/aborted games lock down writes to rematch fields only; non-creator invite claims keep metadata immutable; DM threads and inbox nodes enforce exact `_`-delimited UID boundaries (preventing substring collisions).
- **Desktop OAuth Loopback (`src-tauri/src/auth.rs`):** Binds strictly to `127.0.0.1:0` (ephemeral loopback port, never `0.0.0.0`), validates a single-use random 128-bit CSRF `state`, ignores unrelated paths, shuts down immediately after handling `/callback`, and enforces a 180-second timeout.
- **Auth Bridge Allowlist (`web/public/auth-bridge.html`):** Strictly allows redirects only to `^http://127\.0\.0\.1:\d{1,5}/callback$` (desktop) or `vyuha://auth` (Android) to prevent open redirects.
- **Tauri Capabilities & CSP:** Minimal scoped permissions (`core:default`, `opener:default`, `deep-link:default`) and an explicit CSP restricting connections to Firebase services, jsDelivr/HuggingFace (optional neural TTS), and local IPC.
- **Secrets:** Never commit `web/.env.local`, `.firebase/`, Android keystores (`*.jks`), or service account JSON files. All CI builds inject `NEXT_PUBLIC_FIREBASE_*` and optional signing keys from GitHub Actions secrets.

## Supported Versions

| Version | Supported |
|---|---|
| `main` / `0.1.x` | Yes |
