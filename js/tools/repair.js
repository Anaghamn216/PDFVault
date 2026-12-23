'use strict';
RUNNERS['repair'] = async function () {
    const f = F0();
    try {
      const doc = await PDFDocument.load(f.buffer.slice(0), { ignoreEncryption: false, throwOnInvalidObject: false, updateMetadata: false });
      if (doc.getPageCount() === 0) throw new Error('no pages');
      completeJob(await doc.save({ useObjectStreams: false }), pdfName('_repaired'), 'application/pdf', `Rebuilt the file structure (${doc.getPageCount()} pages recovered).`);
    } catch (e) {
      if (/encrypt/i.test(e.message || '')) throw new Error('This PDF is password-protected. Use Unlock PDF first.');
      updateProgress(20, 'Structure is damaged — re-reading pages…');
      const pdf = await safeLoadPdfJs(f.buffer);
      const out = await rasterRebuild(pdf, { quality: 0.9, scale: 1.6, progressLabel: 'Recovering' });
      completeJob(await out.save(), pdfName('_repaired'), 'application/pdf', `Recovered ${out.getPageCount()} page(s) from the damaged file.`);
    }
};

