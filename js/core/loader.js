'use strict';
/* On-demand loader: each tool tab loads only its own script(s) and libraries.
   A failure in one tab can never affect the others. */
const LAZY_LIBS = {
  jszip: 'lib/jszip.js', xlsx: 'lib/xlsx.js', pptxgenjs: 'lib/pptxgenjs.js', mammoth: 'lib/mammoth.js',
  jspdf: 'lib/jspdf.js', autotable: 'lib/jspdf-autotable.js', html2canvas: 'lib/html2canvas.js', enc: 'lib/pdf-lib-enc.js',
};
const SHARED = { scanimage: 'js/tools/scan-image.js', organizer: 'js/shared/page-organizer.js', stage: 'js/shared/stage.js', ocr: 'js/shared/ocr.js', srgb: 'js/shared/srgb.js' };
const TOOL_DEPS = {
  'scan-to-pdf': { shared: ['scanimage'] },
  'ocr-pdf': { shared: ['ocr'] },
  'pdf-to-pdfa': { shared: ['ocr', 'srgb'] },
  'pdf-forms': { shared: ['stage'] },
  'split': { libs: ['jszip'] },
  'remove-pages': { libs: ['jszip'], shared: ['organizer'] },
  'extract-pages': { libs: ['jszip'], shared: ['organizer'] },
  'organize-pdf': { libs: ['jszip'], shared: ['organizer'] },
  'rotate-pdf': { libs: ['jszip'], shared: ['organizer'] },
  'pdf-to-jpg': { libs: ['jszip'] },
  'pdf-to-word': { libs: ['jszip'] },
  'pdf-to-excel': { libs: ['xlsx'] },
  'pdf-to-ppt': { libs: ['jszip', 'pptxgenjs'] },
  'word-to-pdf': { libs: ['mammoth'] },
  'excel-to-pdf': { libs: ['xlsx', 'jspdf', 'autotable'] },
  'ppt-to-pdf': { libs: ['jszip'] },
  'html-to-pdf': { libs: ['html2canvas'] },
  'protect-pdf': { libs: ['enc'] },
  'unlock-pdf': { libs: ['enc'] },
  'edit-pdf': { shared: ['stage'] },
  'sign-pdf': { shared: ['stage'] },
  'redact-pdf': { shared: ['stage'] },
};
const _scriptCache = {};
function loadScript(src) {
  if (_scriptCache[src]) return _scriptCache[src];
  return (_scriptCache[src] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = false;
    s.onload = () => resolve();
    s.onerror = () => { delete _scriptCache[src]; reject(new Error('Could not load ' + src)); };
    document.head.appendChild(s);
  }));
}
async function ensureTool(id) {
  const d = TOOL_DEPS[id] || {};
  for (const l of d.libs || []) await loadScript(LAZY_LIBS[l]);
  for (const s of d.shared || []) await loadScript(SHARED[s]);
  await loadScript('js/tools/' + id + '.js');
}
const _openWorkspace = openWorkspace;
openWorkspace = async function (id) {
  try { await ensureTool(id); }
  catch (e) { toast('Could not load this tool: ' + e.message, 'error'); return; }
  if (typeof recordToolUse === 'function') recordToolUse(id);
  return _openWorkspace(id);
};
