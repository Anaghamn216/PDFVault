'use strict';
/* =========================================================================
   Scan to PDF — camera scanner, page manager, editor and PDF export.
   Full screen on phones, two columns on desktop. Everything stays on the
   device: frames are kept in memory only and nothing is sent anywhere.
   Image processing lives in scan-image.js.
   ========================================================================= */
const Scan = (() => {
  const SI = ScanImage;
  const MAX_SRC = 3000; // longest side kept for each captured / imported original
  const QUALITY = { high: [2400, 0.92], medium: [1800, 0.82], small: [1200, 0.68] };
  const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
  const DEFAULTS = { size: 'a4', orient: 'auto', quality: 'high', margin: 'none', filter: 'auto', autodetect: true };
  const cfg = Object.assign({}, DEFAULTS);
  try { const s = JSON.parse(LS.get('pdfvault.scan') || '{}'); Object.keys(DEFAULTS).forEach((k) => { if (typeof s[k] === typeof DEFAULTS[k]) cfg[k] = s[k]; }); } catch (e) {}
  const saveCfg = () => LS.set('pdfvault.scan', JSON.stringify(cfg));

  let pages = [];        // {id, blob, w, h, quad, rot, filter, adj, thumb}
  let seq = 0;
  let view = 'camera';   // camera | review | edit | all | pages | settings | progress | done
  let current = null;    // page id shown in review / editor
  let retakeId = null;
  let selecting = false;
  const selected = new Set();
  let edit = null;       // editor draft
  let result = null;     // {blob, name, pages}
  let docName = '';
  let exported = true;

  const root = document.createElement('div');
  root.className = 'scn';
  const mobileQuery = window.matchMedia('(max-width: 899px), (max-height: 500px) and (pointer: coarse)');
  const isMobile = () => mobileQuery.matches;
  const q = (s) => root.querySelector(s);
  const attached = () => root.isConnected && currentTool && currentTool.id === 'scan-to-pdf';
  const page = (id) => pages.find((p) => p.id === id);
  const adj0 = () => ({ brightness: 0, contrast: 0, sharpness: 0, exposure: 0 });
  const ib = (act, icon, label, extra = '') => `<button type="button" class="scn-ib ${extra}" data-act="${act}" aria-label="${label}" title="${label}"><i class="fa-solid ${icon}"></i></button>`;
  const btn = (act, icon, label, cls = 'btn-soft') => `<button type="button" class="${cls} scn-btn" data-act="${act}"><i class="fa-solid ${icon}"></i><span>${label}</span></button>`;

  /* ---------------- camera ---------------- */
  const cam = { stream: null, seq: 0, facing: 'environment', deviceId: null, devices: [], torch: false, torchOk: false, state: 'idle', timer: null, quad: null };
  const CAM_TEXT = {
    insecure: ['Camera needs a secure address', 'Browsers only allow the camera on HTTPS pages or on localhost. Open PDFVault from its https:// address, or add photos from your gallery instead.'],
    denied: ['Camera permission is blocked', 'Allow camera access for this site in your browser settings (the lock icon next to the address), then tap Try again.'],
    none: ['No camera found', 'This device has no camera the browser can use. You can still add photos from your gallery.'],
    busy: ['The camera is busy', 'Another app or tab may be using it. Close it and tap Try again.'],
    error: ['The camera could not start', 'Tap Try again, or add photos from your gallery.'],
  };

  function camStop() {
    cam.seq++;
    clearInterval(cam.timer);
    if (cam.stream) { cam.stream.getTracks().forEach((t) => t.stop()); cam.stream = null; }
    webcamStream = null;
    const v = q('#scn-video'); if (v) v.srcObject = null;
    cam.torch = false; cam.torchOk = false; cam.quad = null;
    if (cam.state === 'live' || cam.state === 'starting') cam.state = 'idle';
  }

  async function camStart() {
    camStop();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { cam.state = 'insecure'; return camPaint(); }
    const my = cam.seq;
    cam.state = 'starting'; camPaint();
    const video = { width: { ideal: 2560 }, height: { ideal: 1440 } };
    if (cam.deviceId) video.deviceId = { exact: cam.deviceId }; else video.facingMode = { ideal: cam.facing };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
    catch (err) {
      if (my !== cam.seq) return;
      const n = err && err.name;
      if (cam.deviceId && (n === 'OverconstrainedError' || n === 'NotFoundError')) { cam.deviceId = null; return camStart(); }
      cam.state = n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'none' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'error';
      return camPaint();
    }
    // the user may have left the camera while the permission prompt was open
    if (my !== cam.seq || view !== 'camera' || !attached()) { stream.getTracks().forEach((t) => t.stop()); return; }
    cam.stream = stream; webcamStream = stream;
    const track = stream.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (cam.stream === stream) { camStop(); cam.state = 'error'; camPaint(); } });
    const v = q('#scn-video');
    v.srcObject = stream;
    try { await v.play(); } catch (e) {}
    try { cam.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch (e) { cam.devices = []; }
    if (my !== cam.seq) return;
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    cam.torchOk = !!caps.torch;
    q('.scn-cam').classList.toggle('mirror', track.getSettings().facingMode === 'user');
    cam.state = 'live'; camPaint();
    cam.timer = setInterval(liveDetect, 450);
  }

  function camPaint() {
    const box = q('.scn-cam'); if (!box) return;
    box.dataset.state = cam.state;
    const msg = q('.scn-msg');
    if (cam.state === 'starting') msg.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><h4>Starting camera…</h4><p>If your browser asks, allow camera access. Video never leaves this device.</p>';
    else if (CAM_TEXT[cam.state]) msg.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><h4>${CAM_TEXT[cam.state][0]}</h4><p>${CAM_TEXT[cam.state][1]}</p>
      <div class="scn-row">${cam.state === 'insecure' ? '' : btn('retry', 'fa-rotate', 'Try again', 'btn-primary')}${btn('gallery', 'fa-images', 'Gallery')}${isMobile() ? btn('native', 'fa-camera', 'Phone camera app') : ''}${btn('sample', 'fa-vial', 'Try a sample')}</div>`;
    else if (cam.state === 'idle') msg.innerHTML = `<i class="fa-solid fa-camera"></i><h4>Camera is off</h4><div class="scn-row">${btn('retry', 'fa-play', 'Start camera', 'btn-primary')}</div>`;
    else msg.innerHTML = '';
    root.querySelectorAll('[data-act="torch"]').forEach((b) => { b.hidden = !cam.torchOk; b.classList.toggle('on', cam.torch); b.setAttribute('aria-pressed', cam.torch); });
    root.querySelectorAll('[data-act="switch"]').forEach((b) => { b.hidden = !(cam.state === 'live' && cam.devices.length > 1); });
    root.querySelectorAll('[data-act="capture"]').forEach((b) => { b.disabled = cam.state !== 'live'; });
    hint(cam.state === 'live' ? (cfg.autodetect ? 'Fit the whole page inside the frame' : 'Frame your page and tap the shutter') : '');
  }
  function hint(t) { const h = q('.scn-hint'); if (h) { h.textContent = t; h.hidden = !t; } }

  function liveDetect() {
    const v = q('#scn-video'), c = q('#scn-overlay');
    if (cam.state !== 'live' || !v || !v.videoWidth) return;
    cam.quad = cfg.autodetect ? SI.detect(v) : null;
    const k = 640 / Math.max(v.videoWidth, v.videoHeight);
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    const x = c.getContext('2d');
    q('.scn-frame').hidden = !!cam.quad;
    if (!cam.quad) return hint(cfg.autodetect ? 'Fit the whole page inside the frame' : 'Frame your page and tap the shutter');
    x.beginPath(); cam.quad.forEach(([px, py], i) => x[i ? 'lineTo' : 'moveTo'](px * c.width, py * c.height)); x.closePath();
    x.fillStyle = 'rgba(52,211,153,.18)'; x.fill(); x.strokeStyle = '#34d399'; x.lineWidth = 4; x.stroke();
    hint('Page found — tap the shutter');
  }

  async function toggleTorch() {
    const track = cam.stream && cam.stream.getVideoTracks()[0];
    if (!track || !cam.torchOk) return;
    try { await track.applyConstraints({ advanced: [{ torch: !cam.torch }] }); cam.torch = !cam.torch; camPaint(); }
    catch (e) { cam.torchOk = false; camPaint(); toast('This camera would not switch its flashlight on.', 'info'); }
  }
  function switchCamera() {
    if (matchMedia('(pointer: coarse)').matches || cam.devices.length < 2) { cam.deviceId = null; cam.facing = cam.facing === 'environment' ? 'user' : 'environment'; }
    else {
      const now = cam.stream?.getVideoTracks()[0].getSettings().deviceId;
      const i = cam.devices.findIndex((d) => d.deviceId === now);
      cam.deviceId = cam.devices[(i + 1) % cam.devices.length].deviceId;
    }
    camStart();
  }

  /* ---------------- pages ---------------- */
  const toBlob = (c, q2 = 0.95) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Not enough memory to keep this photo.'))), 'image/jpeg', q2));

  async function makePage(source, quad) {
    const c = SI.scaled(source, MAX_SRC);
    const p = { id: ++seq, blob: await toBlob(c), w: c.width, h: c.height, quad: quad || null, rot: 0, filter: cfg.filter, adj: adj0(), thumb: '' };
    SI.release(c);
    await makeThumb(p);
    return p;
  }
  async function render(p, maxDim, over = {}) {
    const s = Object.assign({}, p, over);
    const bmp = await createImageBitmap(p.blob);
    let c = SI.warp(bmp, s.quad, maxDim);
    bmp.close && bmp.close();
    c = SI.rotate(c, s.rot);
    return SI.enhance(c, s.filter, s.adj);
  }
  async function makeThumb(p) {
    const c = await render(p, 360);
    p.thumb = c.toDataURL('image/jpeg', 0.8);
    SI.release(c);
  }

  function addPage(p) {
    const at = retakeId ? pages.findIndex((x) => x.id === retakeId) : -1;
    if (at >= 0) pages.splice(at, 1, p); else pages.push(p);
    retakeId = null; current = p.id; exported = false;
  }

  let capturing = false;
  async function capture() {
    const v = q('#scn-video');
    if (capturing || cam.state !== 'live' || !v.videoWidth) return;
    capturing = true;
    try {
      const frame = SI.scaled(v, MAX_SRC);
      q('.scn-cam').classList.add('flash');
      setTimeout(() => q('.scn-cam')?.classList.remove('flash'), 220);
      const p = await makePage(frame, cfg.autodetect ? SI.detect(frame) : null);
      SI.release(frame);
      addPage(p);
      go('review');
    } catch (e) { toast(e.message || 'Could not capture the photo.', 'error'); }
    finally { capturing = false; }
  }

  /* Gallery, drag-and-drop, My Files and the sample all arrive here. */
  async function importFiles(list) {
    const files = list.filter((f) => {
      const ok = IMG_EXT.includes(extOf(f.name)) || /^image\/(jpeg|png|webp|gif|bmp)$/.test(f.type);
      if (!ok) toast(`"${f.name}" is not an image (use JPG or PNG).`, 'error');
      return ok;
    });
    const accepted = guardCheck(files, pages.reduce((a, p) => a + p.blob.size, 0));
    let added = 0, first = null;
    const replacing = retakeId;
    for (const f of accepted) {
      let bmp;
      try { bmp = await createImageBitmap(f); }
      catch (e) { toast(`"${f.name}" could not be opened — the file looks damaged.`, 'error'); continue; }
      try { const p = await makePage(bmp); addPage(p); first = first || p.id; added++; }
      catch (e) { toast(e.message, 'error'); }
      finally { bmp.close && bmp.close(); }
      await tick();
    }
    if (!added) return;
    toast(`${added} page${added > 1 ? 's' : ''} added`, 'success');
    if (!attached()) return;
    if (replacing) { current = first; go('review'); }
    else if (isMobile()) go('pages');
    else if (['done', 'review', 'edit', 'all'].includes(view)) go('camera');
    else paint();
  }

  async function removePages(ids) {
    if (!ids.length) return;
    const many = ids.length > 1;
    if (!(await confirmDialog({ title: many ? `Delete ${ids.length} pages?` : 'Delete this page?', message: 'This cannot be undone.', confirmText: 'Delete', danger: true }))) return;
    pages = pages.filter((p) => !ids.includes(p.id));
    ids.forEach((i) => selected.delete(i));
    if (!pages.length) { selecting = false; exported = true; }
    if (!page(current)) current = pages.length ? pages[pages.length - 1].id : null;
    if (['review', 'edit', 'all'].includes(view)) go(pages.length && isMobile() ? 'pages' : 'camera'); else paint();
  }
  function move(id, to) {
    const i = pages.findIndex((p) => p.id === id);
    if (i < 0 || to < 0 || to >= pages.length || to === i) return;
    const [p] = pages.splice(i, 1); pages.splice(to, 0, p); exported = false;
    paint();
  }
  async function rotatePage(id) {
    const p = page(id); if (!p) return;
    p.rot = (p.rot + 90) % 360; exported = false;
    await makeThumb(p);
    if (view === 'review' || view === 'all') paintStage();
    paintSide();
  }
  function clearPages() { pages = []; selected.clear(); selecting = false; current = null; retakeId = null; edit = null; exported = true; docName = ''; }
  async function newScan() {
    if (pages.length && !exported && !(await confirmDialog({ title: 'Start a new scan?', message: 'The pages you have not saved as a PDF will be discarded.', confirmText: 'Discard', danger: true }))) return false;
    clearPages(); result = null; go('camera'); return true;
  }

  /* ---------------- editor ---------------- */
  function openEditor(id, tab = 'filter') {
    const p = page(id); if (!p) return;
    current = id;
    edit = { id, tab, quad: (p.quad || SI.FULL()).map((x) => x.slice()), rot: p.rot, filter: p.filter, adj: Object.assign({}, p.adj), all: false, base: null, key: '' };
    go('edit');
  }
  const rotPt = ([x, y], deg) => (deg === 90 ? [1 - y, x] : deg === 180 ? [1 - x, 1 - y] : deg === 270 ? [y, 1 - x] : [x, y]);

  let drawing = false, redraw = false;
  async function drawEditor() {
    if (drawing) { redraw = true; return; }
    drawing = true;
    try {
      do {
        redraw = false;
        const e = edit, p = e && page(e.id), out = q('#scn-edit-canvas');
        if (!p || !out) break;
        const cropping = e.tab === 'crop';
        const key = `${cropping}|${e.rot}|${cropping ? '' : JSON.stringify(e.quad)}`;
        if (e.key !== key) {
          const base = await render(p, 900, { quad: cropping ? null : e.quad, rot: e.rot, filter: 'original', adj: null });
          if (edit !== e) { SI.release(base); continue; }
          SI.release(e.base); e.base = base; e.key = key;
        }
        out.width = e.base.width; out.height = e.base.height;
        out.getContext('2d', { willReadFrequently: true }).drawImage(e.base, 0, 0);
        if (!cropping) SI.enhance(out, e.filter, e.adj);
        fitCanvas();
        placeHandles();
      } while (redraw);
    } catch (err) { toast(err.message || 'Could not show this page.', 'error'); }
    drawing = false;
  }
  function fitCanvas() {
    const box = q('.scn-edit-view'), wrap = q('.scn-edit-wrap'), c = q('#scn-edit-canvas');
    if (!box || !c.width) return;
    const pad = 28, k = Math.min((box.clientWidth - pad) / c.width, (box.clientHeight - pad) / c.height);
    wrap.style.width = `${c.width * k}px`; wrap.style.height = `${c.height * k}px`;
  }
  function placeHandles() {
    const svg = q('.scn-crop'); if (!svg) return;
    const cropping = edit.tab === 'crop';
    svg.hidden = !cropping;
    root.querySelectorAll('.scn-handle').forEach((h, i) => { h.hidden = !cropping; const [x, y] = rotPt(edit.quad[i], edit.rot); h.style.left = `${x * 100}%`; h.style.top = `${y * 100}%`; });
    if (cropping) svg.querySelector('polygon').setAttribute('points', edit.quad.map((p) => rotPt(p, edit.rot).map((v) => v * 100).join(',')).join(' '));
  }
  async function editorAuto() {
    const e = edit, bmp = await createImageBitmap(page(e.id).blob);
    const found = SI.detect(bmp); bmp.close && bmp.close();
    if (!found) return toast('No clear page edges found — drag the corners instead.', 'info');
    e.quad = found; drawEditor();
  }
  async function applyEditor() {
    const e = edit, p = page(e.id); if (!p) return;
    p.quad = SI.isFull(e.quad) ? null : e.quad;
    p.rot = e.rot; p.filter = e.filter; p.adj = e.adj; exported = false;
    const targets = e.all ? pages : [p];
    const apply = q('[data-act="apply"]'); if (apply) { apply.disabled = true; apply.querySelector('span').textContent = 'Applying…'; }
    for (const t of targets) { if (e.all) { t.filter = e.filter; t.adj = Object.assign({}, e.adj); } await makeThumb(t); await tick(); }
    closeEditor('review');
  }
  function closeEditor(next) { SI.release(edit?.base); edit = null; go(next); }

  /* ---------------- PDF ---------------- */
  function fileName() {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const n = docName.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\.pdf$/i, '');
    return `${n || `Scan_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`}.pdf`;
  }
  async function buildPdf() {
    // files dropped straight into the loaded-file list by other features are accepted too
    if (loadedFiles.length) { const extra = loadedFiles.map((f) => new File([f.buffer], f.name, { type: f.type })); loadedFiles = []; await importFiles(extra); }
    if (!pages.length) throw new Error('Capture a page or add an image first.');
    const [maxDim, jq] = QUALITY[cfg.quality] || QUALITY.high;
    const out = await PDFDocument.create();
    const list = pages.slice();
    for (let i = 0; i < list.length; i++) {
      progress(5 + (i / list.length) * 85, `Processing page ${i + 1} of ${list.length}…`);
      await tick();
      const c = await render(list[i], maxDim);
      const jpg = await canvasToBytes(c, 'image/jpeg', jq);
      SI.release(c);
      const img = await out.embedJpg(jpg);
      let w, h;
      if (cfg.size === 'orig') { w = img.width * 72 / 150; h = img.height * 72 / 150; }
      else {
        [w, h] = SIZES[cfg.size] || SIZES.a4;
        const landscape = cfg.orient === 'landscape' || (cfg.orient === 'auto' && img.width > img.height);
        if (landscape) [w, h] = [h, w];
      }
      const m = cfg.margin === 'small' && cfg.size !== 'orig' ? 24 : 0;
      const d = img.scaleToFit(w - m * 2, h - m * 2);
      out.addPage([w, h]).drawImage(img, { x: (w - d.width) / 2, y: (h - d.height) / 2, width: d.width, height: d.height });
    }
    progress(94, 'Writing the PDF…');
    await tick();
    const bytes = await out.save();
    const name = fileName();
    result = { blob: new Blob([bytes], { type: 'application/pdf' }), name, pages: out.getPageCount() };
    exported = true;
    completeJob(bytes, name, 'application/pdf', `Created a ${result.pages}-page PDF from your scans.`);
  }
  function progress(pct, label) {
    updateProgress(pct, label); // throws when the user presses Cancel
    const bar = q('.scn-bar i'), t = q('.scn-progress p');
    if (bar) { bar.style.width = `${pct}%`; t.textContent = label; }
  }
  async function create() {
    if (busy) return;
    if (!pages.length) return toast('Capture a page or add an image first.', 'error');
    const back = view;
    result = null; go('progress');
    await runCurrentTool();
    if (view === 'progress') go(result ? 'done' : back);
  }
  async function paintResult() {
    const box = q('.scn-pdfprev'); if (!box || !result) return;
    const shown = result;
    try {
      const pdf = await safeLoadPdfJs(await shown.blob.arrayBuffer());
      const n = Math.min(pdf.numPages, 12);
      for (let i = 1; i <= n; i++) {
        const { canvas } = await renderPageToCanvas(pdf, i, 0.45);
        if (result !== shown || !box.isConnected) break;
        canvas.setAttribute('aria-label', `PDF page ${i}`); box.appendChild(canvas);
      }
      if (pdf.numPages > n && box.isConnected) box.insertAdjacentHTML('beforeend', `<span class="note">+${pdf.numPages - n} more</span>`);
      pdf.destroy && pdf.destroy();
    } catch (e) { box.innerHTML = '<p class="note">Preview is not available, but the PDF was created.</p>'; }
  }

  /* ---------------- markup ---------------- */
  function shell() {
    root.innerHTML = `
      <header class="scn-top">
        ${ib('back', 'fa-arrow-left', 'Back')}
        <h3 class="scn-title">Scan to PDF</h3>
        ${ib('torch', 'fa-bolt', 'Flashlight', 'scn-camonly')}${ib('switch', 'fa-rotate', 'Switch camera', 'scn-camonly')}${ib('settings', 'fa-gear', 'Scan settings')}
      </header>
      <div class="scn-main">
        <section class="scn-stage">
          <div class="scn-view" data-v="camera">
            <div class="scn-cam" data-state="idle">
              <video id="scn-video" autoplay playsinline muted></video>
              <canvas id="scn-overlay"></canvas>
              <div class="scn-frame"><b></b><b></b><b></b><b></b></div>
              <div class="scn-msg" role="status"></div>
              <p class="scn-hint" hidden></p>
            </div>
            <div class="scn-shutterbar">
              <button type="button" class="scn-side-btn" data-act="gallery"><i class="fa-solid fa-images"></i><span>Gallery</span></button>
              ${ib('torch', 'fa-bolt', 'Flashlight', 'scn-light')}
              <button type="button" class="scn-shutter" data-act="capture" aria-label="Capture page" disabled><i></i></button>
              ${ib('switch', 'fa-rotate', 'Switch camera', 'scn-light')}
              <button type="button" class="scn-side-btn" data-act="pages"><span class="scn-last"></span><span class="scn-pagelabel">Pages</span></button>
            </div>
          </div>
          <div class="scn-view" data-v="other"></div>
        </section>
        <section class="scn-side"></section>
      </div>
      <input type="file" id="scn-gallery" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp" multiple hidden />
      <input type="file" id="scn-native" accept="image/*" capture="environment" hidden />`;
    root.querySelectorAll('input[type=file]').forEach((i) => { i.onchange = () => { const f = Array.from(i.files || []); i.value = ''; if (f.length) ingestFiles(f); }; });
  }

  function stageHtml() {
    const i = pages.findIndex((p) => p.id === current), p = pages[i];
    if (view === 'review' && p) return `
      <div class="scn-preview"><img id="scn-review-img" alt="Page ${i + 1}" src="${p.thumb}" /></div>
      <p class="scn-caption">Page ${i + 1} of ${pages.length}</p>
      <div class="scn-actions">${btn('retake', 'fa-rotate-left', 'Retake')}${btn('edit', 'fa-pen-to-square', 'Edit')}${btn('delete', 'fa-trash', 'Delete')}${btn('add', 'fa-plus', 'Add page')}${btn('finish', 'fa-check', 'Finish', 'btn-primary')}</div>`;
    if (view === 'edit' && edit) {
      const sl = (k, label, min) => `<label class="scn-slider"><span>${label}</span><input type="range" min="${min}" max="100" value="${edit.adj[k]}" data-adj="${k}" /><output>${edit.adj[k]}</output></label>`;
      const panel = edit.tab === 'filter'
        ? `<div class="scn-chips">${SI.FILTERS.map(([k, l]) => `<button type="button" data-act="filter" data-k="${k}" class="${edit.filter === k ? 'on' : ''}" aria-pressed="${edit.filter === k}">${l}</button>`).join('')}</div>`
        : edit.tab === 'adjust'
          ? `<div class="scn-sliders">${sl('brightness', 'Brightness', -100)}${sl('contrast', 'Contrast', -100)}${sl('exposure', 'Exposure', -100)}${sl('sharpness', 'Sharpness', 0)}</div>`
          : `<div class="scn-row">${btn('auto', 'fa-wand-magic-sparkles', 'Auto detect')}${btn('full', 'fa-maximize', 'Full page')}</div><p class="note scn-center">Drag the four corners onto the page edges.</p>`;
      return `
      <div class="scn-edit-view"><div class="scn-edit-wrap"><canvas id="scn-edit-canvas"></canvas>
        <svg class="scn-crop" viewBox="0 0 100 100" preserveAspectRatio="none" hidden><polygon></polygon></svg>
        ${['Top left', 'Top right', 'Bottom right', 'Bottom left'].map((l, k) => `<button type="button" class="scn-handle" data-h="${k}" aria-label="${l} corner" hidden></button>`).join('')}
      </div></div>
      <div class="scn-tools">
        <div class="scn-tabs" role="tablist">${[['filter', 'Filter'], ['adjust', 'Adjust'], ['crop', 'Crop']].map(([k, l]) => `<button type="button" role="tab" data-act="tab" data-k="${k}" aria-selected="${edit.tab === k}" class="${edit.tab === k ? 'on' : ''}">${l}</button>`).join('')}
          ${ib('rot-left', 'fa-rotate-left', 'Rotate left')}${ib('rot-right', 'fa-rotate-right', 'Rotate right')}</div>
        ${panel}
        ${edit.tab !== 'crop' && pages.length > 1 ? `<label class="chk-row"><input type="checkbox" data-all ${edit.all ? 'checked' : ''} /> Apply filter and adjustments to all pages</label>` : ''}
        <div class="scn-actions">${btn('cancel-edit', 'fa-xmark', 'Cancel')}${btn('apply', 'fa-check', 'Apply', 'btn-primary')}</div>
      </div>`;
    }
    if (view === 'all') return `<div class="scn-all">${pages.map((x, k) => `<figure><img alt="Page ${k + 1}" data-big="${x.id}" src="${x.thumb}" /><figcaption>Page ${k + 1}</figcaption></figure>`).join('')}</div>
      <div class="scn-actions">${btn('close-all', 'fa-check', 'Done', 'btn-primary')}</div>`;
    if (view === 'progress') return `<div class="scn-progress" role="status"><i class="fa-solid fa-spinner fa-spin"></i><h4>Creating your PDF</h4><div class="scn-bar"><i></i></div><p>Starting…</p>${btn('cancel-job', 'fa-ban', 'Cancel')}</div>`;
    if (view === 'done' && result) return `<div class="scn-done">
      <i class="fa-solid fa-circle-check scn-ok"></i><h4>Your PDF is ready</h4>
      <p class="scn-docname">${escapeHtml(result.name)}</p>
      <p class="scn-caption">${result.pages} page${result.pages > 1 ? 's' : ''} · ${formatSize(result.blob.size)}</p>
      <div class="scn-pdfprev"></div>
      ${btn('download', 'fa-download', 'Download PDF', 'btn-primary')}
      <div class="scn-row">${canShareFile(result.blob, result.name) ? btn('share', 'fa-share-2', 'Share') : ''}${btn('save', 'fa-folder-plus', 'Save to My Files')}</div>
      <div class="scn-row">${btn('new', 'fa-camera', 'Start new scan')}${btn('home', 'fa-house', 'Back to PDFVault')}</div></div>`;
    return '';
  }

  const opt2 = (k, list) => `<select class="fld" data-cfg="${k}" ${k === 'orient' && cfg.size === 'orig' ? 'disabled' : ''}>${list.map(([v, l]) => `<option value="${v}" ${cfg[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  function sideHtml() {
    const cards = pages.map((p, i) => `
      <li class="scn-card ${selected.has(p.id) ? 'sel' : ''}" data-id="${p.id}" draggable="${!selecting && !isMobile()}">
        <button type="button" class="scn-thumb" data-act="${selecting ? 'pick' : 'open'}" aria-label="${selecting ? 'Select' : 'View'} page ${i + 1}" ${selecting ? `aria-pressed="${selected.has(p.id)}"` : ''}><img alt="" src="${p.thumb}" /><em>${i + 1}</em>${selected.has(p.id) ? '<i class="fa-solid fa-circle-check"></i>' : ''}</button>
        ${selecting ? '' : `<div class="scn-cardbtns">
          ${ib('move-left', 'fa-arrow-left', `Move page ${i + 1} earlier`, i === 0 ? 'off' : '')}${ib('edit', 'fa-pen-to-square', `Edit page ${i + 1}`)}${ib('move-right', 'fa-arrow-right', `Move page ${i + 1} later`, i === pages.length - 1 ? 'off' : '')}
          ${ib('crop', 'fa-crop-simple', `Crop page ${i + 1}`)}${ib('rotate', 'fa-rotate-right', `Rotate page ${i + 1}`)}${ib('delete', 'fa-trash', `Delete page ${i + 1}`)}
        </div>`}
      </li>`).join('');
    const pagesPanel = `
      <div class="scn-pages">
        <div class="scn-pagehead"><h4>Pages <span class="scn-count">${pages.length}</span></h4>
          ${pages.length ? `<span>${selecting ? `<button type="button" data-act="select-all">All</button><button type="button" data-act="delete-selected" ${selected.size ? '' : 'disabled'}>Delete (${selected.size})</button><button type="button" data-act="select">Done</button>` : '<button type="button" data-act="preview-all">Preview all</button><button type="button" data-act="select">Select</button>'}</span>` : ''}</div>
        ${pages.length ? `<ol class="scn-grid">${cards}</ol>` : '<p class="scn-empty">No pages yet. Capture one with the camera, or add photos.</p>'}
        <div class="scn-row">${btn('add', 'fa-camera', 'Camera')}${btn('gallery', 'fa-images', 'Gallery')}${btn('myfiles', 'fa-folder-open', 'My Files')}${pages.length ? '' : btn('sample', 'fa-vial', 'Try a sample')}</div>
      </div>`;
    const settings = `
      <div class="scn-settings">
        <h4>Scan settings</h4>
        <label class="lbl">Document name<input class="fld" type="text" maxlength="80" data-name value="${escapeHtml(docName)}" placeholder="${escapeHtml(fileName().replace(/\.pdf$/, ''))}" /></label>
        <div class="scn-two">
          <label class="lbl">Page size${opt2('size', [['a4', 'A4'], ['letter', 'Letter'], ['orig', 'Original dimensions']])}</label>
          <label class="lbl">Orientation${opt2('orient', [['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']])}</label>
          <label class="lbl">Image quality${opt2('quality', [['high', 'High'], ['medium', 'Medium (smaller)'], ['small', 'Smallest file']])}</label>
          <label class="lbl">Margin${opt2('margin', [['none', 'None'], ['small', 'Small']])}</label>
          <label class="lbl">Filter for new pages${opt2('filter', SI.FILTERS)}</label>
        </div>
        <label class="chk-row"><input type="checkbox" data-cfg="autodetect" ${cfg.autodetect ? 'checked' : ''} /> Detect page edges when capturing</label>
        ${isMobile() ? btn('settings', 'fa-check', 'Done', 'btn-primary') : ''}
        ${pages.length ? btn('new', 'fa-trash', 'Discard all and start over') : ''}
      </div>`;
    const createBtn = `<div class="scn-create"><button type="button" class="btn-primary scn-btn" data-act="create" ${pages.length && view !== 'progress' ? '' : 'disabled'}><i class="fa-solid fa-file-pdf"></i><span>Create PDF${pages.length ? ` (${pages.length})` : ''}</span></button></div>`;
    if (isMobile()) return view === 'settings' ? settings : pagesPanel + createBtn;
    return `<div class="scn-scroll">${pagesPanel}${settings}</div>${createBtn}`;
  }

  function paintStage() {
    const other = q('[data-v="other"]'), isCam = view === 'camera' || (!isMobile() && (view === 'pages' || view === 'settings'));
    q('[data-v="camera"]').hidden = !isCam;
    other.hidden = isCam;
    other.innerHTML = isCam ? '' : stageHtml();
    const last = q('.scn-last');
    last.innerHTML = pages.length ? `<img alt="" src="${pages[pages.length - 1].thumb}" /><em>${pages.length}</em>` : '<i class="fa-solid fa-layer-group"></i>';
    if (view === 'edit') requestAnimationFrame(drawEditor);
    if (view === 'done') paintResult();
    if (view === 'review') sharpPreview(q('#scn-review-img'), current);
    if (view === 'all') (async () => { for (const img of root.querySelectorAll('[data-big]')) { if (!img.isConnected) break; await sharpPreview(img, +img.dataset.big); await tick(); } })();
  }
  async function sharpPreview(img, id) {
    const p = page(id); if (!p || !img) return;
    try { const c = await render(p, 1100); if (img.isConnected) img.src = c.toDataURL('image/jpeg', 0.85); SI.release(c); } catch (e) {}
  }
  function paintSide() {
    const side = q('.scn-side'), sc = side.querySelector('.scn-scroll'), top = sc ? sc.scrollTop : side.scrollTop;
    side.innerHTML = sideHtml();
    const now = side.querySelector('.scn-scroll') || side; now.scrollTop = top;
    const last = q('.scn-last');
    if (last) last.innerHTML = pages.length ? `<img alt="" src="${pages[pages.length - 1].thumb}" /><em>${pages.length}</em>` : '<i class="fa-solid fa-layer-group"></i>';
  }
  function paint() { root.dataset.view = view; paintStage(); paintSide(); }

  function go(next) {
    if (next === 'pages' && !isMobile()) next = 'camera';
    view = next;
    if (view !== 'camera') camStop();
    paint();
    if (view === 'camera') { if (cam.stream) camPaint(); else camStart(); }
  }

  function goBack() {
    if (view === 'progress') { jobCtl.cancel = true; return; }
    if (view === 'edit') return closeEditor('review');
    if (view === 'all') return go(isMobile() ? 'pages' : 'camera');
    if (view === 'settings') return go(root.dataset.from || 'camera');
    if (view === 'review') { retakeId = null; return go(isMobile() ? 'pages' : 'camera'); }
    if (view === 'pages') return go('camera');
    if (view === 'done') return go(pages.length ? 'pages' : 'camera');
    if (retakeId) { retakeId = null; return go('review'); }
    // leaving the tool: pages stay in memory as a draft until the app is closed
    if (pages.length && !exported) toast(`Your ${pages.length} page${pages.length > 1 ? 's are' : ' is'} kept until you close PDFVault.`, 'info');
    goHome();
  }

  const actions = {
    back: goBack,
    torch: toggleTorch,
    switch: switchCamera,
    settings: () => {
      if (isMobile()) { if (view === 'settings') return go(root.dataset.from || 'camera'); root.dataset.from = view === 'pages' ? 'pages' : 'camera'; return go('settings'); }
      const s = q('.scn-settings'); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); s.querySelector('[data-name]').focus({ preventScroll: true });
    },
    capture,
    retry: camStart,
    gallery: () => q('#scn-gallery').click(),
    native: () => q('#scn-native').click(),
    sample: () => loadSampleForTool(),
    myfiles: () => pickFromMyFiles(),
    pages: () => go('pages'),
    add: () => { retakeId = null; go('camera'); },
    finish: () => (isMobile() ? go('pages') : create()),
    retake: () => { retakeId = current; go('camera'); toast('Take the photo again — the old page is replaced only after you capture.', 'info'); },
    edit: (id) => openEditor(id || current),
    crop: (id) => openEditor(id, 'crop'),
    rotate: rotatePage,
    delete: (id) => removePages([id || current]),
    open: (id) => { current = id; go('review'); },
    'move-left': (id) => move(id, pages.findIndex((p) => p.id === id) - 1),
    'move-right': (id) => move(id, pages.findIndex((p) => p.id === id) + 1),
    select: () => { selecting = !selecting; selected.clear(); paintSide(); },
    pick: (id) => { selected.has(id) ? selected.delete(id) : selected.add(id); paintSide(); },
    'select-all': () => { pages.forEach((p) => selected.add(p.id)); paintSide(); },
    'delete-selected': () => removePages([...selected]),
    'preview-all': () => go('all'),
    'close-all': () => goBack(),
    tab: (id, el) => { edit.tab = el.dataset.k; paintStage(); },
    filter: (id, el) => { edit.filter = el.dataset.k; el.parentNode.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); }); drawEditor(); },
    'rot-left': () => { edit.rot = (edit.rot + 270) % 360; drawEditor(); },
    'rot-right': () => { edit.rot = (edit.rot + 90) % 360; drawEditor(); },
    auto: editorAuto,
    full: () => { edit.quad = SI.FULL(); drawEditor(); },
    apply: applyEditor,
    'cancel-edit': () => closeEditor('review'),
    create,
    'cancel-job': () => { jobCtl.cancel = true; },
    download: () => result && downloadBlob(result.blob, result.name),
    share: () => result && shareBlob(result.blob, result.name),
    save: () => result && saveResultToMyFiles(result.blob, result.name),
    new: newScan,
    home: () => goHome(),
  };

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const card = el.closest('[data-id]');
    actions[el.dataset.act]?.(card ? +card.dataset.id : null, el);
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.adj && edit) { edit.adj[t.dataset.adj] = +t.value; t.nextElementSibling.textContent = t.value; drawEditor(); }
    if (t.hasAttribute('data-name')) docName = t.value;
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.cfg) { cfg[t.dataset.cfg] = t.type === 'checkbox' ? t.checked : t.value; saveCfg(); paintSide(); if (view === 'camera') camPaint(); }
    if (t.hasAttribute('data-all') && edit) edit.all = t.checked;
  });

  /* crop handles: pointer drag, plus arrow keys for keyboard users */
  let dragging = null;
  function setCorner(i, x, y) {
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    edit.quad[i] = rotPt([clamp01(x), clamp01(y)], (360 - edit.rot) % 360);
    placeHandles();
  }
  root.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.scn-handle');
    if (!h) return;
    e.preventDefault(); dragging = +h.dataset.h; h.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    if (dragging === null || !edit) return;
    const r = q('.scn-edit-wrap').getBoundingClientRect();
    setCorner(dragging, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  });
  ['pointerup', 'pointercancel'].forEach((ev) => root.addEventListener(ev, () => { dragging = null; }));
  root.addEventListener('keydown', (e) => {
    const h = e.target.closest('.scn-handle');
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (h && d && edit) { e.preventDefault(); const [x, y] = rotPt(edit.quad[+h.dataset.h], edit.rot); setCorner(+h.dataset.h, x + d[0] * 0.01, y + d[1] * 0.01); }
    if (e.key === 'Escape' && !document.querySelector('.modal-overlay.open') && view !== 'camera') { e.stopPropagation(); goBack(); }
  });

  /* drag to reorder (desktop), and dropping image files anywhere on the scanner */
  let dragId = null;
  root.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.scn-card'); if (c) { dragId = +c.dataset.id; e.dataTransfer.setData('text/plain', String(dragId)); e.dataTransfer.effectAllowed = 'move'; } });
  root.addEventListener('dragend', () => { dragId = null; });
  root.addEventListener('dragover', (e) => e.preventDefault());
  root.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (dragId !== null) { const c = e.target.closest('.scn-card'); if (c) move(dragId, pages.findIndex((p) => p.id === +c.dataset.id)); dragId = null; return; }
    if (e.dataTransfer.files?.length) ingestFiles(Array.from(e.dataTransfer.files));
  });

  /* ---------------- mounting ---------------- */
  function mount() {
    const mobile = isMobile();
    root.classList.toggle('is-mobile', mobile);
    if (mobile) document.body.appendChild(root);
    else { $('preview-card').classList.remove('hidden'); $('preview-toolbar').innerHTML = ''; $('preview-heading').textContent = 'Scanner'; $('preview-body').replaceChildren(root); }
    document.body.classList.toggle('scn-open', mobile);
  }
  function open() {
    result = null; selecting = false; selected.clear(); edit = null; retakeId = null;
    shell(); mount();
    go(pages.length && isMobile() ? 'pages' : 'camera');
  }
  function close() {
    camStop();
    SI.release(edit?.base); edit = null;
    document.body.classList.remove('scn-open');
    root.remove();
  }
  mobileQuery.addEventListener('change', () => {
    if (!attached()) return;
    mount();
    if (view === 'pages' && !isMobile()) view = 'camera';
    go(view);
  });
  window.addEventListener('resize', () => { if (view === 'edit' && attached()) fitCanvas(); });
  document.addEventListener('visibilitychange', () => {
    if (!attached() || view !== 'camera') return;
    if (document.hidden) camStop(); else camStart();
  });
  window.addEventListener('beforeunload', (e) => { if (SETTINGS.warnLeave && pages.length && !exported) { e.preventDefault(); e.returnValue = ''; } });

  return {
    open, close, importFiles, buildPdf, newScan,
    wipe() { clearPages(); if (attached()) { if (view !== 'done') go('camera'); else paintSide(); if (!isMobile()) $('preview-card').classList.remove('hidden'); } },
    get pageCount() { return pages.length; },
  };
})();

/* ---- hooks into the existing app (other tools are passed straight through) ---- */
function openScannerPreview() { Scan.open(); }
function stopWebcam() { Scan.close(); }
RUNNERS['scan-to-pdf'] = () => Scan.buildPdf();
{
  const ingest = ingestFiles;
  ingestFiles = function (list) {
    if (currentTool && currentTool.id === 'scan-to-pdf') return Scan.importFiles(Array.from(list));
    return ingest.apply(this, arguments);
  };
  const clear = clearLoadedFiles;
  clearLoadedFiles = function () { const r = clear.apply(this, arguments); Scan.wipe(); return r; };
  const reset = resetWorkspace;
  resetWorkspace = function () {
    if (currentTool && currentTool.id === 'scan-to-pdf') return Scan.newScan();
    return reset.apply(this, arguments);
  };
}
