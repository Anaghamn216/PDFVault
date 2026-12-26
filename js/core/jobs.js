'use strict';
/* =========================================================================
   Tool engines — every one runs locally; nothing touches the network
   ========================================================================= */
function completeJob(data, fileName, mime, summary) {
  updateProgress(100, 'Done!');
  const blob = new Blob([data], { type: mime });
  lastResultBlob = blob; lastResultName = fileName;
  $('download-card').classList.remove('hidden');
  $('download-summary').textContent = `${summary} (${formatSize(blob.size)}) — ${fileName}`;
  $('download-again-btn').onclick = () => downloadBlob(lastResultBlob, lastResultName);
  const share = $('share-btn');
  share.classList.toggle('hidden', !canShareFile(blob, fileName));
  share.onclick = () => shareBlob(lastResultBlob, lastResultName);
  $('save-files-btn').onclick = () => saveResultToMyFiles(lastResultBlob, lastResultName);
  deliverResult(blob, fileName);
  afterJob();
  requestAnimationFrame(() => $('download-card').scrollIntoView({ behavior: 'smooth', block: 'center' }));
}
/* With a device folder connected, the result is written there; a browser download is only the fallback. */
async function deliverResult(blob, fileName) {
  const folder = workFolder;
  if (await DeviceStore.connected()) {
    if (folder) { if (await storeInFolder(folder, blob, fileName)) return; }
    else if (DeviceStore.autoSave() && (await DeviceStore.saveResult(blob, fileName))) return;
  } else if (folder) storeInFolder(folder, blob, fileName);
  if (SETTINGS.autoDownload && !iosHomeScreen) { downloadBlob(blob, fileName); toast(`Downloading ${fileName}`, 'success'); }
  else toast(`${fileName} is ready — tap Download to save it.`, 'success');
}
/* An iPhone/iPad home-screen app cannot save through a plain link, so it uses the system share sheet. */
const iosHomeScreen = !!navigator.standalone;
function asFile(blob, name) { return new File([blob], name, { type: blob.type || 'application/octet-stream' }); }
function canShareFile(blob, name) { try { return !!(navigator.canShare && navigator.canShare({ files: [asFile(blob, name)] })); } catch (e) { return false; } }
async function shareBlob(blob, name) {
  if (!canShareFile(blob, name)) return false;
  try { await navigator.share({ files: [asFile(blob, name)], title: name }); return true; }
  catch (e) { return e.name === 'AbortError'; }
}
function linkDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000); // slow phones read the blob late
}
function downloadBlob(blob, name) {
  if (iosHomeScreen) { shareBlob(blob, name).then((ok) => { if (!ok) linkDownload(blob, name); }); return; }
  linkDownload(blob, name);
}

async function runCurrentTool() {
  if (!currentTool || busy) return;
  const id = currentTool.id;
  if (!loadedFiles.length && !['scan-to-pdf', 'html-to-pdf'].includes(id)) {
    toast('Select a file first (or click "Try sample").', 'error');
    return;
  }
  // ask for folder access now, while this is still a direct tap (browsers require that)
  if (DeviceStore.isOn() && (workFolder || DeviceStore.autoSave())) await DeviceStore.ensureAccess();
  if (busy) return;
  busy = true; jobCtl.cancel = false;
  document.body.classList.add('busy');
  $('action-btn').disabled = true; $('cancel-btn').classList.remove('hidden'); $('cancel-btn').innerHTML = '<i class="fa-solid fa-ban"></i> Cancel';
  $('download-card').classList.add('hidden');
  updateProgress(5, 'Starting…');
  await tick();
  try {
    await RUNNERS[id]();
  } catch (err) {
    if (err && err.cancelled) { toast('Cancelled — nothing was saved.', 'info'); $('progress-wrapper').classList.add('hidden'); return; }
    console.error(err);
    toast(err?.message || 'Something went wrong. Please check the file is a valid document.', 'error');
    $('progress-wrapper').classList.add('hidden');
  } finally {
    busy = false; jobCtl.cancel = false;
    document.body.classList.remove('busy');
    $('action-btn').disabled = false; $('cancel-btn').classList.add('hidden');
  }
}

const F0 = () => loadedFiles[0];
const pdfName = (suffix) => `${baseName(F0().name)}${suffix}.pdf`;

/* ---- page-structure tools ---- */
async function copyIndices(src, out, idxs) {
  const pages = await out.copyPages(src, idxs);
  pages.forEach((p) => out.addPage(p));
}

const RUNNERS = {};

