'use strict';
/* ---- PDF -> Word helpers ---- */
function linesToParagraphs(lines) {
  if (!lines.length) return [];
  const minX = Math.min(...lines.map((l) => l.x0)), maxX = Math.max(...lines.map((l) => l.x1));
  const paras = [];
  let cur = null, prev = null;
  for (const l of lines) {
    const gap = prev ? prev.y - l.y : 0;
    const wrapped = prev && prev.x1 >= minX + (maxX - minX) * 0.85 && gap <= prev.size * 1.7 && Math.abs(prev.size - l.size) < 1 && l.cells.length === 1 && prev.cells.length === 1;
    if (cur && wrapped) cur.text += ' ' + l.text.trim();
    else { cur = { text: l.cells.length > 1 ? l.cells.map((c) => c.str).join('    ') : l.text.trim(), size: l.size }; paras.push(cur); }
    prev = l;
  }
  const sizes = paras.map((p) => p.size).sort((a, b) => a - b), med = sizes[Math.floor(sizes.length / 2)] || 11;
  paras.forEach((p) => { p.bold = p.size > med * 1.2; p.size = Math.min(30, Math.max(8, Math.round(p.size))); });
  return paras;
}
async function buildDocx(pages) {
  const body = pages.map((paras, i) => paras.map((p) => `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr>${p.bold ? '<w:b/>' : ''}<w:sz w:val="${p.size * 2}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(p.text)}</w:t></w:r></w:p>`).join('') + (i < pages.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '')).join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

RUNNERS['pdf-to-word'] = async function () {
    const pages = await extractAllLines(F0().buffer, (i, n) => updateProgress(8 + (i / n) * 80, `Reading page ${i} of ${n}…`));
    if (!pages.flat().length) throw new Error('No text found — this PDF looks like a scan (images only).');
    const docx = await buildDocx(pages.map(linesToParagraphs));
    completeJob(docx, `${baseName(F0().name)}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `Converted ${pages.length} page(s) to an editable Word document.`);
};

