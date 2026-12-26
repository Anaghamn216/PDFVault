'use strict';
/* My Files: folders of documents kept in this browser (IndexedDB). Nothing is uploaded. */
let workFolder = null;          // folder the current tool was opened from: results are saved back into it
let mfOpen = null;              // folder shown on the My Files screen
const mfSel = new Set();
let _db = null;
function mfDb() {
  return (_db ||= new Promise((res, rej) => {
    const r = indexedDB.open('pdfvault-files', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('folders', { keyPath: 'id', autoIncrement: true });
      r.result.createObjectStore('files', { keyPath: 'id', autoIncrement: true }).createIndex('folder', 'folder');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { _db = null; rej(new Error('This browser is blocking storage (private mode?), so My Files is unavailable.')); };
  }));
}
async function mfTx(store, mode, fn) {
  const db = await mfDb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && req.result);
    t.onerror = t.onabort = () => rej(new Error(t.error?.name === 'QuotaExceededError' ? 'Not enough storage space on this device.' : 'Could not access My Files.'));
  });
}
/* Files live in a real folder on the device when the user has chosen one (see device-storage.js),
   otherwise in this browser's database. */
const idbStore = {
  all: (s) => mfTx(s, 'readonly', (o) => o.getAll()),
  get: (s, id) => mfTx(s, 'readonly', (o) => o.get(id)),
  put: (s, v) => mfTx(s, 'readwrite', (o) => o.put(v)),
  del: (s, id) => mfTx(s, 'readwrite', (o) => o.delete(id)),
  filesIn: (folder) => mfTx('files', 'readonly', (o) => o.index('folder').getAll(folder)),
};
const mfStore = async () => ((await DeviceStore.connected()) ? DeviceStore : idbStore);
const mfAll = async (s) => (await mfStore()).all(s);
const mfGet = async (s, id) => (await mfStore()).get(s, id);
const mfPut = async (s, v) => (await mfStore()).put(s, v);
const mfDel = async (s, id) => (await mfStore()).del(s, id);
const mfFilesIn = async (folder) => (await mfStore()).filesIn(folder);
const mfId = (v) => (/^\d+$/.test(v) ? +v : v); // browser ids are numbers, device ids are paths
async function mfFolders() {
  let list = await mfAll('folders');
  if (!list.length) { await mfPut('folders', { name: 'My Documents', created: Date.now() }); list = await mfAll('folders'); }
  return list;
}
const MF_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', txt: 'text/plain' };
async function mfThumb(blob, name) {
  try {
    const ext = extOf(name);
    let src;
    if (ext === 'pdf') src = (await renderPageToCanvas(await safeLoadPdfJs(await blob.arrayBuffer()), 1, 0.2)).canvas;
    else if (IMG_EXT.includes(ext)) src = await createImageBitmap(blob);
    else return '';
    return drawToCanvas(src, { maxDim: 120 }).toDataURL('image/jpeg', 0.7);
  } catch (e) { return ''; }
}
async function storeInFolder(folder, blob, name, quiet) {
  try {
    const f = await mfGet('folders', folder);
    if (!f) throw new Error('That folder no longer exists.');
    const taken = new Set((await mfFilesIn(folder)).map((x) => x.name));
    let n = name;
    for (let i = 2; taken.has(n); i++) n = `${baseName(name)} (${i}).${extOf(name)}`;
    await mfPut('files', { folder, name: n, size: blob.size, type: blob.type || MF_TYPES[extOf(n)] || '', created: Date.now(), blob, thumb: (await DeviceStore.connected()) ? '' : await mfThumb(blob, n) });
    navigator.storage?.persist?.();
    if (!quiet) toast(`Saved “${n}” in ${f.name}.`, 'success');
    return true;
  } catch (e) { toast(e.message, 'error'); return false; }
}

