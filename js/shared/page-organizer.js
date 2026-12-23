'use strict';

/* ---- shared: remove / extract / organize / rotate ---- */
async function pageOrganizer() {
  const id = currentTool.id;
  if (!pageItems.length) throw new Error('The page list is still loading — try again in a moment.');
  const src = await loadDoc(F0());
  const total = src.getPageCount();
  const out = await PDFDocument.create();
  const rmText = $('opt-remove-list')?.value || '', exText = $('opt-extract-list')?.value || '';
  const rmSet = new Set(rmText ? parseRanges(rmText, total) : []);
  const exSet = exText ? new Set(parseRanges(exText, total)) : null;
  const extra = id === 'rotate-pdf' ? parseInt($('opt-rot-deg').value, 10) : 0;
  for (const it of pageItems) {
    if (id === 'remove-pages' && (it.deleted || rmSet.has(it.index))) continue;
    if (id === 'organize-pdf' && it.deleted) continue;
    if (id === 'extract-pages' && !(exSet ? exSet.has(it.index) : it.selected)) continue;
    if (it.blank) { const s = src.getPage(0).getSize(); out.addPage([s.width, s.height]).setRotation(degrees(it.rotation)); continue; }
    const [p] = await out.copyPages(src, [it.index]);
    p.setRotation(degrees((((p.getRotation().angle + it.rotation + extra) % 360) + 360) % 360));
    out.addPage(p);
  }
  if (!out.getPageCount()) throw new Error(id === 'extract-pages' ? 'Select at least one page to extract.' : 'At least one page must remain.');
  const nm = baseName(F0().name);
  if (id === 'extract-pages' && $('opt-extract-zip').checked) {
    const zip = new JSZip();
    for (let i = 0; i < out.getPageCount(); i++) { const s = await PDFDocument.create(); await copyIndices(out, s, [i]); zip.file(`page_${i + 1}.pdf`, await s.save()); }
    completeJob(await zip.generateAsync({ type: 'arraybuffer' }), `${nm}_extracted.zip`, 'application/zip', `Extracted ${out.getPageCount()} pages as separate PDFs.`);
    return;
  }
  const suffix = { 'remove-pages': '_removed', 'extract-pages': '_extracted', 'organize-pdf': '_organized', 'rotate-pdf': '_rotated' }[id];
  completeJob(await out.save(), `${nm}${suffix}.pdf`, 'application/pdf', `Saved a PDF with ${out.getPageCount()} page(s).`);
}


