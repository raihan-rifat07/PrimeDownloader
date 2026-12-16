// PrimeDownloader browser extension — background script (Chromium MV3
// service worker and Firefox MV2 background page share this file).
const DEFAULT_SERVER = 'https://primedownloaderx.onrender.com';

async function getSettings() {
  const stored = await chrome.storage.sync.get(['serverUrl', 'token']);
  return {
    serverUrl: String(stored.serverUrl || DEFAULT_SERVER).replace(/\/$/, ''),
    token: String(stored.token || '')
  };
}

function openDownload(serverUrl, url) {
  const target = serverUrl + '/?url=' + encodeURIComponent(url);
  if (chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url: target });
  else if (typeof window !== 'undefined') window.open(target, '_blank');
}

async function queueDownload(serverUrl, token, url) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['x-access-token'] = token;
  const res = await fetch(serverUrl + '/api/prepare', {
    method: 'POST',
    headers,
    body: JSON.stringify({ url, format: 'video' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

if (chrome.contextMenus) {
  chrome.runtime.onInstalled.addListener(() => {
    try {
      chrome.contextMenus.create({ id: 'prime-download', title: 'Download with PrimeDownloader', contexts: ['page', 'video', 'link'] });
      chrome.contextMenus.create({ id: 'prime-queue', title: 'Add to PrimeDownloader queue', contexts: ['page', 'video', 'link'] });
    } catch (e) { /* already created */ }
  });
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const url = info.srcUrl || info.linkUrl || info.pageUrl || (tab && tab.url) || '';
    if (!url) return;
    const { serverUrl, token } = await getSettings();
    if (info.menuItemId === 'prime-queue') {
      try {
        await queueDownload(serverUrl, token, url);
      } catch (e) {
        openDownload(serverUrl, url);
      }
    } else {
      openDownload(serverUrl, url);
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const { serverUrl, token } = await getSettings();
    if (msg && msg.type === 'prime-open') {
      openDownload(serverUrl, msg.url);
      sendResponse({ ok: true });
    } else if (msg && msg.type === 'prime-queue') {
      try {
        const data = await queueDownload(serverUrl, token, msg.url);
        sendResponse({ ok: true, job: data.job, status: data.status });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    }
  })();
  return true;
});
