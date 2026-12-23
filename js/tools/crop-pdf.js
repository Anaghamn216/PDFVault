'use strict';
/* ---- crop preview ---- */
const cropState = { base: null, canvas: null, wPt: 0, hPt: 0 };
async function initCropPreview(first) {
  $('preview-heading').textContent = 'Crop preview — the shaded area is removed';
  const pdf = await safeLoadPdfJs(first.buffer);
  const { canvas } = await renderPageToCanvas(pdf, 1, 1.1);
  const page = await pdf.getPage(1);
  const vp1 = page.getViewport({ scale: 1 });
  cropState.base = canvas; cropState.wPt = vp1.width; cropState.hPt = vp1.height;
  $('preview-body').innerHTML = `<div class="stage-wrap"><canvas id="crop-canvas" class="max-w-full rounded-lg bg-white shadow-lg"></canvas></div>`;
  cropState.canvas = $('crop-canvas');
  cropState.canvas.width = canvas.width; cropState.canvas.height = canvas.height;
  updateCropPreview();
}
function updateCropPreview() {
  if (!cropState.base || !cropState.canvas) return;
  const c = cropState.canvas, ctx = c.getContext('2d');
  const k = c.width / cropState.wPt;
  const v = (id) => Math.max(0, parseFloat($(id)?.value || '0') || 0) * k;
  const t = v('opt-crop-top'), b = v('opt-crop-bottom'), l = v('opt-crop-left'), r = v('opt-crop-right');
  ctx.drawImage(cropState.base, 0, 0);
  ctx.fillStyle = 'rgba(19,21,43,.55)';
  ctx.fillRect(0, 0, c.width, t);
  ctx.fillRect(0, c.height - b, c.width, b);
  ctx.fillRect(0, t, l, c.height - t - b);
  ctx.fillRect(c.width - r, t, r, c.height - t - b);
  ctx.strokeStyle = '#6c5cff'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
  ctx.strokeRect(l, t, Math.max(0, c.width - l - r), Math.max(0, c.height - t - b));
  ctx.setLineDash([]);
}


RUNNERS['crop-pdf'] = async function () {
    const v = (s) => Math.max(0, parseFloat($('opt-crop-' + s).value) || 0);
    const [t, bm, l, r] = [v('top'), v('bottom'), v('left'), v('right')];
    const doc = await loadDoc(F0());
    await normalizeRotations(doc);
    doc.getPages().forEach((p) => {
      const b = pageBox(p);
      if (l + r > b.w - 40 || t + bm > b.h - 40) throw new Error('Those margins would remove (almost) the entire page.');
      p.setCropBox(b.x + l, b.y + bm, b.w - l - r, b.h - t - bm);
    });
    completeJob(await doc.save(), pdfName('_cropped'), 'application/pdf', 'Cropped the margins on every page.');
};