/* ---- dialogs ---- */
function dialog(title, bodyHtml) {
  const o = document.createElement('div');
  o.className = 'modal-overlay open mf-sheet';
  o.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="set-head"><h2>${escapeHtml(title)}</h2><button type="button" class="hdr-btn" data-x aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>${bodyHtml}</div>`;
  o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-x]')) o.remove(); });
  o.addEventListener('keydown', (e) => { if (e.key === 'Escape') o.remove(); });
  document.body.appendChild(o);
  o.querySelector('[data-x]').focus();
  return o;
}
function sheet(title, items, note = '') {
  const o = dialog(title, (note ? `<p class="note">${escapeHtml(note)}</p>` : '') + `<div class="sheet-list">${items.map((it, i) => `<button type="button" data-i="${i}" class="${it.danger ? 'danger' : ''}"><i class="fa-solid ${it.icon || 'fa-folder'}"></i><span>${escapeHtml(it.label)}</span></button>`).join('')}</div>`);
  o.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { o.remove(); items[+b.dataset.i].run(); }; });
}
function askName(title, value = '') {
  return new Promise((res) => {
    const o = dialog(title, `<form><input class="fld w-full" maxlength="80" required value="${escapeHtml(value)}" aria-label="Name" /><button type="submit" class="btn-primary mt-3 w-full !py-3">Save</button></form>`);
    const input = o.querySelector('input');
    input.focus(); input.select();
    o.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = input.value.trim().replace(/[\\/:*?"<>|]/g, '-'); if (v) { o.remove(); res(v); } };
    new MutationObserver((m, ob) => { if (!o.isConnected) { ob.disconnect(); res(null); } }).observe(document.body, { childList: true });
  });
}
async function chooseFolder(title, run) {
  try {
    const folders = await mfFolders();
    sheet(title, [...folders.map((f) => ({ label: f.name, run: () => run(f.id) })),
      { label: 'New folder…', icon: 'fa-folder-plus', run: async () => { const id = await newFolder(); if (id) run(id); } }]);
  } catch (e) { toast(e.message, 'error'); }
}
async function newFolder() {
  const name = await askName('New folder');
  if (!name) return null;
  return await mfPut('folders', { name, created: Date.now() });
}
function saveResultToMyFiles(blob, name) { DeviceStore.ensureAccess(); chooseFolder('Save to folder', (id) => storeInFolder(id, blob, name)); }

/* ---- using stored files in tools ---- */
const toFile = (x) => new File([x.blob], x.name, { type: x.type });
async function useInTool(toolId, records) {
  const folder = records.length ? records[0].folder : mfOpen;
  await openWorkspace(toolId);
  workFolder = folder;
  if (records.length) await ingestFiles(records.map(toFile));
  if (folder) toast('Results from this tool are also saved in your folder.', 'info');
}
const toolsFor = (name) => TOOLS.filter((t) => t.exts.includes(extOf(name)));
async function pickFromMyFiles() {
  const tool = currentTool;
  if (!tool) return;
  try {
    if ((await DeviceStore.connected()) && !(await DeviceStore.ensureAccess())) return toast('Allow access to your folder to choose a file.', 'info');
    const folders = await mfFolders(), files = (await mfAll('files')).filter((f) => tool.exts.includes(extOf(f.name)));
    if (!files.length) return toast('No suitable files in My Files yet.', 'info');
    const where = (f) => folders.find((d) => d.id === f.folder)?.name || '';
    sheet('Choose a file', files.sort((a, b) => b.created - a.created).map((f) => ({ label: `${f.name} — ${where(f)}`, icon: 'fa-file-lines', run: () => { workFolder = f.folder; ingestFiles([toFile(f)]); } })));
  } catch (e) { toast(e.message, 'error'); }
}

/* ---- screen ---- */
async function renderMyFiles() {
  const v = $('files-view');
  if (!v) return;
  try {
    if (await DeviceStore.connected()) { if (!(await DeviceStore.allowed())) return DeviceStore.renderLocked(v); }
    const folders = await mfFolders();
    const folder = folders.find((f) => f.id === mfOpen);
    if (!folder) {
      mfOpen = null; mfSel.clear();
      const all = await mfAll('files');
      v.innerHTML = `<div class="view-head"><button type="button" class="btn-icon" onclick="showView('home')" aria-label="Back to home"><i class="fa-solid fa-arrow-left"></i></button><div><h1>My Files</h1><p>Folders kept on this device only.</p></div></div>
        ${await DeviceStore.cardHtml()}
        <div class="mf-bar"><button type="button" class="btn-primary !py-3" data-new><i class="fa-solid fa-folder-plus"></i> New folder</button></div>
        <div class="mf-grid">${folders.map((f) => { const n = all.filter((x) => x.folder === f.id); return `<button type="button" class="card mf-folder" data-folder="${escapeHtml(String(f.id))}"><i class="fa-solid fa-folder"></i><b>${escapeHtml(f.name)}</b><small>${n.length} file${n.length === 1 ? '' : 's'} · ${formatSize(n.reduce((a, x) => a + x.size, 0))}</small></button>`; }).join('')}</div>`;
      v.querySelector('[data-new]').onclick = async () => { try { if (await newFolder()) renderMyFiles(); } catch (e) { toast(e.message, 'error'); } };
      DeviceStore.wireCard(v);
      v.querySelectorAll('[data-folder]').forEach((b) => { b.onclick = () => { mfOpen = mfId(b.dataset.folder); renderMyFiles(); }; });
      return;
    }
    const files = (await mfFilesIn(folder.id)).sort((a, b) => b.created - a.created);
    for (const id of mfSel) if (!files.some((f) => f.id === id)) mfSel.delete(id);
    const chosen = files.filter((f) => mfSel.has(f.id));
    v.innerHTML = `<div class="view-head"><button type="button" class="btn-icon" data-back aria-label="All folders"><i class="fa-solid fa-arrow-left"></i></button><div class="min-w-0 flex-1"><h1 class="truncate">${escapeHtml(folder.name)}</h1><p>${files.length} file${files.length === 1 ? '' : 's'}</p></div><button type="button" class="btn-icon" data-menu aria-label="Folder options"><i class="fa-solid fa-ellipsis-vertical"></i></button></div>
      <div class="mf-bar"><button type="button" class="btn-primary !py-3" data-import><i class="fa-solid fa-upload"></i> Import</button><button type="button" class="btn-soft !py-3" data-scan><i class="fa-solid fa-camera"></i> Scan</button><input type="file" multiple class="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt,.xlsx,.xls,.csv,.pptx,.html,.htm" /></div>
      ${chosen.length ? `<div class="mf-bar mf-selbar"><b>${chosen.length} selected</b>${chosen.length > 1 && chosen.every((f) => extOf(f.name) === 'pdf') ? '<button type="button" class="btn-soft" data-merge>Merge</button>' : ''}${chosen.every((f) => IMG_EXT.includes(extOf(f.name))) ? '<button type="button" class="btn-soft" data-img>Make PDF</button>' : ''}<button type="button" class="btn-soft" data-delsel>Delete</button></div>` : ''}
      <div class="mf-list">${files.map((f) => `<div class="card mf-file"><input type="checkbox" data-sel="${escapeHtml(String(f.id))}" ${mfSel.has(f.id) ? 'checked' : ''} aria-label="Select ${escapeHtml(f.name)}" /><button type="button" data-file="${escapeHtml(String(f.id))}">${f.thumb ? `<img src="${f.thumb}" alt="" />` : '<span class="mf-ic"><i class="fa-solid fa-file-lines"></i></span>'}<span class="min-w-0"><b>${escapeHtml(f.name)}</b><small>${formatSize(f.size)} · ${new Date(f.created).toLocaleDateString()}</small></span><i class="fa-solid fa-ellipsis-vertical"></i></button></div>`).join('') || '<div class="note text-center">This folder is empty. Import a PDF or scan a document.</div>'}</div>`;
    DeviceStore.fillThumbs(v, files);
    const q = (s) => v.querySelector(s), input = q('input[type=file]');
    q('[data-back]').onclick = () => { mfOpen = null; renderMyFiles(); };
    q('[data-menu]').onclick = () => folderMenu(folder, files);
    q('[data-import]').onclick = () => input.click();
    input.onchange = async () => {
      const list = [...input.files];
      let saved = 0;
      for (const f of list) if (await storeInFolder(folder.id, f, f.name, true)) saved++;
      if (saved) toast(`Imported ${saved} file(s).`, 'success');
      renderMyFiles();
    };
    q('[data-scan]').onclick = () => useInTool('scan-to-pdf', []);
    v.querySelectorAll('[data-sel]').forEach((c) => { c.onchange = () => { c.checked ? mfSel.add(mfId(c.dataset.sel)) : mfSel.delete(mfId(c.dataset.sel)); renderMyFiles(); }; });
    v.querySelectorAll('[data-file]').forEach((b) => { b.onclick = () => fileMenu(files.find((f) => f.id === mfId(b.dataset.file))); });
    if (q('[data-merge]')) q('[data-merge]').onclick = () => useInTool('merge', [...chosen].reverse());
    if (q('[data-img]')) q('[data-img]').onclick = () => useInTool('jpg-to-pdf', [...chosen].reverse());
    if (q('[data-delsel]')) q('[data-delsel]').onclick = async () => {
      if (!(await confirmDialog({ title: `Delete ${chosen.length} file(s)?`, message: (await DeviceStore.connected()) ? 'The files are permanently deleted from your device folder.' : 'They are removed from My Files. This cannot be undone.', confirmText: 'Delete', danger: true }))) return;
      try { for (const f of chosen) await mfDel('files', f.id); } catch (e) { toast(e.message, 'error'); }
      mfSel.clear(); renderMyFiles();
    };
  } catch (e) { v.innerHTML = `<div class="note text-center">${escapeHtml(e.message)}</div>`; }
}
function folderMenu(folder, files) {
  sheet(folder.name, [
    { label: 'Rename folder', icon: 'fa-pen-to-square', run: async () => { const n = await askName('Rename folder', folder.name); if (!n) return;
      try { const id = await mfPut('folders', { ...folder, name: n }); mfOpen = id; } catch (e) { toast(e.message, 'error'); }
      renderMyFiles(); } },
    { label: 'Delete folder', icon: 'fa-trash-can', danger: true, run: async () => {
      if (!(await confirmDialog({ title: 'Delete this folder?', message: `“${folder.name}” and its ${files.length} file(s) will be removed. This cannot be undone.`, confirmText: 'Delete', danger: true }))) return;
      try {
        for (const f of files) await mfDel('files', f.id);
        await mfDel('folders', folder.id); mfOpen = null;
      } catch (e) { toast(e.message, 'error'); }
      renderMyFiles();
    } },
  ]);
}
function fileMenu(f) {
  const ext = extOf(f.name), items = [];
  if (ext === 'pdf') items.push({ label: 'View', icon: 'fa-eye', run: async () => openViewer({ buffer: await f.blob.arrayBuffer(), name: f.name, source: 'myfiles' }) });
  if (toolsFor(f.name).length) items.push({ label: 'Use in a tool…', icon: 'fa-wand-magic-sparkles', run: () => sheet('Choose a tool', toolsFor(f.name).map((t) => ({ label: t.name, icon: t.icon, run: () => useInTool(t.id, [f]) }))) });
  items.push({ label: 'Download', icon: 'fa-download', run: () => downloadBlob(f.blob, f.name) });
  if (canShareFile(f.blob, f.name)) items.push({ label: 'Share', icon: 'fa-share-2', run: () => shareBlob(f.blob, f.name) });
  items.push({ label: 'Rename', icon: 'fa-pen-to-square', run: async () => { const n = await askName('Rename file', baseName(f.name)); if (n) { try { await mfPut('files', { ...f, name: `${n}.${ext}` }); } catch (e) { toast(e.message, 'error'); } renderMyFiles(); } } });
  items.push({ label: 'Move to folder…', icon: 'fa-folder-open', run: () => chooseFolder('Move to', async (id) => { try { await mfPut('files', { ...f, folder: id }); } catch (e) { toast(e.message, 'error'); } renderMyFiles(); }) });
  items.push({ label: 'Delete', icon: 'fa-trash-can', danger: true, run: async () => {
    if (await confirmDialog({ title: 'Delete this file?', message: `“${f.name}” will be removed from My Files. This cannot be undone.`, confirmText: 'Delete', danger: true })) { try { await mfDel('files', f.id); } catch (e) { toast(e.message, 'error'); } renderMyFiles(); }
  } });
  sheet(f.name, items);
}
async function renderPrivacyFiles() {
  const box = $('pv-myfiles');
  if (!box) return;
  try {
    if (await DeviceStore.connected()) return DeviceStore.renderPrivacyBox(box);
    const files = await mfAll('files');
    box.innerHTML = `<div class="pv-line"><i class="fa-solid fa-folder"></i><div><b>My Files</b><small>${files.length} file(s), ${formatSize(files.reduce((a, f) => a + f.size, 0))}, stored in this browser until you delete them.</small></div></div>${files.length ? '<div class="pv-actions"><button type="button" class="btn-soft !py-2 text-xs"><i class="fa-solid fa-trash"></i> Delete all My Files</button></div>' : ''}`;
    const b = box.querySelector('button');
    if (b) b.onclick = async () => {
      if (!(await confirmDialog({ title: 'Delete all My Files?', message: 'Every stored folder and file is removed from this browser. This cannot be undone.', confirmText: 'Delete all', danger: true }))) return;
      await mfTx('files', 'readwrite', (o) => o.clear()); await mfTx('folders', 'readwrite', (o) => o.clear()); renderPrivacy();
    };
  } catch (e) { box.innerHTML = ''; }
}
/* a tool opened from anywhere else does not save into a folder */
const _owMf = openWorkspace;
openWorkspace = async function (id) { workFolder = null; return _owMf.apply(this, arguments); };
