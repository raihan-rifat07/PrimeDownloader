const DEFAULT_SERVER = 'https://primedownloaderx.onrender.com';

async function currentTabUrl() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0].url || '' : '';
}

async function loadSettings() {
  const stored = await chrome.storage.sync.get(['serverUrl', 'token']);
  document.getElementById('serverUrl').value = stored.serverUrl || DEFAULT_SERVER;
  document.getElementById('token').value = stored.token || '';
}

async function saveSettings() {
  const serverUrl = document.getElementById('serverUrl').value.trim().replace(/\/$/, '') || DEFAULT_SERVER;
  const token = document.getElementById('token').value.trim();
  await chrome.storage.sync.set({ serverUrl, token });
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

document.getElementById('openBtn').addEventListener('click', async () => {
  await saveSettings();
  const url = await currentTabUrl();
  if (!url) return setStatus('No page URL.');
  chrome.runtime.sendMessage({ type: 'prime-open', url }, () => {
    setStatus('Opening PrimeDownloader…');
    setTimeout(() => window.close(), 400);
  });
});

document.getElementById('queueBtn').addEventListener('click', async () => {
  await saveSettings();
  const url = await currentTabUrl();
  if (!url) return setStatus('No page URL.');
  setStatus('Queuing…');
  chrome.runtime.sendMessage({ type: 'prime-queue', url }, res => {
    if (res && res.ok) setStatus(res.status === 'ready' ? 'Ready to download.' : 'Queued: job ' + (res.job || ''));
    else setStatus('Failed: ' + ((res && res.error) || 'unknown error'));
  });
});

loadSettings();
