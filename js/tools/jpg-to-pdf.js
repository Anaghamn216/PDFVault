'use strict';
RUNNERS['jpg-to-pdf'] = async function () {
    const orient = $('opt-img-orient').value, size = $('opt-img-pagesize').value, margin = parseInt($('opt-img-margin').value, 10);
    const out = await PDFDocument.create();
    for (let i = 0; i < loadedFiles.length; i++) {
      const f = loadedFiles[i];
      updateProgress(8 + (i / loadedFiles.length) * 84, `Adding ${f.name}…`);
      let img;
      if (extOf(f.name) === 'png') img = await out.embedPng(f.buffer.slice(0));
      else img = await out.embedJpg(await canvasToBytes(drawToCanvas(await fileToBitmap(f)), 'image/jpeg', 0.92));
      let pw = size === 'letter' ? 612 : 595, ph = size === 'letter' ? 792 : 842;
      if (size !== 'fit' && orient === 'landscape') [pw, ph] = [ph, pw];
      if (size === 'fit') { pw = img.width + margin * 2; ph = img.height + margin * 2; }
      const page = out.addPage([pw, ph]);
      const d = img.scaleToFit(Math.max(50, pw - margin * 2), Math.max(50, ph - margin * 2));
      page.drawImage(img, { x: (pw - d.width) / 2, y: (ph - d.height) / 2, width: d.width, height: d.height });
    }
    completeJob(await out.save(), 'images_to_pdf.pdf', 'application/pdf', `Converted ${loadedFiles.length} image(s) into one PDF.`);
};

