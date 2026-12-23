'use strict';
RUNNERS['pdf-to-jpg'] = async function () {
    const mime = $('opt-img-type').value, scale = parseFloat($('opt-img-dpi').value);
    const ext = mime === 'image/png' ? 'png' : 'jpg';
    const pdf = await safeLoadPdfJs(F0().buffer), nm = baseName(F0().name);
    if (pdf.numPages === 1) {
      const { canvas } = await renderPageToCanvas(pdf, 1, scale);
      completeJob(await canvasToBytes(canvas, mime, 0.92), `${nm}.${ext}`, mime, `Converted the page to ${ext.toUpperCase()}.`);
      return;
    }
    const zip = new JSZip();
    for (let i = 1; i <= pdf.numPages; i++) {
      updateProgress(8 + (i / pdf.numPages) * 84, `Rendering page ${i} of ${pdf.numPages}…`);
      await tick();
      const { canvas } = await renderPageToCanvas(pdf, i, scale);
      zip.file(`${nm}_page_${String(i).padStart(3, '0')}.${ext}`, await canvasToBytes(canvas, mime, 0.92));
    }
    completeJob(await zip.generateAsync({ type: 'arraybuffer' }), `${nm}_images.zip`, 'application/zip', `Exported ${pdf.numPages} pages as ${ext.toUpperCase()} images.`);
};

