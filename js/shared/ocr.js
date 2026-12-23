'use strict';
/* Offline OCR (Tesseract). Engine and language data are bundled; nothing is fetched from the network.
   The engine runs in a worker built from a local blob, which also serves the language data from memory. */
const OCR_LANGS = { eng: 'English', hin: 'Hindi (हिन्दी)', 'eng+hin': 'English + Hindi' };
async function makeOcrWorker(choice, onStatus) {
  const langs = choice.split('+');
  await loadScript('lib/ocr/engine.js');
  await loadScript('lib/ocr/tesseract.js');
  for (const l of langs) await loadScript(`lib/ocr/lang-${l}.js`);
  const data = Object.fromEntries(langs.map((l) => [l, window.__OCR_LANG[l]]));
  const prelude = `self.__L=${JSON.stringify(data)};const _f=self.fetch;self.fetch=(u,o)=>{const m=String(u).match(/^https:\\/\\/ocr\\.invalid\\/(\\w+)\\.traineddata\\.gz$/);if(m){const b=atob(self.__L[m[1]]),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return Promise.resolve(new Response(a));}return _f(u,o);};\n`;
  const url = URL.createObjectURL(new Blob([prelude, window.__OCR_ENGINE_SRC], { type: 'text/javascript' }));
  try {
    return await Tesseract.createWorker(choice, 1, {
      workerPath: url, workerBlobURL: false, corePath: 'https://ocr.invalid/core.js', langPath: 'https://ocr.invalid',
      cacheMethod: 'none', gzip: true, logger: (m) => onStatus && onStatus(m), errorHandler: (e) => console.warn(e),
    });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
}
/* OCR one rendered page. Returns the recognised text and a one-page PDF holding only the invisible text. */
async function ocrCanvas(worker, canvas, dpi) {
  await worker.setParameters({ user_defined_dpi: String(Math.round(dpi)) });
  const { data } = await worker.recognize(canvas, { pdfTextOnly: true }, { text: true, pdf: true });
  return { text: data.text || '', pdf: new Uint8Array(data.pdf) };
}
/* Draw the invisible text layer over `page`, matching the page as it is seen on screen (incl. rotation). */
async function overlayText(doc, page, textPdf) {
  const [emb] = await doc.embedPdf(textPdf, [0]);
  const box = pageBox(page);
  const ang = ((page.getRotation().angle % 360) + 360) % 360;
  const W = ang % 180 ? box.h : box.w, H = ang % 180 ? box.w : box.h;
  const at = { 0: [box.x, box.y], 90: [box.x + box.w, box.y], 180: [box.x + box.w, box.y + box.h], 270: [box.x, box.y + box.h] }[ang];
  page.drawPage(emb, { x: at[0], y: at[1], width: W, height: H, rotate: degrees(ang) });
}
