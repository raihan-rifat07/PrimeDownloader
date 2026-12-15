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
  Paste a link (or several), pick a quality, download. MP4, MP3, playlists, and transcripts.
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
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#api-reference">API Reference</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#deployment">Deployment</a>
</p>

---

## Screenshots

Live site: **https://primedownloaderx.onrender.com**

![PrimeDownloader — Open Graph image](src/public/og-image.png)

The preview above is the site's Open Graph image (`src/public/og-image.png`, 1200×630) — brand, logo, and tagline, generated locally with Pillow. The logo (`src/public/prime.png`) and the OG image are binary files in the repo.

## Overview

**PrimeDownloader** is a clean, ad-free media downloader web app. Paste a video link from YouTube, TikTok, Instagram, Facebook, X, Pinterest, Dailymotion, MediaFire, Videy, Reddit, RedNote, Likee, or DramaBox — or several at once — pick a quality, and download. No accounts, no ads, no tracking.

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
| Download Engine | yt-dlp (standalone binary) + ffmpeg |
| Fallback Upstreams | ytsdownloader.com, tikwm, instapdown, savereelsfast, fxtwitter/vxtwitter, snapsave.app, fxtdownloader, freeapi.pro |
| Main Upstreams | MEDIA_DL_API (`backend1.tioo.eu.org`, first choice), videodropper.app (`api.getrequest.dev` + turbosave.app), snapgram.io (`api.sssgram.com`, token-gated), mattw.io YouTube info (YT_VDOINFO engine) |
| Jobs | In-memory job store, background downloads |
| Rate Limiting | Per-IP, in-memory |
| Caching | 10-min in-memory resolve cache |
| Deployment | Render (Docker) |

## Features

### Download

- Paste one or more URLs — separate with spaces, commas, or newlines.
- Quality grid per video (best format per height), MP4 download.
- MP3 audio download (128 / 192 / 320 kbps) — YouTube only.
- Playlist expansion — `list=` links expand into individual videos.
- Download All — every ready card downloads in one click.
- Background jobs with progress polling (1.5s interval, poll-exempt from rate limits).
- Instagram profile — enter a public username, load their Posts, Reels or Stories as a grid and download any item (SnapSave, no login, no key).

### Platforms

| Platform | Race (first success wins) |
|---|---|---|
| YouTube | yt-dlp direct (full qualities merged into the first win, 30s cap) | ytsdownloader.com → freeapi.pro |
| TikTok | yt-dlp direct | tikwm.com (no-watermark + music) → freeapi.pro |
| Instagram | VideoDropper → Snapgram (token-gated) → yt-dlp → instapdown.com | freeapi.pro |
| Facebook | FXTDownloader (free, no key, no stated limit) → SnapSave (free, no key) → savereelsfast.com (**50/day per server IP**) → VideoDropper → yt-dlp | freeapi.pro |
| X | VideoDropper → x2twitter.com (snapcdn variants + MP3) → yt-dlp → fxtwitter.com (270p–1080p variants) → vxtwitter | freeapi.pro |
| Pinterest | yt-dlp direct | pin page scrape (720p MP4) → savereelsfast → freeapi.pro |
| Dailymotion | vidomon.com (`/api/extract/`) → yt-dlp | freeapi.pro |
| MediaFire | mediafire.com page (direct file link) → yt-dlp | freeapi.pro |
| Videy | cdn.videy.co direct (Range probe) → yt-dlp | freeapi.pro |
| Reddit | redvid.io → yt-dlp | freeapi.pro |
| RedNote | rednote.savevideodown.com → yt-dlp | freeapi.pro |
| Likee | likeedownloader.com (no-watermark + watermark) → yt-dlp | freeapi.pro |
| DramaBox | dramabox.com page (`__NEXT_DATA__` video URL) + `POST /api/dramabox-search` | freeapi.pro |

### Transcript (YouTube only)

- Track list + timed segments via `POST /api/transcript`.
- UI export: txt / srt / vtt / csv.

### Interface & Experience

- Dark/light theme toggle (saved in localStorage).
- Detected-platform chip under the input.
- Result cards with thumbnail, title, uploader, and duration.
- Quality grid with progress rings while a job runs.
- Error cards per URL — one bad link never blocks the others.
- Responsive: full layout on desktop, floating dock on mobile.
- Footer docs / privacy / terms modals, social links, Ko-fi button.

## Architecture

