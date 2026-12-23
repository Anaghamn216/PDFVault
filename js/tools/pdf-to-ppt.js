'use strict';
RUNNERS['pdf-to-ppt'] = async function () {
    const pdf = await safeLoadPdfJs(F0().buffer);
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    const SW = 10, SH = 5.625;
    for (let i = 1; i <= pdf.numPages; i++) {
      updateProgress(8 + (i / pdf.numPages) * 84, `Building slide ${i} of ${pdf.numPages}…`);
      await tick();
      const { canvas } = await renderPageToCanvas(pdf, i, 2);
      const k = Math.min(SW / canvas.width, SH / canvas.height), w = canvas.width * k, h = canvas.height * k;
      pptx.addSlide().addImage({ data: canvas.toDataURL('image/jpeg', 0.9), x: (SW - w) / 2, y: (SH - h) / 2, w, h });
    }
    completeJob(await pptx.write({ outputType: 'arraybuffer' }), `${baseName(F0().name)}.pptx`, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', `Created a ${pdf.numPages}-slide PowerPoint deck.`);
};

