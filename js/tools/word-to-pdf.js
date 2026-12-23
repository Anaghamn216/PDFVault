'use strict';
/* ---- Word -> PDF helpers ---- */
function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = [];
  const push = (text, size, bold = false, indent = 0, before = 0) => { text = text.replace(/\s+/g, ' ').trim(); if (text) blocks.push({ text, size, bold, indent, before }); };
  const walk = (el) => {
    for (const n of el.children) {
      const t = n.tagName.toLowerCase();
      if (/^h[1-6]$/.test(t)) push(n.textContent, [22, 18, 15, 13, 12, 11][+t[1] - 1], true, 0, 10);
      else if (t === 'p') push(n.textContent, 11, false, 0, 4);
      else if (t === 'ul' || t === 'ol') Array.from(n.children).forEach((li, i) => push(`${t === 'ol' ? i + 1 + '.' : '*'} ${li.textContent}`, 11, false, 14));
      else if (t === 'table') n.querySelectorAll('tr').forEach((tr) => push(Array.from(tr.children).map((c) => c.textContent.trim()).join('   |   '), 10));
      else walk(n);
    }
  };
  walk(doc.body);
  return blocks;
}
async function renderBlocksToPdf(blocks) {
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica), bold = await out.embedFont(StandardFonts.HelveticaBold);
  const PW = 595, PH = 842, M = 56;
  let page = out.addPage([PW, PH]), y = PH - M;
  for (const b of blocks) {
    const size = b.size || 11, f = b.bold ? bold : font, lh = size * 1.4, indent = b.indent || 0;
    if (!b.text.trim()) { y -= size * 0.9; continue; }
    if (b.before && y < PH - M) y -= b.before;
    for (const line of wrapText(toWinAnsi(b.text), f, size, PW - 2 * M - indent)) {
      if (y - lh < M) { page = out.addPage([PW, PH]); y = PH - M; }
      y -= lh;
      page.drawText(line, { x: M + indent, y: y + lh * 0.25, size, font: f, color: rgb(0.1, 0.12, 0.18) });
    }
  }
  return out;
}


RUNNERS['word-to-pdf'] = async function () {
    const f = F0();
    let blocks;
    if (extOf(f.name) === 'docx') {
      const { value: html } = await mammoth.convertToHtml({ arrayBuffer: f.buffer.slice(0) });
      blocks = htmlToBlocks(html);
    } else {
      blocks = new TextDecoder().decode(f.buffer).replace(/\r/g, '').split('\n').map((t) => ({ text: t, size: 11 }));
    }
    if (!blocks.some((b) => b.text.trim())) throw new Error('The document contains no text to convert.');
    const out = await renderBlocksToPdf(blocks);
    completeJob(await out.save(), pdfName(''), 'application/pdf', `Converted to a ${out.getPageCount()}-page searchable PDF.`);
};

