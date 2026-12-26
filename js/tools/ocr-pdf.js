'use strict';
RUNNERS['ocr-pdf'] = async function () {
  const f = F0(), lang = $('opt-ocr-lang').value, skip = $('opt-ocr-skip').checked;
  const isPdf = extOf(f.name) === 'pdf';
  let doc, pdf;
  if (isPdf) {
    doc = await loadDoc(f);
    pdf = await safeLoadPdfJs(f.buffer);
  } else { // a photo or scan: make a page from it first
    doc = await PDFDocument.create();
    for (const img of loadedFiles) {
      const c = drawToCanvas(await fileToBitmap(img), { maxDim: 3000 });
      const j = await doc.embedJpg(await canvasToBytes(c, 'image/jpeg', 0.92));
      const k = 842 / Math.max(c.width, c.height);
      doc.addPage([c.width * k, c.height * k]).drawImage(j, { x: 0, y: 0, width: c.width * k, height: c.height * k });
    }
    pdf = await safeLoadPdfJs((await doc.save()).buffer);
    doc = await PDFDocument.load(await doc.save());
  }
  updateProgress(8, 'Starting the OCR engine…');
  const dpi = +$('opt-ocr-speed')?.value || 300;
  const texts = new Array(pdf.numPages).fill(''), todo = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const existing = skip ? (await extractPageLines(pdf, i)).map((l) => l.text).join('\n') : '';
    if (existing.replace(/\s/g, '').length > 20) texts[i - 1] = existing; else todo.push(i);
  }
  const skipped = pdf.numPages - todo.length, done = todo.length, layers = new Map();
  if (todo.length) {
    const workers = await getOcrPool(lang, ocrPoolSize(todo.length));
    let next = 0, finished = 0, failed = false;
    const label = () => updateProgress(10 + (finished / todo.length) * 80, `Reading text… ${finished} of ${todo.length} page(s) done`);
    try {
      label();
      await Promise.all(workers.map(async (worker) => {
        while (!failed && next < todo.length) {
          const i = todo[next++];
          const { canvas, vp } = await renderPageToCanvas(pdf, i, dpi / 72);
          const r = await ocrCanvas(worker, canvas, 72 * vp.scale);
          canvas.width = canvas.height = 0; // free the memory now
          if (failed) return;
          layers.set(i, r.pdf); texts[i - 1] = r.text.trim();
          finished++; label();
        }
      }));
    } catch (e) { failed = true; dropOcrPool(); throw e; }
    releaseOcrPool();
    for (const i of todo) await overlayText(doc, doc.getPage(i - 1), layers.get(i));
  }
  const note = `Recognised ${done} page(s)` + (skipped ? `, kept ${skipped} that already had text` : '') + '.';
  if ($('opt-ocr-out').value === 'txt') {
    completeJob(new TextEncoder().encode(texts.join('\n\n')), `${baseName(f.name)}_text.txt`, 'text/plain', note);
  } else completeJob(await doc.save(), pdfName('_searchable'), 'application/pdf', note + ' The text can now be searched and copied.');
};
