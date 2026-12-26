/* Offline cache. No data is sent anywhere.
   SHELL is saved at install (small, so the first visit is fast). LARGE files are saved afterwards in the
   background and kept in their own cache, so app updates do not download them again.
   Change CACHE for every release. Change LIB_CACHE only when a file in lib/ changes. */
const CACHE = 'pdfvault-v8.1';
const LIB_CACHE = 'pdfvault-lib-v1';
const OLD_LIB_SOURCE = 'pdfvault-v7'; // its lib/ files are identical, so reuse them on upgrade
const SHELL = ["./", "./assets/icon-180.png", "./assets/icon-192.png", "./assets/icon-32.png", "./assets/icon-512.png", "./assets/icon-64.png", "./assets/icon-maskable-192.png", "./assets/icon-maskable-512.png", "./assets/icon.svg", "./css/design.css", "./css/features.css", "./css/fonts-icons.css", "./css/icons.css", "./css/mobile.css", "./css/scanner.css", "./css/tailwind.css", "./css/theme.css", "./css/v5.css", "./js/core/boot.js", "./js/core/dpdp.js", "./js/core/guard.js", "./js/core/helpers.js", "./js/core/jobs.js", "./js/core/loader.js", "./js/core/preview.js", "./js/core/registry.js", "./js/core/samples.js", "./js/core/settings.js", "./js/core/ux.js", "./js/core/workspace.js", "./js/features/activity.js", "./js/features/install.js", "./js/features/myfiles.js", "./js/features/nav.js", "./js/features/privacy.js", "./js/features/registry-ext.js", "./js/features/search.js", "./js/features/viewer.js", "./js/features/workflow.js", "./js/shared/ocr.js", "./js/shared/page-organizer.js", "./js/shared/srgb.js", "./js/shared/stage.js", "./js/tools/compare-pdf.js", "./js/tools/compress.js", "./js/tools/crop-pdf.js", "./js/tools/edit-pdf.js", "./js/tools/excel-to-pdf.js", "./js/tools/extract-pages.js", "./js/tools/html-to-pdf.js", "./js/tools/jpg-to-pdf.js", "./js/tools/merge.js", "./js/tools/ocr-pdf.js", "./js/tools/organize-pdf.js", "./js/tools/page-numbers.js", "./js/tools/pdf-forms.js", "./js/tools/pdf-to-excel.js", "./js/tools/pdf-to-jpg.js", "./js/tools/pdf-to-pdfa.js", "./js/tools/pdf-to-ppt.js", "./js/tools/pdf-to-word.js", "./js/tools/ppt-to-pdf.js", "./js/tools/protect-pdf.js", "./js/tools/redact-pdf.js", "./js/tools/remove-pages.js", "./js/tools/repair.js", "./js/tools/rotate-pdf.js", "./js/tools/scan-image.js", "./js/tools/scan-to-pdf.js", "./js/tools/sign-pdf.js", "./js/tools/split.js", "./js/tools/unlock-pdf.js", "./js/tools/watermark.js", "./js/tools/word-to-pdf.js", "./lib/pdf-lib.js", "./lib/pdf.js", "./index.html", "./manifest.webmanifest", "./js/features/device-storage.js"];
const LARGE = ["./lib/html2canvas.js", "./lib/jspdf-autotable.js", "./lib/jspdf.js", "./lib/jszip.js", "./lib/mammoth.js", "./lib/ocr/engine.js", "./lib/ocr/lang-eng.js", "./lib/ocr/lang-hin.js", "./lib/ocr/lang-kan.js", "./lib/ocr/tesseract.js", "./lib/pdf-lib-enc.js", "./lib/pdf.worker.js", "./lib/pptxgenjs.js", "./lib/xlsx.js"];

async function reuseOldLibs() {
  if (!(await caches.has(OLD_LIB_SOURCE))) return;
  const old = await caches.open(OLD_LIB_SOURCE), lib = await caches.open(LIB_CACHE);
  for (const url of LARGE) {
    const hit = await old.match(url);
    if (hit) await lib.put(url, hit);
  }
}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(reuseOldLibs)
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // only this app's caches: other sites on the same github.io address are left alone
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith('pdfvault-') && n !== CACHE && n !== LIB_CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

let warming = null;
async function report(done, failed) {
  for (const c of await self.clients.matchAll()) c.postMessage({ type: 'warm', done, failed, total: LARGE.length });
}
async function warm() {
  const lib = await caches.open(LIB_CACHE);
  let done = 0, failed = 0;
  for (const url of LARGE) { // one at a time, so it does not slow down the page
    try { if (!(await lib.match(url))) await lib.add(url); } catch (e) { failed++; }
    await report(++done, failed);
  }
}
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'warm') return;
  warming = warming || warm().finally(() => { warming = null; });
  e.waitUntil(warming);
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const large = url.pathname.includes('/lib/');
    for (const name of [CACHE, LIB_CACHE]) {
      const hit = await (await caches.open(name)).match(e.request, { ignoreSearch: true });
      if (hit) return hit;
    }
    const res = await fetch(e.request);
    if (res.ok && large) { const copy = res.clone(); e.waitUntil(caches.open(LIB_CACHE).then(c => c.put(e.request, copy))); }
    return res;
  })());
});
