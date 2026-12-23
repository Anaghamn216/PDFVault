'use strict';
/* =========================================================================
   Interactive page stage: Sign / Redact / Edit
   Coordinates are stored normalised (0-1, origin top-left) so they map
   exactly onto the PDF page regardless of preview zoom.
   ========================================================================= */
async function initStage(first, id) {
  stage.pdf = await safeLoadPdfJs(first.buffer);
  stage.total = stage.pdf.numPages;
  stage.page = 1;
  $('preview-heading').textContent = id === 'pdf-forms' ? 'Drag on the page to add a field' : id === 'redact-pdf' ? 'Drag on the page to draw redaction boxes'
    : id === 'sign-pdf' ? 'Click the page to place your signature (drag to move it)'
    : 'Click or drag on the page to add your edits';
  $('preview-toolbar').innerHTML = `
    <button type="button" class="btn-icon" onclick="stepPreviewPage(-1)" aria-label="Previous page"><i class="fa-solid fa-chevron-left"></i></button>
    <span id="page-indicator" class="mini-pill !bg-surf2 !px-3 !py-1.5 !text-xs">Page 1 of ${stage.total}</span>
    <button type="button" class="btn-icon" onclick="stepPreviewPage(1)" aria-label="Next page"><i class="fa-solid fa-chevron-right"></i></button>`;
  const pad = id === 'sign-pdf' ? `
    <div id="sig-draw-box" class="mb-4 hidden rounded-3xl bg-surf2 p-4">
      <div class="mb-2 flex items-center justify-between px-1"><span class="text-xs font-bold">Draw your signature</span><button type="button" onclick="clearDrawPad()" class="text-xs font-bold text-brand hover:underline">Clear</button></div>
      <canvas id="draw-sig-canvas" width="600" height="180" class="w-full max-w-lg cursor-crosshair touch-none rounded-2xl border border-line bg-white"></canvas>
    </div>` : '';
  $('preview-body').innerHTML = `${pad}<div class="stage-wrap"><canvas id="stage-canvas" class="max-w-full touch-none rounded-lg bg-white shadow-lg" style="cursor:crosshair"></canvas></div>`;
  stage.canvas = $('stage-canvas');
  wireStagePointer();
  if (id === 'sign-pdf') { setupDrawPad(); document.fonts?.load('700 80px "Dancing Script"').then(repaintStage).catch(() => {}); }
  await renderStagePage();
}

async function renderStagePage() {
  const page = await stage.pdf.getPage(stage.page);
  const vp = page.getViewport({ scale: stage.S });
  const base = document.createElement('canvas');
  base.width = Math.round(vp.width); base.height = Math.round(vp.height);
  const bctx = base.getContext('2d');
  bctx.fillStyle = '#fff'; bctx.fillRect(0, 0, base.width, base.height);
  await page.render({ canvasContext: bctx, viewport: vp }).promise;
  stage.base = base;
  stage.wPt = vp.width / stage.S;
  stage.hPt = vp.height / stage.S;
  stage.canvas.width = base.width; stage.canvas.height = base.height;
  repaintStage();
}
async function stepPreviewPage(d) {
  const n = stage.page + d;
  if (n < 1 || n > stage.total) return;
  stage.page = n;
  $('page-indicator').textContent = `Page ${n} of ${stage.total}`;
  await renderStagePage();
}