```mermaid
flowchart TD
    U[Browser] --> F[Prime UI — single page]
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
3. `POST /api/prepare` starts a background download job (yt-dlp) or prepares a server-side direct link (proxy). The client polls `GET /api/prepare?job=` until ready.
4. `GET /api/download?job=` serves the finished file — yt-dlp files come from the server temp dir and are deleted after serving; proxy files are streamed, never buffered.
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
| `GET` | `/` | Prime UI (single page) |
| `GET` | `/health` | Liveness + engine (`{"ok": true, "ytdlp": "available"\|"missing", "engine": "ytdlp+proxy"\|"proxy-only"}`) |
| `GET` | `/static/prime.png` | Logo / favicon |
| `GET` | `/static/og-image.png` | Open Graph image (1200×630) |

### Resolve & Download

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/resolve` | `{url}` → info + formats + `platform` + `engine` (`ytdlp` \| `proxy`) + `source` |
| `POST` | `/api/prepare` | `{url, format}` (formatId from resolve; YouTube also `{format: 'mp3', bitrate}`) → job id + download URL |
| `GET` | `/api/prepare?job=<id>` | Poll a pending job until ready |
| `GET` | `/api/download?job=<id>` | Download the finished file |
| `GET` | `/api/mp3?job=<id>&bitrate=` | MP3 the same way (128 / 192 / 320 kbps) |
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
```

Local yt-dlp for testing: download the standalone binary from
[yt-dlp releases](https://github.com/yt-dlp/yt-dlp/releases) and put it on PATH
(or set `YTDLP_BIN=/path/to/yt-dlp`). Without it, verify still passes via the
proxy upstreams, but the yt-dlp engine checks are skipped.

## Environment Variables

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
| `MAX_DURATION_SECONDS` | `10800` | Max video length (yt-dlp engine only) |
| `YTDLP_TIMEOUT` | `300` | Max seconds per yt-dlp run |
| `PRESSKIT_URL` | (empty) | Optional companion Presskit link in the top bar |
| `RATE_LIMIT_API` | `20` | Per-IP per-minute limit: resolve / prepare / transcript / playlist |
| `RATE_LIMIT_DOWNLOAD` | `10` | Per-IP per-minute limit: download / mp3 |
| `RESOLVE_CACHE_TTL_MS` | `600000` | Resolve cache TTL (10 min) |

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
│   │   └── index.html       # Prime UI (single page)
│   ├── public/
│   │   ├── prime.png        # logo / favicon
│   │   └── og-image.png     # Open Graph image 1200x630
│   ├── routes/
│   │   ├── pages.js         # / + /health
│   │   ├── resolve.js       # POST /api/resolve
│   │   ├── prepare.js       # POST/GET /api/prepare (jobs)
│   │   ├── download.js      # GET /api/download
│   │   ├── mp3.js           # GET /api/mp3
│   │   ├── transcript.js    # POST /api/transcript
│   │   ├── playlist.js      # POST /api/playlist
│   │   ├── youtube-search.js # POST /api/youtube-search (mattw, yt-dlp fallback)
│   │   ├── soundcloud-search.js # POST /api/soundcloud-search
│   │   ├── spotify-search.js # POST /api/spotify-search (no key)
│   │   └── tiktok-search.js # POST /api/tiktok-search (SerpBase key)
│   ├── services/
│   │   ├── ytdlp.js         # yt-dlp engine (info / playlist / search / download)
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
│       ├── store.js         # in-memory jobs + cache
│       ├── rate-limit.js    # per-IP limiter
│       └── helpers.js
├── config/
│   └── index.js             # env config
├── scripts/
│   ├── verify.js            # real end-to-end verification
│   └── ui-check.js          # Playwright UI check
├── deploy/
│   └── render.yaml          # Render Docker blueprint
├── Dockerfile               # node:24-slim + ffmpeg + yt-dlp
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

- **63/63 `npm run verify` checks passing** (merge verification, 2026-12-07).
- **9/9 `npm run ui-check` checks passing** (desktop + mobile, 0 JS errors).
- No upstream URL/token leak in any API response (checked in verify).

These are local verification results, not a guarantee of identical behavior on every deployment or device.

## Implementation Notes

### Real Data

Video info, formats, and download links are extracted by yt-dlp on this server, or fetched from the platforms' public downloader APIs. No fabricated formats, durations, or file sizes are ever returned.

### Known Limitations

- yt-dlp may be throttled or blocked on cloud provider IPs (including Render's) — yt-dlp releases work around it until YouTube changes something again, so keep yt-dlp updated (rebuild the Docker image).
- The proxy paths depend on third-party sites' public APIs: if one changes its API, goes down, or rate-limits the server IP, that platform falls back to freeapi.pro once before failing.
- A full 66-minute 480p download is slow from this VM (~120KB/s throttle) — verified in full only for short videos; long downloads are verified live on Render.
- The TikTok proxy-fallback branch is code-reviewed, not live-exercised (yt-dlp succeeds in practice).
- Jobs are in-memory: a server restart loses pending jobs; no persistent history, accounts, or database.
- `MAX_DURATION_SECONDS` rejects over-long videos before download; there is no resume support.

## Security Considerations

- Upstream URLs and signed tokens never leave the server — clients only see `/api/download?job=<random-uuid>`.
- Job ids are random UUIDs; finished yt-dlp files are deleted after serving.
- Per-IP rate limits on all API routes; job-status polls are exempt by design.
- No database, no auth, no secrets in the codebase; all upstream access is keyless public APIs plus a local yt-dlp binary.
- The service is not an open proxy: only supported platform URLs are resolved.

## Roadmap

- [ ] Repo rename to PrimeDownloader (after the Docker deploy is live and the Render link is moved)
- [ ] Update `og:url` / `og:image` to the new deploy URL
- [ ] Resume support for large downloads
- [ ] More real-device UI verification
- [ ] Production monitoring and structured logging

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
