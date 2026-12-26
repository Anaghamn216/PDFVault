'use strict';
'use strict';
/* =========================================================================
   PDFVault — core helpers (100% offline, no network calls anywhere)
   ========================================================================= */
const { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFNumber, PDFRawStream, PDFArray } = PDFLib;
const $ = (id) => document.getElementById(id);

/* ---- pdf.js: the 1 MB worker is loaded only when a PDF is first opened, so the app starts quickly ---- */
let _pdfWorker = null;
function ensurePdfWorker() {
  return (_pdfWorker ||= loadScript('lib/pdf.worker.js').then(() => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([window.__PDFJS_WORKER_SRC], { type: 'text/javascript' }));
    delete window.__PDFJS_WORKER_SRC;
  }).catch((e) => { _pdfWorker = null; throw e; }));
}

async function safeLoadPdfJs(buffer, password) {
  await ensurePdfWorker();
  const params = () => ({ data: new Uint8Array(buffer.slice(0)), password, isEvalSupported: false });
  return await pdfjsLib.getDocument(params()).promise;
}

/* ---- small utilities ---- */
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const xmlEscape = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[m]));
const baseName = (n) => n.replace(/\.[^/.]+$/, '');
const extOf = (n) => (n.split('.').pop() || '').toLowerCase();
function formatSize(bytes) {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i ? 2 : 0)} ${u[i]}`;
}
function dataUrlToBytes(u) {
  const b = atob(u.split(',')[1]);
  const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
}
function canvasToBytes(canvas, mime = 'image/jpeg', q = 0.9) {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? b.arrayBuffer().then((x) => res(new Uint8Array(x))) : rej(new Error('Could not export image from canvas'))), mime, q));
}
function hexToRgbNorm(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}
function parseRanges(str, max) {
  const set = new Set();
  String(str).split(',').forEach((part) => {
    const p = part.trim();
    if (!p) return;
    if (p.includes('-')) {
      const [a, b] = p.split('-').map((n) => parseInt(n.trim(), 10));
      if (!isNaN(a) && !isNaN(b)) for (let i = Math.max(1, Math.min(a, b)); i <= Math.min(max, Math.max(a, b)); i++) set.add(i - 1);
    } else {
      const n = parseInt(p, 10);
      if (!isNaN(n) && n >= 1 && n <= max) set.add(n - 1);
    }
  });
  return Array.from(set).sort((a, b) => a - b);
}

/* Standard PDF fonts only cover Latin-1 — map common punctuation, replace the rest */
const PUNCT = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '•': '*', '…': '...', ' ': ' ', '\t': '    ' };
const toWinAnsi = (s) => String(s)
  .replace(/[‘’“”–—•… \t]/g, (m) => PUNCT[m])
  .replace(/[^\x20-\x7E\xA1-\xFF]/g, '?');

function wrapText(text, font, size, maxWidth) {
  const out = [];
  const words = text.split(' ');
  let line = '';
  const flush = () => { out.push(line); line = ''; };
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) { line = test; continue; }
    if (line) flush();
    if (font.widthOfTextAtSize(w, size) <= maxWidth) { line = w; continue; }
    let chunk = '';
    for (const ch of w) {
      if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) { out.push(chunk); chunk = ch; } else chunk += ch;
    }
    line = chunk;
  }
  out.push(line);
  return out;
}

/* ---- toast / progress ---- */
function toast(msg, type = 'info') {
  const box = $('toast-box');
  const el = document.createElement('div');
  const bg = type === 'error' ? 'bg-bad' : type === 'success' ? 'bg-ok' : 'bg-ink !text-bg';
  const icon = type === 'error' ? 'fa-circle-exclamation' : type === 'success' ? 'fa-circle-check' : 'fa-circle-info';
  el.className = `toast pointer-events-auto ${bg}`;
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(msg)}</span>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 7000 : 4200);
}
const jobCtl = { cancel: false };
function updateProgress(pct, label) {
  if (jobCtl.cancel && pct < 100) { const e = new Error('Cancelled'); e.cancelled = true; throw e; }
  $('progress-wrapper').classList.remove('hidden');
  $('progress-fill').style.width = `${pct}%`;
  $('progress-percent').textContent = `${Math.round(pct)}%`;
  if (label) $('progress-status').textContent = label;
}
const tick = () => new Promise((r) => setTimeout(r, 0)); // let the UI repaint

/* ---- pdf-lib helpers ---- */
async function loadDoc(file, opts = {}) {
  try {
    return await PDFDocument.load(file.buffer.slice(0), opts);
  } catch (e) {
    if (/encrypt/i.test(e.message || '')) throw new Error(`"${file.name}" is password-protected. Open the Unlock PDF tool first.`);
    throw e;
  }
}
function pageBox(page) {
  const b = page.getCropBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}
/* Bake /Rotate into pages so on-screen coordinates map 1:1 to PDF coordinates */
async function normalizeRotations(doc) {
  const n = doc.getPageCount();
  for (let i = 0; i < n; i++) {
    const p = doc.getPage(i);
    const ang = ((p.getRotation().angle % 360) + 360) % 360;
    if (!ang) continue;
    const { width: W, height: H } = p.getSize();
    const emb = await doc.embedPage(p);
    let size, x, y, rot;
    if (ang === 90) { size = [H, W]; x = 0; y = W; rot = -90; }
    else if (ang === 180) { size = [W, H]; x = W; y = H; rot = -180; }
    else { size = [H, W]; x = H; y = 0; rot = -270; }
    const np = doc.insertPage(i, size);
    np.drawPage(emb, { x, y, rotate: degrees(rot) });
    doc.removePage(i + 1);
  }
}
/* Invisible text on top of a rasterised page keeps it searchable / selectable */
async function addInvisibleTextLayer(outPage, pdfjsPage, viewport, font) {
  try {
    const tc = await pdfjsPage.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = pdfjsLib.Util.transform(viewport.transform, it.transform);
      const size = Math.max(4, Math.hypot(t[2], t[3]));
      try { outPage.drawText(toWinAnsi(it.str), { x: t[4], y: viewport.height - t[5], size, font, opacity: 0 }); } catch (_) {}
    }
  } catch (_) {}
}
async function renderPageToCanvas(pdf, pageNum, scale) {
  const page = await pdf.getPage(pageNum);
  let vp = page.getViewport({ scale });
  const MAXPX = 16 * 1024 * 1024; // cap canvas memory (~64 MB RGBA)
  if (vp.width * vp.height > MAXPX) vp = page.getViewport({ scale: scale * Math.sqrt(MAXPX / (vp.width * vp.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { canvas, page, vp };
}
async function renderPageToUrl(pdf, pageNum, scale = 1.0, mime = 'image/jpeg') {
  const { canvas } = await renderPageToCanvas(pdf, pageNum, scale);
  return canvas.toDataURL(mime, 0.9);
}

/* Rebuild a PDF from rasterised pages (used by compress-flatten, unlock, repair fallback) */
async function rasterRebuild(pdf, { quality = 0.8, scale = 1.5, textLayer = true, onlyPages = null, progressLabel = 'Rebuilding' } = {}) {
  const out = await PDFDocument.create();
  const font = textLayer ? await out.embedFont(StandardFonts.Helvetica) : null;
  for (let i = 1; i <= pdf.numPages; i++) {
    updateProgress(8 + (i / pdf.numPages) * 84, `${progressLabel} page ${i} of ${pdf.numPages}…`);
    await tick();
    const { canvas, page } = await renderPageToCanvas(pdf, i, scale);
    const jpg = await canvasToBytes(canvas, 'image/jpeg', quality);
    const img = await out.embedJpg(jpg);
    const vp1 = page.getViewport({ scale: 1 });
    const np = out.addPage([vp1.width, vp1.height]);
    np.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    if (textLayer) await addInvisibleTextLayer(np, page, vp1, font);
  }
  return out;
}

/* ---- text extraction (pdf.js) : lines → cells ---- */
async function extractPageLines(pdf, pageNum) {
  const page = await pdf.getPage(pageNum);
  const tc = await page.getTextContent();
  const items = tc.items
    .filter((i) => i.str && i.str.trim())
    .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, size: Math.hypot(it.transform[2], it.transform[3]) || 10 }));
  if (!items.length) return [];
  items.sort((a, b) => b.y - a.y);
  const lines = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, it.size * 0.5)) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  for (const L of lines) {
    L.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const it of L.items) {
      const p = cells[cells.length - 1];
      const gap = p ? it.x - (p.x + p.w) : 0;
      if (p && gap < it.size * 0.7) {
        p.str += (gap > it.size * 0.12 ? ' ' : '') + it.str;
        p.w = it.x + it.w - p.x;
        p.size = Math.max(p.size, it.size);
      } else cells.push({ ...it });
    }
    L.cells = cells;
    L.text = cells.map((c) => c.str).join(' ');
    L.x0 = cells[0].x;
    const lc = cells[cells.length - 1];
    L.x1 = lc.x + lc.w;
    L.size = Math.max(...cells.map((c) => c.size));
  }
  return lines;
}
async function extractAllLines(buffer, onProgress) {
  const pdf = await safeLoadPdfJs(buffer);
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    if (onProgress) onProgress(i, pdf.numPages);
    pages.push(await extractPageLines(pdf, i));
  }
  return pages;
}
async function extractPdfTextLines(buffer) {
  const pages = await extractAllLines(buffer);
  return pages.flat().map((l) => l.text.trim()).filter(Boolean);
}

/* ---- line diff (LCS) used by Compare PDF ---- */
function diffLines(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 16e6) { // too big for the table: fall back to position-wise compare
    const ops = [];
    for (let i = 0; i < Math.max(n, m); i++) {
      if (a[i] === b[i]) ops.push({ t: 'eq', a: a[i], b: b[i] });
      else { if (i < n) ops.push({ t: 'del', a: a[i] }); if (i < m) ops.push({ t: 'add', b: b[i] }); }
    }
    return ops;
  }
  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ t: 'eq', a: a[i], b: b[j] }); i++; j++; }
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) ops.push({ t: 'del', a: a[i++] });
    else ops.push({ t: 'add', b: b[j++] });
  }
  while (i < n) ops.push({ t: 'del', a: a[i++] });
  while (j < m) ops.push({ t: 'add', b: b[j++] });
  return ops;
}

/* ---- image helpers ---- */
async function fileToBitmap(f) {
  const blob = new Blob([f.buffer], { type: f.type || 'image/*' });
  try { return await createImageBitmap(blob); }
  catch (_) {
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(`Could not decode image "${f.name}"`)); im.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  }
}
function drawToCanvas(src, { maxDim = 4096, gray = false } = {}) {
  const sw = src.width, sh = src.height;
  const k = Math.min(1, maxDim / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  if (gray) ctx.filter = 'grayscale(100%) contrast(135%)';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function urlToImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Could not decode image')); im.src = url; });
}


