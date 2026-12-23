'use strict';
const SAMPLE_HTML = `<div style="font-family: Arial, sans-serif; padding: 40px; color:#1f2937;">
  <h1 style="color:#6c5cff; margin:0 0 8px;">Sample HTML document</h1>
  <p style="font-size:14px; line-height:1.7; max-width:640px;">Edit this markup or open any <strong>.html</strong> file. It is rendered locally into a multi-page PDF &mdash; nothing is uploaded anywhere.</p>
  <table style="border-collapse:collapse; margin-top:18px; font-size:13px;">
    <tr style="background:#6c5cff; color:#fff;"><th style="padding:8px 16px; text-align:left;">Item</th><th style="padding:8px 16px;">Qty</th><th style="padding:8px 16px;">Price</th></tr>
    <tr><td style="padding:8px 16px; border-bottom:1px solid #e5e7eb;">Offline PDF tools</td><td style="padding:8px 16px; border-bottom:1px solid #e5e7eb;">26</td><td style="padding:8px 16px; border-bottom:1px solid #e5e7eb;">Free</td></tr>
  </table>
</div>`;
function openHtmlEditorPreview() {
  $('preview-card').classList.remove('hidden');
  $('preview-heading').textContent = 'HTML source';
  $('preview-toolbar').innerHTML = '';
  $('preview-body').innerHTML = `<textarea id="html-code-area" rows="14" spellcheck="false" class="fld-area font-mono text-xs leading-relaxed"></textarea>`;
  $('html-code-area').value = SAMPLE_HTML;
}


RUNNERS['html-to-pdf'] = async function () {
    const src = ($('html-code-area')?.value || '').trim();
    if (!src) throw new Error('Paste some HTML or select an .html file first.');
    const full = /<html[\s>]/i.test(src) ? src : `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:Arial,sans-serif}</style></head><body>${src}</body></html>`;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin'); // no scripts can run inside
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;background:#fff';
    document.body.appendChild(frame);
    try {
      await new Promise((res) => { frame.onload = res; frame.srcdoc = full; });
      await tick();
      const d = frame.contentDocument;
      const h = Math.max(d.documentElement.scrollHeight, d.body.scrollHeight, 200);
      frame.style.height = h + 'px';
      updateProgress(35, 'Rendering…');
      const canvas = await html2canvas(d.body, { scale: 2, backgroundColor: '#ffffff', width: 794, windowWidth: 794, height: h, windowHeight: h, logging: false, useCORS: false });
      const out = await PDFDocument.create();
      const PW = 595, PH = 842, M = 28, k = (PW - 2 * M) / canvas.width, slicePx = Math.floor((PH - 2 * M) / k);
      for (let y = 0, n = 0; y < canvas.height; y += slicePx, n++) {
        const hh = Math.min(slicePx, canvas.height - y);
        const c = document.createElement('canvas');
        c.width = canvas.width; c.height = hh;
        const cx = c.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, hh);
        cx.drawImage(canvas, 0, y, canvas.width, hh, 0, 0, canvas.width, hh);
        const img = await out.embedPng(await canvasToBytes(c, 'image/png'));
        out.addPage([PW, PH]).drawImage(img, { x: M, y: PH - M - hh * k, width: canvas.width * k, height: hh * k });
        updateProgress(35 + Math.min(55, (y / canvas.height) * 55), `Building page ${n + 1}…`);
      }
      completeJob(await out.save(), 'webpage.pdf', 'application/pdf', `Rendered the HTML into ${out.getPageCount()} page(s).`);
    } finally { frame.remove(); }
};

