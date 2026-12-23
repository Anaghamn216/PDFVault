'use strict';
RUNNERS['excel-to-pdf'] = async function () {
    const f = F0(), orient = $('opt-excel-orient').value;
    const wb = XLSX.read(f.buffer.slice(0), { type: 'array' });
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: orient, unit: 'pt', format: 'a4' });
    let first = true;
    wb.SheetNames.forEach((name) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }).filter((r) => r.some((c) => String(c).trim() !== ''));
      if (!rows.length) return;
      if (!first) doc.addPage();
      first = false;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
      doc.text(String(name), 36, 36);
      const cols = Math.max(...rows.map((r) => r.length));
      const body = rows.slice(1).map((r) => Array.from({ length: cols }, (_, i) => toWinAnsi(r[i] ?? '')));
      doc.autoTable({
        head: [Array.from({ length: cols }, (_, i) => toWinAnsi(rows[0][i] ?? ''))], body, startY: 48,
        styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' }, headStyles: { fillColor: [108, 92, 255] },
        alternateRowStyles: { fillColor: [244, 245, 252] }, margin: { left: 36, right: 36 }, horizontalPageBreak: true,
      });
    });
    if (first) throw new Error('The spreadsheet is empty.');
    completeJob(doc.output('arraybuffer'), pdfName(''), 'application/pdf', `Converted ${wb.SheetNames.length} sheet(s) into a PDF.`);
};

