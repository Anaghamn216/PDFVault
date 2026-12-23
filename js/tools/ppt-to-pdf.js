'use strict';
const decodeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');



RUNNERS['ppt-to-pdf'] = async function () {
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.Helvetica), bold = await out.embedFont(StandardFonts.HelveticaBold);
    for (const f of loadedFiles) {
      if (extOf(f.name) !== 'pptx') {
        const img = await out.embedJpg(await canvasToBytes(drawToCanvas(await fileToBitmap(f)), 'image/jpeg', 0.92));
        const p = out.addPage([842, 595]);
        const d = img.scaleToFit(790, 545);
        p.drawImage(img, { x: (842 - d.width) / 2, y: (595 - d.height) / 2, width: d.width, height: d.height });
        continue;
      }
      const zip = await JSZip.loadAsync(f.buffer.slice(0));
      const keys = Object.keys(zip.files).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
      if (!keys.length) throw new Error(`No slides found in ${f.name}.`);
      for (let i = 0; i < keys.length; i++) {
        updateProgress(8 + (i / keys.length) * 84, `Slide ${i + 1} of ${keys.length}…`);
        const xml = await zip.files[keys[i]].async('string');
        const paras = Array.from(xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)).map((m) => Array.from(m[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)).map((t) => decodeXml(t[1])).join('')).filter((t) => t.trim());
        let page = out.addPage([842, 595]), y = 545;
        page.drawText(`Slide ${i + 1}`, { x: 48, y: 565, size: 10, font: bold, color: rgb(0.42, 0.36, 1) });
        paras.forEach((p, pi) => {
          const sz = pi === 0 ? 24 : 14, fnt = pi === 0 ? bold : font;
          wrapText(toWinAnsi(p), fnt, sz, 746).forEach((ln) => {
            if (y < 50) { page = out.addPage([842, 595]); y = 545; }
            page.drawText(ln, { x: 48, y, size: sz, font: fnt, color: rgb(0.1, 0.12, 0.2) });
            y -= sz * 1.5;
          });
          y -= 8;
        });
      }
    }
    if (!out.getPageCount()) throw new Error('Nothing to convert.');
    completeJob(await out.save(), 'presentation.pdf', 'application/pdf', `Converted ${out.getPageCount()} page(s) to PDF.`);
};

