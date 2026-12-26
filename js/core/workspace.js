const CAT_HUES = ['#7c3aed', '#e11d48', '#0d9488', '#ea580c', '#2563eb', '#db2777'];
'use strict';
/* =========================================================================
   Home, navigation, workspace, options, file handling and previews
   ========================================================================= */
function renderChips() {
  const SHORT = { all: 'All tools', organize: 'Organize', optimize: 'Optimize', 'from-pdf': 'From PDF', 'to-pdf': 'To PDF', edit: 'Edit', security: 'Security' };
  const html = [{ id: 'all' }, ...CATEGORIES]
    .map((c) => `<button type="button" onclick="filterCategory('${c.id}')" class="chip ${c.id === activeCategory ? 'chip-active' : ''}">${SHORT[c.id]}</button>`).join('');
  $('cat-chips').innerHTML = html;
  $('cat-chips-m').innerHTML = html;
}
function filterCategory(cat) {
  activeCategory = cat;
  renderChips();
  if ($('home-view').classList.contains('hidden')) goHome(); else renderToolGrid();
}
function goHome() {
  if (typeof stopWebcam === 'function') stopWebcam();
  currentTool = null;
  $('workspace-view').classList.add('hidden');
  $('home-view').classList.remove('hidden');
  renderToolGrid();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderToolGrid() {
  const container = $('tools-container');
  const q = ($('search-input')?.value || '').trim().toLowerCase();
  container.innerHTML = '';
  CATEGORIES.forEach((cat) => {
    if (activeCategory !== 'all' && activeCategory !== cat.id) return;
    const list = TOOLS.filter((t) => t.cat === cat.id && (!q || (t.name + ' ' + t.desc).toLowerCase().includes(q)));
    if (!list.length) return;
    const sec = document.createElement('section');
    const no = String(CATEGORIES.indexOf(cat) + 1).padStart(2, '0');
    sec.innerHTML = `
      <div class="sec-head"><h2>${cat.title}</h2><span class="sec-count">${list.length} ${list.length === 1 ? 'tool' : 'tools'}</span></div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        ${list.map((t) => `
          <button type="button" onclick="openWorkspace('${t.id}')" class="tool-card group" data-tool="${t.id}" style="--cc:${CAT_HUES[CATEGORIES.indexOf(cat) % CAT_HUES.length]}">
            <div class="mb-4 flex items-start justify-between">
              <span class="icon-badge"><i class="fa-solid ${t.icon}"></i></span>
              <span class="go-pill"><i class="fa-solid fa-arrow-right"></i></span>
            </div>
            <h3 class="mb-1">${t.name}</h3>
            <p class="mb-4 text-[13px] leading-relaxed">${t.desc}</p>
            <span class="t-meta">${t.multi ? 'Multiple files' : 'Single file'}</span>
          </button>`).join('')}
      </div>`;
    container.appendChild(sec);
  });
  if (!container.innerHTML) {
    container.innerHTML = `<div class="card mx-auto max-w-lg p-12 text-center"><i class="fa-solid fa-magnifying-glass mb-3 text-3xl text-mut/50"></i><h3 class="font-bold">No matching tools</h3><p class="mt-1 text-sm text-mut">Try "merge", "compress", "word", "jpg", "sign" or "split".</p></div>`;
  }
}

/* ---------------- workspace ---------------- */
function openWorkspace(toolId) {
  const tool = TOOLS.find((t) => t.id === toolId);
  if (!tool) return;
  currentTool = tool;
  loadedFiles = []; pageItems = []; redactRects = {}; editItems = {}; scannedFrames = [];
  lastResultBlob = null; busy = false;
  sigState = { page: 1, x: 0.55, y: 0.78, w: 0.24, png: null, aspect: 0.3, placed: false };
  stage.pdf = null; stage.base = null; stage.page = 1;
  if (typeof stopWebcam === 'function') stopWebcam();

  $('home-view').classList.add('hidden');
  $('workspace-view').classList.remove('hidden');
  ['files-card', 'preview-card', 'progress-wrapper', 'download-card'].forEach((i) => $(i).classList.add('hidden'));

  const icon = $('ws-icon');
  icon.className = `icon-badge !h-12 !w-12 shrink-0 cat-${tool.cat}`;
  icon.innerHTML = `<i class="fa-solid ${tool.icon}"></i>`;
  $('workspace-view').dataset.tool = tool.id;
  $('work-ico').className = `fa-solid ${tool.icon}`;
  $('ws-title').textContent = tool.name;
  $('ws-subtitle').textContent = tool.desc;
  $('sidebar-heading').textContent = `${tool.name} options`;
  $('action-btn-label').textContent = tool.btn;
  $('action-btn').disabled = false;
  $('add-more-btn').classList.toggle('hidden', !tool.multi);

  const picker = $('file-picker');
  picker.value = '';
  picker.accept = tool.exts.map((e) => '.' + e).join(',');
  picker.multiple = !!tool.multi;
  $('select-files-btn').textContent = tool.id === 'scan-to-pdf' ? 'Select images or use camera' : tool.pick;
  $('dropzone-hint').textContent = 'or drop files here · processed locally on your device';
  $('dropzone').classList.remove('compact');

  renderToolOptions(toolId);
  if (toolId === 'scan-to-pdf') openScannerPreview();
  if (toolId === 'html-to-pdf') openHtmlEditorPreview();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function resetWorkspace() { if (currentTool) openWorkspace(currentTool.id); }

const opt = {
  select: (id, label, options, extra = '') => `<div><label class="lbl" for="${id}">${label}</label><select id="${id}" class="fld" ${extra}>${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`,
  text: (id, label, value = '', extra = '') => `<div><label class="lbl" for="${id}">${label}</label><input id="${id}" type="text" value="${value}" class="fld" ${extra} /></div>`,
  num: (id, label, value, extra = '') => `<div><label class="lbl" for="${id}">${label}</label><input id="${id}" type="number" value="${value}" class="fld" ${extra} /></div>`,
  pass: (id, label, ph = '') => `<div><label class="lbl" for="${id}">${label}</label><input id="${id}" type="password" placeholder="${ph}" autocomplete="off" class="fld" /></div>`,
  check: (id, label, checked = false) => `<label class="chk-row"><input id="${id}" type="checkbox" ${checked ? 'checked' : ''} /> ${label}</label>`,
  note: (html) => `<p class="note">${html}</p>`,
};

function renderToolOptions(id) {
  const o = opt;
  const map = {
    'merge': o.note('Use the up / down arrows in the file list to set the order. Password-protected files must be unlocked first.'),
    'split': o.select('opt-split-mode', 'Split mode', [['all', 'Every page into its own PDF (ZIP)'], ['range', 'Custom page ranges'], ['fixed', 'Fixed number of pages per file (ZIP)']], 'onchange="onSplitModeChange()"')
      + `<div id="split-val-wrap">${o.text('opt-split-val', 'Pages', '1-2', 'placeholder="e.g. 1-3, 5"')}</div>`,
    'remove-pages': o.note('Click a page thumbnail (or its trash button) to mark it for removal.') + o.text('opt-remove-list', 'Or type page numbers', '', 'placeholder="e.g. 2, 4-6"'),
    'extract-pages': o.note('Click page thumbnails to select the pages you want to keep.') + o.text('opt-extract-list', 'Or type page numbers', '', 'placeholder="e.g. 1, 3-4"') + o.check('opt-extract-zip', 'One separate PDF per page (ZIP)'),
    'organize-pdf': o.note('Drag a page by its picture (or use the arrows) to reorder. Rotate or delete with the buttons.')
      + `<button type="button" onclick="addBlankPage()" class="btn-soft w-full !py-2 text-xs"><i class="fa-solid fa-plus"></i> Add a blank page at the end</button>`,
    'scan-to-pdf': o.select('opt-scan-filter', 'Enhancement', [['color', 'Original colour'], ['bw', 'Crisp black & white document']]),
    'compress': o.select('opt-compress-level', 'Compression level', [['recommended', 'Recommended — good quality, good savings'], ['extreme', 'Extreme — smallest file, lower quality'], ['less', 'Light — best quality, smaller savings']])
      + o.check('opt-compress-flatten', 'Also flatten pages to images (maximum shrink)')
      + o.note('Embedded JPEG images are recompressed and the file structure is optimised; text stays selectable. If nothing can be saved, your original is kept untouched.'),
    'ocr-pdf': o.select('opt-ocr-lang', 'Language in the document', [['eng', 'English'], ['kan', 'Kannada (ಕನ್ನಡ)'], ['eng+kan', 'English + Kannada'], ['hin', 'Hindi (हिन्दी)'], ['eng+hin', 'English + Hindi']])
      + o.select('opt-ocr-speed', 'Speed', [['220', 'Fast — clear printed pages'], ['300', 'Most accurate — small or faint text']])
      + o.select('opt-ocr-out', 'Output', [['pdf', 'Searchable PDF'], ['txt', 'Plain text (.txt)']])
      + o.check('opt-ocr-skip', 'Skip pages that already have text', true)
      + o.note('Runs on this device; allow a few seconds per page. Clear, upright scans give the best results.'),
    'pdf-to-pdfa': o.select('opt-pdfa-ocr', 'Searchable text (OCR)', [['eng', 'Yes — English'], ['kan', 'Yes — Kannada'], ['eng+kan', 'Yes — English + Kannada'], ['hin', 'Yes — Hindi'], ['eng+hin', 'Yes — English + Hindi'], ['', 'No — images only (fastest)']])
      + o.note('Pages are rebuilt as images so the file meets PDF/A-2b. Links, forms and vector text are not carried over; the OCR option adds searchable text back.'),
    'pdf-forms': o.select('opt-form-type', 'New field to draw', [['text', 'Text box'], ['check', 'Checkbox']])
      + `<button type="button" onclick="undoFormField()" class="btn-soft w-full !py-2 text-xs"><i class="fa-solid fa-rotate-left"></i> Undo new field on this page</button>`
      + o.check('opt-form-flatten', 'Lock answers into the page (flatten)')
      + o.note('Fill the fields below the preview. Drag on the page to add a new field.'),
    'repair': o.note('Re-reads the file tolerantly and rebuilds its structure. If it is too damaged, pages are re-rendered from what can be read.'),
    'pdf-to-jpg': o.select('opt-img-type', 'Image format', [['image/jpeg', 'JPG (.jpg)'], ['image/png', 'PNG (.png)']])
      + o.select('opt-img-dpi', 'Resolution', [['2.0833', '150 DPI — standard'], ['1', '72 DPI — screen'], ['4.1667', '300 DPI — print']]),
    'pdf-to-word': o.note('Text, headings and paragraphs are extracted into an editable .docx. Images and complex layouts are not reproduced.'),
    'pdf-to-excel': o.select('opt-xlsx-type', 'Output format', [['xlsx', 'Excel workbook (.xlsx)'], ['csv', 'Comma separated (.csv)']])
      + o.note('Works best on PDFs that contain real text tables. Scanned (image-only) PDFs contain no text to extract.'),
    'pdf-to-ppt': o.note('Each PDF page becomes a crisp 16:9 slide image.'),
    'jpg-to-pdf': o.select('opt-img-orient', 'Orientation', [['portrait', 'Portrait'], ['landscape', 'Landscape']])
      + o.select('opt-img-pagesize', 'Page size', [['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same size as the image']])
      + o.select('opt-img-margin', 'Margin', [['20', 'Small'], ['0', 'None'], ['48', 'Large']]),
    'word-to-pdf': o.note('Converts text, headings, lists and tables from .docx (and plain .txt) into searchable PDF text. Images and advanced layout are not reproduced.'),
    'excel-to-pdf': o.select('opt-excel-orient', 'Orientation', [['landscape', 'Landscape (wide tables)'], ['portrait', 'Portrait']]) + o.note('Every sheet in the workbook is converted.'),
    'ppt-to-pdf': o.note('Extracts the text of every slide from a .pptx (images and layout are not reproduced). Slide images are placed as full pages.'),
    'html-to-pdf': o.note('Edit the HTML on the left or choose an .html file. Remote images, fonts and scripts are never loaded — everything stays offline.'),
    'rotate-pdf': o.select('opt-rot-deg', 'Rotate all pages', [['90', '90° clockwise'], ['270', '90° counter-clockwise'], ['180', '180°'], ['0', 'No change (use per-page buttons)']]),
    'page-numbers': o.select('opt-pn-pos', 'Position', [['bottom-right', 'Bottom right'], ['bottom-center', 'Bottom centre'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-center', 'Top centre'], ['top-left', 'Top left']])
      + o.select('opt-pn-format', 'Format', [['pageof', 'Page 1 of N'], ['number', '1, 2, 3…'], ['dash', '- 1 -']])
      + `<div class="grid grid-cols-2 gap-3">${o.num('opt-pn-start', 'Start at', 1, 'min="1"')}${o.num('opt-pn-size', 'Font size', 11, 'min="6" max="36"')}</div>`,
    'watermark': o.text('opt-wm-text', 'Watermark text', 'CONFIDENTIAL')
      + `<div class="grid grid-cols-2 gap-3">${o.select('opt-wm-pos', 'Layout', [['center', 'Diagonal centre'], ['tiled', 'Tiled'], ['bottom', 'Footer']])}${o.select('opt-wm-size', 'Size', [['1', 'Medium'], ['0.65', 'Small'], ['1.35', 'Large']])}</div>`
      + `<div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="opt-wm-color">Colour</label><input id="opt-wm-color" type="color" value="#6c5cff" class="fld" /></div><div><label class="lbl" for="opt-wm-opacity">Opacity</label><input id="opt-wm-opacity" type="range" min="0.1" max="0.9" step="0.05" value="0.3" class="mt-3" /></div></div>`,
    'crop-pdf': o.note('Trim the margins (in points, 72 pt = 1 inch). The preview shows what stays.')
      + `<div class="grid grid-cols-2 gap-3">${['top', 'bottom', 'left', 'right'].map((s) => o.num('opt-crop-' + s, s[0].toUpperCase() + s.slice(1), 36, 'min="0" oninput="updateCropPreview()"')).join('')}</div>`,
    'edit-pdf': o.select('opt-edit-tool', 'Tool', [['text', 'Text — click to place'], ['highlight', 'Highlight — drag a box'], ['rect', 'Rectangle — drag a box'], ['pen', 'Pen — draw freehand']], 'onchange="onEditToolChange()"')
      + `<div id="edit-text-wrap">${o.text('opt-edit-str', 'Text', 'Approved')}${''}</div>`
      + `<div class="grid grid-cols-2 gap-3">${o.num('opt-edit-size', 'Text size', 16, 'min="6" max="96"')}${o.num('opt-edit-stroke', 'Line width', 2, 'min="1" max="12"')}</div>`
      + `<div><label class="lbl" for="opt-edit-color">Colour</label><input id="opt-edit-color" type="color" value="#e5322d" class="fld" /></div>`
      + `<div class="grid grid-cols-2 gap-3"><button type="button" onclick="undoEdit()" class="btn-soft !py-2 text-xs"><i class="fa-solid fa-rotate-left"></i> Undo</button><button type="button" onclick="clearPageEdits()" class="btn-soft !py-2 text-xs"><i class="fa-solid fa-trash"></i> Clear page</button></div>`,
    'unlock-pdf': o.pass('opt-unlock-pwd', 'PDF password (if it has one)', 'Leave empty if there is none')
      + o.note('Pages are rebuilt without any password or permission restrictions. Text stays searchable. Only unlock files you are allowed to open.'),
    'protect-pdf': o.pass('opt-protect-pwd', 'Password', 'Choose a strong password') + o.pass('opt-protect-pwd2', 'Confirm password')
      + o.check('opt-protect-print', 'Allow printing', true) + o.check('opt-protect-copy', 'Allow copying text', true) + o.check('opt-protect-edit', 'Allow editing', false)
      + o.note('Text and images stay intact — the file is encrypted, not flattened. There is no password recovery: keep it somewhere safe.'),
    'sign-pdf': o.select('opt-sig-mode', 'Signature type', [['type', 'Type my name'], ['draw', 'Draw it'], ['image', 'Upload an image']], 'onchange="onSignModeChange(this.value)"')
      + `<div id="sig-type-box">${o.text('opt-sig-name', 'Full name', 'Alex Morgan', 'oninput="repaintStage()"')}</div>`
      + `<div id="sig-img-box" class="hidden"><label class="lbl">Signature image</label><input type="file" accept="image/*" onchange="onSigImagePicked(event)" class="fld !rounded-3xl !py-2 text-xs" />${o.check('opt-sig-transparent', 'Remove white background', true)}</div>`
      + `<div><label class="lbl" for="opt-sig-size">Signature size</label><input id="opt-sig-size" type="range" min="0.1" max="0.6" step="0.01" value="0.24" class="mt-1" oninput="onSigSize(this.value)" /></div>`
      + o.select('opt-sig-apply', 'Apply to', [['one', 'Only the placed page'], ['all', 'Every page'], ['last', 'Last page']])
      + o.note('Click on the page preview to place your signature. Drag to reposition.'),
    'redact-pdf': o.note('Drag on the preview to draw black boxes. Pages with boxes are rebuilt as flattened images, so the covered text is <strong>permanently removed</strong>.')
      + `<button type="button" onclick="clearPageRedactions()" class="btn-soft w-full !py-2 text-xs"><i class="fa-solid fa-eraser"></i> Clear boxes on this page</button>`,
    'compare-pdf': o.note('Add <strong>two PDFs</strong>. Lines that were removed show in red, lines that were added show in green.'),
  };
  $('options-panel').innerHTML = map[id] || '';
  if (id === 'split') onSplitModeChange();
}
function onSplitModeChange() {
  const m = $('opt-split-mode').value;
  const wrap = $('split-val-wrap');
  wrap.classList.toggle('hidden', m === 'all');
  const lab = wrap.querySelector('label'), inp = $('opt-split-val');
  if (m === 'range') { lab.textContent = 'Page ranges'; inp.placeholder = 'e.g. 1-3, 5'; if (!/[-,]/.test(inp.value) && inp.dataset.m !== 'range') inp.value = '1-2'; }
  if (m === 'fixed') { lab.textContent = 'Pages per file'; inp.placeholder = 'e.g. 2'; if (inp.dataset.m !== 'fixed') inp.value = '2'; }
  inp.dataset.m = m;
}

/* ---------------- drag & drop / file ingest ---------------- */
function onDragOver(e) { e.preventDefault(); $('dropzone').classList.add('drag-active'); }
function onDragLeave(e) { e.preventDefault(); $('dropzone').classList.remove('drag-active'); }
function onDropFiles(e) {
  e.preventDefault();
  $('dropzone').classList.remove('drag-active');
  if (e.dataTransfer.files?.length) ingestFiles(Array.from(e.dataTransfer.files));
}
function onFilePicked(e) {
  if (e.target.files?.length) ingestFiles(Array.from(e.target.files));
  e.target.value = '';
}
// never let a stray drop navigate away from the app
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { if (!e.target.closest?.('#dropzone')) e.preventDefault(); });

async function ingestFiles(fileList) {
  if (!currentTool) return;
  const tool = currentTool;
  const ok = [];
  for (const f of fileList) {
    const ext = extOf(f.name);
    const accepted = tool.exts.includes(ext) || (tool.exts.includes('jpg') && f.type.startsWith('image/'));
    if (accepted) ok.push(f); else toast(`"${f.name}" is not supported here (expected: ${tool.exts.map((x) => '.' + x).join(' ')})`, 'error');
  }
  if (!ok.length) return;
  if (!tool.multi) loadedFiles = [];

  for (const file of ok) {
    try {
      const buffer = await file.arrayBuffer();
      const entry = { name: file.name, size: file.size, type: file.type || '', buffer, pageCount: null, encrypted: false };
      if (extOf(file.name) === 'pdf') {
        try {
          entry.pageCount = (await PDFDocument.load(new Uint8Array(buffer))).getPageCount();
        } catch (e) {
          if (/encrypt/i.test(e.message || '')) {
            entry.encrypted = true;
            try { entry.pageCount = (await safeLoadPdfJs(buffer)).numPages; } catch (_) { entry.pageCount = null; }
          } else entry.pageCount = '?';
        }
      }
      loadedFiles.push(entry);
    } catch (err) { toast(`Could not read ${file.name}: ${err.message}`, 'error'); }
  }
  if (tool.id === 'compare-pdf' && loadedFiles.length > 2) { loadedFiles = loadedFiles.slice(-2); toast('Compare uses two files — keeping the latest two.', 'info'); }
  if (tool.id === 'html-to-pdf' && loadedFiles.length) {
    $('html-code-area').value = new TextDecoder().decode(loadedFiles[0].buffer);
    loadedFiles = [];
  }
  renderFilesList();
  $('download-card').classList.add('hidden');
  await buildPreviewStage();
}

function renderFilesList() {
  const card = $('files-card'), list = $('files-list');
  $('files-count').textContent = loadedFiles.length;
  $('dropzone').classList.toggle('compact', loadedFiles.length > 0);
  if (!loadedFiles.length) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  list.innerHTML = loadedFiles.map((f, i) => `
    <div class="file-row">
      <div class="flex min-w-0 items-center gap-3">
        <span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style="background:linear-gradient(135deg,rgb(var(--brand)),rgb(var(--brand2)))">${i + 1}</span>
        <div class="min-w-0">
          <div class="truncate text-sm font-semibold">${escapeHtml(f.name)}</div>
          <div class="text-[11px] text-mut">${formatSize(f.size)}${f.pageCount ? ` · ${f.pageCount} page${f.pageCount === 1 ? '' : 's'}` : ''}${f.encrypted ? ' · <span class="font-bold text-warn"><i class="fa-solid fa-lock"></i> password protected</span>' : ''}</div>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        ${loadedFiles.length > 1 ? `<button type="button" class="btn-icon" onclick="shiftFile(${i},-1)" title="Move up"><i class="fa-solid fa-arrow-up text-xs"></i></button><button type="button" class="btn-icon" onclick="shiftFile(${i},1)" title="Move down"><i class="fa-solid fa-arrow-down text-xs"></i></button>` : ''}
        <button type="button" class="btn-icon-danger" onclick="deleteFile(${i})" title="Remove"><i class="fa-solid fa-xmark"></i></button>
      </div>
    </div>`).join('');
}
function shiftFile(i, d) {
  const t = i + d;
  if (t < 0 || t >= loadedFiles.length) return;
  [loadedFiles[i], loadedFiles[t]] = [loadedFiles[t], loadedFiles[i]];
  renderFilesList();
  if (currentTool.id === 'compare-pdf') buildPreviewStage();
}
function deleteFile(i) {
  loadedFiles.splice(i, 1);
  renderFilesList();
  if (!loadedFiles.length) { if (!['scan-to-pdf', 'html-to-pdf'].includes(currentTool.id)) $('preview-card').classList.add('hidden'); }
  else buildPreviewStage();
}


