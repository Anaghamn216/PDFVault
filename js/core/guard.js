'use strict';
/* Memory guard: checks file sizes against what this device can reasonably handle BEFORE reading
   them into memory, so a huge file produces a clear message instead of freezing or crashing the tab. */
const GUARD = {
  hardMax: 1024 * 1024 * 1024,                              // 1 GB per file: absolute ceiling
  warnAt: 100 * 1024 * 1024,                                // warn above 100 MB
  deviceGB: navigator.deviceMemory || 4,                    // Chrome reports 0.25-8; others default to 4
  budget() { return this.deviceGB * 1024 * 1024 * 1024 * 0.5; }, // use at most ~half the device RAM
  factor(id) { return ['pdf-to-jpg', 'pdf-to-ppt', 'compress', 'repair', 'redact-pdf', 'unlock-pdf', 'scan-to-pdf', 'jpg-to-pdf'].includes(id) ? 5 : 3; },
};
function guardCheck(files, existingBytes) {
  const id = currentTool ? currentTool.id : '';
  const f = GUARD.factor(id), accepted = [];
  let total = existingBytes || 0;
  for (const file of files) {
    if (file.size === 0) { toast(`"${file.name}" is empty.`, 'error'); continue; }
    if (file.size > GUARD.hardMax) { toast(`"${file.name}" is ${formatSize(file.size)}. Files over 1 GB are not supported in a browser tab — split it with a desktop tool first.`, 'error'); continue; }
    if ((total + file.size) * f > GUARD.budget()) {
      toast(`"${file.name}" (${formatSize(file.size)}) needs about ${formatSize(file.size * f)} of memory for this tool, but this device can safely spare about ${formatSize(GUARD.budget())}. Try a smaller file, close other tabs, or use Split PDF on a device with more RAM first.`, 'error'); continue;
    }
    if (file.size > GUARD.warnAt) toast(`"${file.name}" is large (${formatSize(file.size)}). Processing may take a while — you can press Cancel at any time.`, 'info');
    total += file.size; accepted.push(file);
  }
  return accepted;
}
const _ingestFiles = ingestFiles;
ingestFiles = async function (fileList) {
  const list = guardCheck(Array.from(fileList), loadedFiles.reduce((a, x) => a + x.size, 0));
  if (list.length) return _ingestFiles(list);
};
