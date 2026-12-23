'use strict';
/* ---- compare preview ---- */
async function buildComparePreview() {
  $('preview-heading').textContent = 'Side-by-side comparison';
  const body = $('preview-body');
  if (loadedFiles.length < 2) { body.innerHTML = `<div class="note text-center">Add a second PDF to compare.</div>`; return; }
  const [a, b] = await Promise.all([extractPdfTextLines(loadedFiles[0].buffer), extractPdfTextLines(loadedFiles[1].buffer)]);
  const ops = diffLines(a, b);
  const del = ops.filter((o) => o.t === 'del').length, add = ops.filter((o) => o.t === 'add').length, eq = ops.filter((o) => o.t === 'eq').length;
  const shown = ops.slice(0, 400);
  const row = (cls, txt) => `<div class="${cls ? cls : 'px-2.5 py-1 text-mut'} mb-1 min-h-[1.75rem] break-words">${txt === '' ? '&nbsp;' : escapeHtml(txt)}</div>`;
  let L = '', R = '';
  shown.forEach((o) => {
    if (o.t === 'eq') { L += row('', o.a); R += row('', o.b); }
    else if (o.t === 'del') { L += row('diff-del', o.a); R += row('', ''); }
    else { L += row('', ''); R += row('diff-add', o.b); }
  });
  body.innerHTML = `
    <div class="mb-4 flex flex-wrap gap-2"><span class="mini-pill !bg-bad/15 !text-bad">${del} removed</span><span class="mini-pill !bg-ok/15 !text-ok">${add} added</span><span class="mini-pill">${eq} unchanged</span></div>
    <div class="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
      <div class="rounded-3xl bg-surf2 p-4"><div class="mb-2 truncate text-sm font-bold">${escapeHtml(loadedFiles[0].name)}</div>${L}</div>
      <div class="rounded-3xl bg-surf2 p-4"><div class="mb-2 truncate text-sm font-bold">${escapeHtml(loadedFiles[1].name)}</div>${R}</div>
    </div>${ops.length > 400 ? `<p class="mt-3 text-center text-xs text-mut">Showing the first 400 lines — the downloaded report contains every difference.</p>` : ''}`;
}


RUNNERS['compare-pdf'] = async function () {
    if (loadedFiles.length < 2) throw new Error('Add two PDF files to compare.');
    const [a, b] = await Promise.all([extractPdfTextLines(loadedFiles[0].buffer), extractPdfTextLines(loadedFiles[1].buffer)]);
    const ops = diffLines(a, b);
    let diffs = 0;
    let rep = `PDF COMPARISON REPORT\nFile 1: ${loadedFiles[0].name}\nFile 2: ${loadedFiles[1].name}\n${'='.repeat(60)}\n\n`;
    ops.forEach((o) => { if (o.t === 'del') { diffs++; rep += `- ${o.a}\n`; } else if (o.t === 'add') { diffs++; rep += `+ ${o.b}\n`; } });
    if (!diffs) rep += 'Both PDFs contain identical text.\n';
    completeJob(new TextEncoder().encode(rep), 'comparison_report.txt', 'text/plain', `${diffs} difference(s) found.`);
};

