'use strict';
/* Advanced PDF viewer: lazy page rendering (PDF.js), zoom, fit modes, page navigation, multi-select,
   rotate, drag-reorder thumbnails, full-screen and keyboard control. Pages render only near the viewport and
   are released when far away, so large PDFs never hold every page at full resolution. */
const V = { open: false, pdf: null, n: 0, name: '', buffer: null, source: '', zoom: 1, fit: 'width', rot: [], sel: new Set(), order: [], sizes: [], cur: 0, rendered: new Map(), seen: new Set(), anchor: null, io: null, tio: null, canReorder: false, last: null, token: 0 };
const VMAX_PX = 16 * 1024 * 1024;
const vEl = (id) => document.getElementById(id);
function vBuild() {
  if (vEl('viewer')) return;
  const d = document.createElement('div'); d.id = 'viewer'; d.className = 'viewer'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'PDF viewer');
  d.innerHTML = `<div class="v-bar" id="v-bar">
    <button type="button" class="v-b" id="v-close" aria-label="Close viewer"><i class="fa-solid fa-xmark"></i></button>
    <button type="button" class="v-b v-sidebtn" id="v-side" aria-label="Toggle thumbnails" aria-pressed="false"><i class="fa-regular fa-rectangle-list"></i></button>
    <span class="v-title" id="v-title"></span>
    <span class="v-grp"><button type="button" class="v-b" id="v-prev" aria-label="Previous page"><i class="fa-solid fa-chevron-up"></i></button><label class="v-pg"><span class="sr-only">Page number</span><input id="v-page" type="number" min="1" value="1" aria-label="Current page" /> <span>/ <b id="v-total">1</b></span></label><button type="button" class="v-b" id="v-next" aria-label="Next page"><i class="fa-solid fa-chevron-down"></i></button></span>
    <span class="v-grp"><button type="button" class="v-b" id="v-zout" aria-label="Zoom out"><i class="fa-solid fa-magnifying-glass-minus"></i></button><span class="v-zoom" id="v-zoom" aria-live="polite">100%</span><button type="button" class="v-b" id="v-zin" aria-label="Zoom in"><i class="fa-solid fa-magnifying-glass-plus"></i></button><button type="button" class="v-b v-t" id="v-fw" aria-label="Fit to width" title="Fit width"><i class="fa-solid fa-left-right"></i></button><button type="button" class="v-b v-t" id="v-fp" aria-label="Fit to page" title="Fit page"><i class="fa-solid fa-expand"></i></button></span>
    <span class="v-grp"><button type="button" class="v-b" id="v-rl" aria-label="Rotate left" title="Rotate left (Shift+R)"><i class="fa-solid fa-rotate-left"></i></button><button type="button" class="v-b" id="v-rr" aria-label="Rotate right" title="Rotate right (R)"><i class="fa-solid fa-rotate-right"></i></button></span>
    <span class="v-grp"><button type="button" class="v-b v-t" id="v-sall" aria-label="Select all pages" title="Select all"><i class="fa-regular fa-square-check"></i></button><button type="button" class="v-b v-t" id="v-snone" aria-label="Clear selection" title="Clear selection"><i class="fa-regular fa-square"></i></button><span class="v-sel" id="v-sel" aria-live="polite"></span></span>
    <button type="button" class="v-b" id="v-full" aria-label="Full screen" title="Full screen (F)"><i class="fa-solid fa-maximize"></i></button>
    <button type="button" class="v-apply hidden" id="v-apply"><i class="fa-solid fa-check"></i> Apply to tool</button></div>
    <div class="v-load" id="v-load"><i id="v-lfill"></i></div>
    <div class="v-body"><aside class="v-side" id="v-sidebar" aria-label="Page thumbnails"></aside><div class="v-scroll" id="v-scroll" tabindex="0" aria-label="Pages"></div></div>
    <div class="v-hint" id="v-hint">Click a page to select it · Ctrl/Shift for several · ← → pages · + − zoom · F full screen</div>`;
  document.body.appendChild(d);
  vEl('v-close').onclick = vClose; vEl('v-prev').onclick = () => vGo(V.cur - 1); vEl('v-next').onclick = () => vGo(V.cur + 1);
  vEl('v-page').onchange = (e) => vGo((parseInt(e.target.value, 10) || 1) - 1);
  vEl('v-zin').onclick = () => vZoomBy(1.2); vEl('v-zout').onclick = () => vZoomBy(1 / 1.2);
  vEl('v-fw').onclick = () => vFit('width'); vEl('v-fp').onclick = () => vFit('page');
  vEl('v-rl').onclick = () => vRotate(-90); vEl('v-rr').onclick = () => vRotate(90);
  vEl('v-sall').onclick = () => { V.sel = new Set(V.order); vSelUi(); }; vEl('v-snone').onclick = () => { V.sel.clear(); vSelUi(); };
  vEl('v-full').onclick = vFull; vEl('v-apply').onclick = vApply;
  vEl('v-side').onclick = () => { const s = vEl('viewer').classList.toggle('side-open'); vEl('v-side').setAttribute('aria-pressed', s); };
  vEl('v-scroll').addEventListener('scroll', () => { if (!V._raf) V._raf = requestAnimationFrame(() => { V._raf = 0; vTrackPage(); }); }, { passive: true });
  vEl('v-scroll').addEventListener('click', (e) => { const w = e.target.closest('.v-pagewrap'); if (w) vSelect(+w.dataset.o, e); });
  window.addEventListener('resize', () => { if (V.open && V.fit) vFit(V.fit, true); });
  document.addEventListener('keydown', vKey);
  document.addEventListener('fullscreenchange', () => { const f = !!document.fullscreenElement; vEl('v-full').innerHTML = `<i class="fa-solid ${f ? 'fa-minimize' : 'fa-maximize'}"></i>`; if (V.open && V.fit) setTimeout(() => vFit(V.fit, true), 60); });
}
async function openViewer({ buffer, name, source }) {
  vBuild(); if (V.open) vClose();
  V.token++; const tok = V.token;
  Object.assign(V, { open: true, buffer, name: name || 'document.pdf', source: source || '', sel: new Set(), rendered: new Map(), seen: new Set(), cur: 0, fit: 'width', anchor: null, last: document.activeElement });
  const el = vEl('viewer'); el.classList.add('open'); document.body.classList.add('v-lock');
  vEl('v-title').textContent = V.name; vEl('v-scroll').innerHTML = '<div class="v-wait"><i class="fa-solid fa-spinner fa-spin"></i> Opening…</div>'; vEl('v-sidebar').innerHTML = '';
  vEl('v-lfill').style.width = '8%'; vEl('v-scroll').focus();
  try { V.pdf = await safeLoadPdfJs(buffer); }
  catch (e) { vEl('v-scroll').innerHTML = `<div class="v-wait err"><i class="fa-solid fa-circle-exclamation"></i> ${e && e.name === 'PasswordException' ? 'This PDF is password-protected. Use Unlock PDF first.' : 'This file could not be opened as a PDF.'}</div>`; vEl('v-lfill').style.width = '0'; return; }
  if (tok !== V.token) return;
  V.n = V.pdf.numPages; V.rot = new Array(V.n).fill(0); V.order = Array.from({ length: V.n }, (_, i) => i); V.sizes = new Array(V.n).fill(null);
  const p1 = await V.pdf.getPage(1), vp = p1.getViewport({ scale: 1 }); V.sizes[0] = [vp.width, vp.height]; V.base = [vp.width, vp.height];
  V.canReorder = V.source === 'workspace' && !!currentTool && currentTool.id === 'organize-pdf';
  const applyOk = V.source === 'workspace' && currentTool && ['organize-pdf', 'rotate-pdf', 'remove-pages', 'extract-pages'].includes(currentTool.id);
  vEl('v-apply').classList.toggle('hidden', !applyOk);
  vEl('v-apply').innerHTML = `<i class="fa-solid fa-check"></i> ${applyOk ? { 'organize-pdf': 'Apply order & rotation', 'rotate-pdf': 'Apply rotation', 'remove-pages': 'Mark selected for removal', 'extract-pages': 'Use selected pages' }[currentTool.id] : ''}`;
  vEl('v-total').textContent = V.n; vEl('v-page').max = V.n;
  vLayout(); vFit('width', true); vThumbs(); vSelUi(); vEl('v-lfill').style.width = '15%';
}
function vPageSize(o) { const s = V.sizes[o] || V.base, r = ((V.rot[o] % 360) + 360) % 360; return r % 180 ? [s[1], s[0]] : [s[0], s[1]]; }
function vLayout() {
  const sc = vEl('v-scroll'); sc.innerHTML = '';
  if (V.io) V.io.disconnect();
  V.io = new IntersectionObserver((ents) => { for (const e of ents) { const o = +e.target.dataset.o; if (e.isIntersecting) vRender(o); else vRelease(o); } }, { root: sc, rootMargin: '900px 0px' });
  const frag = document.createDocumentFragment();
  V.order.forEach((o, pos) => { const w = document.createElement('div'); w.className = 'v-pagewrap'; w.dataset.o = o; w.dataset.pos = pos; w.id = 'vp-' + o; w.setAttribute('aria-label', 'Page ' + (pos + 1)); const [pw, ph] = vPageSize(o); w.style.width = Math.round(pw * V.zoom) + 'px'; w.style.height = Math.round(ph * V.zoom) + 'px'; w.innerHTML = `<span class="v-num">${pos + 1}</span><i class="fa-solid fa-circle-check v-tick"></i>`; frag.appendChild(w); });
  sc.appendChild(frag); sc.querySelectorAll('.v-pagewrap').forEach((w) => V.io.observe(w)); vSelUi();
}
function vRelease(o) { const r = V.rendered.get(o); if (!r) return; try { r.task && r.task.cancel(); } catch (e) {} if (r.canvas) { r.canvas.width = r.canvas.height = 0; r.canvas.remove(); } V.rendered.delete(o); }
async function vRender(o) {
  const w = vEl('vp-' + o); if (!w || V.rendered.has(o)) return;
  const entry = { canvas: null, task: null, zoom: V.zoom }; V.rendered.set(o, entry); const tok = V.token;
  try {
    const page = await V.pdf.getPage(o + 1); if (tok !== V.token || V.rendered.get(o) !== entry) return;
    const rotation = (page.rotate + V.rot[o] + 360) % 360, base = page.getViewport({ scale: 1, rotation: page.rotate });
    if (!V.sizes[o]) { V.sizes[o] = [base.width, base.height]; const [pw, ph] = vPageSize(o); w.style.width = Math.round(pw * V.zoom) + 'px'; w.style.height = Math.round(ph * V.zoom) + 'px'; }
    let scale = V.zoom * Math.min(2, window.devicePixelRatio || 1), vp = page.getViewport({ scale, rotation });
    if (vp.width * vp.height > VMAX_PX) { scale *= Math.sqrt(VMAX_PX / (vp.width * vp.height)); vp = page.getViewport({ scale, rotation }); }
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.className = 'v-canvas';
    entry.canvas = c; entry.task = page.render({ canvasContext: c.getContext('2d'), viewport: vp }); await entry.task.promise;
    if (tok !== V.token || V.rendered.get(o) !== entry) { c.width = c.height = 0; return; }
    w.insertBefore(c, w.firstChild); V.seen.add(o); vEl('v-lfill').style.width = Math.min(100, 15 + (V.seen.size / V.n) * 85) + '%';
    if (V.seen.size >= Math.min(V.n, 3)) setTimeout(() => { if (V.token === tok) vEl('v-lfill').style.opacity = '0'; }, 400);
  } catch (e) { if (!(e && e.name === 'RenderingCancelledException')) { V.rendered.delete(o); } }
}
function vFit(mode, silent) {
  V.fit = mode; const sc = vEl('v-scroll'), [pw, ph] = vPageSize(V.order[V.cur] ?? 0), padX = 32, padY = 32;
  const zw = (sc.clientWidth - padX) / pw, zh = (sc.clientHeight - padY) / ph;
  vSetZoom(mode === 'width' ? zw : Math.min(zw, zh), silent, true);
  vEl('v-fw').classList.toggle('on', mode === 'width'); vEl('v-fp').classList.toggle('on', mode === 'page');
}
function vZoomBy(f) { V.fit = null; vEl('v-fw').classList.remove('on'); vEl('v-fp').classList.remove('on'); vSetZoom(V.zoom * f); }
function vSetZoom(z, silent, keepFit) {
  z = Math.max(0.25, Math.min(4, z || 1)); if (!keepFit) V.fit = V.fit; if (Math.abs(z - V.zoom) < 0.001 && silent) return;
  const sc = vEl('v-scroll'), anchor = V.cur; V.zoom = z; vEl('v-zoom').textContent = Math.round(z * 100) + '%';
  V.rendered.forEach((_, o) => vRelease(o)); vLayout(); vGo(anchor, true);
}
function vGo(pos, instant) {
  pos = Math.max(0, Math.min(V.n - 1, pos | 0)); V.cur = pos; const o = V.order[pos], w = vEl('vp-' + o);
  if (w) vEl('v-scroll').scrollTo({ top: w.offsetTop - 12, behavior: instant || SETTINGS.reduce ? 'auto' : 'smooth' });
  vEl('v-page').value = pos + 1; vThumbMark();
}
function vTrackPage() {
  const sc = vEl('v-scroll'), mid = sc.scrollTop + sc.clientHeight * 0.4; let best = V.cur;
  const ws = sc.children; for (let i = 0; i < ws.length; i++) { const w = ws[i]; if (!w.dataset || w.dataset.pos == null) continue; if (w.offsetTop + w.offsetHeight >= mid) { best = +w.dataset.pos; break; } }
  if (best !== V.cur) { V.cur = best; vEl('v-page').value = best + 1; vThumbMark(); }
}
function vSelect(o, e) {
  const pos = V.order.indexOf(o);
  if (e && e.shiftKey && V.anchor != null) { const a = V.order.indexOf(V.anchor), [lo, hi] = a < pos ? [a, pos] : [pos, a]; for (let i = lo; i <= hi; i++) V.sel.add(V.order[i]); }
  else { if (V.sel.has(o)) V.sel.delete(o); else V.sel.add(o); V.anchor = o; }
  vSelUi();
}
function vSelUi() {
  document.querySelectorAll('.v-pagewrap').forEach((w) => w.classList.toggle('sel', V.sel.has(+w.dataset.o)));
  document.querySelectorAll('.v-th').forEach((w) => w.classList.toggle('sel', V.sel.has(+w.dataset.o)));
  const s = vEl('v-sel'); if (s) s.textContent = V.sel.size ? V.sel.size + ' selected' : '';
}
function vRotate(d) {
  const targets = V.sel.size ? [...V.sel] : V.order; targets.forEach((o) => { V.rot[o] = (((V.rot[o] + d) % 360) + 360) % 360; });
  V.rendered.forEach((_, o) => vRelease(o)); vLayout(); vThumbs(); vGo(V.cur, true);
  toast(`Rotated ${V.sel.size ? V.sel.size + ' selected page(s)' : 'all pages'} (preview${V.source === 'workspace' ? ' — press Apply to use it' : ''}).`, 'info');
}
function vThumbs() {
  const sb = vEl('v-sidebar'); sb.innerHTML = ''; if (V.tio) V.tio.disconnect();
  V.tio = new IntersectionObserver((ents) => ents.forEach(async (e) => { if (!e.isIntersecting) return; const t = e.target; V.tio.unobserve(t); const o = +t.dataset.o; try { const page = await V.pdf.getPage(o + 1); const vp = page.getViewport({ scale: 0.22, rotation: (page.rotate + V.rot[o] + 360) % 360 }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; t.querySelector('.v-th-i').replaceChildren(c); } catch (er) {} }), { root: sb, rootMargin: '300px' });
  V.order.forEach((o, pos) => { const t = document.createElement('div'); t.className = 'v-th'; t.dataset.o = o; t.dataset.pos = pos; t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-label', 'Go to page ' + (pos + 1)); t.draggable = V.canReorder; t.innerHTML = `<div class="v-th-i"><i class="fa-regular fa-file"></i></div><span>${pos + 1}</span>`;
    t.onclick = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) vSelect(o, e); else { vGo(pos); if (innerWidth < 760) vEl('viewer').classList.remove('side-open'); } };
    t.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); vGo(pos); } };
    if (V.canReorder) { t.ondragstart = (e) => { V.dragO = o; e.dataTransfer.setData('text/plain', String(o)); t.classList.add('dragging'); }; t.ondragend = () => t.classList.remove('dragging'); t.ondragover = (e) => { e.preventDefault(); t.classList.add('over'); }; t.ondragleave = () => t.classList.remove('over');
      t.ondrop = (e) => { e.preventDefault(); const from = V.order.indexOf(V.dragO), to = V.order.indexOf(o); if (from < 0 || from === to) return; V.order.splice(to, 0, V.order.splice(from, 1)[0]); V.rendered.forEach((_, k) => vRelease(k)); vLayout(); vThumbs(); vGo(to, true); }; }
    sb.appendChild(t); V.tio.observe(t); });
  vThumbMark(); vSelUi();
}
function vThumbMark() { document.querySelectorAll('.v-th').forEach((t) => t.classList.toggle('cur', +t.dataset.pos === V.cur)); const c = document.querySelector('.v-th.cur'); if (c) c.scrollIntoView({ block: 'nearest' }); }
function vFull() { const el = vEl('viewer'); if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => toast('Full screen is not available in this browser.', 'info')); else toast('Full screen is not available in this browser.', 'info'); }
function vApply() {
  if (!currentTool || V.source !== 'workspace') return; const id = currentTool.id;
  if (id === 'organize-pdf') { const byIdx = new Map(pageItems.map((p) => [p.index, p])); pageItems = V.order.map((o) => { const p = byIdx.get(o); return Object.assign({}, p, { rotation: (p.rotation + V.rot[o]) % 360 }); }); }
  else if (id === 'rotate-pdf') pageItems.forEach((p) => { p.rotation = (p.rotation + V.rot[p.index]) % 360; });
  else if (id === 'remove-pages') V.sel.forEach((o) => { const p = pageItems.find((x) => x.index === o); if (p) p.deleted = true; });
  else if (id === 'extract-pages') { if (!V.sel.size) { toast('Select at least one page first.', 'error'); return; } pageItems.forEach((p) => { p.selected = V.sel.has(p.index); }); }
  renderPageThumbGrid(); toast('Applied to the tool — review it and run when ready.', 'success'); vClose();
}
function vKey(e) {
  if (!V.open) return; const t = e.target; if (t && t.tagName === 'INPUT') { if (e.key === 'Enter') t.blur(); return; }
  const k = e.key;
  if (k === 'Escape') { if (!document.fullscreenElement) { e.preventDefault(); vClose(); } }
  else if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); vGo(V.cur + 1); } else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); vGo(V.cur - 1); }
  else if (k === 'Home') { e.preventDefault(); vGo(0); } else if (k === 'End') { e.preventDefault(); vGo(V.n - 1); }
  else if (k === '+' || k === '=') { e.preventDefault(); vZoomBy(1.2); } else if (k === '-') { e.preventDefault(); vZoomBy(1 / 1.2); } else if (k === '0') { e.preventDefault(); vFit('width'); }
  else if (k.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); vFull(); }
  else if (k.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); vRotate(e.shiftKey ? -90 : 90); }
  else if (k === ' ' && t === vEl('v-scroll')) { e.preventDefault(); vSelect(V.order[V.cur], e); }
  else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') { e.preventDefault(); V.sel = new Set(V.order); vSelUi(); }
}
function vClose() {
  if (!V.open) return; V.open = false; V.token++; if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (V.io) V.io.disconnect(); if (V.tio) V.tio.disconnect(); V.rendered.forEach((_, o) => vRelease(o)); V.rendered.clear();
  try { V.pdf && V.pdf.destroy(); } catch (e) {} V.pdf = null; V.buffer = null;
  vEl('viewer').classList.remove('open', 'side-open'); document.body.classList.remove('v-lock'); vEl('v-scroll').innerHTML = ''; vEl('v-sidebar').innerHTML = ''; vEl('v-lfill').style.opacity = '1';
  if (V.last && V.last.focus) V.last.focus();
}
function vMemoryClear() { if (V.open) vClose(); }
/* entry point from the workspace preview card */
const _buildPreviewStage = buildPreviewStage;
buildPreviewStage = async function () {
  const r = await _buildPreviewStage.apply(this, arguments);
  try {
    const f = loadedFiles[0], tb = $('preview-toolbar');
    if (f && extOf(f.name) === 'pdf' && !f.encrypted && tb && !$('viewer-open-btn') && currentTool && !['scan-to-pdf', 'html-to-pdf'].includes(currentTool.id)) {
      const b = document.createElement('button'); b.type = 'button'; b.id = 'viewer-open-btn'; b.className = 'btn-soft !py-1.5 !px-3 text-xs'; b.innerHTML = '<i class="fa-solid fa-expand"></i> Open viewer';
      b.onclick = () => openViewer({ buffer: loadedFiles[0].buffer, name: loadedFiles[0].name, source: 'workspace' }); tb.appendChild(b);
    }
  } catch (e) {}
  return r;
};
