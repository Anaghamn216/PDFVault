'use strict';
RUNNERS['redact-pdf'] = async function () {
    const pagesWithBoxes = Object.keys(redactRects).filter((k) => redactRects[k].length).map(Number);
    if (!pagesWithBoxes.length) throw new Error('Draw at least one redaction box on the preview first.');
    const f = F0();
    const pdf = await safeLoadPdfJs(f.buffer);
    const src = await loadDoc(f);
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      updateProgress(8 + (i / pdf.numPages) * 84, `Processing page ${i} of ${pdf.numPages}…`);
      await tick();
      if (!redactRects[i]?.length) { await copyIndices(src, out, [i - 1]); continue; }
      const { canvas, page } = await renderPageToCanvas(pdf, i, 2);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      redactRects[i].forEach((r) => ctx.fillRect(r.x * canvas.width, r.y * canvas.height, r.w * canvas.width, r.h * canvas.height));
      const img = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.93));
      const vp1 = page.getViewport({ scale: 1 });
      out.addPage([vp1.width, vp1.height]).drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    }
    out.setTitle(''); out.setAuthor(''); out.setSubject(''); out.setKeywords([]);
    completeJob(await out.save(), pdfName('_redacted'), 'application/pdf', `Permanently redacted ${pagesWithBoxes.length} page(s) — covered text and graphics were removed.`);
};

