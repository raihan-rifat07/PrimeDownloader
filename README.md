<!-- ==================== HEADER ==================== -->

<p align="center">
  <img src="src/public/prime.png" alt="PrimeDownloader Logo" width="110">
</p>

<h1 align="center">PrimeDownloader</h1>

<p align="center">
  <strong>Download Any Video — Ads Free</strong>
</p>

<p align="center">
  Built with Node.js, Express, yt-dlp, and Vanilla JavaScript.
  <br>
  Paste a link (or several), pick a quality, download. MP4, MP3, M4A, subtitles, playlists, and transcripts — with live progress, ZIP bundles, and a CLI.
</p>

<p align="center">
  <a href="https://github.com/raihan-rifat07/PrimeDownloader">
    <img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub">
  </a>
  <a href="https://primedownloaderx.onrender.com/">
    <img src="https://img.shields.io/badge/Live-Demo-46A758?style=for-the-badge&logo=render&logoColor=white" alt="Live Demo">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/stars/raihan-rifat07/PrimeDownloader?style=for-the-badge&logo=github&label=Stars" alt="Stars">
  <img src="https://img.shields.io/github/forks/raihan-rifat07/PrimeDownloader?style=for-the-badge&logo=github&label=Forks" alt="Forks">
  <img src="https://img.shields.io/github/issues/raihan-rifat07/PrimeDownloader?style=for-the-badge&label=Issues" alt="Issues">
  <img src="https://img.shields.io/github/last-commit/raihan-rifat07/PrimeDownloader?style=for-the-badge&label=Last Commit" alt="Last Commit">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/yt--dlp-Engine-FF0000?style=flat-square&logo=youtube&logoColor=white" alt="yt-dlp">
  <img src="https://img.shields.io/badge/Docker-Deploy-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript">
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#api-reference">API Reference</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#troubleshooting">Troubleshooting</a> ·
  <a href="#faq">FAQ</a>
</p>

> [!TIP]
> **What's new:** page-wise UI (Downloader, Library, Channels, AI Summary, Processing, Subtitles, Metadata, Settings), 7 themes, download library, channel follow with auto-download, metadata fetcher, AI summary + AI processing + subtitle workshop, Opus audio, time-range cut, live-stream recording, SponsorBlock, speed limit, plugins, Telegram remote, and a browser extension. See [Features](#features) and the [Changelog](#changelog).

---

## Quick Start

```bash
git clone https://github.com/raihan-rifat07/PrimeDownloader.git
cd PrimeDownloader
npm install
npm start          # http://localhost:3000
```

No database, no account, no key needed. Paste a link, pick a quality, download.

```bash
# Or from the terminal — no browser at all:
node cli.js "https://www.youtube.com/watch?v=jNQXAC9IVRw" -q 720
node cli.js doctor   # check node, ffmpeg, yt-dlp, gallery-dl
# npm link once, then the `primedownloader` command works anywhere.
```

> [!NOTE]
> The Docker image ships with everything (ffmpeg, yt-dlp, gallery-dl, Deno). Local runs need only Node.js 20+ — without a `yt-dlp` binary the server still works in proxy-only mode.

## Screenshots

Live site: **https://primedownloaderx.onrender.com**

![PrimeDownloader — Open Graph image](src/public/og-image.png)

The preview above is the site's Open Graph image (`src/public/og-image.png`, 1200×630) — brand, logo, and tagline, generated locally with Pillow. The logo (`src/public/prime.png`) and the OG image are binary files in the repo.

## Overview

**PrimeDownloader** is a clean, ad-free media downloader web app. Paste a video link from YouTube, TikTok, Instagram, Facebook, X, Pinterest, Dailymotion, MediaFire, Videy, Reddit, RedNote, Likee, or DramaBox — or several at once — pick a quality, and download. No accounts, no ads, no tracking.

> [!NOTE]
> **Privacy first:** the browser only ever talks to this backend. Upstream URLs, signed tokens, and cookies never leave the server — clients only see `/api/download?job=<random-uuid>`. Nothing is logged to a third party, and there is no database.

> [!IMPORTANT]
> **Cookies are secrets.** A `cookies.txt` unlocks login-only content, but it is a live session for that account. Never commit it, never paste it into a public issue, and clear it with `DELETE /api/cookies` when you are done.

> [!WARNING]
> **Live demo status:** the Render demo at https://primedownloaderx.onrender.com currently returns `Not Found` — the service needs a redeploy after the latest push. Run it locally or redeploy on Render to use the newest build.

> [!CAUTION]
> Download only content you have the right to download, and respect each platform's terms of service and applicable law. This tool does not bypass paywalls, DRM, or login walls — it downloads what the platform already serves publicly (or to your own logged-in session via your cookies).

It runs on Node.js + Express. Non-YouTube links resolve through a
**parallel race (first success wins)** — the main upstreams start at the
same time as yt-dlp and the proxy resolvers, each with a short timeout, so
one slow upstream can never drag a resolve to 30–60s:

1. **MEDIA_DL_API (first choice)** — a thin Express wrapper around the public `btch-downloader` SDK. The SDK does no scraping itself — it GETs the public btch backend (`backend1.tioo.eu.org/<endpoint>?url=`), so PrimeDownloader calls that backend directly (no new dependency, no vendored code). Endpoints: `igdl` (IG), `ttdl` (TikTok), `youtube` (480p MP4 + MP3), `fbdown` (FB), `twitter` (X), `pinterest`. Known limit: the backend is flaky — igdl succeeded 2/6 live tries from the VM (rest HTTP 200 with `"Request Failed With Code 401"`, Soniya 503 twice), youtube 2/3 — so it is a race contender with a 20s timeout, never a gate. Re-checked 2026-12-08 19:56: youtube answered in 12.4s (over the old 10s budget), igdl answered nothing in 30s for either test reel — the backend is slow as well as flaky. Its IG answer carries no author/title metadata (thumbnail + media URL only), but the file HAS sound (rapidcdn h264+aac, ffprobe-verified), which is what the live IG previews were missing. Set `MEDIA_DL_API_URL` to call a deployed MEDIA_DL_API server (`/api/alldownloader?q=`) instead of the backend directly.
2. **VideoDropper (main)** — `api.getrequest.dev` (IG/FB) + `x.getrequest.dev` (X), reverse-engineered from videodropper.app. Known limit: Cloudflare blocks datacenter IPs (403), so on Render it usually fails fast (~2s) and the race falls through — it never breaks the chain. Its turbosave.app media proxy + MP3 extractor work without auth.
3. **Snapgram (second)** — `api.sssgram.com` (IG only), reverse-engineered from snapgram.io. Known limit: it needs a Cloudflare Turnstile token, which only a real browser can solve — the server runs this upstream only when `SNAPGRAM_TURNSTILE_TOKEN` is set, otherwise it skips silently.
4. **yt-dlp** — direct extraction on this server, no third-party API. YouTube + 1000+ platforms. Needs the `yt-dlp` binary + ffmpeg (the Dockerfile installs both). If the binary is missing, the server still runs — everything falls back to the proxies.
5. **Proxy upstreams (fallback)** — per-platform public APIs, no key needed. The browser only ever talks to this backend; upstream URLs and tokens never leave the server.
6. **freeapi.pro (last resort)** — universal fallback, only when the whole race fails.

