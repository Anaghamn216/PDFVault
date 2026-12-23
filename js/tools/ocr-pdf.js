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
  const worker = await makeOcrWorker(lang);
  const texts = [];
  let done = 0, skipped = 0;
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      updateProgress(10 + ((i - 1) / pdf.numPages) * 85, `Reading page ${i} of ${pdf.numPages}…`);
      const lines = await extractPageLines(pdf, i);
      const existing = lines.map((l) => l.text).join('\n');
      if (skip && existing.replace(/\s/g, '').length > 20) { texts.push(existing); skipped++; continue; }
      const { canvas, vp } = await renderPageToCanvas(pdf, i, 300 / 72);
      const r = await ocrCanvas(worker, canvas, 72 * vp.scale);
      await overlayText(doc, doc.getPage(i - 1), r.pdf);
      texts.push(r.text.trim()); done++;
    }
  } finally { worker.terminate(); }
  const note = `Recognised ${done} page(s)` + (skipped ? `, kept ${skipped} that already had text` : '') + '.';
  if ($('opt-ocr-out').value === 'txt') {
    completeJob(new TextEncoder().encode(texts.join('\n\n')), `${baseName(f.name)}_text.txt`, 'text/plain', note);
  } else completeJob(await doc.save(), pdfName('_searchable'), 'application/pdf', note + ' The text can now be searched and copied.');
};
