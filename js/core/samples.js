'use strict';
/* ---------------- sample files ---------------- */
async function makeSamplePdf(version = 1) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const p1 = doc.addPage([595, 842]);
  p1.drawRectangle({ x: 40, y: 750, width: 515, height: 52, color: rgb(0.42, 0.36, 1) });
  p1.drawText(`SAMPLE PDF DOCUMENT - VERSION ${version}`, { x: 55, y: 772, size: 14, font: bold, color: rgb(1, 1, 1) });
  const rows = [['Item', 'Description', 'Status', 'Value'], ['01', 'Cloud Infrastructure Upgrade', 'Completed', version === 1 ? '$12,500' : '$14,200'], ['02', 'Security & Privacy Review', 'Verified', '$4,800'], ['03', 'Frontend UI Redesign', 'In Progress', '$9,300'], ['04', 'Database Optimization', 'Completed', '$6,150']];
  let y = 700;
  rows.forEach((r, i) => { [50, 110, 350, 460].forEach((x, c) => p1.drawText(r[c], { x, y, size: 10, font: i === 0 ? bold : font })); y -= 26; });
  const p2 = doc.addPage([595, 842]);
  p2.drawText('Page 2 - Detailed Notes & Appendix', { x: 50, y: 780, size: 14, font: bold });
  p2.drawText('All operations run 100% offline inside your web browser.', { x: 50, y: 745, size: 11, font });
  if (version === 2) p2.drawText('This line was added in version 2.', { x: 50, y: 725, size: 11, font });
  const p3 = doc.addPage([595, 842]);
  p3.drawText('Page 3 - Sign-off & Summary', { x: 50, y: 780, size: 14, font: bold });
  p3.drawText('Authorized Signature Area:', { x: 50, y: 220, size: 11, font });
  return await doc.save();
}
async function loadSampleForTool() {
  if (!currentTool) return;
  const id = currentTool.id;
  const pdfFile = (bytes, name) => new File([bytes], name, { type: 'application/pdf' });
  try {
    if (id === 'jpg-to-pdf' || id === 'scan-to-pdf' || id === 'ppt-to-pdf') {
      if (id === 'ppt-to-pdf') {
        const pptx = new PptxGenJS();
        const s1 = pptx.addSlide(); s1.addText('PDFVault Sample Deck', { x: 0.6, y: 0.8, w: 8.8, h: 1, fontSize: 32, bold: true }); s1.addText('Converted fully offline', { x: 0.6, y: 2, w: 8, h: 0.6, fontSize: 18 });
        const s2 = pptx.addSlide(); s2.addText('Slide two', { x: 0.6, y: 0.8, w: 8, h: 1, fontSize: 28, bold: true }); s2.addText('Point one\nPoint two\nPoint three', { x: 0.6, y: 2, w: 8, h: 2, fontSize: 18 });
        const buf = await pptx.write({ outputType: 'arraybuffer' });
        await ingestFiles([new File([buf], 'sample-deck.pptx')]);
        return;
      }
      const c = document.createElement('canvas'); c.width = 800; c.height = 600;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, '#6c5cff'); g.addColorStop(1, '#ec4899');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 800, 600);
      ctx.fillStyle = g; ctx.fillRect(40, 40, 720, 100);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Inter, sans-serif'; ctx.fillText('Sample document image', 66, 102);
      ctx.fillStyle = '#1f2937'; ctx.font = '20px Inter, sans-serif'; ctx.fillText('Generated locally in your browser for testing.', 66, 210);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      await ingestFiles([new File([blob], 'sample-photo.jpg', { type: 'image/jpeg' })]);
      return;
    }
    if (id === 'word-to-pdf') {
      await ingestFiles([new File(['Project Proposal Overview\n\n1. Executive Summary\nThis sample document demonstrates client-side text to PDF conversion without any external servers.\n\n2. Key Deliverables\n- Clean multi-page pagination\n- Instant local rendering\n- Complete data privacy'], 'sample-document.txt', { type: 'text/plain' })]);
      return;
    }
    if (id === 'excel-to-pdf') {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Product ID', 'Item Name', 'Category', 'Quantity', 'Unit Price', 'Total'], ['PRD-101', 'Wireless Keyboard', 'Electronics', 25, 45, 1125], ['PRD-102', 'Ergonomic Mouse', 'Accessories', 40, 29, 1160], ['PRD-103', '27-inch 4K Monitor', 'Displays', 12, 320, 3840], ['PRD-104', 'USB-C Docking Station', 'Connectivity', 18, 89, 1602]]), 'Inventory');
      await ingestFiles([new File([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], 'sample-spreadsheet.xlsx')]);
      return;
    }
    if (id === 'html-to-pdf') { $('html-code-area').value = SAMPLE_HTML; toast('Sample HTML loaded in the editor.', 'info'); return; }
    if (id === 'ocr-pdf') {
      const c = document.createElement('canvas'); c.width = 1240; c.height = 1754;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1240, 1754); x.fillStyle = '#111';
      x.font = 'bold 56px Arial, sans-serif'; x.fillText('Scanned sample letter', 110, 180);
      x.font = '34px Arial, sans-serif'; ['This page is only a picture of text.', 'Run OCR to make it searchable.', 'Invoice number 48213, total 1250 rupees.'].forEach((t, i) => x.fillText(t, 110, 290 + i * 70));
      const d = await PDFDocument.create();
      d.addPage([595, 842]).drawImage(await d.embedJpg(await canvasToBytes(c, 'image/jpeg', 0.92)), { x: 0, y: 0, width: 595, height: 842 });
      await ingestFiles([pdfFile(await d.save(), 'Sample_Scan.pdf')]);
      return;
    }
    if (id === 'pdf-forms') {
      const d = await PDFDocument.create(), p = d.addPage([595, 842]), font = await d.embedFont(StandardFonts.Helvetica), form = d.getForm();
      p.drawText('Sample application form', { x: 50, y: 780, size: 18, font });
      p.drawText('Name', { x: 50, y: 724, size: 12, font }); form.createTextField('name').addToPage(p, { x: 150, y: 715, width: 280, height: 26 });
      p.drawText('I agree', { x: 50, y: 674, size: 12, font }); form.createCheckBox('agree').addToPage(p, { x: 150, y: 667, width: 20, height: 20 });
      p.drawText('City', { x: 50, y: 624, size: 12, font }); const dd = form.createDropdown('city'); dd.addOptions(['Bengaluru', 'Kolkata', 'Mumbai']); dd.addToPage(p, { x: 150, y: 615, width: 280, height: 26 });
      await ingestFiles([pdfFile(await d.save(), 'Sample_Form.pdf')]);
      return;
    }
    if (id === 'unlock-pdf') {
      const d = await PDFLibEnc.PDFDocument.load(await makeSamplePdf(1));
      await d.encrypt({ userPassword: 'demo123', ownerPassword: 'demo123-owner', permissions: { printing: 'highResolution' } });
      await ingestFiles([pdfFile(await d.save(), 'Sample_Locked.pdf')]);
      toast('Sample is locked — the password is demo123', 'info');
      return;
    }
    if (id === 'merge' || id === 'compare-pdf') {
      await ingestFiles([pdfFile(await makeSamplePdf(1), 'Sample_Document_V1.pdf'), pdfFile(await makeSamplePdf(2), 'Sample_Document_V2.pdf')]);
    } else await ingestFiles([pdfFile(await makeSamplePdf(1), 'Sample_Document.pdf')]);
  } catch (e) { console.error(e); toast('Could not create the sample: ' + e.message, 'error'); }
}