/* ---- overlay painting ---- */
function drawEditItem(ctx, it, W, H, k) {
  ctx.save();
  ctx.fillStyle = it.color; ctx.strokeStyle = it.color;
  if (it.type === 'text') {
    ctx.font = `bold ${it.size * k}px Helvetica, Arial, sans-serif`;
    ctx.fillText(it.text, it.x * W, it.y * H);
  } else if (it.type === 'highlight') {
    ctx.globalAlpha = 0.4;
    ctx.fillRect(it.x * W, it.y * H, it.w * W, it.h * H);
  } else if (it.type === 'rect') {
    ctx.lineWidth = it.stroke * k;
    ctx.strokeRect(it.x * W, it.y * H, it.w * W, it.h * H);
  } else if (it.type === 'pen' && it.pts.length) {
    ctx.lineWidth = it.stroke * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    it.pts.forEach((p, i) => (i ? ctx.lineTo(p.u * W, p.v * H) : ctx.moveTo(p.u * W, p.v * H)));
    if (it.pts.length === 1) ctx.lineTo(it.pts[0].u * W + 0.1, it.pts[0].v * H);
    ctx.stroke();
  }
  ctx.restore();
}
function currentEditSettings() {
  return {
    type: $('opt-edit-tool')?.value || 'text',
    text: $('opt-edit-str')?.value || 'Text',
    size: Math.max(6, parseFloat($('opt-edit-size')?.value) || 16),
    stroke: Math.max(1, parseFloat($('opt-edit-stroke')?.value) || 2),
    color: $('opt-edit-color')?.value || '#e5322d',
  };
}
function repaintStage() {
  if (!stage.base || !stage.canvas || !currentTool) return;
  const c = stage.canvas, ctx = c.getContext('2d'), W = c.width, H = c.height, k = W / stage.wPt;
  ctx.drawImage(stage.base, 0, 0);
  const id = currentTool.id, d = stage.drag;

  if (id === 'pdf-forms') {
    ctx.strokeStyle = '#6c5cff'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(108,92,255,.14)';
    const boxes = [...(formState.added[stage.page] || [])];
    if (d && d.moved) boxes.push({ x: Math.min(d.start.u, d.cur.u), y: Math.min(d.start.v, d.cur.v), w: Math.abs(d.cur.u - d.start.u), h: Math.abs(d.cur.v - d.start.v) });
    boxes.forEach((r) => { ctx.fillRect(r.x * W, r.y * H, r.w * W, r.h * H); ctx.strokeRect(r.x * W, r.y * H, r.w * W, r.h * H); });
  } else if (id === 'redact-pdf') {
    ctx.fillStyle = '#000';
    (redactRects[stage.page] || []).forEach((r) => ctx.fillRect(r.x * W, r.y * H, r.w * W, r.h * H));
    if (d && d.moved) {
      const x = Math.min(d.start.u, d.cur.u) * W, y = Math.min(d.start.v, d.cur.v) * H;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x, y, Math.abs(d.cur.u - d.start.u) * W, Math.abs(d.cur.v - d.start.v) * H);
    }
  } else if (id === 'edit-pdf') {
    (editItems[stage.page] || []).forEach((it) => drawEditItem(ctx, it, W, H, k));
    if (d && d.moved) {
      const s = currentEditSettings();
      const live = s.type === 'pen' ? { type: 'pen', pts: d.pts, color: s.color, stroke: s.stroke }
        : { type: s.type, x: Math.min(d.start.u, d.cur.u), y: Math.min(d.start.v, d.cur.v), w: Math.abs(d.cur.u - d.start.u), h: Math.abs(d.cur.v - d.start.v), color: s.color, stroke: s.stroke };
      if (s.type !== 'text') drawEditItem(ctx, live, W, H, k);
    }
  } else if (id === 'sign-pdf' && sigState.placed && sigState.page === stage.page) {
    const sc = currentSigCanvas();
    if (sc) {
      const w = sigState.w * W, h = w * (sc.height / sc.width);
      ctx.drawImage(sc, sigState.x * W, sigState.y * H, w, h);
      ctx.save(); ctx.strokeStyle = 'rgba(108,92,255,.7)'; ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5;
      ctx.strokeRect(sigState.x * W - 4, sigState.y * H - 4, w + 8, h + 8); ctx.restore();
    }
  }
}

/* ---- pointer handling ---- */
function wireStagePointer() {
  const c = stage.canvas;
  const pos = (e) => {
    const r = c.getBoundingClientRect();
    return { u: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), v: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  c.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    c.setPointerCapture(e.pointerId);
    const p = pos(e);
    stage.drag = { start: p, cur: p, pts: [p], moved: false };
    const id = currentTool.id;
    if (id === 'sign-pdf') placeSignature(p);
    if (id === 'edit-pdf' && currentEditSettings().type === 'text') commitEditText(p);
  });
  c.addEventListener('pointermove', (e) => {
    const d = stage.drag;
    if (!d) return;
    const p = pos(e);
    d.cur = p; d.pts.push(p);
    if (Math.abs(p.u - d.start.u) + Math.abs(p.v - d.start.v) > 0.004) d.moved = true;
    if (currentTool.id === 'sign-pdf') placeSignature(p);
    else repaintStage();
  });
  const finish = () => {
    const d = stage.drag;
    stage.drag = null;
    if (!d) return;
    const id = currentTool.id;
    const x = Math.min(d.start.u, d.cur.u), y = Math.min(d.start.v, d.cur.v), w = Math.abs(d.cur.u - d.start.u), h = Math.abs(d.cur.v - d.start.v);
    if (id === 'pdf-forms') { addFormField(x, y, w, h).catch((e) => toast(e.message, 'error')); }
    else if (id === 'redact-pdf' && w > 0.006 && h > 0.004) {
      (redactRects[stage.page] ||= []).push({ x, y, w, h });
    } else if (id === 'edit-pdf') {
      const s = currentEditSettings();
      if ((s.type === 'highlight' || s.type === 'rect') && w > 0.006 && h > 0.004) (editItems[stage.page] ||= []).push({ type: s.type, x, y, w, h, color: s.color, stroke: s.stroke });
      if (s.type === 'pen' && d.pts.length > 1) (editItems[stage.page] ||= []).push({ type: 'pen', pts: d.pts, color: s.color, stroke: s.stroke });
    }
    repaintStage();
  };
  c.addEventListener('pointerup', finish);
  c.addEventListener('pointercancel', finish);
}
function commitEditText(p) {
  const s = currentEditSettings();
  (editItems[stage.page] ||= []).push({ type: 'text', x: p.u, y: p.v, text: s.text, size: s.size, color: s.color });
  repaintStage();
}
function undoEdit() { (editItems[stage.page] || []).pop(); repaintStage(); }
function clearPageEdits() { editItems[stage.page] = []; repaintStage(); }
function clearPageRedactions() { redactRects[stage.page] = []; repaintStage(); }
function onEditToolChange() {
  const t = $('opt-edit-tool').value;
  $('edit-text-wrap').classList.toggle('hidden', t !== 'text');
  $('opt-edit-color').value = t === 'highlight' ? '#ffe14d' : t === 'text' ? '#111827' : '#e5322d';
}


