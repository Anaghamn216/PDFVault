'use strict';
/* PDFVault settings: appearance (mode, colour theme, font, size, background, corners, contrast),
   behaviour, privacy, and data tools. Everything is stored locally in this browser only. */
const APP_VERSION = '8.1'; // shown in Settings; change it together with CACHE in sw.js
const THEMES = {
  signal: ['Signal', '#047857', '#0d9488'], ultramarine: ['Ultramarine', '#2563eb', '#7c3aed'], ember: ['Ember', '#ea580c', '#e11d48'],
  orchid: ['Orchid', '#a21caf', '#db2777'], citron: ['Citron', '#4d7c0f', '#16a34a'], mono: ['Mono', '#18181b', '#52525b'],
  bos: ['Institute', '#5b218c', '#7a1c3e'],
  aurora: ['Aurora', '#0d9488', '#7c3aed'], sunset: ['Sunset', '#f97316', '#ec4899'], ocean: ['Ocean', '#0284c7', '#2563eb'],
};
const FONTS = { inter: 'Inter (default)', system: 'System UI', serif: 'Serif (Georgia)', mono: 'Monospace', readable: 'Easy-read (Verdana)' };
const BGS = { spotlight: 'Colour mesh', grid: 'Fine grid', dots: 'Dots', aurora: 'Slow aurora', noise: 'Film grain', plain: 'Plain' };
const TINTS = { lavender: ['Lavender', '240 234 250', '19 14 33'], white: ['White', '255 255 255', '10 10 12'], sky: ['Sky', '228 242 253', '8 20 33'], mint: ['Mint', '228 246 236', '8 24 18'], peach: ['Peach', '255 238 227', '31 18 11'], rose: ['Rose', '253 232 238', '32 13 21'], sand: ['Sand', '246 241 228', '24 21 12'], slate: ['Slate', '230 234 241', '15 23 36'] };
const DEFAULTS = { tint: 'lavender', mode: 'system', theme: 'bos', font: 'inter', size: 100, bg: 'spotlight', corners: 'rounded', contrast: false, reduce: false, compact: false,
  autoDownload: true, rememberRecent: true, warnLeave: true, clearAfter: false, idleMin: 0, stripMeta: false };
