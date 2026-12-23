'use strict';
/* Navigation + view routing. Slim sticky top bar on every screen size; bottom navigation on phones. */
function confirmDialog({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const o = document.createElement('div'); o.className = 'modal-overlay open'; o.style.zIndex = 120; const last = document.activeElement;
    o.innerHTML = `<div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="cd-t" aria-describedby="cd-m"><h2 id="cd-t" style="margin-bottom:8px">${escapeHtml(title)}</h2><p id="cd-m" class="shint" style="margin:0 0 4px">${escapeHtml(message)}</p><div class="row"><button type="button" id="cd-no">Cancel</button><button type="button" id="cd-yes" class="${danger ? 'danger' : ''}">${escapeHtml(confirmText)}</button></div></div>`;
    document.body.appendChild(o); const done = (v) => { document.removeEventListener('keydown', key, true); o.remove(); if (last && last.focus) last.focus(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } else if (e.key === 'Tab') { const b = [o.querySelector('#cd-no'), o.querySelector('#cd-yes')]; const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + 2) % 2].focus(); } };
    document.addEventListener('keydown', key, true); o.querySelector('#cd-no').onclick = () => done(false); o.querySelector('#cd-yes').onclick = () => done(true); o.addEventListener('mousedown', (e) => { if (e.target === o) done(false); }); o.querySelector('#cd-no').focus();
  });
}
const NAV_ITEMS = [['home', 'Home', 'fa-house'], ['search', 'Search', 'fa-magnifying-glass'], ['workflow', 'Workflow', 'fa-diagram-project'], ['privacy', 'Privacy', 'fa-user-shield']];
function showView(v) {
  closeDrawer(); if (typeof palClose === 'function') palClose();
  if (v === 'home') { goHome(); return; }
  if (typeof stopWebcam === 'function') stopWebcam();
  currentTool = null; $('home-view').classList.add('hidden'); $('workspace-view').classList.add('hidden');
  ['workflow-view', 'privacy-view', 'files-view'].forEach((id) => $(id) && $(id).classList.toggle('hidden', id !== v + '-view'));
  document.body.dataset.view = v; navMark();
  if (v === 'workflow') wfRender(); if (v === 'privacy') renderPrivacy(); if (v === 'files') renderMyFiles();
  window.scrollTo({ top: 0, behavior: 'auto' });
}
function hideExtraViews(name) { ['workflow-view', 'privacy-view', 'files-view'].forEach((id) => $(id) && $(id).classList.add('hidden')); document.body.dataset.view = name; navMark(); }
function navMark() {
  const v = document.body.dataset.view || 'home';
  document.querySelectorAll('[data-nav]').forEach((b) => { const on = b.dataset.nav === v || (b.dataset.nav === 'home' && v === 'tool'); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
function navClick(k) { if (k === 'search') { closeDrawer(); palOpen(); } else if (k === 'settings') { closeDrawer(); openSettings(); } else showView(k); }
function closeDrawer() {}
(function init() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const k = $('tb-kbd'); if (k) k.textContent = (isMac ? '⌘' : 'Ctrl') + ' K';
  // category filter tabs live inside the home view (renderChips fills #cat-chips-m)
  const bottom = document.createElement('nav'); bottom.id = 'bottom-nav'; bottom.setAttribute('aria-label', 'Quick navigation');
  bottom.innerHTML = [['home', 'Tools', 'fa-layer-group'], ['files', 'My Files', 'fa-folder'], ['workflow', 'Workflow', 'fa-diagram-project'], ['privacy', 'Privacy', 'fa-user-shield'], ['settings', 'Settings', 'fa-gear']].map(([k2, l, ic]) => `<button type="button" class="bn-item" data-nav="${k2}" onclick="navClick('${k2}')"><i class="fa-solid ${ic}"></i><span>${l}</span></button>`).join('');
  document.body.appendChild(bottom);
  const mk = (id) => { const s = document.createElement('section'); s.id = id; s.className = 'hidden view-pad'; $('workspace-view').after(s); };
  if (!$('workflow-view')) mk('workflow-view'); mk('privacy-view'); mk('files-view');
  const _gh = goHome; goHome = function () { hideExtraViews('home'); const r = _gh.apply(this, arguments); renderRecent(); return r; };
  const _ow = openWorkspace; openWorkspace = async function () { const r = await _ow.apply(this, arguments); if (currentTool) hideExtraViews('tool'); return r; };
  const row = document.createElement('div'); row.className = 'quick-links';
  row.innerHTML = [['files', 'My Files', 'fa-folder'], ['workflow', 'Workflow', 'fa-diagram-project'], ['privacy', 'Privacy', 'fa-shield-halved']].map(([v, l, ic]) => `<button type="button" onclick="showView('${v}')"><i class="fa-solid ${ic}"></i>${l}</button>`).join('');
  const rb = $('recent-box'); if (rb) rb.before(row);
  // spotlight: soft light that follows the pointer over tool cards
  document.addEventListener('pointermove', (e) => { const c = e.target.closest && e.target.closest('.tool-card,.bento-tile'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); }, { passive: true });
  document.body.dataset.view = 'home'; navMark();
})();
