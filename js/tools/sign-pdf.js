'use strict';
/* ---- signatures ---- */
function trimCanvas(src, pad = 6) {
  const ctx = src.getContext('2d');
  const { width: w, height: h } = src;
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
function buildTypedSignature(name) {
  const size = 96, font = `700 ${size}px "Dancing Script", cursive`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const w = Math.max(60, Math.ceil(probe.measureText(name).width) + 40);
  const c = document.createElement('canvas');
  c.width = w; c.height = Math.round(size * 1.7);
  const ctx = c.getContext('2d');
  ctx.font = font; ctx.fillStyle = '#1e3a8a'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(name, 20, size * 1.2);
  return trimCanvas(c, 8);
}
function currentSigCanvas() {
  const mode = $('opt-sig-mode')?.value || 'type';
  if (mode === 'type') return buildTypedSignature(($('opt-sig-name')?.value || '').trim() || 'Your Name');
  if (mode === 'draw') return sigState.drawCanvas || null;
  return sigState.imgCanvas || null;
}
function onSignModeChange(mode) {
  $('sig-type-box').classList.toggle('hidden', mode !== 'type');
  $('sig-img-box').classList.toggle('hidden', mode !== 'image');
  $('sig-draw-box')?.classList.toggle('hidden', mode !== 'draw');
  repaintStage();
}
function onSigSize(v) { sigState.w = parseFloat(v); repaintStage(); }
function placeSignature(p) {
  const sc = currentSigCanvas();
  if (!sc) { toast($('opt-sig-mode').value === 'draw' ? 'Draw your signature in the pad first.' : 'Choose a signature image first.', 'info'); return; }
  const k = stage.canvas.width / stage.canvas.height;
  const h = sigState.w * (sc.height / sc.width) * k; // normalised height
  sigState.placed = true; sigState.page = stage.page;
  sigState.x = Math.min(1 - sigState.w, Math.max(0, p.u - sigState.w / 2));
  sigState.y = Math.min(1 - h, Math.max(0, p.v - h / 2));
  repaintStage();
}
function onSigImagePicked(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  urlToImage(url).then((img) => { sigState.imgEl = img; processSigImage(); }).catch((err) => toast(err.message, 'error')).finally(() => setTimeout(() => URL.revokeObjectURL(url), 3000));
  const chk = $('opt-sig-transparent');
  if (chk) chk.onchange = processSigImage;
}
function processSigImage() {
  const img = sigState.imgEl;
  if (!img) return;
  const k = Math.min(1, 900 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  if ($('opt-sig-transparent')?.checked) {
    const d = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      const lum = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
      if (lum > 235) d.data[i + 3] = 0; else if (lum > 190) d.data[i + 3] = Math.round(d.data[i + 3] * (235 - lum) / 45);
    }
    ctx.putImageData(d, 0, 0);
  }
  sigState.imgCanvas = trimCanvas(c, 4) || c;
  repaintStage();
}
function setupDrawPad() {
  const pad = $('draw-sig-canvas');
  if (!pad) return;
  const ctx = pad.getContext('2d');
  ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let down = false;
  const pt = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.addEventListener('pointerdown', (e) => { down = true; pad.setPointerCapture(e.pointerId); const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y); ctx.stroke(); });
  pad.addEventListener('pointermove', (e) => { if (!down) return; const [x, y] = pt(e); ctx.lineTo(x, y); ctx.stroke(); });
  const up = () => { if (!down) return; down = false; sigState.drawCanvas = trimCanvas(pad, 6); repaintStage(); };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
}
function clearDrawPad() {
  const pad = $('draw-sig-canvas');
  if (!pad) return;
  pad.getContext('2d').clearRect(0, 0, pad.width, pad.height);
  sigState.drawCanvas = null;
  repaintStage();
}


RUNNERS['sign-pdf'] = async function () {
    if (!sigState.placed) throw new Error('Click on the page preview to place your signature first.');
    const sc = currentSigCanvas();
    if (!sc) throw new Error('Create a signature first.');
    const doc = await loadDoc(F0());
    await normalizeRotations(doc);
    const img = await doc.embedPng(await canvasToBytes(sc, 'image/png'));
    const apply = $('opt-sig-apply').value, pages = doc.getPages();
    const targets = apply === 'all' ? pages.map((_, i) => i) : apply === 'last' ? [pages.length - 1] : [Math.min(pages.length - 1, sigState.page - 1)];
    targets.forEach((i) => {
      const b = pageBox(pages[i]);
      const w = sigState.w * b.w, h = w * (sc.height / sc.width);
      pages[i].drawImage(img, { x: b.x + sigState.x * b.w, y: b.y + b.h - sigState.y * b.h - h, width: w, height: h });
    });
    completeJob(await doc.save(), pdfName('_signed'), 'application/pdf', `Signed ${targets.length} page(s).`);
};

