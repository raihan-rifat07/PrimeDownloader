// Floating download button on pages that contain a <video> element.
(function () {
  if (window.top !== window.self) return;
  let btn = null;
  function pageUrl() {
    const v = document.querySelector('video');
    if (v) {
      const src = v.currentSrc || (v.querySelector('source') || {}).src || '';
      if (src && /^https?:\/\//.test(src) && /\.(mp4|webm|mov)(\?|$)/i.test(src)) return src;
    }
    return location.href;
  }
  function show() {
    if (btn || !document.querySelector('video')) return;
    btn = document.createElement('button');
    btn.textContent = '⬇ PrimeDownloader';
    btn.title = 'Download this video with PrimeDownloader';
    Object.assign(btn.style, {
      position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647',
      padding: '10px 14px', borderRadius: '999px', border: 'none',
      background: '#ffffff', color: '#000000', fontWeight: '700',
      fontSize: '13px', fontFamily: 'system-ui, sans-serif',
      cursor: 'pointer', boxShadow: '0 4px 18px rgba(0,0,0,.35)'
    });
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'prime-open', url: pageUrl() });
    });
    document.body.appendChild(btn);
  }
  function hide() {
    if (btn && !document.querySelector('video')) { btn.remove(); btn = null; }
  }
  new MutationObserver(() => { show(); hide(); }).observe(document.documentElement, { childList: true, subtree: true });
  show();
})();
