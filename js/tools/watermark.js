'use strict';
RUNNERS['watermark'] = async function () {
    const text = toWinAnsi($('opt-wm-text').value || 'CONFIDENTIAL');
    const pos = $('opt-wm-pos').value, mult = parseFloat($('opt-wm-size').value), opacity = parseFloat($('opt-wm-opacity').value);
    const { r, g, b } = hexToRgbNorm($('opt-wm-color').value);
    const doc = await loadDoc(F0());
    await normalizeRotations(doc);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const color = rgb(r, g, b);
    doc.getPages().forEach((p) => {
      const bx = pageBox(p), W = bx.w, H = bx.h, w1 = font.widthOfTextAtSize(text, 1) || 1;
      if (pos === 'tiled') {
        const sz = 18 * mult, tw = w1 * sz;
        for (let x = bx.x + 20; x < bx.x + W; x += tw + 90) for (let y = bx.y + 40; y < bx.y + H; y += 150) p.drawText(text, { x, y, size: sz, font, color, opacity, rotate: degrees(30) });
      } else if (pos === 'bottom') {
        const sz = 14 * mult;
        p.drawText(text, { x: bx.x + (W - w1 * sz) / 2, y: bx.y + 24, size: sz, font, color, opacity });
      } else {
        const ang = Math.atan2(H, W) * 0.85, diag = Math.hypot(W, H);
        const sz = Math.min(150, (diag * 0.62 * mult) / w1), tw = w1 * sz, th = sz * 0.7;
        const cx = bx.x + W / 2, cy = bx.y + H / 2;
        p.drawText(text, { x: cx - (tw / 2) * Math.cos(ang) + (th / 2) * Math.sin(ang), y: cy - (tw / 2) * Math.sin(ang) - (th / 2) * Math.cos(ang), size: sz, font, color, opacity, rotate: degrees((ang * 180) / Math.PI) });
      }
    });
    completeJob(await doc.save(), pdfName('_watermarked'), 'application/pdf', `Stamped "${text}" on every page.`);
};

