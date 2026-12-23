'use strict';
const THUMB_LIMIT = 150;
/* ---------------- preview stage ---------------- */
function lockedPreview(msg) {
  $('preview-body').innerHTML = `<div class="rounded-3xl bg-warn/10 p-8 text-center"><div class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-warn/20 text-xl text-warn"><i class="fa-solid fa-lock"></i></div><p class="text-sm font-semibold">${msg}</p></div>`;
}
async function buildPreviewStage() {
  if (!currentTool || !loadedFiles.length) return;
  const id = currentTool.id;
  const card = $('preview-card'), heading = $('preview-heading'), toolbar = $('preview-toolbar'), body = $('preview-body');
  toolbar.innerHTML = '';
  body.innerHTML = '<div class="p-10 text-center text-sm text-mut"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Preparing preview…</div>';
  card.classList.remove('hidden');
  const first = loadedFiles[0];
  const isPdf = extOf(first.name) === 'pdf';

  try {
    if (isPdf && first.encrypted && id !== 'unlock-pdf' && !['compare-pdf'].includes(id)) {
      heading.textContent = 'Password-protected PDF';
      lockedPreview('This PDF is password-protected. Run it through <strong>Unlock PDF</strong> first, then come back to this tool.');
      return;
    }
    if (isPdf && id === 'unlock-pdf') {
      heading.textContent = first.encrypted ? 'Password-protected PDF' : 'File preview';
      if (first.encrypted) { lockedPreview('This PDF is locked. Enter its password on the right, then press <strong>Unlock PDF</strong>.'); return; }
    }

    // A. thumbnail grid tools
    if (isPdf && ['organize-pdf', 'remove-pages', 'extract-pages', 'rotate-pdf'].includes(id)) {
      heading.textContent = { 'organize-pdf': 'Drag pages to reorder', 'remove-pages': 'Click pages to remove them', 'extract-pages': 'Click pages to keep them', 'rotate-pdf': 'Rotate individual pages (optional)' }[id];
      if (id === 'extract-pages') toolbar.innerHTML = `<button type="button" class="btn-soft !px-3.5 !py-1.5 text-xs" onclick="selectAllPages(true)">Select all</button><button type="button" class="btn-soft !px-3.5 !py-1.5 text-xs" onclick="selectAllPages(false)">Clear</button>`;
      const pdf = await safeLoadPdfJs(first.buffer);
      pageItems = [];
      for (let i = 0; i < pdf.numPages; i++) pageItems.push({ index: i, rotation: 0, deleted: false, selected: false, thumbUrl: null });
      renderPageThumbGrid();
      for (let i = 1; i <= pdf.numPages; i++) {
        if (currentTool?.id !== id || loadedFiles[0] !== first) return; // user moved on
        if (i > THUMB_LIMIT) { if (i === THUMB_LIMIT + 1) toast(`Large document: previews are generated for the first ${THUMB_LIMIT} pages only (all pages are still processed).`, 'info'); continue; }
        await tick();
        const url = await renderPageToUrl(pdf, i, 0.4);
        const it = pageItems.find((p) => p.index === i - 1);
        if (it) it.thumbUrl = url;
        const img = $('thumb-' + (i - 1));
        if (img) { img.src = url; img.classList.remove('opacity-0'); }
      }
      return;
    }

    if (isPdf && id === 'pdf-forms') { await initForms(first); return; }

    // B. interactive stage
    if (isPdf && ['sign-pdf', 'redact-pdf', 'edit-pdf'].includes(id)) {
      await initStage(first, id);
      return;
    }

    // C. crop preview
    if (isPdf && id === 'crop-pdf') { await initCropPreview(first); return; }

    // D. PDF -> Excel table preview
    if (isPdf && id === 'pdf-to-excel') {
      heading.textContent = 'Extracted table preview (first 14 rows)';
      const pages = await extractAllLines(first.buffer);
      const rows = pages.flat().slice(0, 14).map((l) => l.cells.map((c) => c.str));
      body.innerHTML = rows.length
        ? `<div class="overflow-x-auto rounded-3xl border border-line"><table class="min-w-full text-left text-xs"><tbody class="divide-y divide-line">${rows.map((r, ri) => `<tr class="${ri === 0 ? 'bg-surf2 font-bold' : ''}">${r.map((c) => `<td class="whitespace-nowrap px-3 py-2">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : `<div class="note text-center">No extractable text found — this PDF may be a scan (images only).</div>`;
      return;
    }

    // E. compare
    if (isPdf && id === 'compare-pdf') { await buildComparePreview(); return; }

    // F. generic previews
    heading.textContent = 'File preview';
    if (isPdf) {
      const pdf = await safeLoadPdfJs(first.buffer);
      const limit = Math.min(pdf.numPages, 6);
      let html = '<div class="grid grid-cols-2 gap-4 sm:grid-cols-3">';
      for (let i = 1; i <= limit; i++) {
        const url = await renderPageToUrl(pdf, i, 0.45);
        html += `<div class="rounded-3xl bg-surf2 p-3 text-center"><img src="${url}" alt="Page ${i}" class="mx-auto mb-2 max-h-44 rounded-xl object-contain shadow-md" /><span class="mini-pill">Page ${i} of ${pdf.numPages}</span></div>`;
      }
      body.innerHTML = html + '</div>' + (pdf.numPages > limit ? `<p class="mt-3 text-center text-xs text-mut">+ ${pdf.numPages - limit} more pages</p>` : '');
    } else if (first.type.startsWith('image/') || IMG_EXT.includes(extOf(first.name))) {
      const urls = loadedFiles.map((f) => URL.createObjectURL(new Blob([f.buffer], { type: f.type || 'image/*' })));
      body.innerHTML = `<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">${urls.map((u, i) => `<div class="rounded-3xl bg-surf2 p-3 text-center"><img src="${u}" alt="Image ${i + 1}" class="mx-auto h-36 rounded-xl object-contain" /><span class="mini-pill mt-2">Image ${i + 1}</span></div>`).join('')}</div>`;
    } else {
      body.innerHTML = `<div class="rounded-3xl bg-surf2 p-8 text-center text-sm text-mut">Ready to convert <strong class="text-ink">${escapeHtml(first.name)}</strong></div>`;
    }
  } catch (err) {
    console.error(err);
    heading.textContent = 'Preview unavailable';
    body.innerHTML = `<div class="rounded-3xl bg-bad/10 p-6 text-center text-sm"><i class="fa-solid fa-triangle-exclamation mb-2 text-bad"></i><p class="font-semibold">Could not preview this file.</p><p class="mt-1 text-xs text-mut">${escapeHtml(err.message || String(err))}${id === 'repair' ? '' : ' — try the Repair PDF tool.'}</p></div>`;
  }
}

function renderPageThumbGrid() {
  const id = currentTool.id;
  const body = $('preview-body');
  const canReorder = id === 'organize-pdf';
  const canRotate = id === 'organize-pdf' || id === 'rotate-pdf';
  const canDelete = id === 'organize-pdf' || id === 'remove-pages';
  body.innerHTML = `<div class="grid grid-cols-2 gap-4 sm:grid-cols-3">${pageItems.map((p, idx) => {
    const cls = p.deleted ? 'is-deleted' : (p.selected && id === 'extract-pages') ? 'is-selected' : '';
    const click = id === 'remove-pages' ? `toggleDeletePageItem(${idx})` : id === 'extract-pages' ? `toggleSelectPageItem(${idx})` : '';
    return `
    <div class="thumb-card ${cls}">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-1.5">
        <span class="mini-pill whitespace-nowrap !bg-surf">${id === 'extract-pages' && p.selected ? '<i class="fa-solid fa-check text-brand"></i>' : ''} ${p.blank ? 'Blank' : 'Page ' + (p.index + 1)}</span>
        <div class="flex items-center gap-1">
          ${canReorder ? `<button type="button" class="btn-icon !h-7 !w-7 !text-[10px]" onclick="movePageItem(${idx},-1)" title="Move earlier"><i class="fa-solid fa-arrow-left"></i></button><button type="button" class="btn-icon !h-7 !w-7 !text-[10px]" onclick="movePageItem(${idx},1)" title="Move later"><i class="fa-solid fa-arrow-right"></i></button>` : ''}
          ${canRotate ? `<button type="button" class="btn-icon !h-7 !w-7 !text-[10px]" onclick="rotatePageItem(${idx})" title="Rotate"><i class="fa-solid fa-rotate-right"></i></button>` : ''}
          ${canDelete ? `<button type="button" class="btn-icon-danger !h-7 !w-7 !text-[10px]" onclick="toggleDeletePageItem(${idx})" title="${p.deleted ? 'Restore' : 'Delete'}"><i class="fa-solid ${p.deleted ? 'fa-rotate-left' : 'fa-trash'}"></i></button>` : ''}
        </div>
      </div>
      <div ${click ? `onclick="${click}"` : ''} ${canReorder ? `data-drag="${idx}" onpointerdown="thumbDragStart(event)" style="touch-action:none;cursor:grab"` : ''} class="flex h-36 items-center justify-center overflow-hidden rounded-2xl bg-surf ${click ? 'cursor-pointer' : ''}">
        <img id="thumb-${p.index}" draggable="false" src="${p.thumbUrl || ''}" alt="Page ${p.index + 1}" style="transform:rotate(${p.rotation}deg)" class="max-h-32 object-contain shadow-sm transition-transform ${p.thumbUrl ? '' : 'opacity-0'}" />
      </div>
    </div>`;
  }).join('')}</div>`;
}
function movePageItem(i, d) { const t = i + d; if (t < 0 || t >= pageItems.length) return; [pageItems[i], pageItems[t]] = [pageItems[t], pageItems[i]]; renderPageThumbGrid(); }
function rotatePageItem(i) { pageItems[i].rotation = (pageItems[i].rotation + 90) % 360; renderPageThumbGrid(); }
function toggleDeletePageItem(i) { pageItems[i].deleted = !pageItems[i].deleted; renderPageThumbGrid(); }
function toggleSelectPageItem(i) { pageItems[i].selected = !pageItems[i].selected; renderPageThumbGrid(); }
function selectAllPages(v) { pageItems.forEach((p) => { p.selected = v; }); renderPageThumbGrid(); }


function addBlankPage() {
  if (!pageItems.length) return toast('Select a PDF first.', 'info');
  pageItems.push({ index: -1 - pageItems.length, blank: true, rotation: 0, deleted: false, selected: false, thumbUrl: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2290%22 height=%22127%22%3E%3Crect width=%2290%22 height=%22127%22 fill=%22white%22 stroke=%22%23bbb%22/%3E%3C/svg%3E' });
  renderPageThumbGrid();
}
/* drag to reorder with mouse or finger */
function thumbDragStart(e) {
  if (e.button > 0) return;
  const el = e.currentTarget, from = +el.dataset.drag, card = el.closest('.thumb-card');
  const x0 = e.clientX, y0 = e.clientY;
  let moved = false, over = null;
  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
    moved = true;
    card.classList.add('dragging');
    card.style.transform = `translate(${ev.clientX - x0}px, ${ev.clientY - y0}px)`;
    const hit = document.elementsFromPoint(ev.clientX, ev.clientY).map((n) => n.closest('.thumb-card')).find((n) => n && n !== card);
    if (over && over !== hit) over.classList.remove('drop-here');
    over = hit || null;
    if (over) over.classList.add('drop-here');
    if (ev.clientY < 90) window.scrollBy(0, -12); else if (ev.clientY > innerHeight - 110) window.scrollBy(0, 12);
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (!moved) return;
    if (over) {
      const to = +over.querySelector('[data-drag]').dataset.drag;
      pageItems.splice(to, 0, pageItems.splice(from, 1)[0]);
    }
    renderPageThumbGrid();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
