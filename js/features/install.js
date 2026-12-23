'use strict';
/* "Install app" button. Installing needs the app to be served over https (or localhost). */
let installEvent = null;
const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('install-btn').classList.remove('hidden'); });
addEventListener('appinstalled', () => { installEvent = null; $('install-btn').classList.add('hidden'); toast('App installed.', 'success'); });
if (isIos && !isInstalled && /^https?:$/.test(location.protocol)) $('install-btn').classList.remove('hidden');
async function installApp() {
  if (installEvent) { installEvent.prompt(); await installEvent.userChoice; installEvent = null; $('install-btn').classList.add('hidden'); return; }
  sheet('Install PDFVault', [], 'In Safari, tap the Share button, then “Add to Home Screen”.');
}
