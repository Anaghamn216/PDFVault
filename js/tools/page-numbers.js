'use strict';
RUNNERS['page-numbers'] = async function () {
    const pos = $('opt-pn-pos').value, fmt = $('opt-pn-format').value;
    const start = parseInt($('opt-pn-start').value, 10) || 1, size = parseInt($('opt-pn-size').value, 10) || 11;
    const doc = await loadDoc(F0());
    await normalizeRotations(doc);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    pages.forEach((p, i) => {
      const b = pageBox(p), num = start + i, total = start + pages.length - 1;
      const label = fmt === 'pageof' ? `Page ${num} of ${total}` : fmt === 'dash' ? `- ${num} -` : `${num}`;
      const tw = font.widthOfTextAtSize(label, size);
      let x = b.x + b.w - tw - 32;
      if (pos.endsWith('center')) x = b.x + (b.w - tw) / 2;
      if (pos.endsWith('left')) x = b.x + 32;
      const y = pos.startsWith('top') ? b.y + b.h - 28 - size * 0.3 : b.y + 22;
      p.drawText(label, { x, y, size, font, color: rgb(0.15, 0.18, 0.25) });
    });
    completeJob(await doc.save(), pdfName('_numbered'), 'application/pdf', `Numbered ${pages.length} page(s).`);
};

