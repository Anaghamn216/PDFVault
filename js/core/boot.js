'use strict';
/* ---- connectivity badge (purely informational) ---- */
function refreshNet() {
  const off = !navigator.onLine;
  $('offline-text').textContent = off ? 'Offline mode · Nothing uploaded' : 'Offline-ready · Nothing uploaded';
}
window.addEventListener('online', refreshNet);
window.addEventListener('offline', refreshNet);
document.addEventListener('DOMContentLoaded', () => { refreshNet(); renderChips(); renderToolGrid(); });

/* After the first screen is up, the service worker saves the large tool files (OCR, Office
   converters) in the background, so the first visit is quick and the app still works offline. */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const badge = (t) => { const el = $('offline-text'); if (el) el.textContent = t; };
  navigator.serviceWorker.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type !== 'warm') return;
    if (m.done < m.total) badge(`Saving for offline use… ${m.done}/${m.total}`);
    else if (m.failed) badge('Some offline files are missing · reload while online');
    else refreshNet();
  });
  window.addEventListener('load', () => setTimeout(() => {
    navigator.serviceWorker.ready.then((r) => r.active && r.active.postMessage({ type: 'warm' })).catch(() => {});
  }, 1500));
}

