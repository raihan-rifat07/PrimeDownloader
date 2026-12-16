const {
  spawn
} = require('node:child_process');
const path = require('node:path');
const {
  chromium
} = require('playwright');
const PORT = 3458;
const BASE = `http://127.0.0.1:${PORT}`;
const TIKTOK_URL = 'https://www.tiktok.com/@aljazeeraenglish/video/7634417054036118815';
let pass = 0;
let fail = 0;
let skipped = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1;else fail += 1;
}
function skip(name, detail = '') {
  console.log(`SKIP  ${name}${detail ? ' — ' + detail : ''}`);
  skipped += 1;
}
async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const errors = [];
  try {
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${BASE}/health`, {
          signal: AbortSignal.timeout(2000)
        });
        if (r.ok) break;
      } catch {}
      await new Promise(r => setTimeout(r, 500));
    }
    const browser = await chromium.launch({
      args: ['--no-sandbox']
    });
    const page = await browser.newPage({
      viewport: {
        width: 1440,
        height: 900
      }
    });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('console: ' + m.text());
    });
    await page.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await page.screenshot({
      path: '/tmp/ytd-prime-desktop.png'
    });
    const brand = await page.textContent('body');
    check('Prime UI renders (brand + hero)', brand.includes('PrimeDownloader') && brand.includes('Download Any Video'));
    check('MP4/MP3 pills present', (await page.$$('.pill')).length >= 2);
    check('theme picker present', !!(await page.$('#themeSelect')));
    await page.fill('#urls', TIKTOK_URL);
    await page.waitForTimeout(300);
    const hint = await page.$eval('#platformHint', el => ({
      visible: el.style.display !== 'none',
      text: el.textContent
    }));
    check('platform auto-detect shows TikTok', hint.visible && hint.text.includes('TikTok'), hint.text.trim());
    const shimmerAnim = await page.evaluate(() => {
      const d = document.createElement('div');
      d.style.cssText = 'background:var(--shimmer);background-size:200% 100%;animation:shimmer 1.4s linear infinite;';
      document.body.appendChild(d);
      const cs = getComputedStyle(d);
      const ok = cs.animationName === 'shimmer' && parseFloat(cs.animationDuration) > 0;
      d.remove();
      return ok;
    });
    check('skeleton shine animation resolves in browser', shimmerAnim);
    await page.click('#goBtn');
    const fillProg = await page.evaluate(async () => {
      const btn = document.getElementById('goBtn');
      const pct = () => {
        const f = btn.querySelector('.fill');
        if (!f) return -1;
        const m = /inset\(\s*[\d.]+(?:%|px)\s+([\d.]+)%/.exec(f.style.clipPath || '');
        return m ? 100 - parseFloat(m[1]) : -1;
      };
      const a = pct();
      await new Promise(r => setTimeout(r, 800));
      const b = pct();
      return {
        a,
        b,
        hasFill: !!btn.querySelector('.fill'),
        spin: !!btn.querySelector('.spin'),
        disabled: btn.disabled
      };
    });
    check('fetch button fill sweeps while loading (no spinner)', fillProg.hasFill && !fillProg.spin && fillProg.disabled && fillProg.a >= 0 && fillProg.b > fillProg.a && fillProg.b < 100, JSON.stringify(fillProg));
    await page.waitForSelector('.result-card', {
      timeout: 30000
    });
    await page.screenshot({
      path: '/tmp/ytd-prime-loading.png'
    });
    const btnShine = await page.$eval('#goBtn', el => {
      const cs = getComputedStyle(el, '::after');
      return {
        disabled: el.disabled,
        anim: cs.animationName
      };
    });
    check('fetch button shine sweep while loading', btnShine.disabled && btnShine.anim === 'shimmer', JSON.stringify(btnShine));
    await page.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    const title = await page.$eval('.result-card .title', el => el.textContent);
    const errMsg = await page.$eval('.card-error-msg', el => el.textContent).catch(() => '');
    const quals = await page.$$eval('.result-card .q-item .quality', els => els.map(e => e.textContent));
    check('Fetch resolves to a result card', title.length > 0 && !title.includes('Could not fetch'), title.slice(0, 60) + (errMsg ? ' | err: ' + errMsg.slice(0, 120) : ''));
    await page.waitForFunction(() => {
      const b = document.getElementById('goBtn');
      return b && !b.disabled && b.textContent.trim() === 'Fetch' && !b.querySelector('.fill');
    }, {
      timeout: 10000
    });
    const fillReset = await page.$eval('#goBtn', el => ({
      disabled: el.disabled,
      text: el.textContent.trim(),
      fill: !!el.querySelector('.fill')
    }));
    check('fetch button fill resets to Fetch after resolve', !fillReset.disabled && fillReset.text === 'Fetch' && !fillReset.fill, JSON.stringify(fillReset));
    check('quality grid non-empty', quals.length > 0, JSON.stringify(quals));
    await page.screenshot({
      path: '/tmp/ytd-prime-result.png'
    });
    await page.click('.result-card .q-item');
    await page.waitForSelector('video.preview-video', {
      timeout: 240000
    });
    const vidSrc = await page.$eval('video.preview-video', el => el.getAttribute('src') || '');
    check('preview video src is backend download URL only', vidSrc.startsWith('/api/download?job=') && !vidSrc.includes('http'), vidSrc.slice(0, 80));
    const vidState = await page.$eval('video.preview-video', async el => {
      if (el.readyState >= 1) return {
        readyState: el.readyState,
        src: el.currentSrc
      };
      await new Promise(resolve => {
        el.addEventListener('loadedmetadata', resolve, {
          once: true
        });
        el.addEventListener('error', resolve, {
          once: true
        });
        setTimeout(resolve, 30000);
      });
      return {
        readyState: el.readyState,
        src: el.currentSrc
      };
    });
    check('preview video loads metadata', vidState.readyState >= 1, `readyState=${vidState.readyState}`);
    check('preview video currentSrc is backend URL', vidState.src.includes('/api/download?job=') && !/tiktokcdn|cdninstagram|fbcdn|twimg|pinimg|ytsdownloader/.test(vidState.src), vidState.src.slice(0, 100));
    await page.click('.result-card .q-item');
    await page.waitForTimeout(800);
    const reDl = await page.evaluate(() => ({
      status: typeof cardData !== 'undefined' && cardData[0] ? cardData[0].status : '?',
      statusText: (document.querySelector('#dl-status-0') || {}).textContent || ''
    }));
    check('re-click same quality after done restarts download', reDl.status === 'downloading' && /Preparing/.test(reDl.statusText) || reDl.status === 'done' && /Download started/.test(reDl.statusText), JSON.stringify(reDl));
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.selectOption('#themeSelect', 'light');
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    check('theme picker flips data-theme', before !== after, `${before} -> ${after}`);
    const secCounts = await page.evaluate(() => ({
      feats: document.querySelectorAll('#features .feat-card').length,
      steps: document.querySelectorAll('#how .step-card').length,
      plats: document.querySelectorAll('#platforms .platform-badge').length
    }));
    check('desktop sections present (4 features / 3 steps / 6 platforms)', secCounts.feats === 4 && secCounts.steps === 3 && secCounts.plats >= 6, JSON.stringify(secCounts));
    const lightMuted = await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      return getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
    });
    check('light theme muted is dark enough (#5f6368)', lightMuted === '#5f6368', lightMuted);
    await page.screenshot({
      path: '/tmp/ytd-prime-desktop-light.png'
    });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const yt = await browser.newPage({
      viewport: {
        width: 1440,
        height: 900
      }
    });
    yt.on('pageerror', e => errors.push('yt pageerror: ' + e.message));
    yt.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('yt console: ' + m.text());
    });
    await yt.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await yt.fill('#urls', 'https://youtu.be/0wTlniZRYXA');
    await yt.click('#goBtn');
    await yt.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    const ytTitle = await yt.$eval('.result-card .title', el => el.textContent);
    check('YT test video resolves (Shibu)', ytTitle.includes('Shibu'), ytTitle.slice(0, 60));
    const thumbAttrs = await yt.$eval('.result-card .thumb img', el => ({
      src: el.getAttribute('src') || '',
      ref: el.getAttribute('referrerpolicy') || '',
      loading: el.getAttribute('loading') || '',
      fb: el.getAttribute('data-fb') || ''
    })).catch(() => null);
    check('YT thumb img has referrerpolicy + eager + fallback chain', !!thumbAttrs && thumbAttrs.ref === 'no-referrer' && thumbAttrs.loading === 'eager' && thumbAttrs.src.length > 0 && thumbAttrs.fb.length > 0, thumbAttrs ? JSON.stringify(thumbAttrs).slice(0, 160) : 'no img');
    check('YT preview play button present before download', !!(await yt.$('.result-card .thumb.previewable .play-badge')));
    await yt.click('.result-card .thumb.previewable');
    await yt.waitForSelector('iframe.preview-embed', {
      timeout: 30000
    });
    const embedSrc = await yt.$eval('iframe.preview-embed', el => el.getAttribute('src') || '');
    check('YT preview embed is youtube-nocookie with the video id', embedSrc.includes('youtube-nocookie.com/embed/0wTlniZRYXA'), embedSrc.slice(0, 100));
    const noDlYet = await yt.evaluate(() => typeof cardData !== 'undefined' && cardData[0] ? cardData[0].downloadUrl === null : false);
    check('preview starts no download (downloadUrl still null)', noDlYet === true);
    await yt.click('.result-card .tr-btn');
    let trInfo = {
      lines: 0,
      search: false,
      copy: false,
      delay: '',
      error: 'transcript lines never appeared'
    };
    try {
      await yt.waitForSelector('.tr-line', {
        timeout: 120000
      });
      trInfo = await yt.evaluate(() => ({
        lines: document.querySelectorAll('.tr-line').length,
        search: !!document.querySelector('#trSearch'),
        copy: !!document.querySelector('.tr-pill.primary'),
        delay: (document.querySelector('.tr-line') || {
          style: {}
        }).style.animationDelay || ''
      }));
    } catch {}
    check('transcript rain card opens with lines + search + copy', trInfo.lines > 0 && trInfo.search && trInfo.copy, JSON.stringify(trInfo));
    check('transcript lines have staggered rain delay', trInfo.delay !== '', `delay=${trInfo.delay}`);
    await yt.keyboard.press('Escape');
    const metaInfo = await yt.evaluate(() => ({
      author: (document.querySelector('.author-row .author-name') || {}).textContent || '',
      sub: (document.querySelector('.author-row .author-sub') || {}).textContent || '',
      stats: (document.querySelector('.stats-row') || {}).textContent || '',
      desc: !!document.querySelector('.desc'),
      avatarInitial: (document.querySelector('.author-row .avatar') || {}).textContent || ''
    }));
    check('YT author row shows name + handle + followers', metaInfo.author.includes('Shibu') && metaInfo.sub.includes('@shibuuu') && /followers/.test(metaInfo.sub), JSON.stringify(metaInfo));
    check('YT stats row shows views + likes + date', /views/.test(metaInfo.stats) && /2025/.test(metaInfo.stats), metaInfo.stats.slice(0, 120));
    check('YT description collapsible with More/Less', metaInfo.desc, `avatar=${metaInfo.avatarInitial}`);
    await yt.evaluate(() => {
      const b = document.querySelector('#desc-toggle-0');
      if (b) b.click();
    });
    const descOpen = await yt.evaluate(() => (document.querySelector('#desc-0') || {}).className || '');
    check('description More expands the text', /expanded/.test(descOpen), descOpen);
    const ig = await browser.newPage({
      viewport: {
        width: 1440,
        height: 900
      }
    });
    ig.on('pageerror', e => errors.push('ig pageerror: ' + e.message));
    ig.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('ig console: ' + m.text());
    });
    await ig.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await ig.fill('#urls', 'https://www.instagram.com/reel/DgqQtNVSdW_/');
    await ig.click('#goBtn');
    await ig.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    const igTitle = await ig.$eval('.result-card .title', el => el.textContent);
    check('IG reel2 resolves (real title)', igTitle.trim().length > 0, igTitle.slice(0, 60));
    const igCardText = await ig.evaluate(() => (document.querySelector('.result-card') || {}).textContent || '');
    check('IG card renders decoded caption (no raw &#x entities)', !/&#x[0-9a-fA-F]+;|&#[0-9]+;/.test(igCardText), igCardText.slice(0, 80));
    const igThumb = await ig.$eval('.result-card .thumb img', el => ({
      loading: el.getAttribute('loading') || '',
      src: (el.getAttribute('src') || '').slice(0, 40)
    })).catch(() => null);
    check('IG thumb img is eager (no lazy black delay)', !!igThumb && igThumb.loading === 'eager', igThumb ? JSON.stringify(igThumb) : 'no img');
    const igAuthor = await ig.evaluate(() => (document.querySelector('.author-row .author-sub') || {}).textContent || '');
    check('IG author handle @iam.rajibul_ shown', igAuthor.includes('@iam.rajibul_'), igAuthor);
    const igAvatar = await ig.evaluate(() => {
      const img = document.querySelector('.author-row .avatar img');
      const cardAv = typeof cardData !== 'undefined' && cardData[0] ? cardData[0].avatar || '' : '';
      return {
        img: img ? {
          src: img.getAttribute('src') || '',
          cur: img.currentSrc || ''
        } : null,
        cardAv: cardAv.slice(0, 60)
      };
    });
    check('IG author avatar is a real photo (not initials circle)', !!igAvatar.img && (/cdninstagram\.com/.test(igAvatar.img.src) || /cdninstagram\.com/.test(igAvatar.img.cur)), igAvatar.img ? JSON.stringify(igAvatar.img).slice(0, 160) : `no avatar img (cardData avatar: ${igAvatar.cardAv || 'EMPTY'})`);
    const igThumbClickable = await ig.$('.result-card .thumb.previewable');
    if (!igThumbClickable) {
      check('IG thumb click shows Preparing preview state at once', false, 'no previewable thumb — card failed to render');
      check('IG preview video appears (direct CDN or backend URL)', false, 'no preview video — card failed to render');
      check('IG thumb preview marks no download (Preview ready, no done row)', false, 'no preview — card failed to render');
      check('IG direct preview URL serves playable video (206 video/mp4)', false, 'no preview video — card failed to render');
    } else {
      await ig.click('.result-card .thumb.previewable');
      await ig.waitForSelector('.preview-preparing, video.preview-video', {
        timeout: 30000
      });
      check('IG thumb click shows Preparing preview state at once', true, 'overlay or video visible');
      await ig.waitForSelector('video.preview-video', {
        timeout: 240000
      });
      const igVidSrc = await ig.$eval('video.preview-video', el => el.getAttribute('src') || '');
      check('IG preview video appears (direct CDN or backend URL)', igVidSrc.startsWith('/api/download?job=') || /^https:\/\/[a-z0-9-]+\.cdninstagram\.com\//.test(igVidSrc), igVidSrc.slice(0, 80));
      const igPrevState = await ig.evaluate(() => ({
        statusText: (document.querySelector('#dl-status-0') || {}).textContent || '',
        doneRows: document.querySelectorAll('.result-card .q-item.done').length
      }));
      check('IG thumb preview marks no download (Preview ready, no done row)', /Preview ready/.test(igPrevState.statusText) && igPrevState.doneRows === 0, JSON.stringify(igPrevState));
      const igVidPlay = await ig.$eval('video.preview-video', async el => {
        try {
          await el.play();
        } catch (_) {}
        await new Promise(r => setTimeout(r, 2500));
        return {
          readyState: el.readyState,
          paused: el.paused,
          err: !!el.error,
          time: el.currentTime,
          muted: el.muted,
          volume: el.volume,
          audioBytes: el.webkitAudioDecodedByteCount || 0
        };
      });
      const igIsDirect = /^https:\/\//.test(igVidSrc);
      if (igIsDirect) {
        const probe = await fetch(igVidSrc, {
          headers: {
            Range: 'bytes=0-99'
          }
        }).then(async r => ({
          status: r.status,
          type: r.headers.get('content-type') || ''
        })).catch(() => ({
          status: 0,
          type: ''
        }));
        check('IG direct preview URL serves playable video (206 video/mp4)', probe.status === 206 && probe.type.startsWith('video/'), `${probe.status} ${probe.type}`);
        skip('IG preview video actually plays in browser', 'VM Chromium proxy tunnel blocks scontent CDN (ERR_TUNNEL_CONNECTION_FAILED); URL verified 206 video/mp4 above');
        skip('IG preview plays WITH sound in browser', 'same VM tunnel block; audio track verified server-side (ffprobe h264+aac)');
      } else {
        check('IG preview video actually plays (no Unable to play media)', igVidPlay.readyState >= 2 && !igVidPlay.err, JSON.stringify(igVidPlay));
        check('IG preview plays WITH sound (unmuted, audio decoding)', igVidPlay.muted === false && igVidPlay.volume > 0 && igVidPlay.audioBytes > 0, JSON.stringify(igVidPlay));
      }
    }
    const igR = await browser.newPage({
      viewport: {
        width: 1440,
        height: 900
      }
    });
    igR.on('pageerror', e => errors.push('ig-retry pageerror: ' + e.message));
    igR.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('ig-retry console: ' + m.text());
    });
    await igR.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await igR.fill('#urls', 'https://www.instagram.com/reel/DgqQtNVSdW_/');
    await igR.click('#goBtn');
    await igR.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    await igR.evaluate(() => {
      cardData[0].status = 'error';
      cardData[0].error = 'simulated format error';
    });
    await igR.click('.result-card .thumb.previewable');
    await igR.waitForSelector('.preview-preparing, video.preview-video', {
      timeout: 30000
    });
    check('thumb click retries after an error (preparing overlay reopens)', true, 'overlay or video visible after error state');
    const igS = await browser.newPage({
      viewport: {
        width: 1440,
        height: 900
      }
    });
    igS.on('pageerror', e => errors.push('ig-stale pageerror: ' + e.message));
    igS.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('ig-stale console: ' + m.text());
    });
    await igS.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await igS.fill('#urls', 'https://www.instagram.com/reel/DgqQtNVSdW_/');
    await igS.click('#goBtn');
    await igS.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    await igS.click('.result-card .thumb.previewable');
    await igS.waitForSelector('.preview-preparing, video.preview-video', {
      timeout: 30000
    });
    await igS.waitForFunction(() => typeof cardData !== 'undefined' && cardData[0] && cardData[0].jobId, {
      timeout: 30000
    }).catch(() => {});
    const oldJob = await igS.evaluate(() => typeof cardData !== 'undefined' && cardData[0] ? cardData[0].jobId || '' : '');
    await igS.fill('#urls', 'https://youtu.be/0wTlniZRYXA');
    await igS.click('#goBtn');
    await igS.waitForSelector('.result-card .title', {
      timeout: 120000
    });
    const newTitle = await igS.$eval('.result-card .title', el => el.textContent);
    if (oldJob) {
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`${BASE}/api/prepare?job=${oldJob}`, {
            signal: AbortSignal.timeout(5000)
          });
          const d = await r.json().catch(() => ({}));
          if (d.status === 'ready' || !r.ok) break;
        } catch {
          break;
        }
        await new Promise(r => setTimeout(r, 3000));
      }
    }
    await igS.waitForTimeout(4000);
    const staleStatus = await igS.$eval('#dl-status-0', el => el.textContent).catch(() => '');
    check('new FETCH clears stale errors (no old preview status on new card)', newTitle.includes('Shibu') && !/Preview ready|Download started|Requested format/.test(staleStatus), `title=${newTitle.slice(0, 40)} status=${JSON.stringify(staleStatus)}`);
    const mob = await browser.newPage({
      viewport: {
        width: 390,
        height: 844
      }
    });
    mob.on('pageerror', e => errors.push('mobile pageerror: ' + e.message));
    mob.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('mobile console: ' + m.text());
    });
    await mob.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await mob.screenshot({
      path: '/tmp/ytd-prime-mobile.png'
    });
    const mobBrand = await mob.textContent('body');
    check('mobile renders brand + fetch button', mobBrand.includes('PrimeDownloader') && !!(await mob.$('#goBtn')));
    const overflowAt = async (pg, label) => {
      const o = await pg.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth
      }));
      check(`no horizontal overflow (${label})`, o.sw <= o.cw, `scrollWidth=${o.sw} clientWidth=${o.cw}`);
    };
    await overflowAt(page, 'desktop 1440');
    const tab = await browser.newPage({
      viewport: {
        width: 768,
        height: 1024
      }
    });
    tab.on('pageerror', e => errors.push('tablet pageerror: ' + e.message));
    tab.on('console', m => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('tablet console: ' + m.text());
    });
    await tab.goto(BASE, {
      waitUntil: 'networkidle',
      timeout: 60000
    });
    await overflowAt(tab, 'tablet 768');
    await overflowAt(mob, 'mobile 390');
    await browser.close();
    check('0 JS errors (desktop + mobile)', errors.length === 0, errors.join(' | ').slice(0, 300));
  } finally {
    server.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 500));
  }
  console.log(`\n${pass} passed, ${fail} failed${skipped ? `, ${skipped} skipped` : ''}`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => {
  console.error(e);
  process.exit(1);
});