let SETTINGS = Object.assign({}, DEFAULTS);
try { Object.assign(SETTINGS, JSON.parse(LS.get('pdfvault.settings') || '{}')); } catch (e) {}
if (!THEMES[SETTINGS.theme]) SETTINGS.theme = DEFAULTS.theme;
if (!BGS[SETTINGS.bg]) SETTINGS.bg = DEFAULTS.bg;
if (!TINTS[SETTINGS.tint]) SETTINGS.tint = DEFAULTS.tint;
function saveSettings() { LS.set('pdfvault.settings', JSON.stringify(SETTINGS)); }
function effectiveMode() { return SETTINGS.mode === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : SETTINGS.mode; }
function applySettings() {
  const r = document.documentElement, S = SETTINGS, mode = effectiveMode();
  r.dataset.mode = mode; r.dataset.accent = THEMES[S.theme] ? S.theme : 'bos'; r.dataset.font = S.font; r.dataset.bg = 'plain'; r.dataset.tint = TINTS[S.tint] ? S.tint : 'lavender'; r.dataset.corners = S.corners;
  r.dataset.theme = mode; // legacy hook
  r.style.fontSize = (S.size || 100) + '%';
  r.classList.toggle('hc', !!S.contrast); r.classList.toggle('reduce-motion', !!S.reduce); r.classList.toggle('compact', !!S.compact);
  const b = $('theme-btn'); if (b) { b.innerHTML = '<i class="fa-solid ' + (mode === 'dark' ? 'fa-sun' : 'fa-moon') + '"></i>'; b.setAttribute('aria-label', mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'); }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = `rgb(${TINTS[r.dataset.tint][mode === 'dark' ? 2 : 1].split(' ').join(',')})`;
  armIdle();
}
function setSetting(k, v) { SETTINGS[k] = v; saveSettings(); applySettings(); if (k === 'rememberRecent') renderRecent(); }
function toggleTheme() { setSetting('mode', effectiveMode() === 'dark' ? 'light' : 'dark'); if ($('settings-overlay').classList.contains('open')) renderSettings(); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (SETTINGS.mode === 'system') applySettings(); });

/* ----- theme picker (Settings and the palette button in the header) ----- */
function themePickerHtml(after) {
  const mode = effectiveMode();
  return `<div style="width:100%"><div class="theme-h" style="margin-top:0">Background</div><div class="tints">${Object.entries(TINTS).map(([k, [n, l, d]]) => `<button type="button" class="tint ${SETTINGS.tint === k ? 'on' : ''}" aria-pressed="${SETTINGS.tint === k}" onclick="setSetting('tint','${k}');${after}"><span style="background:rgb(${(mode === 'dark' ? d : l).split(' ').join(',')})"></span>${n}</button>`).join('')}</div>
    <div class="theme-h">Accent colour</div><div class="swatches">${Object.entries(THEMES).map(([k, [n, a]]) => `<button type="button" class="swatch ${SETTINGS.theme === k ? 'on' : ''}" aria-pressed="${SETTINGS.theme === k}" onclick="setSetting('theme','${k}');${after}"><span style="background:${a}"></span>${n}</button>`).join('')}</div></div>`;
}
function themeSheetHtml() {
  return `<div class="theme-h" style="margin-top:0">Mode</div><div class="seg">${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" class="${SETTINGS.mode === v ? 'on' : ''}" onclick="setSetting('mode','${v}');refreshThemeSheet()">${l}</button>`).join('')}</div><div style="height:14px"></div>${themePickerHtml('refreshThemeSheet()')}`;
}
function openThemes() { dialog('Theme', `<div id="theme-sheet">${themeSheetHtml()}</div>`); }
function refreshThemeSheet() { const el = $('theme-sheet'); if (el) el.innerHTML = themeSheetHtml(); }

/* ----- dialog ----- */
const TABS = [['look', 'Appearance', 'fa-palette'], ['behave', 'Behaviour', 'fa-sliders'], ['privacy', 'Privacy', 'fa-user-shield'], ['data', 'Data', 'fa-database']];
let _tab = 'look', _setLast;
const seg = (key, opts) => '<div class="seg" role="group">' + opts.map(([v, l]) => `<button type="button" class="${SETTINGS[key] === v ? 'on' : ''}" aria-pressed="${SETTINGS[key] === v}" onclick="setSetting('${key}',${typeof v === 'number' ? v : `'${v}'`});renderSettings()">${l}</button>`).join('') + '</div>';
const sw = (key, label, hint) => `<label class="sw"><input type="checkbox" ${SETTINGS[key] ? 'checked' : ''} onchange="setSetting('${key}',this.checked);renderSettings()" /><span class="sw-ui"></span><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span></label>`;
const row = (label, ctl) => `<div class="srow"><div class="slab">${label}</div>${ctl}</div>`;
function renderSettings() {
  $('set-tabs').innerHTML = TABS.map(([id, l, ic]) => `<button type="button" role="tab" aria-selected="${_tab === id}" class="${_tab === id ? 'on' : ''}" onclick="_tab='${id}';renderSettings()"><i class="fa-solid ${ic}"></i> ${l}</button>`).join('');
  let h = '';
  if (_tab === 'look') {
    h += row('Mode', seg('mode', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]));
    h += '<div class="srow">' + themePickerHtml('renderSettings()') + '</div>';
    h += row('Interface font', '<select id="set-font" onchange="setSetting(\'font\',this.value)">' + Object.entries(FONTS).map(([k, n]) => `<option value="${k}" ${SETTINGS.font === k ? 'selected' : ''}>${n}</option>`).join('') + '</select>');
    h += row(`Text size <b id="size-val">${SETTINGS.size}%</b>`, `<input type="range" min="85" max="135" step="5" value="${SETTINGS.size}" oninput="$('size-val').textContent=this.value+'%';setSetting('size',+this.value)" aria-label="Text size" />`);
    h += row('Corners', seg('corners', [['sharp', 'Sharp'], ['rounded', 'Rounded'], ['pill', 'Extra round']]));
    h += sw('contrast', 'High contrast', 'Stronger text and borders for easier reading') + sw('compact', 'Compact layout', 'Tighter spacing to fit more on screen') + sw('reduce', 'Reduce motion', 'Turns off animations and transitions');
  } else if (_tab === 'behave') {
    h += sw('autoDownload', 'Download automatically when finished', 'Off = use the Download button in the result panel') + sw('rememberRecent', 'Remember recently used tools', 'Shown on the home screen (tool names only)') + sw('warnLeave', 'Warn before leaving with files loaded', 'Prevents losing work by accident');
  } else if (_tab === 'privacy') {
    h += sw('clearAfter', 'Clear loaded files after each job', 'Frees memory and removes your documents from the page right after saving') + sw('stripMeta', 'Remove metadata from saved PDFs', 'Strips title, author, subject, keywords, creator and producer (creation and modified dates are kept; not applied to Protect PDF)');
    h += row('Auto-clear when idle', seg('idleMin', [[0, 'Off'], [5, '5 min'], [15, '15 min'], [30, '30 min']]));
    h += '<p class="shint"><i class="fa-solid fa-lock"></i> PDFVault never uploads anything. Files stay in memory, except those you keep in My Files on this device.</p><div class="row"><button type="button" onclick="closeSettings();openDpdpNotice()">Read DPDP privacy notice</button></div>';
  } else {
    let n = 0; try { n = Object.keys(localStorage).filter((k) => k.startsWith('pdfvault.')).length; } catch (e) {}
    h += `<p class="shint">${n} small preference item(s) stored in this browser. Documents are stored only if you put them in My Files.</p><div class="row"><button type="button" onclick="exportSettings()"><i class="fa-solid fa-file-export"></i> Export settings</button><button type="button" onclick="$('set-import').click()"><i class="fa-solid fa-file-import"></i> Import settings</button><input id="set-import" type="file" accept=".json,application/json" class="hidden" onchange="importSettings(this.files[0])" /></div>`;
    h += '<div class="row"><button type="button" onclick="resetSettings()"><i class="fa-solid fa-rotate-left"></i> Restore defaults</button><button type="button" class="danger" onclick="clearLocalData()"><i class="fa-solid fa-trash"></i> Clear all saved data</button></div>';
  }
  h += `<p class="shint" id="app-version" style="text-align:center">PDFVault · App Version ${APP_VERSION}</p>`;
  $('settings-body').innerHTML = h;
}
function openSettings() { _setLast = document.activeElement; renderSettings(); $('settings-overlay').classList.add('open'); $('set-close').focus(); }
function closeSettings() { $('settings-overlay').classList.remove('open'); if (_setLast && _setLast.focus) _setLast.focus(); }
document.addEventListener('keydown', (e) => {
  const o = $('settings-overlay'); if (!o.classList.contains('open')) return;
  if (e.key === 'Escape') closeSettings();
  if (e.key === 'Tab') { const f = [...o.querySelectorAll('button,select,input[type=range],input[type=checkbox]')].filter((x) => x.offsetParent); if (!f.length) return;
    const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
});
$('settings-overlay').addEventListener('click', (e) => { if (e.target.id === 'settings-overlay') closeSettings(); });
function exportSettings() { downloadBlob(new Blob([JSON.stringify(SETTINGS, null, 2)], { type: 'application/json' }), 'pdfvault-settings.json'); }
async function importSettings(f) {
  if (!f) return;
  try { const o = JSON.parse(await f.text()); const ok = {}; Object.keys(DEFAULTS).forEach((k) => { if (k in o && typeof o[k] === typeof DEFAULTS[k]) ok[k] = o[k]; });
    if (ok.theme && !THEMES[ok.theme]) delete ok.theme; if (ok.font && !FONTS[ok.font]) delete ok.font; if (ok.bg && !BGS[ok.bg]) delete ok.bg; if (ok.tint && !TINTS[ok.tint]) delete ok.tint;
    SETTINGS = Object.assign({}, DEFAULTS, ok); saveSettings(); applySettings(); renderSettings(); toast('Settings imported.', 'success'); }
  catch (e) { toast('That file is not a valid PDFVault settings file.', 'error'); }
}
function resetSettings() { SETTINGS = Object.assign({}, DEFAULTS); saveSettings(); applySettings(); renderSettings(); toast('Defaults restored.', 'success'); }
function clearLocalData() {
  if (!confirm('Clear all PDFVault preferences, recent tools and the notice acknowledgement from this browser?')) return;
  Object.keys(localStorage).filter((k) => k.startsWith('pdfvault.')).forEach((k) => LS.del(k));
  SETTINGS = Object.assign({}, DEFAULTS); applySettings(); renderRecent(); closeSettings(); toast('All saved data cleared.', 'success');
}

/* ----- privacy / behaviour hooks ----- */
function clearLoadedFiles(msg) {
  loadedFiles = []; pageItems = []; lastResultBlob = null; scannedFrames = [];
  try { renderFilesList(); } catch (e) {}
  ['files-card', 'preview-card'].forEach((i) => $(i) && $(i).classList.add('hidden'));
  if (msg) toast(msg, 'info');
}
function afterJob() { if (SETTINGS.clearAfter) setTimeout(() => clearLoadedFiles('Files cleared from memory (privacy setting).'), 1200); }
let _idleT;
function armIdle() {
  clearTimeout(_idleT);
  if (SETTINGS.idleMin > 0) _idleT = setTimeout(() => { if (!busy) { clearLoadedFiles(); goHome(); toast('Cleared after being idle (privacy setting).', 'info'); } else armIdle(); }, SETTINGS.idleMin * 60000);
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { if (SETTINGS.idleMin > 0) armIdle(); }, { passive: true }));
window.addEventListener('beforeunload', (e) => { if (SETTINGS.warnLeave && loadedFiles.length) { e.preventDefault(); e.returnValue = ''; } });
/* optional metadata stripping on every pdf-lib save */
(function () {
  const _save = PDFDocument.prototype.save;
  PDFDocument.prototype.save = async function (o) {
    if (SETTINGS.stripMeta && !this.keepMeta) { try { const info = this.getInfoDict(); ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'].forEach((k) => info.delete(PDFName.of(k))); } catch (e) {} }
    return _save.call(this, o);
  };
})();
applySettings();
