'use strict';
RUNNERS['edit-pdf'] = async function () {
    const total = Object.values(editItems).reduce((n, a) => n + a.length, 0);
    if (!total) throw new Error('Add at least one edit on the page preview first.');
    const doc = await loadDoc(F0());
    await normalizeRotations(doc);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    doc.getPages().forEach((p, i) => {
      const b = pageBox(p);
      const X = (u) => b.x + u * b.w, Y = (v) => b.y + b.h - v * b.h;
      (editItems[i + 1] || []).forEach((it) => {
        const { r, g, b: bl } = hexToRgbNorm(it.color), color = rgb(r, g, bl);
        if (it.type === 'text') p.drawText(toWinAnsi(it.text), { x: X(it.x), y: Y(it.y), size: it.size, font, color });
        else if (it.type === 'highlight') p.drawRectangle({ x: X(it.x), y: Y(it.y + it.h), width: it.w * b.w, height: it.h * b.h, color, opacity: 0.4 });
        else if (it.type === 'rect') p.drawRectangle({ x: X(it.x), y: Y(it.y + it.h), width: it.w * b.w, height: it.h * b.h, borderColor: color, borderWidth: it.stroke });
        else if (it.type === 'pen') {
          const pts = it.pts;
          if (pts.length === 1) p.drawCircle({ x: X(pts[0].u), y: Y(pts[0].v), size: it.stroke / 2, color });
          for (let k = 1; k < pts.length; k++) p.drawLine({ start: { x: X(pts[k - 1].u), y: Y(pts[k - 1].v) }, end: { x: X(pts[k].u), y: Y(pts[k].v) }, thickness: it.stroke, color, lineCap: 1 });
        }
      });
    });
    completeJob(await doc.save(), pdfName('_edited'), 'application/pdf', `Applied ${total} edit(s).`);
};

