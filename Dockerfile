# PrimeDownloader — Node 24 + ffmpeg + yt-dlp.
# yt-dlp_linux is the standalone binary (no Python needed at runtime);
# python3 is also installed as a belt-and-braces fallback, because the
# plain `yt-dlp` asset is a Python zipapp that fails with exit 127
# (`/usr/bin/env: 'python3': No such file or directory`) on node:24-slim.
FROM node:24-slim

ENV NODE_ENV=production

RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg curl ca-certificates python3 python3-pip unzip && \
    rm -rf /var/lib/apt/lists/* && \
    curl -fL --retry 3 https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp && \
    chmod +x /usr/local/bin/yt-dlp && \
    ls -lh /usr/local/bin/yt-dlp && /usr/local/bin/yt-dlp --version && \
    pip install --break-system-packages --no-cache-dir gallery-dl && \
    gallery-dl --version && \
    curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh && \
    deno --version

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Manual yt-dlp setup step (NOT a postinstall — npm ci runs before scripts/
# is copied, so a postinstall cannot reference this file). Skips when
# /usr/local/bin/yt-dlp already works; never fails the build (|| true).
RUN node scripts/setup-ytdlp.js || true

USER node

EXPOSE 3000

CMD ["node", "src/server.js"]
