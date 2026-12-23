'use strict';
/* ---- connectivity badge (purely informational) ---- */
function refreshNet() {
  const off = !navigator.onLine;
  $('offline-text').textContent = off ? 'Offline mode · Nothing uploaded' : 'Offline-ready · Nothing uploaded';
}
window.addEventListener('online', refreshNet);
window.addEventListener('offline', refreshNet);
window.addEventListener('load', () => { refreshNet(); renderChips(); renderToolGrid(); });

