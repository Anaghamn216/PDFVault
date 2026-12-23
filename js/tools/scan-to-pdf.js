'use strict';
/* ---- scanner / html editor ---- */
function openScannerPreview() {
  $('preview-card').classList.remove('hidden');
  $('preview-heading').textContent = 'Camera scanner';
  $('preview-toolbar').innerHTML = '';
  $('preview-body').innerHTML = `
    <div class="space-y-4">
      <div class="flex flex-wrap gap-2">
        <button type="button" onclick="startWebcam()" class="btn-primary !py-2 text-xs"><i class="fa-solid fa-video"></i> Start camera</button>
        <button type="button" onclick="snapWebcamFrame()" class="btn-soft !py-2 text-xs"><i class="fa-solid fa-camera"></i> Capture page</button>
        <button type="button" onclick="stopWebcam()" class="btn-soft !py-2 text-xs"><i class="fa-solid fa-stop"></i> Stop</button>
      </div>
      <video id="webcam-vid" autoplay playsinline muted class="hidden max-h-72 w-full rounded-3xl bg-black"></video>
      <div id="scan-thumbs" class="grid grid-cols-3 gap-3"></div>
    </div>`;
}
async function startWebcam() {
  try {
    webcamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('webcam-vid');
    v.srcObject = webcamStream;
    v.classList.remove('hidden');
  } catch (err) { toast('Camera unavailable or permission denied. You can select image files instead.', 'error'); }
}
function stopWebcam() {
  if (webcamStream) { webcamStream.getTracks().forEach((t) => t.stop()); webcamStream = null; }
  const v = $('webcam-vid');
  if (v) { v.srcObject = null; v.classList.add('hidden'); }
}
function snapWebcamFrame() {
  const v = $('webcam-vid');
  if (!v || v.classList.contains('hidden') || !v.videoWidth) return toast('Start the camera first.', 'info');
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  scannedFrames.push(c.toDataURL('image/jpeg', 0.92));
  renderScanThumbs();
}
function removeScan(i) { scannedFrames.splice(i, 1); renderScanThumbs(); }
function renderScanThumbs() {
  $('scan-thumbs').innerHTML = scannedFrames.map((u, i) => `
    <div class="relative rounded-3xl bg-surf2 p-2 text-center"><img src="${u}" alt="Scan ${i + 1}" class="mx-auto h-24 rounded-xl object-contain" />
      <span class="mini-pill mt-1.5">Page ${i + 1}</span>
      <button type="button" class="btn-icon-danger absolute right-1.5 top-1.5 !h-7 !w-7 !text-[10px]" onclick="removeScan(${i})"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
}

RUNNERS['scan-to-pdf'] = async function () {
    const gray = $('opt-scan-filter').value === 'bw';
    const sources = [];
    for (const u of scannedFrames) sources.push(await urlToImage(u));
    for (const f of loadedFiles) sources.push(await fileToBitmap(f));
    if (!sources.length) throw new Error('Capture a camera frame or select at least one image.');
    const out = await PDFDocument.create();
    for (let i = 0; i < sources.length; i++) {
      updateProgress(10 + (i / sources.length) * 80, `Adding page ${i + 1}…`);
      const jpg = await canvasToBytes(drawToCanvas(sources[i], { gray }), 'image/jpeg', 0.9);
      const img = await out.embedJpg(jpg);
      const page = out.addPage([595, 842]);
      const d = img.scaleToFit(535, 780);
      page.drawImage(img, { x: (595 - d.width) / 2, y: (842 - d.height) / 2, width: d.width, height: d.height });
    }
    completeJob(await out.save(), 'scanned_document.pdf', 'application/pdf', `Created a ${out.getPageCount()}-page PDF from your scans.`);
};

