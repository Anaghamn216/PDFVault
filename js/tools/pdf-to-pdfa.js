'use strict';
/* PDF/A-2b: every page is rebuilt as an image (so no unembedded fonts, scripts or transparency survive),
   with an sRGB output intent and matching XMP metadata. The optional OCR layer keeps it searchable. */
RUNNERS['pdf-to-pdfa'] = async function () {
  const f = F0(), lang = $('opt-pdfa-ocr').value;
  const src = await safeLoadPdfJs(f.buffer);
  const out = await PDFDocument.create();
  let worker = null;
  if (lang) { updateProgress(6, 'Starting the OCR engine…'); worker = await makeOcrWorker(lang); }
  try {
    for (let i = 1; i <= src.numPages; i++) {
      updateProgress(8 + ((i - 1) / src.numPages) * 84, `Converting page ${i} of ${src.numPages}…`);
      await tick();
      const { canvas, page, vp } = await renderPageToCanvas(src, i, worker ? 300 / 72 : 2.5);
      const img = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.9));
      const one = page.getViewport({ scale: 1 });
      const np = out.addPage([one.width, one.height]);
      np.drawImage(img, { x: 0, y: 0, width: one.width, height: one.height });
      if (worker) await overlayText(out, np, (await ocrCanvas(worker, canvas, 72 * vp.scale)).pdf);
    }
  } finally { if (worker) worker.terminate(); }
  completeJob(await finishPdfA(out, baseName(f.name)), pdfName('_pdfa'), 'application/pdf', `Saved ${src.numPages} page(s) as PDF/A-2b.`);
};
async function finishPdfA(doc, title) {
  doc.keepMeta = true; // PDF/A requires its metadata
  const ctx = doc.context, now = new Date(); now.setMilliseconds(0);
  const producer = 'PDFVault';
  doc.setTitle(title); doc.setProducer(producer); doc.setCreator(producer); doc.setCreationDate(now); doc.setModificationDate(now);
  const icc = ctx.register(ctx.flateStream(Uint8Array.from(atob(SRGB_ICC_B64), (c) => c.charCodeAt(0)), { N: 3 }));
  const intent = ctx.register(ctx.obj({ Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFLib.PDFString.of('sRGB'), Info: PDFLib.PDFString.of('sRGB'), DestOutputProfile: icc }));
  doc.catalog.set(PDFName.of('OutputIntents'), ctx.obj([intent]));
  const iso = now.toISOString().replace('.000Z', 'Z');
  const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:CreatorTool>${producer}</xmp:CreatorTool>
<pdf:Producer>${producer}</pdf:Producer>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
  doc.catalog.set(PDFName.of('Metadata'), ctx.register(ctx.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' })));
  const id = PDFLib.PDFHexString.of(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
  return await doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}
