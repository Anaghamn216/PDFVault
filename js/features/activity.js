'use strict';
/* Recent activity: stores ONLY {tool id, timestamp}. Never file names, contents or anything sensitive. */
const ACT_KEY = 'pdfvault.activity';
function activityList() {
  if (!SETTINGS.rememberRecent) return [];
  try { const a = JSON.parse(LS.get(ACT_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => x && toolById(x.id) && typeof x.t === 'number') : []; } catch (e) { return []; }
}
function recordToolUse(id) {
  if (!SETTINGS.rememberRecent || !toolById(id)) return;
  const a = activityList().filter((x) => x.id !== id); a.unshift({ id, t: Date.now() });
  LS.set(ACT_KEY, JSON.stringify(a.slice(0, 8)));
}
function relTime(t) {
  const d = new Date(t), now = new Date(), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return days === 0 ? 'Today ' + hm : days === 1 ? 'Yesterday ' + hm : days < 7 ? d.toLocaleDateString([], { weekday: 'long' }) + ' ' + hm : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}
function clearActivity(silent) { LS.del(ACT_KEY); ['pdfvault.recent', 'pdfvault.counts'].forEach((k) => LS.del(k)); renderRecent(); if (!silent) toast('Recent activity cleared.', 'success'); }
function setActivityTracking(on) { setSetting('rememberRecent', on); if (!on) clearActivity(true); renderRecent(); if (typeof renderPrivacy === 'function' && $('privacy-view') && !$('privacy-view').classList.contains('hidden')) renderPrivacy(); }
function renderRecent() {
  const box = $('recent-box'); if (!box) return;
  const a = activityList();
  const head = (extra) => `<div class="recent-head"><h2><i class="fa-regular fa-clock"></i> Recent activity</h2><span class="recent-actions">${extra}</span></div>`;
  if (!SETTINGS.rememberRecent) { box.innerHTML = head('') + `<div class="empty-card"><i class="fa-solid fa-eye-slash"></i><div><b>Activity tracking is off</b><small>Nothing is being recorded. Only tool names and times are ever stored — never documents.</small></div><button type="button" class="btn-soft !py-2 text-xs" onclick="setActivityTracking(true)">Turn on</button></div>`; return; }
  if (!a.length) { box.innerHTML = ''; return; }
  box.innerHTML = head(`<button type="button" class="link-btn" onclick="clearActivity()">Clear</button><button type="button" class="link-btn" onclick="setActivityTracking(false)">Turn off</button>`) +
    `<div class="recent-grid">${a.map((x) => { const t = toolById(x.id); return `<button type="button" class="recent-item" onclick="openWorkspace('${x.id}')"><span class="ri-ic cat-${t.cat}"><i class="fa-solid ${t.icon}"></i></span><span class="ri-tx"><b>${escapeHtml(t.name)}</b><small>${relTime(x.t)}</small></span><i class="fa-solid fa-arrow-right ri-go"></i></button>`; }).join('')}</div>`;
}
window.addEventListener('load', renderRecent);
