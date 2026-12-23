'use strict';
RUNNERS['split'] = async function () {
    const mode = $('opt-split-mode').value, val = $('opt-split-val').value.trim();
    const src = await loadDoc(F0());
    const total = src.getPageCount(), nm = baseName(F0().name);
    if (mode === 'range') {
      const idx = parseRanges(val, total);
      if (!idx.length) throw new Error('No valid pages in that range.');
      const out = await PDFDocument.create();
      await copyIndices(src, out, idx);
      completeJob(await out.save(), `${nm}_split.pdf`, 'application/pdf', `Extracted ${idx.length} page(s).`);
      return;
    }
    const step = mode === 'fixed' ? Math.max(1, parseInt(val, 10) || 1) : 1;
    const zip = new JSZip();
    let part = 0;
    for (let i = 0; i < total; i += step) {
      updateProgress(10 + (i / total) * 80, `Creating part ${part + 1}…`);
      const sub = await PDFDocument.create();
      await copyIndices(src, sub, Array.from({ length: Math.min(step, total - i) }, (_, k) => i + k));
      zip.file(`${nm}_part_${String(++part).padStart(3, '0')}.pdf`, await sub.save());
    }
    completeJob(await zip.generateAsync({ type: 'arraybuffer' }), `${nm}_split.zip`, 'application/zip', `Created ${part} PDF file(s) inside a ZIP.`);
};

