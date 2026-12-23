'use strict';
RUNNERS['merge'] = async function () {
    if (loadedFiles.length < 2) throw new Error('Add at least two PDF files to merge.');
    const out = await PDFDocument.create();
    let n = 0;
    for (const f of loadedFiles) {
      updateProgress(10 + (n++ / loadedFiles.length) * 80, `Merging ${f.name}…`);
      const src = await loadDoc(f);
      await copyIndices(src, out, src.getPageIndices());
    }
    completeJob(await out.save(), 'merged.pdf', 'application/pdf', `Merged ${loadedFiles.length} PDFs into ${out.getPageCount()} pages.`);
};

