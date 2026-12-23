'use strict';
RUNNERS['pdf-to-excel'] = async function () {
    const fmt = $('opt-xlsx-type').value;
    const pages = await extractAllLines(F0().buffer, (i, n) => updateProgress(8 + (i / n) * 80, `Reading page ${i} of ${n}…`));
    const toCell = (s) => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s);
    const pageRows = pages.map((ls) => ls.map((l) => l.cells.map((c) => toCell(c.str))));
    if (!pageRows.flat().length) throw new Error('No text found — this PDF looks like a scan (images only).');
    const nm = baseName(F0().name);
    if (fmt === 'csv') {
      const ws = XLSX.utils.aoa_to_sheet(pageRows.flat());
      completeJob('﻿' + XLSX.utils.sheet_to_csv(ws), `${nm}.csv`, 'text/csv;charset=utf-8', `Exported ${pageRows.flat().length} rows to CSV.`);
      return;
    }
    const wb = XLSX.utils.book_new();
    pageRows.forEach((rows, i) => { if (rows.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), `Page ${i + 1}`.slice(0, 31)); });
    completeJob(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }), `${nm}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `Exported ${pageRows.flat().length} rows across ${wb.SheetNames.length} sheet(s).`);
};

