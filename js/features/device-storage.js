'use strict';
/* Device storage: My Files kept as real files in a folder the user picks (File System Access API).
   Layout:  <chosen folder>/PDFVault/<My Files folder>/<file>
   The browser database then holds only the permission handle, not the documents.
   Where the browser has no folder access (iPhone, iPad, Firefox), the browser database is used as before. */
const DeviceStore = (() => {
  const APP_DIR = 'PDFVault';
  const supported = typeof window.showDirectoryPicker === 'function';
  let root = null;
  let db = null;
  const thumbs = new Map();

  /* ---- remember the chosen folder ---- */
  function open() {
    return (db ||= new Promise((res, rej) => {
      const r = indexedDB.open('pdfvault-device', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => { db = null; rej(r.error); };
    }));
  }
  async function kv(mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  }
  const ready = (async () => {
    if (!supported) return;
    try { root = (await kv('readonly', (s) => s.get('root'))) || null; } catch (e) { root = null; }
  })();

  async function connected() { await ready; return !!root; }
  const isOn = () => !!root;
  const autoSave = () => LS.get('pdfvault.devautosave') !== 'off';
  async function allowed() { return (await connected()) && (await root.queryPermission({ mode: 'readwrite' })) === 'granted'; }
  async function ensureAccess() { // call directly from a tap or click
    if (!root) return false;
    try {
      if ((await root.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      return (await root.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch (e) { return false; }
  }

  async function connect() {
    let h;
    try { h = await window.showDirectoryPicker({ id: 'pdfvault', mode: 'readwrite', startIn: 'documents' }); }
    catch (e) { if (e.name !== 'AbortError') toast('That folder cannot be used. Pick or create a normal folder, for example inside Documents.', 'error'); return false; }
    try {
      await h.getDirectoryHandle(APP_DIR, { create: true });
      root = h;
      try { await kv('readwrite', (s) => s.put(h, 'root')); }
      catch (e) { toast('The folder works now, but this browser could not remember it.', 'info'); }
    } catch (e) { toast('Could not create files in that folder.', 'error'); return false; }
    reset();
    toast(`Files are now saved in “${h.name}/${APP_DIR}” on this device.`, 'success');
    return true;
  }
  async function disconnect() {
    root = null;
    try { await kv('readwrite', (s) => s.delete('root')); } catch (e) {}
    reset();
    toast('Device folder disconnected. Your files are still in that folder.', 'info');
  }
  function reset() { mfOpen = null; workFolder = null; mfSel.clear(); thumbs.clear(); }

  /* ---- file system helpers ---- */
  const clean = (n) => String(n).replace(/[\u0000-\u001f\\/:*?"<>|]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120) || 'Untitled';
  const skip = (n) => n.startsWith('.') || n.endsWith('.crswap');
  const folderName = (id) => String(id).slice(2);
  const filePath = (id) => { const p = String(id).slice(2), i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  async function appDir() {
    if (!(await allowed())) throw new Error('Access to your device folder is not allowed yet. Open My Files and tap “Allow access”.');
    return root.getDirectoryHandle(APP_DIR, { create: true });
  }
  const dir = async (name, create = false) => (await appDir()).getDirectoryHandle(name, { create });
  async function entries(handle, kind) {
    const out = [];
    for await (const h of handle.values()) if (h.kind === kind && !skip(h.name)) out.push(h);
    return out;
  }
  async function exists(handle, name) {
    for await (const n of handle.keys()) if (n.toLowerCase() === name.toLowerCase()) return true;
    return false;
  }
  async function freeName(handle, name) { // never overwrite a file that is already there
    const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    let n = name;
    for (let i = 2; await exists(handle, n); i++) n = `${stem} (${i})${ext}`;
    return n;
  }
  async function write(handle, name, blob) {
    const fh = await handle.getFileHandle(name, { create: true });
    let w;
    try { w = await fh.createWritable(); await w.write(blob); await w.close(); }
    catch (e) {
      try { await w?.abort(); } catch (_) {}
      try { await handle.removeEntry(name); } catch (_) {}
      throw new Error(e.name === 'QuotaExceededError' ? 'Not enough storage space on this device.' : `Could not save “${name}” to your folder.`);
    }
  }
  async function record(folder, fh) {
    const file = await fh.getFile(); // a lazy handle: the content is not read into memory here
    return { id: `f:${folder}/${fh.name}`, folder: `d:${folder}`, name: fh.name, size: file.size, type: file.type || MF_TYPES[extOf(fh.name)] || '', created: file.lastModified, blob: file, thumb: thumbs.get(`${folder}/${fh.name}/${file.size}/${file.lastModified}`) || '' };
  }

  /* ---- same interface as the browser store ---- */
  async function filesIn(folderId) {
    const name = folderName(folderId), d = await dir(name), out = [];
    for (const fh of await entries(d, 'file')) out.push(await record(name, fh));
    return out;
  }
  async function all(store) {
    const folders = (await entries(await appDir(), 'directory')).map((h) => ({ id: `d:${h.name}`, name: h.name, created: 0 })).sort((a, b) => a.name.localeCompare(b.name));
    if (store === 'folders') return folders;
    const out = [];
    for (const f of folders) out.push(...(await filesIn(f.id)));
    return out;
  }
  async function get(store, id) {
    try {
      if (store === 'folders') { const name = folderName(id); await dir(name); return { id, name, created: 0 }; }
      const [folder, name] = filePath(id);
      return await record(folder, await (await dir(folder)).getFileHandle(name));
    } catch (e) { if (e.name === 'NotFoundError') return undefined; throw e; }
  }
  async function putFolder(v) {
    const app = await appDir(), name = clean(v.name);
    if (!v.id) { const n = await freeName(app, name); await app.getDirectoryHandle(n, { create: true }); return `d:${n}`; }
    const oldName = folderName(v.id);
    if (name === oldName) return v.id;
    if (await exists(app, name)) throw new Error('A folder with that name already exists.');
    const from = await app.getDirectoryHandle(oldName);
    for await (const h of from.values()) if (h.kind === 'directory') throw new Error('This folder contains sub-folders. Rename it with your file manager.');
    const to = await app.getDirectoryHandle(name, { create: true }), copied = [];
    for await (const h of from.values()) { await write(to, h.name, await h.getFile()); copied.push(h.name); }
    for (const n of copied) await from.removeEntry(n); // originals go only after every copy succeeded
    await app.removeEntry(oldName);
    return `d:${name}`;
  }
  async function putFile(v) {
    const folder = folderName(v.folder), target = await dir(folder);
    let name = clean(v.name);
    if (v.id) {
      const [oldFolder, oldName] = filePath(v.id);
      if (oldFolder === folder && oldName === name) return v.id;
      if (oldFolder === folder && oldName.toLowerCase() === name.toLowerCase()) throw new Error('Only the capital letters differ. Use a different name.');
      const from = await dir(oldFolder), data = await (await from.getFileHandle(oldName)).getFile();
      name = await freeName(target, name);
      await write(target, name, data);
      await from.removeEntry(oldName);
    } else {
      name = await freeName(target, name);
      await write(target, name, v.blob);
    }
    return `f:${folder}/${name}`;
  }
  const put = (store, v) => (store === 'folders' ? putFolder(v) : putFile(v));
  async function del(store, id) {
    if (store === 'files') { const [folder, name] = filePath(id); return (await dir(folder)).removeEntry(name); }
    try { await (await appDir()).removeEntry(folderName(id)); }
    catch (e) { if (e.name === 'InvalidModificationError') throw new Error('The folder still holds other items. Delete it with your file manager.'); throw e; }
  }

  async function saveResult(blob, fileName) {
    try {
      const d = await dir('Results', true), name = await freeName(d, clean(fileName));
      await write(d, name, blob);
      toast(`Saved “${name}” to ${root.name}/${APP_DIR}/Results.`, 'success');
      return true;
    } catch (e) { toast(e.message, 'error'); return false; }
  }

  /* ---- move what is already in the browser ---- */
  async function migrate() {
    if (!(await ensureAccess())) return;
    try {
      const folders = await idbStore.all('folders'), files = await idbStore.all('files');
      if (!files.length) return toast('There are no files in browser storage.', 'info');
      const app = await appDir(), copied = [];
      for (const f of files) {
        const d = await app.getDirectoryHandle(clean(folders.find((x) => x.id === f.folder)?.name || 'My Documents'), { create: true });
        const name = await freeName(d, clean(f.name));
        await write(d, name, f.blob);
        if ((await (await d.getFileHandle(name)).getFile()).size !== f.blob.size) throw new Error(`“${name}” was not copied completely.`);
        copied.push(f.id);
      }
      if (await confirmDialog({ title: `${copied.length} file(s) copied`, message: 'Delete the old copies from browser storage to free space?', confirmText: 'Delete old copies', danger: true })) {
        for (const id of copied) await idbStore.del('files', id);
      }
    } catch (e) { toast(e.message, 'error'); }
    renderMyFiles();
  }

  /* ---- screens ---- */
  const btn = (act, icon, label, cls = 'btn-soft') => `<button type="button" class="${cls} !py-2 text-xs" data-dev="${act}"><i class="fa-solid ${icon}"></i> ${label}</button>`;
  async function cardHtml() {
    if (!supported) return '<p class="note">This browser cannot open a folder on your device, so files are kept in browser storage. Use Download or Share to keep a copy in your phone or computer.</p>';
    if (!(await connected())) return `<div class="card mb-3 p-4"><b>Save files on your device</b><p class="note">Pick a folder once. Your files are then saved there as normal files, not inside the browser.</p><div class="mf-bar">${btn('connect', 'fa-folder-open', 'Choose folder', 'btn-primary')}</div></div>`;
    let old = 0;
    try { old = (await idbStore.all('files')).length; } catch (e) {}
    return `<div class="card mb-3 p-4"><b>Saving to: ${escapeHtml(root.name)}/${APP_DIR}</b><label class="chk-row mt-2"><input type="checkbox" data-dev="auto" ${autoSave() ? 'checked' : ''} /> Save every tool result here (in “Results”)</label><div class="mf-bar">${old ? btn('migrate', 'fa-upload', `Copy ${old} browser file(s) here`, 'btn-primary') : ''}${btn('connect', 'fa-folder-open', 'Change folder')}${btn('disconnect', 'fa-xmark', 'Stop using folder')}</div></div>`;
  }
  function wireCard(view) {
    view.querySelectorAll('[data-dev]').forEach((el) => {
      const act = el.dataset.dev;
      if (act === 'auto') { el.onchange = () => LS.set('pdfvault.devautosave', el.checked ? 'on' : 'off'); return; }
      el.onclick = async () => {
        if (act === 'connect') { if (await connect()) renderMyFiles(); }
        else if (act === 'disconnect') { await disconnect(); renderMyFiles(); }
        else if (act === 'migrate') await migrate();
        else if (act === 'allow') { if (!(await ensureAccess())) toast('Access was not allowed.', 'info'); renderMyFiles(); }
      };
    });
  }
  function renderLocked(view) {
    view.innerHTML = `<div class="view-head"><button type="button" class="btn-icon" onclick="showView('home')" aria-label="Back to home"><i class="fa-solid fa-arrow-left"></i></button><div><h1>My Files</h1><p>Saved in ${escapeHtml(root.name)}/${APP_DIR}</p></div></div>
      <div class="card p-5"><b>Allow access to your folder</b><p class="note">For your security the browser asks again after the app is reopened.</p><div class="mf-bar">${btn('allow', 'fa-unlock', 'Allow access', 'btn-primary')}${btn('connect', 'fa-folder-open', 'Choose another folder')}${btn('disconnect', 'fa-xmark', 'Use browser storage')}</div></div>`;
    wireCard(view);
  }
  function renderPrivacyBox(box) {
    box.innerHTML = `<div class="pv-line"><i class="fa-solid fa-folder"></i><div><b>My Files</b><small>Saved as normal files in ${escapeHtml(root.name)}/${APP_DIR} on your device. Delete them in My Files or with your file manager.</small></div></div>`;
  }

  /* thumbnails are drawn after the list is on screen, so large folders open quickly */
  async function fillThumbs(view, files) {
    if (!root) return;
    for (const f of files.slice(0, 40)) {
      if (f.thumb || f.size > 15 * 1024 * 1024) continue;
      const row = [...view.querySelectorAll('[data-file]')].find((b) => b.dataset.file === f.id);
      if (!row || !row.isConnected) return;
      const url = await mfThumb(f.blob, f.name);
      if (!url) continue;
      thumbs.set(`${folderName(f.folder)}/${f.name}/${f.size}/${f.created}`, url);
      const icon = row.querySelector('.mf-ic');
      if (icon) { const img = new Image(); img.src = url; img.alt = ''; icon.replaceWith(img); }
    }
  }

  /* installed app: offer the folder once (the picker needs a tap, so it cannot open by itself) */
  async function offer() {
    await ready;
    if (!supported || root || !isInstalled || LS.get('pdfvault.devask')) return;
    if ($('dpdp-overlay').classList.contains('open')) { $('dpdp-ok').addEventListener('click', () => setTimeout(offer, 300), { once: true }); return; }
    LS.set('pdfvault.devask', '1');
    sheet('Where should files be saved?', [
      { label: 'Choose a folder on this device', icon: 'fa-folder-open', run: connect },
      { label: 'Not now', icon: 'fa-xmark', run: () => {} },
    ], 'PDFVault can save your files straight to a folder on your computer or phone. You can change this later in My Files.');
  }
  window.addEventListener('load', () => setTimeout(offer, 600));

  return { supported, connected, isOn, allowed, ensureAccess, connect, disconnect, autoSave, saveResult, all, get, put, del, filesIn, cardHtml, wireCard, renderLocked, renderPrivacyBox, fillThumbs };
})();
