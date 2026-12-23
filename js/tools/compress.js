'use strict';
/* ---- compress: recompress embedded JPEG images, keep everything else ---- */
async function recompressJpegImages(doc, quality, maxScale) {
  const ctx = doc.context;
  const NAME = (s) => PDFName.of(s);
  let changed = 0;
  const entries = Array.from(ctx.enumerateIndirectObjects());
  for (let i = 0; i < entries.length; i++) {
    const [ref, obj] = entries[i];
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(NAME('Subtype')) !== NAME('Image')) continue;
    const filter = d.lookup(NAME('Filter'));
    const isDct = filter === NAME('DCTDecode') || (filter instanceof PDFArray && filter.size() === 1 && filter.lookup(0) === NAME('DCTDecode'));
    if (!isDct || d.get(NAME('ImageMask')) || d.get(NAME('Decode')) || d.lookup(NAME('Mask')) instanceof PDFArray) continue;
    const cs = d.lookup(NAME('ColorSpace'));
    let rgbOk = cs === NAME('DeviceRGB');
    if (cs instanceof PDFArray && cs.lookup(0) === NAME('ICCBased')) { const icc = ctx.lookup(cs.get(1)); rgbOk = icc?.dict?.lookup(NAME('N'))?.asNumber?.() === 3; }
    const bytes = obj.contents;
    if (!rgbOk || bytes.length < 30000) continue;
    updateProgress(20 + (i / entries.length) * 60, 'Recompressing images…');
    try {
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const w = Math.max(1, Math.round(bmp.width * Math.min(1, maxScale))), h = Math.max(1, Math.round(bmp.height * Math.min(1, maxScale)));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      const out = await canvasToBytes(c, 'image/jpeg', quality);
      if (out.length < bytes.length * 0.92) {
        d.set(NAME('Width'), PDFNumber.of(w)); d.set(NAME('Height'), PDFNumber.of(h)); d.set(NAME('BitsPerComponent'), PDFNumber.of(8));
        ctx.assign(ref, PDFRawStream.of(d, out));
        changed++;
      }
    } catch (_) { /* skip images the browser cannot decode */ }
  }
  return changed;
}


RUNNERS['compress'] = async function () {
    const level = $('opt-compress-level').value;
    const flatten = $('opt-compress-flatten').checked;
    const cfg = { less: { q: 0.85, s: 1, rq: 0.8, rs: 2 }, recommended: { q: 0.65, s: 0.75, rq: 0.6, rs: 1.4 }, extreme: { q: 0.45, s: 0.5, rq: 0.4, rs: 1.0 } }[level];
    const orig = F0();
    const doc = await loadDoc(orig);
    updateProgress(20, 'Recompressing embedded images…');
    const n = await recompressJpegImages(doc, cfg.q, cfg.s);
    let best = await doc.save({ useObjectStreams: true });
    let how = n ? `${n} image(s) recompressed` : 'structure optimised';
    if (flatten) {
      const pdf = await safeLoadPdfJs(orig.buffer);
      const raster = await (await rasterRebuild(pdf, { quality: cfg.rq, scale: cfg.rs, progressLabel: 'Flattening' })).save();
      if (raster.byteLength < best.byteLength) { best = raster; how = 'pages flattened to images'; }
    }
    if (best.byteLength >= orig.size) {
      completeJob(orig.buffer, pdfName('_compressed'), 'application/pdf', 'This PDF is already well optimised — no smaller version was possible, so your original was kept as is.');
      return;
    }
    const pct = Math.round((1 - best.byteLength / orig.size) * 100);
    completeJob(best, pdfName('_compressed'), 'application/pdf', `Reduced ${formatSize(orig.size)} → ${formatSize(best.byteLength)} (${pct}% smaller, ${how}).`);
};

