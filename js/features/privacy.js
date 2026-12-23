'use strict';
/* Privacy Center: shows what is verifiably true in THIS session and manages local data.
   It never clears service-worker caches or application assets. */
let PRIV = { net: null, sw: null };
async function netSelfTest() {
  let violated = false, blocked = '';
  const h = (e) => { violated = true; blocked = e.violatedDirective || ''; };
  document.addEventListener('securitypolicyviolation', h);
  try { await fetch('https://pdfvault-selftest.invalid/ping', { mode: 'no-cors', cache: 'no-store' }); } catch (e) {}
  await new Promise((r) => setTimeout(r, 80)); document.removeEventListener('securitypolicyviolation', h);
  return { violated, blocked };
}
function externalOrigins() {
  const set = new Set();
  try { performance.getEntriesByType('resource').forEach((r) => { const u = new URL(r.name); if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) set.add(u.origin); }); } catch (e) {}
  return [...set];
}
async function swInfo() {
  const o = { supported: 'serviceWorker' in navigator, proto: location.protocol, active: false, controlling: false, cached: 0, version: '' };
  if (!o.supported || !/^https?:$/.test(o.proto)) return o;
  try { const reg = await navigator.serviceWorker.getRegistration(); o.active = !!(reg && reg.active); o.controlling = !!navigator.serviceWorker.controller; const keys = await caches.keys(); for (const k of keys) { o.cached += (await (await caches.open(k)).keys()).length; o.version = k; } } catch (e) {}
  return o;
}
function memBytes() { return loadedFiles.reduce((a, f) => a + (f.size || 0), 0) + (lastResultBlob ? lastResultBlob.size : 0) + WF.results.reduce((a, r) => a + r.size, 0) + (WF.input ? WF.input.size : 0); }
/* The policy in words, read from the real tag so it never claims more than is set. */
function cspRules(csp) {
  const d = {};
  csp.split(';').forEach((p) => { const [k, ...v] = p.trim().split(/\s+/); if (k) d[k] = v.join(' '); });
  const local = (k) => !/https?:|\*/.test(d[k] ?? d['default-src'] ?? '*');
  return [
    [local('connect-src'), 'No sending or receiving data over the internet'],
    [local('script-src'), 'No code loaded from other websites'],
    [local('style-src') && local('font-src'), 'No styles or fonts from other websites'],
    [local('img-src') && local('media-src'), 'No remote images, audio or video (so no tracking pixels)'],
    [d['object-src'] === "'none'", 'No browser plug-ins'],
    [d['form-action'] === "'none'", 'No form submissions anywhere'],
  ];
}
async function renderPrivacy() {
  const v = $('privacy-view'); if (!v) return;
  const csp = (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || '';
  const ext = externalOrigins(), act = activityList();
  let est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) {}
  const lsKeys = (() => { try { return Object.keys(localStorage).filter((k) => k.startsWith('pdfvault.')); } catch (e) { return null; } })();
  const lsBytes = lsKeys ? lsKeys.reduce((a, k) => a + k.length + (localStorage.getItem(k) || '').length, 0) * 2 : 0;
  const sw = PRIV.sw = await swInfo(), mem = memBytes();
  const st = (ok, t, s) => `<div class="pv-line ${ok === true ? 'ok' : ok === false ? 'warn' : ''}"><i class="fa-solid ${ok === true ? 'fa-circle-check' : ok === false ? 'fa-triangle-exclamation' : 'fa-circle-info'}"></i><div><b>${t}</b><small>${s}</small></div></div>`;
  const net = PRIV.net;
  v.innerHTML = `<div class="view-head"><button type="button" class="btn-icon" onclick="showView('home')" aria-label="Back to home"><i class="fa-solid fa-arrow-left"></i></button><div><h1>Privacy Center</h1><p>What PDFVault does with your documents — checked live in this browser session.</p></div></div>
  <div class="pv-grid">
   <section class="card pv-card"><h2><i class="fa-solid fa-shield-halved"></i> Local processing</h2>
     ${st(true, 'Documents are processed inside this tab', 'PDFs are read into browser memory and processed by scripts bundled with the app. There is no server component.')}
     ${net ? (net.violated ? st(true, 'Network access is blocked — verified just now', `A test request to an external address was stopped by the page’s Content Security Policy (${escapeHtml(net.blocked || 'connect-src')}). Nothing was sent.`) : st(false, 'Could not confirm network blocking', 'The self-test did not trigger a Content Security Policy report in this browser. Do not rely on this check alone.')) : st(null, 'Network self-test not run yet', 'Run it to confirm the Content Security Policy blocks external requests.')}
     <div class="pv-actions"><button type="button" class="btn-soft !py-2 text-xs" onclick="runNetTest()"><i class="fa-solid fa-vial"></i> Run network self-test</button></div>
     <details class="pv-det"><summary>What the security policy blocks</summary><ul class="pv-rules">${cspRules(csp).map(([ok, t]) => `<li><i class="fa-solid ${ok ? 'fa-circle-check' : 'fa-triangle-exclamation'}"></i><span>${t}</span></li>`).join('')}</ul></details></section>
   <section class="card pv-card"><h2><i class="fa-solid fa-plane"></i> Offline availability</h2>
     ${st(navigator.onLine ? null : true, navigator.onLine ? 'Browser reports: online' : 'Browser reports: offline', 'PDFVault does not need a connection to run its tools.')}
     ${sw.proto === 'file:' ? st(null, 'Opened from a local file', 'Every file the app needs is on your disk, so it works offline. The service worker (installable app cache) only runs when the app is served over http(s).') : sw.active && sw.cached ? st(true, `Offline cache ready (${sw.cached} files)`, 'The service worker has stored the app so it can start without a connection.' + (sw.controlling ? '' : ' Reload once so this tab is served from the cache.')) : st(false, 'Offline cache not ready', 'The service worker is not active yet. Load the app once online and reload.')}
     ${st(ext.length === 0 ? true : false, ext.length === 0 ? 'No external resources loaded in this session' : 'External origins were loaded', ext.length ? escapeHtml(ext.join(', ')) : 'Based on the browser’s resource timing for this page load; it covers scripts, styles, fonts and images.')}</section>
   <section class="card pv-card"><h2><i class="fa-solid fa-database"></i> Storage on this device</h2>
     ${st(null, 'Preferences (localStorage)', lsKeys ? `${lsKeys.length} item(s), about ${formatSize(lsBytes)}. Settings, notice acknowledgement and recent activity (tool names and times only).` : 'localStorage is unavailable in this browser.')}
     ${st(null, 'Documents in memory right now', mem ? `${formatSize(mem)} across loaded files and workflow results. Held in memory; only files you put in My Files are stored.` : 'None.')}
     ${st(null, 'Browser storage quota', est && est.quota ? `${formatSize(est.usage || 0)} used of about ${formatSize(est.quota)} (includes the offline app cache).` : 'Not reported by this browser.')}
     <div class="pv-actions"><button type="button" class="btn-soft !py-2 text-xs" onclick="clearTempData()"><i class="fa-solid fa-broom"></i> Clear temporary data</button></div>
     <div id="pv-myfiles"></div>
     <p class="pv-note">“Temporary data” = loaded documents, results and workflow files held in memory. The offline cache, settings and app files are not touched.</p></section>
   <section class="card pv-card"><h2><i class="fa-regular fa-clock"></i> Recent activity</h2>
     <label class="sw"><input type="checkbox" ${SETTINGS.rememberRecent ? 'checked' : ''} onchange="setActivityTracking(this.checked)" /><span class="sw-ui"></span><span><b>Track recently used tools</b><small>Stores only the tool and the time. Never file names or contents.</small></span></label>
     ${st(null, `${act.length} item(s) stored`, act.length ? act.map((a) => escapeHtml(toolById(a.id).name)).join(' · ') : 'Nothing recorded.')}
     <div class="pv-actions"><button type="button" class="btn-soft !py-2 text-xs" onclick="clearActivity();renderPrivacy()" ${act.length ? '' : 'disabled'}><i class="fa-solid fa-eraser"></i> Clear recent activity</button></div></section>
   <section class="card pv-card"><h2><i class="fa-solid fa-hourglass-half"></i> Automatic clean-up</h2>
     <label class="sw"><input type="checkbox" ${SETTINGS.clearAfter ? 'checked' : ''} onchange="setSetting('clearAfter',this.checked);renderPrivacy()" /><span class="sw-ui"></span><span><b>Clear loaded files after each job</b><small>Removes your documents from memory right after the result is saved.</small></span></label>
     <div class="srow"><div class="slab">Clear when idle</div><div class="seg">${[[0, 'Off'], [5, '5 min'], [15, '15 min'], [30, '30 min']].map(([m, l]) => `<button type="button" class="${SETTINGS.idleMin === m ? 'on' : ''}" aria-pressed="${SETTINGS.idleMin === m}" onclick="setSetting('idleMin',${m});renderPrivacy()">${l}</button>`).join('')}</div></div>
     <label class="sw"><input type="checkbox" ${SETTINGS.stripMeta ? 'checked' : ''} onchange="setSetting('stripMeta',this.checked);renderPrivacy()" /><span class="sw-ui"></span><span><b>Remove metadata from saved PDFs</b><small>Title, author, subject, keywords, creator, producer.</small></span></label></section>
   <section class="card pv-card"><h2><i class="fa-solid fa-scale-balanced"></i> Privacy information</h2>
     <p class="pv-note" style="margin-top:0">PDFVault is an educational, non-commercial project designed by Anagha M N with the help of Claude. It does not collect personal data. This page reports what can be observed in your browser; it cannot see outside it (for example browser extensions or your network).</p>
     <div class="pv-actions"><button type="button" class="btn-soft !py-2 text-xs" onclick="openDpdpNotice()"><i class="fa-solid fa-file-lines"></i> Read the DPDP Act notice</button><button type="button" class="btn-soft !py-2 text-xs" onclick="clearLocalData()"><i class="fa-solid fa-trash"></i> Clear all saved preferences</button></div></section>
  </div>`;
  renderPrivacyFiles();
}
async function runNetTest() { PRIV.net = await netSelfTest(); renderPrivacy(); toast(PRIV.net.violated ? 'Verified: external requests are blocked.' : 'Could not confirm blocking in this browser.', PRIV.net.violated ? 'success' : 'error'); }
async function clearTempData() {
  const mem = memBytes();
  if (!(await confirmDialog({ title: 'Clear temporary data?', message: `This removes ${mem ? formatSize(mem) + ' of ' : ''}loaded documents, results and workflow files from memory. Files you already downloaded are not affected. Settings and the offline cache are kept.`, confirmText: 'Clear now', danger: true }))) return;
  clearLoadedFiles(); try { sessionStorage.clear(); } catch (e) {} toast('Temporary data cleared.', 'success'); renderPrivacy();
}
const _clf = clearLoadedFiles;
clearLoadedFiles = function (msg) { _clf(msg); wfClearMemory(); vMemoryClear(); };
const _cld = clearLocalData;
clearLocalData = async function () {
  if (!(await confirmDialog({ title: 'Clear all saved preferences?', message: 'Removes your theme and settings, recent activity and the notice acknowledgement from this browser. The offline app cache is kept.', confirmText: 'Clear preferences', danger: true }))) return;
  Object.keys(localStorage).filter((k) => k.startsWith('pdfvault.')).forEach((k) => LS.del(k)); SETTINGS = Object.assign({}, DEFAULTS); applySettings(); renderRecent(); closeSettings();
  if (!$('privacy-view').classList.contains('hidden')) renderPrivacy(); toast('Saved preferences cleared.', 'success');
};