One deliberate exception to first-success-wins: a thin proxy win (e.g. instapdown's direct MP4, which is video-only — no audio track) waits up to `RACE_YTDLP_GRACE_MS` (20s from race start) for yt-dlp, whose merged file has sound + full metadata. Main upstreams win outright. So the race stays fast (worst case = grace) and never serves a silent file when the sounding one was seconds away.

YouTube: mattw.io info (YT_VDOINFO engine) + MEDIA_DL_API (480p MP4 + MP3) + yt-dlp race in parallel — priority yt-dlp > MEDIA_DL_API > ytsdownloader.com. mattw enriches whichever wins with real views/likes/comments/published date. The first winner is served only after yt-dlp's full format list is merged in (up to a 30s cap), so the card shows all qualities at once instead of a thin 360p-only win. A yt-dlp 400 (e.g. video too long) is still passed through.

The UI is the original PrimeDownloader single-page UI (dark/light theme, quality grid, Download All) — PrimeDownloader was the user's own Flask + yt-dlp project, ported to Node and merged into this repo on 2026-12-07.

### Project Highlights

| Component | Technology |
|---|---|
| Backend | Node.js 24 + Express 4 |
| Frontend | HTML, CSS, Vanilla JavaScript |
| Download Engine | yt-dlp (standalone binary) + ffmpeg + gallery-dl fallback |
| Fallback Upstreams | ytsdownloader.com, tikwm, instapdown, savereelsfast, fxtwitter/vxtwitter, snapsave.app, fxtdownloader, freeapi.pro |
| Main Upstreams | MEDIA_DL_API (`backend1.tioo.eu.org`, first choice), videodropper.app (`api.getrequest.dev` + turbosave.app), snapgram.io (`api.sssgram.com`, token-gated), mattw.io YouTube info (YT_VDOINFO engine) |
| Jobs | In-memory job store, background downloads, FIFO queue with concurrency caps |
| Rate Limiting | Per-IP, in-memory |
| Caching | 10-min in-memory resolve cache |
| Deployment | Render (Docker) |

## Features

### Download

- Paste one or more URLs — separate with spaces, commas, or newlines.
- Quality grid per video (best format per height), MP4 download.
- MP3 audio download (128 / 192 / 320 kbps) — YouTube only.
- M4A audio download (same quality, no re-encode) — YouTube only.
- **Opus audio download** (same quality, no re-encode) — YouTube only.
- Subtitles: embed into the video, or download as a separate `.srt` file (pick languages, e.g. `en,bn`).
- Playlist expansion — `list=` links expand into individual videos.
- Download All — every ready card downloads in one click; **Download as ZIP** bundles finished files into one `.zip`.
- Live progress — real percent / speed / ETA / step over Server-Sent Events (`GET /api/progress?job=`), with the 1.5s poll as fallback.
- Download history — the last 30 downloads are kept in the browser (localStorage), with a one-click clear.
- Background jobs with a FIFO queue: when all download slots are busy, new jobs wait in line and start automatically when a slot frees up.
- Instagram profile — enter a public username, load their Posts, Reels or Stories as a grid and download any item (SnapSave, no login, no key).
- **Time-range cut** — download only a segment (start/end in seconds) via the Advanced box or `POST /api/prepare {start, end}`.
- **Live streams** — the Live toggle records a live stream; stop it any time from `POST /api/jobs/:id/stop`.
- **SponsorBlock** — skip sponsors, intros, outros and self-promos (`remove` or `mark` as chapters), per download or via `SPONSORBLOCK_DEFAULT`.
- **Speed limit** — cap a download's bandwidth (`500K`, `2M`), per download or via `DOWNLOAD_SPEED_LIMIT`.
- **Post-processing** — metadata and thumbnail are embedded into finished files by default (`EMBED_METADATA`, `EMBED_THUMBNAIL`).

### Library, channels & metadata

- **Download Library** — every finished download is recorded server-side (title, platform, size, date) and listed on the Library page, with search and delete.
- **Channel Follow** — follow YouTube, Bilibili or Youku channels; check for new videos on demand or on a timer (`CHANNELS_CHECK_MINUTES`), with optional auto-download of the newest videos.
- **Metadata Fetcher** — full info without downloading: description, stats, tags, chapters, thumbnails and comments (`GET /api/metadata?url=`).

### AI

- **AI Video Summary** — summarize a video from its transcript with Gemini, OpenAI or Ollama (`POST /api/summary`). Set `GEMINI_API_KEY`, `OPENAI_API_KEY` or `OLLAMA_BASE_URL`; without a key the endpoint answers 503 with setup instructions.
- **AI Video Processing** — edit a finished download with plain English: "cut 0:10 to 0:45", "extract audio as mp3", "convert to webm/wav", "resize to 720p", "mute", "2x speed" (`POST /api/process`).
- **Subtitle Workshop** — load SRT/VTT, edit cues and timings in a table, find/replace, auto-fix (sort, clamp overlaps, drop empties), AI translate and AI grammar fix, export SRT/VTT/ASS, or generate from a video's auto captions.

### Plugins, remote & extension

- **Plugins** — drop a folder with `manifest.json` + `index.js` into `plugins/` and it runs on download/summary events. Ships with a webhook notifier (`WEBHOOK_URL`) and an organize-by-platform plugin. Manifests may carry an HMAC signature (`PLUGIN_SECRET`); unsigned plugins from outside the repo need `PLUGINS_ALLOW_UNSIGNED=1`.
- **Telegram remote** — control downloads from Telegram while the server runs (`TELEGRAM_BOT_TOKEN`, optional `TELEGRAM_CHAT_IDS`): `/add <url> [quality]`, `/status <job>`, `/queue`, `/stop <job>`, `/library`, `/help`.
- **Browser extension** — Chromium + Firefox, in `extension/` (also at `GET /api/extension.zip`): popup with server URL + token, one-click "Download this page", "Add to queue", right-click menu, and a floating button on video pages. The extension opens the site with `?url=` prefilled and the fetch starts automatically.

### Interface & Experience

- **Page-wise UI** — Downloader, Library, Channels, AI Summary, Processing, Subtitles, Metadata and Settings pages, each with its own view (Settings has General / Download / AI Features / Network & Auth / Plugins / Remote Download / Extension / About tabs).
- **7 themes** — Midnight, Light, Aurora, Sunset, Ocean, Forest, Candy (saved in localStorage).
- **English / বাংলা language toggle** (saved in localStorage) — hero, hints, buttons, status lines, and subtitle options translate.
- Detected-platform chip under the input (YouTube, TikTok, Instagram, Facebook, X, Pinterest, SoundCloud, and more).
- Result cards with thumbnail, title, uploader, and duration.
- Quality grid with progress rings while a job runs.
- Error cards per URL — one bad link never blocks the others. Errors are plain-language and per-cause (private video, login required, geo-blocked, copyright, DRM, live stream, removed, unsupported, rate-limited, timeout).
- Responsive: full layout on desktop, floating dock on mobile.
- Footer docs / privacy / terms modals, social links, Ko-fi button.

### Command line

- `primedownloader <url>` — download from the terminal (see [CLI](#cli) below). `-q` now also takes `opus`.
- `primedownloader doctor` — check node, ffmpeg, ffprobe, yt-dlp, deno, gallery-dl, disk space, and temp-dir writability, plus AI / plugin / Telegram feature state.
- `primedownloader info <url>` — show title, channel, duration, and formats without downloading.
- `primedownloader summary <url>` — AI summary from the terminal (needs an AI key).
- `primedownloader library` — list the download library.

## Architecture

```mermaid
flowchart TD
    U[Browser] --> F[Prime UI — page-wise]
    F --> API[Express Application]

    API --> R[Resolve]
    API --> P[Prepare / Jobs]
    API --> D[Download / MP3]
    API --> T[Transcript]
    API --> PL[Playlist]

    R --> YT[yt-dlp engine]
    P --> YT
    YT --> CDN[Platform CDN]
    R --> PX[Proxy upstreams]
    P --> PX
    PX --> UP[Public downloader APIs]
    P --> JOB[(In-memory jobs)]
    R --> CACHE[(10-min resolve cache)]
```

### Request Lifecycle

1. The browser sends a URL to `POST /api/resolve`.
2. The backend races the main upstreams (MEDIA_DL_API first, then VideoDropper, Snapgram), yt-dlp (`--no-playlist -j`) and the platform's proxy upstream in parallel — first success wins; each has a short timeout (10s main/proxy, yt-dlp self-limits at 30s). If the whole race fails, freeapi.pro is tried once. Repeat resolves hit the 10-min cache. YouTube instead races mattw.io info + MEDIA_DL_API (480p MP4 + MP3) + yt-dlp in parallel, then merges yt-dlp's full format list into the first winner (up to a 30s cap) so all qualities arrive together in one response.
3. `POST /api/prepare` starts a background download job (yt-dlp) or prepares a server-side direct link (proxy). The client watches live progress over SSE (`GET /api/progress?job=`) and falls back to polling `GET /api/prepare?job=` until ready. When all download slots are busy, the job waits in a FIFO queue and starts when a slot frees up.
4. `GET /api/download?job=` serves the finished file — yt-dlp files come from the server temp dir and are deleted after serving (when `DELETE_AFTER_DOWNLOAD=1`) or when their TTL expires (`FILE_TTL_MINUTES`, default 30); proxy files are streamed, never buffered. `POST /api/zip` bundles up to 10 finished files into one `.zip`; `GET /api/subs?job=` serves a downloaded `.srt`.
5. If a yt-dlp download fails mid-way (e.g. a TikTok CDN read timeout), non-YouTube jobs fall back once to the proxy direct-link path — the poll returns `ready` with `fallback: 'proxy'` instead of a 502.
6. If a download token is close to expiry, the backend re-prepares automatically.

## API Reference

**Base URL**

```text
https://primedownloaderx.onrender.com
```

> The live service is the Docker service at https://primedownloaderx.onrender.com — `/health` reports yt-dlp available. See [Deployment](#deployment).

### System

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Prime UI (page-wise) |
| `GET` | `/health` | Liveness + engine (`{"ok": true, "ytdlp": "available"\|"missing", "engine": "ytdlp+proxy"\|"proxy-only"}`) |
| `GET` | `/api/doctor` | System check: node, ffmpeg, ffprobe, yt-dlp, deno, gallery-dl versions, disk free, temp-dir writable — plus `features` (AI provider, plugins, Telegram state) |
| `GET` | `/api/extension.zip` | The browser extension as a `.zip` (generated from the repo's `extension/` folder) |
| `GET` | `/static/prime.png` | Logo / favicon |
| `GET` | `/static/og-image.png` | Open Graph image (1200×630) |

### Library, channels & metadata

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/library?q=&platform=&limit=` | Server-side download library (persistent JSON file) |
| `DELETE` | `/api/library/:id` / `/api/library` | Delete one entry / clear the library |
| `GET` | `/api/channels` | Followed channels |
| `POST` | `/api/channels` | `{url, autoDownload?}` — follow a channel |
| `DELETE` | `/api/channels/:id` | Unfollow |
| `POST` | `/api/channels/:id/auto` | `{autoDownload}` — toggle auto-download |
| `POST` | `/api/channels/:id/check` | Check for new videos since the last check |
| `GET` | `/api/metadata?url=&comments=` | Full metadata without downloading: description, stats, tags, chapters, thumbnails, comments (capped) |

### AI, processing & subtitles

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/summary/status` | AI provider state (which keys are set) |
| `POST` | `/api/summary` | `{url, lang?}` → AI summary from the transcript (503 when no provider key is set) |
| `POST` | `/api/process` | `{job, instruction}` → natural-language ffmpeg edit of a finished file |
| `GET` | `/api/process/file?job=&out=` | Download the processed file |
| `POST` | `/api/subtitles/parse` | `{text, format}` → cue list |
| `POST` | `/api/subtitles/fix` | `{cues}` → sorted, overlaps clamped, empties dropped |
| `POST` | `/api/subtitles/replace` | `{cues, find, replace}` → find/replace across cues |
| `POST` | `/api/subtitles/export` | `{cues, format: 'srt' \| 'vtt' \| 'ass'}` → subtitle file |
| `POST` | `/api/subtitles/translate` | `{cues, targetLang}` → AI translation (needs an AI key) |
| `POST` | `/api/subtitles/grammar` | `{cues}` → AI grammar fix (needs an AI key) |
| `POST` | `/api/subtitles/generate` | `{url, lang?}` → cues from the video's auto captions |
| `GET` | `/api/plugins` | Loaded plugins + Telegram remote state |
| `POST` | `/api/plugins/reload` | Reload plugins from disk |
| `POST` | `/api/jobs/:id/stop` | Stop a running download (live streams especially) |

### Resolve & Download

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/resolve` | `{url}` → info + formats + `platform` + `engine` (`ytdlp` \| `proxy`) + `source` |
| `POST` | `/api/prepare` | `{url, format}` (formatId from resolve; YouTube also `{format: 'mp3' \| 'm4a' \| 'opus', bitrate, subs: 'none' \| 'embed' \| 'file', subLangs, sponsorblock: 'none' \| 'remove' \| 'remove-all' \| 'mark' \| 'mark-all', speedLimit, start, end, live}`) → job id + download URL |
| `GET` | `/api/prepare?job=<id>` | Poll a pending job until ready (status `pending` \| `queued` \| `ready`, plus `progress`, `speed`, `eta`, `step`) |
| `GET` | `/api/progress?job=<id>` | Server-Sent Events: live `status` / `progress` / `speed` / `eta` / `step` events, then `downloadUrl` + `subsUrl` when done |
| `GET` | `/api/download?job=<id>` | Download the finished file |
| `GET` | `/api/mp3?job=<id>&bitrate=` | MP3 the same way (128 / 192 / 320 kbps); serves M4A when the job's audio format is `m4a`, Opus when it is `opus` |
| `GET` | `/api/subs?job=<id>` | Download the job's subtitle file (`.srt`) |
| `POST` | `/api/zip` | `{jobs: [<id>, ...]}` (up to 10 finished yt-dlp jobs) → one `.zip`, `X-Zipped-Count` header |
| `GET` / `POST` / `DELETE` | `/api/cookies` | Cookies file state / save a Netscape `cookies.txt` (text/plain, 256 KB cap) / clear it |
| `POST` | `/api/playlist` | `{url}` → playlist expanded into video URLs (yt-dlp `--flat-playlist`) |
| `POST` | `/api/transcript` | YouTube only: `{url, lang?}` → tracks + segments |
| `POST` | `/api/youtube-search` | `{q}` → YouTube results (mattw `/v3/search`, yt-dlp `ytsearch` fallback) |
| `POST` | `/api/soundcloud-search` | `{q}` → SoundCloud results (api-v2 + scraped `client_id`, same as MusicAPI) |
| `POST` | `/api/spotify-search` | `{q}` → Spotify results (anonymous embed token + Pathfinder, no key). Download goes through a YouTube match, like spotdl, because Spotify audio is DRM-protected. |
| `POST` | `/api/tiktok-search` | `{q}` → TikTok results (SerpBase, needs `TIKTOK_SEARCH_API_KEY` — free at serpbase.dev, 500 credits, no card). TikTok's own search API needs X-Bogus anti-bot signing, so there is no key-free server-side TikTok search. |
| `POST` | `/api/instagram-profile` | `{username, kind: 'posts' \| 'reels' \| 'stories'}` → a public Instagram profile's items as direct download links (SnapSave, free, no key). |

**Upstream URLs/tokens never leave the server.** Download links and API tokens live in server-side job records; clients only ever see `/api/download?job=<random-uuid>`.

## Technology Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=nodejs,express,docker,html,css,js,git,github" alt="Technology Stack">
</p>

| Technology | Purpose |
|---|---|
| Node.js 24 | Backend language |
| Express 4 | API framework |
| yt-dlp | Primary download engine (standalone binary) |
| ffmpeg | Audio extraction + MP4 merge |
| HTML5 | Frontend structure |
| CSS3 | Interface styling |
| JavaScript | Frontend logic |
| Playwright | Browser verification |

## Installation

### Requirements

- Node.js 20+
- npm
- Git
- Optional: `yt-dlp` binary + ffmpeg (for the direct engine; otherwise proxy-only mode)

### 1. Clone the Repository

```bash
git clone https://github.com/raihan-rifat07/PrimeDownloader.git
cd PrimeDownloader
```

> The repository was renamed to **PrimeDownloader** on 2026-12-08; GitHub redirects the old repo URL.

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure (optional)

```bash
cp .env.example .env   # optional; defaults work out of the box
```

### 4. Start the Server

```bash
npm start              # http://localhost:3000
```

### 5. Verify

```bash
npm run verify         # real end-to-end test against the live upstreams
npm run ui-check       # Playwright UI check, desktop + mobile
npm run doctor         # system check: node, ffmpeg, ffprobe, yt-dlp, deno, gallery-dl, disk, temp dir
npm run update-ytdlp   # force the latest yt-dlp binary into bin/yt-dlp
```

### CLI

```bash
npm link                      # optional: exposes `primedownloader` on PATH
primedownloader <url>         # download (best quality; -q 720|480|mp3|m4a)
primedownloader <url> -o dir  # save into a folder
primedownloader <url> --subs file --sub-langs en,bn
primedownloader info <url>    # title, channel, duration, formats
primedownloader doctor        # same as npm run doctor
```

CLI flags: `-q, --quality` (`best` | `720` | `480` | `mp3` | `m4a`), `-o, --output <dir>`, `--subs` (`embed` | `file`), `--sub-langs <list>`, `--cookies <file>`.

Local yt-dlp for testing: download the standalone binary from
[yt-dlp releases](https://github.com/yt-dlp/yt-dlp/releases) and put it on PATH
(or set `YTDLP_BIN=/path/to/yt-dlp`). Without it, verify still passes via the
proxy upstreams, but the yt-dlp engine checks are skipped.

## Environment Variables

<details>
<summary><strong>Full variable table (click to expand)</strong></summary>

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Server port |
| `YTS_BASE_URL` | `https://ytsdownloader.com` | YouTube proxy upstream (fallback) |
| `TIKWM_BASE_URL` | `https://www.tikwm.com` | TikTok upstream |
| `INSTAPDOWN_BASE_URL` | `https://instapdown.com` | Instagram upstream |
| `SAVEREELSFAST_BASE_URL` | `https://www.savereelsfast.com` | Facebook upstream (50/day/IP) |
| `VXTWITTER_BASE_URL` / `FXTWITTER_BASE_URL` | `https://api.vxtwitter.com` / `https://api.fxtwitter.com` | X upstreams |
| `FREEAPI_BASE_URL` | `https://freeapi.pro` | Universal fallback upstream |
| `VIDEODROPPER_API` | `https://api.getrequest.dev` | VideoDropper main upstream (IG/FB) |
| `X_GETREQUEST_BASE_URL` | `https://x.getrequest.dev` | VideoDropper X upstream |
| `SNAPGRAM_API_HOST` | `https://api.sssgram.com` | Snapgram upstream (IG only) |
| `SNAPGRAM_TURNSTILE_TOKEN` | _(unset)_ | Snapgram Turnstile token — short-lived, browser-solved only; unset = Snapgram skipped silently. Never commit a token. |
| `MEDIADL_BACKEND_URL` | `https://backend1.tioo.eu.org` | MEDIA_DL_API first-choice backend (btch) — direct HTTP, no key |
| `MEDIA_DL_API_URL` | _(unset)_ | A deployed MEDIA_DL_API server (`/api/alldownloader?q=`) — set to use it instead of the backend directly; unset = direct backend |
| `MATTW_BASE_URL` | `https://ytapi.apps.mattw.io` | YT_VDOINFO YouTube-info engine (mattw.io proxy) |
| `MATTW_API_KEY` | `foo1` | mattw.io key — the public demo key from YT_VDOINFO's own PHP, not a secret |
| `RACE_MEDIADL_TIMEOUT_MS` | `20000` | MEDIA_DL_API budget (backend answers YouTube in 4–13s; igdl hangs 30s+) |
| `RACE_YTINFO_TIMEOUT_MS` | `10000` | mattw.io budget |
| `RACE_VIDEODROPPER_TIMEOUT_MS` / `RACE_SNAPGRAM_TIMEOUT_MS` / `RACE_PROXY_TIMEOUT_MS` | `10000` | Parallel-race budgets per upstream |
| `YTDLP_BIN` | (auto-detect) | Path to the yt-dlp binary |
| `GALLERYDL_BIN` | (auto-detect) | Path to the `gallery-dl` binary (image-gallery fallback) |
| `COOKIES_FILE` | _(unset)_ | Path to a Netscape `cookies.txt` loaded at boot (login-only content) |
| `SUB_LANGS` | `en` | Default subtitle languages for `subs=file` / `subs=embed` (e.g. `en,bn`) |
| `MAX_PLAYLIST_ITEMS` | `50` | Max items expanded from one playlist |
| `FILE_TTL_MINUTES` | `30` | Finished job files are auto-deleted this many minutes after the job is created |
| `DELETE_AFTER_DOWNLOAD` | `1` | `1` = delete a job file right after it is served; `0` = keep it until its TTL expires |
| `MAX_CONCURRENT_DOWNLOADS` | `3` | Max yt-dlp downloads running at once (extra jobs wait in the FIFO queue) |
| `MAX_QUEUE_SIZE` | `50` | Max jobs waiting in the queue (over that → 429) |
| `MAX_ACTIVE_JOBS_PER_IP` | `3` | Max active jobs per IP (over that → 429) |
| `MAX_FILESIZE_BYTES` | `0` | Max download size in bytes (`0` = unlimited, passed to yt-dlp as `--max-filesize`) |
| `ACCESS_TOKEN` | _(unset)_ | When set, every `/api/*` call needs `x-access-token` header, `?token=`, or the `prime_token` cookie (401 otherwise). The page itself stays public. |
| `BLOCK_PRIVATE_NETWORKS` | `1` | `1` = refuse to fetch non-public IPs (SSRF guard on direct downloads and yt-dlp URLs) |
| `MAX_DURATION_SECONDS` | `10800` | Max video length (yt-dlp engine only) |
| `YTDLP_TIMEOUT` | `300` | Max seconds per yt-dlp run |
| `PRESSKIT_URL` | (empty) | Optional companion Presskit link in the top bar |
| `RATE_LIMIT_API` | `20` | Per-IP per-minute limit: resolve / prepare / transcript / playlist |
| `RATE_LIMIT_DOWNLOAD` | `10` | Per-IP per-minute limit: download / mp3 |
| `RESOLVE_CACHE_TTL_MS` | `600000` | Resolve cache TTL (10 min) |

</details>

### Example Configuration

```env
PORT=3000
YTS_BASE_URL=https://ytsdownloader.com
MAX_DURATION_SECONDS=10800
YTDLP_TIMEOUT=300
PRESSKIT_URL=
```

No database, no auth, no secrets needed.

## Rate Limits

- Per-IP: 20/min for resolve / prepare / transcript / playlist, 10/min for download / mp3.
  Job-status polls (`GET /api/prepare?job=`) are exempt — the UI polls every 1.5s while a download runs, and counting polls would lock users out.
- Upstream has its own limits shared by the whole server IP — the resolve cache keeps repeat traffic off upstream. A 429 from upstream is passed through as 429.
- **Facebook: FXTDownloader first (free, no key, no stated limit), then savereelsfast (50 requests/day per server IP)** — if FXT cannot read a video, the fallback is savereelsfast, and only after its 50/day is used up do Facebook resolves fail until the next day.
- **yt-dlp path: `MAX_DURATION_SECONDS` (default 10800 = 3 h)** rejects videos longer than the limit before downloading, so one huge file cannot fill the disk.

## Project Structure

```text
PrimeDownloader/
├── src/
│   ├── server.js            # entrypoint (PrimeDownloader listening log)
│   ├── app.js               # Express app, static /static, rate limits
│   ├── views/
│   │   └── index.html       # Prime UI (page-wise: Downloader, Library, Channels, AI, Processing, Subtitles, Metadata, Settings; 7 themes)
│   ├── public/
│   │   ├── prime.png        # logo / favicon
│   │   └── og-image.png     # Open Graph image 1200x630
│   ├── routes/
│   │   ├── pages.js         # / + /health
│   │   ├── resolve.js       # POST /api/resolve
│   │   ├── prepare.js       # POST/GET /api/prepare (jobs, queue, gallery-dl fallback)
│   │   ├── download.js      # GET /api/download
│   │   ├── mp3.js           # GET /api/mp3 (+ M4A, Opus)
│   │   ├── progress.js      # GET /api/progress (SSE live progress)
│   │   ├── zip.js           # POST /api/zip (bundle finished jobs)
│   │   ├── subs.js          # GET /api/subs (.srt download)
│   │   ├── cookies.js       # GET/POST/DELETE /api/cookies
│   │   ├── doctor.js        # GET /api/doctor
│   │   ├── library.js       # GET/DELETE /api/library (persistent download library)
│   │   ├── channels.js      # /api/channels (follow / check / auto-download)
│   │   ├── metadata.js      # GET /api/metadata (info + comments, no download)
│   │   ├── summary.js       # POST /api/summary (AI summary)
│   │   ├── process.js       # POST /api/process (natural-language ffmpeg edits)
│   │   ├── subtitles.js     # /api/subtitles (workshop: parse / fix / translate / export)
│   │   ├── plugins.js       # GET /api/plugins (loaded plugins + Telegram state)
│   │   ├── jobs.js          # POST /api/jobs/:id/stop
│   │   ├── transcript.js    # POST /api/transcript
│   │   ├── playlist.js      # POST /api/playlist
│   │   ├── youtube-search.js # POST /api/youtube-search (mattw, yt-dlp fallback)
│   │   ├── soundcloud-search.js # POST /api/soundcloud-search
│   │   ├── spotify-search.js # POST /api/spotify-search (no key)
│   │   └── tiktok-search.js # POST /api/tiktok-search (SerpBase key)
│   ├── services/
│   │   ├── ytdlp.js         # yt-dlp engine (info / playlist / search / download, subs, M4A/Opus, SponsorBlock, speed limit, sections, live)
│   │   ├── gallerydl.js     # gallery-dl engine (image galleries, fallback)
│   │   ├── doctor.js        # system checks (node/ffmpeg/yt-dlp/deno/gallery-dl/disk) + feature state
│   │   ├── library.js       # persistent download library (data/library.json)
│   │   ├── channels.js      # channel follow store + checker
│   │   ├── metadata.js      # full metadata + comments via yt-dlp
│   │   ├── llm.js           # Gemini / OpenAI / Ollama client (summary, subtitle AI)
│   │   ├── processor.js     # natural-language instruction → ffmpeg args
│   │   ├── plugins.js       # plugin loader + hooks (signatures for custom dirs)
│   │   ├── remote.js        # Telegram remote control bot
│   │   ├── subtitles.js     # SRT/VTT/ASS parse / fix / export
│   │   ├── mediadl.js       # MEDIA_DL_API first choice (btch backend)
│   │   ├── ytinfo.js        # mattw.io YouTube info + search (YT_VDOINFO engine)
│   │   ├── soundcloud.js    # SoundCloud api-v2 search (client_id discovery)
│   │   ├── spotify.js       # Spotify search (embed token + Pathfinder, no key)
│   │   ├── tiktok-search.js # TikTok search via SerpBase (key-gated)
│   │   ├── videodropper.js  # VideoDropper main upstream (IG/FB/X)
│   │   ├── snapgram.js      # Snapgram main upstream (IG, token-gated)
│   │   ├── platforms.js     # resolveAny: parallel race, first success wins
│   │   ├── ytsdownloader.js # YouTube proxy client
│   │   ├── tiktok.js        # tikwm client
│   │   ├── instagram.js     # instapdown client
│   │   ├── facebook.js      # FXTDownloader (free, no key) → savereelsfast fallback
│   │   ├── twitter.js       # fxtwitter / vxtwitter client
│   │   ├── pinterest.js     # pin-page scrape
│   │   ├── universal.js     # freeapi.pro client
│   │   └── upstream.js      # shared fetch + UpstreamError
│   └── utils/
│       ├── store.js         # in-memory jobs + cache + FIFO queue + running-process registry (stop)
│       ├── rate-limit.js    # per-IP limiter
│       ├── errors.js        # per-cause friendly errors (private/login/geo/copyright/DRM/…)
│       ├── netguard.js      # SSRF guard (public-IP only)
│       ├── runtime.js       # cookies file store (0600, OS temp dir)
│       ├── access.js        # optional access-token gate for /api/*
│       └── helpers.js
├── plugins/                 # built-in plugins (webhook notifier, organize-by-platform)
├── extension/               # browser extension (Chromium MV3 + Firefox MV2)
├── data/                    # created at runtime: library.json, channels.json
├── cli.js                   # `primedownloader` CLI (download / info / doctor / summary / library)
├── config/
│   └── index.js             # env config
├── scripts/
│   ├── verify.js            # real end-to-end verification
│   ├── ui-check.js          # Playwright UI check
│   ├── doctor.js            # CLI doctor (exit 0/1)
│   └── update-ytdlp.js      # force the latest yt-dlp binary
├── deploy/
│   └── render.yaml          # Render Docker blueprint
├── Dockerfile               # node:24-slim + ffmpeg + yt-dlp + gallery-dl + Deno
├── .env.example
├── package.json
└── README.md
```

## Deployment

The project runs as a **Docker** service (Node + ffmpeg + yt-dlp).

### Render Configuration

| Setting | Value |
|---|---|
| Runtime | Docker |
| Service name | `primedownloader` |
| Plan | Free |
| Health check | `/health` |
| Env vars | `NODE_ENV=production`, `YTS_BASE_URL`, `MAX_DURATION_SECONDS=10800`, `YTDLP_TIMEOUT=300`, `PRESSKIT_URL=` (optional) |

### Deployment Steps

1. Push the project to GitHub.
2. Create a new Render Web Service from this repo, runtime **Docker** (or use `deploy/render.yaml` — it sets runtime, health check, and env).
3. Add the env vars above.
4. Deploy the service.
5. Test `/health`, the homepage, a YouTube resolve, and an MP3 prepare.

### ⚠️ The first live service was created with the Node runtime

Switching it to Docker needs the service recreated — Render does not let a Node service change runtime in place:

1. Dashboard → the service → Settings → **Delete Service** (or keep it and create a second service — the name frees up only after delete).
2. New → Web Service → same repo → Runtime **Docker** → plan Free → Create.
3. Env vars as above → deploy → note the new URL (the `og:url` and `og:image` meta tags in `src/views/index.html` point at https://primedownloaderx.onrender.com).
4. Optional: set up an uptime pinger (UptimeRobot / cron-job.org, every 10–14 min) so the free tier does not cold-sleep — same trick as the original PrimeDownloader README.

## Testing

Run the verification suites:

```bash
npm run verify      # real end-to-end checks against live upstreams
npm run ui-check    # Playwright UI check, desktop 1440 + mobile 390
```

The project has been locally verified with:

- **185/194 `npm run verify` checks passing** (2026-12-17). The 9 failures are upstream issues, not regressions: 7 Pinterest (Pinterest returns "Access denied by the platform" from this server — identical on the unmodified code) and 2 Instagram handle checks (the upstream answer carried no handle that run — the same check also fails on the unmodified code).
- **38/46 `npm run ui-check` checks passing** (2026-12-17), 6 failed, 2 skipped — the same 5 upstream-metadata failures as the unmodified code (same 2 VM-tunnel skips); the 6th failure flips between runs (IG avatar once, fetch-button fill animation once) — timing flakiness in the VM, not a regression.
- **New features verified live (2026-12-17):** Opus download is a real Ogg Opus file (66,195 bytes) cut to 5.02s by the time-range option; metadata fetch returns title/uploader/451M views/20M likes/3 comments/tags; channel check finds "Me at the zoo" as a new video; subtitle parse (3 cues) + auto-fix (overlap clamped, empty cue dropped); extension `.zip` serves all 11 files; summary without a key answers 503 with setup instructions; stop kills a running job (`stopped: true`); "convert to wav" produces a real RIFF WAVE PCM file (962,670 bytes); both plugins load (organize, webhook); page-wise UI check 21/21, 0 JS errors.
- No upstream URL/token leak in any API response (checked in verify).

These are local verification results, not a guarantee of identical behavior on every deployment or device.

## Troubleshooting

> [!TIP]
> Most failures are explained in plain language on the error card itself — the message tells you the cause (private video, login required, geo-blocked, and so on) instead of a raw error dump. `GET /api/doctor` tells you whether the server itself is healthy.

| Symptom | Likely cause | Fix |
|---|---|---|
| `Private video` | The video is private or unlisted | Open it while logged in, or add your `cookies.txt` |
| `Login required` | The platform wants a logged-in session | Add cookies (UI → Cookies box, or `POST /api/cookies`) |
| `Geo-blocked` | The video is not available in the server's country | Try a proxy upstream result, or run the server where it is available |
| `Copyright / DRM` | The platform blocks the download | Spotify audio is DRM-protected by design — use the YouTube match instead |
| `Live stream` | Live streams cannot be downloaded this way | Wait for the VOD, or record it |
| `Removed / Not found` | The link is dead or the post was deleted | Check the URL in a browser |
| `Rate-limited` | Too many requests (per-IP cap or upstream 429) | Wait a minute; the queue drains automatically |
| `Timed out` | The upstream was slow | Retry — the race falls through to the next upstream |
| `Queued` forever | All download slots are busy | The FIFO queue starts your job when a slot frees up; check `MAX_CONCURRENT_DOWNLOADS` |
| `401` on every `/api/*` call | `ACCESS_TOKEN` is set and the token is missing/wrong | Enter the token in the UI prompt (stored in localStorage) |
| yt-dlp fails on YouTube | YouTube changed something again | `npm run update-ytdlp`, or rebuild the Docker image for the latest yt-dlp |
| `deno: not found` in doctor | Deno is only installed in the Docker image | Expected on a local install — YouTube works without it, it only improves some extractions |

## FAQ

<details>
<summary><strong>Do I need an account or an API key?</strong></summary>

No. Everything works keyless out of the box. The only optional keys are `TIKTOK_SEARCH_API_KEY` (free SerpBase key, for search-by-name on TikTok) and `SNAPGRAM_TURNSTILE_TOKEN` (browser-solved, short-lived, for one Instagram upstream).
</details>

<details>
<summary><strong>Where do my downloads go?</strong></summary>

Finished files live in the server temp dir and are deleted after serving (or when `FILE_TTL_MINUTES` expires, default 30 min). The browser never stores the file — it streams straight to your Downloads folder.
</details>

<details>
<summary><strong>Can I download a whole playlist?</strong></summary>

Yes — paste a `list=` link and it expands into individual videos (up to `MAX_PLAYLIST_ITEMS`, default 50). Use **Download All** or **Download as ZIP** to grab them in one go.
</details>

<details>
<summary><strong>Why is there no sound on some downloads?</strong></summary>

Some proxy upstreams return video-only files. The race holds a thin proxy win for up to 20s so yt-dlp can deliver the merged file with sound instead. If a file still has no audio, the server rejects it with a clear error rather than serving a silent file.
</details>

<details>
<summary><strong>Does it work on my phone?</strong></summary>

Yes — the UI is mobile-first, and the `primedownloader` CLI covers the terminal. The page works in any modern mobile browser; downloads land in the phone's Downloads folder.
</details>

<details>
<summary><strong>Can I self-host it?</strong></summary>

Yes — Docker (Render, Railway, any VPS) or plain `npm start`. Set `ACCESS_TOKEN` if you expose it publicly, and keep `BLOCK_PRIVATE_NETWORKS=1` on.
</details>

## Changelog

### Latest — page-wise UI, library, channels, AI, plugins, Telegram remote, extension, 7 themes

- Page-wise UI: Downloader, Library, Channels, AI Summary, Processing, Subtitles, Metadata, Settings (8 settings tabs)
- 7 themes: Midnight, Light, Aurora, Sunset, Ocean, Forest, Candy
- Download Library (persistent, server-side), Channel Follow (YouTube/Bilibili/Youku, auto-download), Metadata Fetcher (description, stats, tags, chapters, comments)
- AI Video Summary (Gemini/OpenAI/Ollama), AI Video Processing (plain-English ffmpeg edits), Subtitle Workshop (SRT/VTT/ASS, auto-fix, AI translate, AI grammar, auto-caption generation)
- Opus audio, time-range cut, live-stream recording with stop, SponsorBlock, speed limit, metadata/thumbnail embedding
- Plugin system (webhook notifier + organize-by-platform built in, HMAC signatures), Telegram remote control (`/add`, `/status`, `/queue`, `/stop`, `/library`, `/help`)
- Browser extension (Chromium + Firefox) served at `GET /api/extension.zip`; `?url=` deep link starts a fetch
- CLI: `summary`, `library`, `-q opus`; doctor reports AI/plugin/Telegram state

### Earlier — ZIP, live progress, subtitles, M4A, gallery-dl, CLI, EN/BN

- ZIP bundles (up to 10 finished jobs), auto-delete TTL for temp files
- Live progress over SSE (percent / speed / ETA / step), polling fallback kept
- Subtitles: embed into the video or download as `.srt`, language picker
- M4A audio alongside MP3
- gallery-dl fallback for image posts and galleries (single file or ZIP)
- Cookies support for login-only content, Deno in Docker
- FIFO download queue with concurrency and per-IP caps, access-token gate, SSRF guard
- Friendly per-cause errors, `/api/doctor` system check, `update-ytdlp` script
- `primedownloader` CLI, English / বাংলা toggle, download history
- Full API reference and config table in this README

### Earlier

- Search by name (YouTube / SoundCloud / Spotify / TikTok)
- Instagram profile browser (posts / reels / stories)
- Parallel upstream race with yt-dlp merge, transcript support
- Dark/light theme, quality grid, Download All, per-URL error cards

## Implementation Notes

### Real Data

Video info, formats, and download links are extracted by yt-dlp on this server, or fetched from the platforms' public downloader APIs. No fabricated formats, durations, or file sizes are ever returned.

### Known Limitations

- yt-dlp may be throttled or blocked on cloud provider IPs (including Render's) — yt-dlp releases work around it until YouTube changes something again, so keep yt-dlp updated (rebuild the Docker image).
- The proxy paths depend on third-party sites' public APIs: if one changes its API, goes down, or rate-limits the server IP, that platform falls back to freeapi.pro once before failing.
- A full 66-minute 480p download is slow from this VM (~120KB/s throttle) — verified in full only for short videos; long downloads are verified live on Render.
- The TikTok proxy-fallback branch is code-reviewed, not live-exercised (yt-dlp succeeds in practice).
- Jobs are in-memory: a server restart loses pending jobs; no persistent history, accounts, or database. (Browser-side download history is localStorage only.)
- `MAX_DURATION_SECONDS` rejects over-long videos before download; there is no resume support.

## Security Considerations

- Upstream URLs and signed tokens never leave the server — clients only see `/api/download?job=<random-uuid>`.
- Job ids are random UUIDs; finished yt-dlp files are deleted after serving (or when their TTL expires).
- Per-IP rate limits on all API routes; job-status polls (`GET /api/prepare?job=`) and SSE streams are exempt by design.
- Abuse protection: max concurrent downloads (default 3, FIFO queue), max active jobs per IP (default 3), max queue size (default 50), optional max file size, and an SSRF guard that refuses non-public IPs.
- Optional access token (`ACCESS_TOKEN`) gates all `/api/*` routes; the page itself stays public. The UI prompts for the token once and stores it in localStorage.
- Cookies are stored in a 0600 file in the OS temp dir, never in the repo; `DELETE /api/cookies` clears them.
- No database, no auth by default, no secrets in the codebase; all upstream access is keyless public APIs plus a local yt-dlp binary.
- The service is not an open proxy: only supported platform URLs are resolved.

## Roadmap

- [ ] Repo rename to PrimeDownloader (after the Docker deploy is live and the Render link is moved)
- [ ] Update `og:url` / `og:image` to the new deploy URL
- [ ] Resume support for large downloads
- [ ] More real-device UI verification
- [ ] Production monitoring and structured logging

## Contributing

Issues and pull requests are welcome.

1. Fork the repo, create a branch, make your change.
2. Run `npm run verify` and `npm run ui-check` — new features need a real live check, not a mocked one.
3. Keep the UI single-page and dependency-light; keep upstream URLs and tokens server-side only.
4. No credits or references to other projects in code, comments, or the README.

## Legal & Attribution

PrimeDownloader is the user's own project (original Flask + yt-dlp app, merged into this Node codebase on 2026-12-07). It is not affiliated with, endorsed by, or officially connected to YouTube, TikTok, Instagram, Facebook, X, Pinterest, Dailymotion, MediaFire, Videy, Reddit, RedNote, Likee, or DramaBox.

Users are responsible for downloading only content they have the right to download, and for complying with applicable laws and each platform's terms of service.

## License

Copyright (C) 2026 Raihan A. (raihan-rifat07).
Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE for the full text.

---

<p align="center">
  <strong>PrimeDownloader</strong>
  <br>
  Download Any Video — Ads Free.
  <br><br>
  <a href="https://github.com/raihan-rifat07/PrimeDownloader">GitHub Repository</a>
  <br>
  <sub>Built with Node.js · Express · yt-dlp · Vanilla JavaScript</sub>
</p>
