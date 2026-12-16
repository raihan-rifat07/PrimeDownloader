# PrimeDownloader Browser Extension

Send any video page to PrimeDownloader in one click. Chromium (Chrome, Edge, Brave, Opera) and Firefox.

## Install

1. Download the extension: the server generates it at **GET /api/extension.zip** (or copy the `extension/` folder from the repo).
2. **Chromium:** open `chrome://extensions` → enable Developer mode → Load unpacked → pick the unzipped folder. The folder must contain `manifest.chromium.json` — rename it to `manifest.json` first.
3. **Firefox:** open `about:debugging` → This Firefox → Load Temporary Add-on → pick `manifest.firefox.json` (rename it to `manifest.json` first).

## Use

- Click the extension icon → set your server URL (default is the live demo) and, if the server needs one, the access token.
- **Download this page** opens PrimeDownloader with the tab's URL prefilled and starts the fetch.
- **Add to queue** sends the URL straight to `POST /api/prepare`.
- Right-click any page, video or link → **Download with PrimeDownloader** / **Add to PrimeDownloader queue**.
- Pages with a `<video>` element get a floating "PrimeDownloader" button at the bottom right.

## Files

- `manifest.chromium.json` — Manifest V3 (Chromium)
- `manifest.firefox.json` — Manifest V2 (Firefox)
- `src/background.js` — context menus + server calls
- `src/popup.html` / `src/popup.js` — popup UI
- `src/content.js` — floating button on video pages
