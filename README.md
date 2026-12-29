# PageLock

A lightweight single-page and single-YouTube-video PIN lock extension for **Zen Browser** and **Firefox**. Once locked, users cannot switch tabs, open new tabs or windows, close the locked tab, or navigate to another page or video until the PIN is entered.

![PageLock preview](assets/preview.png)

## Features

- **Single-Page Lock:** Locks the active tab to a specific `origin + path`.
- **Single-YouTube-Video Lock:** Locks `youtube.com/watch`, `youtu.be`, `shorts`, `embed`, and `live` URLs by video ID, with an optional toggle to hide recommendations, comments, top bar, and autoplay.
- **PIN Protection:** 4–8 digit numeric PIN stored locally as a SHA-256 hash (`storage.local`).
- **Full Tab & Window Guard:**
  - Switches focus back whenever another tab is activated.
  - Immediately closes newly opened tabs (`Ctrl+T`) and windows (`Ctrl+N`).
  - Automatically reopens the locked page if the tab is closed or the browser restarts.
- **On-Page Unlock Overlay:** Unlock from either the toolbar popup or the top-right lock button (includes a touch/mouse-friendly numpad).
- **Zero Telemetry:** Completely offline with no external network requests.

## Project Structure

```text
pagelock/
├── src/            # Extension source files (manifest.json, JS, CSS, HTML, icons)
├── tests/          # Unit tests (policy.test.js)
├── assets/         # README preview images
└── pack.ps1        # Syntax check, unit test, and .xpi packaging script
```

## Installation

### Load Temporarily (Development / Testing)
1. Open `about:debugging#/runtime/this-firefox` in Zen Browser or Firefox.
2. Click **Load Temporary Add-on...**.
3. Select `src/manifest.json` from this repository.

### Package as `.xpi`
Run the PowerShell packaging script to run syntax checks, unit tests, and build `dist/pagelock.xpi`:

```powershell
.\pack.ps1
```

*(Permanent installation in release Firefox requires a signed `.xpi`; unsigned `.xpi` builds can be installed in Firefox Developer Edition / Nightly or builds with `xpinstall.signatures.required = false`.)*

## Tests

```bash
node --test tests/policy.test.js
```

## Requirements

- Zen Browser / Firefox 140.0+ (Manifest V3)
- Node.js 18+ and Python 3 (for tests and packaging)

## License

[MIT](LICENSE)
