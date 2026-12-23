'use strict';
/* Global command palette (Ctrl/Cmd + K). Works entirely offline from the local TOOLS registry. */
const PAL = { open: false, items: [], sel: 0, q: '', last: null };
function palActions() {
  return [
    { kind: 'action', id: 'workflow', name: 'PDF Workflow', desc: 'Chain several tools into one automatic pipeline.', icon: 'fa-diagram-project', cat: 'Pages', run: () => showView('workflow') },
    { kind: 'action', id: 'privacy', name: 'Privacy Center', desc: 'See what stays on your device and manage local data.', icon: 'fa-user-shield', cat: 'Pages', run: () => showView('privacy') },
    { kind: 'action', id: 'settings', name: 'Settings', desc: 'Theme, font, background, privacy and behaviour.', icon: 'fa-gear', cat: 'Actions', run: () => openSettings() },
    { kind: 'action', id: 'theme', name: 'Toggle light / dark mode', desc: 'Switch the colour mode.', icon: 'fa-circle-half-stroke', cat: 'Actions', run: () => toggleTheme() },
    { kind: 'action', id: 'home', name: 'Home — all tools', desc: 'Go back to the tool directory.', icon: 'fa-house', cat: 'Pages', run: () => showView('home') },
  ];
}
function palScore(it, q) {
  const n = it.name.toLowerCase(), d = (it.desc || '').toLowerCase(), k = (it.kw || '').toLowerCase(), c = (it.cat || '').toLowerCase();
  let s = 0;
  for (const w of q.split(/\s+/).filter(Boolean)) {
    let ws = 0;
    if (n.startsWith(w)) ws = 100; else if (n.split(/[\s-]/).some((x) => x.startsWith(w))) ws = 80; else if (n.includes(w)) ws = 60;
    else if (k.split(/\s+/).some((x) => x.startsWith(w))) ws = 45; else if (k.includes(w)) ws = 35; else if (c.includes(w)) ws = 25; else if (d.includes(w)) ws = 15;
    else { let i = 0; for (const ch of n) if (ch === w[i]) i++; if (i === w.length && w.length > 2) ws = 8; }
    if (!ws) return 0; s += ws;
  }
  return s;
}
function palList(q) {
  const tools = TOOLS.map((t) => ({ kind: 'tool', id: t.id, name: t.name, desc: t.desc, icon: t.icon, cat: categoryTitle(t.cat), kw: TOOL_KEYWORDS[t.id] || '', run: () => openWorkspace(t.id) }));
  const all = tools.concat(palActions().map((a) => Object.assign({ kw: a.id === 'workflow' ? 'pipeline chain automate multiple steps batch' : a.id === 'privacy' ? 'data storage clear offline network' : a.id === 'settings' ? 'preferences font theme' : '' }, a)));
  q = q.trim().toLowerCase();
  if (!q) {
    const rec = activityList().map((a) => all.find((x) => x.kind === 'tool' && x.id === a.id)).filter(Boolean).slice(0, 5);
    return { recent: rec, rest: all.filter((x) => !rec.includes(x)) };
  }
  return { results: all.map((x) => [x, palScore(x, q)]).filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1]).map((p) => p[0]) };
}
function palRender() {
  const body = $('pal-list'), r = palList(PAL.q);
  let html = '', n = 0; PAL.items = [];
  const row = (it) => { PAL.items.push(it); const i = n++; return `<li role="option" id="pal-opt-${i}" aria-selected="${i === PAL.sel}" class="pal-row ${i === PAL.sel ? 'on' : ''}" data-i="${i}"><span class="pal-ic"><i class="fa-solid ${it.icon}"></i></span><span class="pal-tx"><b>${escapeHtml(it.name)}</b><small>${escapeHtml(it.desc)}</small></span><span class="pal-cat">${escapeHtml(it.cat)}</span></li>`; };
  if (r.results) {
    if (!r.results.length) { body.innerHTML = `<li class="pal-empty"><i class="fa-solid fa-magnifying-glass"></i><b>No tools match “${escapeHtml(PAL.q)}”</b><small>Try a simpler word such as <i>merge</i>, <i>compress</i>, <i>word</i> or <i>sign</i> — or browse by category.</small><span class="pal-chips">${CATEGORIES.map((c) => `<button type="button" onclick="palClose();filterCategory('${c.id}');showView('home')">${c.title}</button>`).join('')}</span></li>`; $('pal-count').textContent = 'No results'; return; }
    html = r.results.map(row).join('');
  } else {
    if (r.recent.length) html += '<li class="pal-h">Recently used</li>' + r.recent.map(row).join('');
    html += '<li class="pal-h">All tools &amp; pages</li>' + r.rest.map(row).join('');
  }
  body.innerHTML = html; $('pal-count').textContent = PAL.items.length + (PAL.items.length === 1 ? ' result' : ' results');
  const inp = $('pal-input'); inp.setAttribute('aria-activedescendant', 'pal-opt-' + PAL.sel);
  const el = $('pal-opt-' + PAL.sel); if (el) el.scrollIntoView({ block: 'nearest' });
}
function palOpen() {
  if (PAL.open) return; PAL.open = true; PAL.last = document.activeElement; PAL.q = ''; PAL.sel = 0;
  $('pal-overlay').classList.add('open'); const i = $('pal-input'); i.value = ''; palRender(); i.focus();
}
function palClose() { if (!PAL.open) return; PAL.open = false; $('pal-overlay').classList.remove('open'); if (PAL.last && PAL.last.focus) PAL.last.focus(); }
function palChoose(i) { const it = PAL.items[i]; if (!it) return; palClose(); setTimeout(() => it.run(), 0); }
(function init() {
  const o = document.createElement('div'); o.id = 'pal-overlay'; o.className = 'modal-overlay pal-overlay';
  o.innerHTML = `<div class="pal-box" role="dialog" aria-modal="true" aria-label="Search tools"><div class="pal-top"><i class="fa-solid fa-magnifying-glass"></i><input id="pal-input" type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" autocomplete="off" spellcheck="false" placeholder="Search tools, pages and actions…" aria-label="Search tools" /><kbd>Esc</kbd></div><ul id="pal-list" role="listbox" class="pal-list"></ul><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span id="pal-count"></span></div></div>`;
  document.body.appendChild(o);
  o.addEventListener('mousedown', (e) => { if (e.target === o) palClose(); });
  $('pal-list').addEventListener('click', (e) => { const li = e.target.closest('.pal-row'); if (li) palChoose(+li.dataset.i); });
  $('pal-list').addEventListener('mousemove', (e) => { const li = e.target.closest('.pal-row'); if (li && +li.dataset.i !== PAL.sel) { PAL.sel = +li.dataset.i; document.querySelectorAll('.pal-row').forEach((r) => { r.classList.toggle('on', +r.dataset.i === PAL.sel); r.setAttribute('aria-selected', +r.dataset.i === PAL.sel); }); } });
  $('pal-input').addEventListener('input', (e) => { PAL.q = e.target.value; PAL.sel = 0; palRender(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); PAL.open ? palClose() : palOpen(); return; }
    if (!PAL.open) return;
    if (e.key === 'Escape') { e.preventDefault(); palClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); PAL.sel = Math.min(PAL.items.length - 1, PAL.sel + 1); palRender(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); PAL.sel = Math.max(0, PAL.sel - 1); palRender(); }
    else if (e.key === 'Enter') { e.preventDefault(); palChoose(PAL.sel); }
    else if (e.key === 'Tab') { e.preventDefault(); $('pal-input').focus(); }
  });
  // homepage search: shortcut hint button next to the existing filter box
  const si = $('tool-search') || document.querySelector('#home-view input[type=search], #home-view input[type=text]');
  if (si && si.parentElement) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pal-hint'; b.setAttribute('aria-label', 'Open command palette'); b.innerHTML = '<kbd>' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl') + '</kbd><kbd>K</kbd>'; b.onclick = palOpen; si.parentElement.style.position = 'relative'; si.parentElement.appendChild(b); }
})();
