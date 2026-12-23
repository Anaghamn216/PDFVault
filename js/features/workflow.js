'use strict';
/* PDF Workflow: chain existing tools. Each step runs the tool's OWN runner (RUNNERS[id]) against the previous
   step's output, through a thin adapter that supplies the same inputs/option controls the tool normally reads and
   captures the result instead of downloading it. No PDF engine is duplicated. All data stays in this tab's memory. */
const WF = { input: null, steps: [], results: [], status: 'idle', cur: -1, err: null, uid: 1, drag: null, cancel: false };
const wfStatusIc = { pending: 'fa-circle', running: 'fa-spinner fa-spin', done: 'fa-circle-check', error: 'fa-circle-exclamation', cancelled: 'fa-ban' };

function wfSize(n) { return formatSize(n); }
async function wfFileObj(name, buffer) {
  let pageCount = 0, encrypted = false;
  try { pageCount = (await PDFDocument.load(buffer.slice(0), { updateMetadata: false })).getPageCount(); }
  catch (e) { if (/encrypt/i.test(e.message || '')) encrypted = true; else throw new Error(`“${name}” is not a readable PDF.`); }
  return { name, size: buffer.byteLength, type: 'application/pdf', buffer, pageCount, encrypted };
}
async function wfSetInput(file) {
  try {
    const buffer = await file.arrayBuffer(); const f = await wfFileObj(file.name, buffer);
    WF.input = f; WF.results = []; WF.status = 'idle'; WF.err = null; WF.cur = -1; wfRender();
  } catch (e) { toast(e.message, 'error'); }
}
function wfAdd(tool) {
  const spec = WF_TOOLS[tool]; if (!spec) return;
  const cfg = {}; spec.fields.forEach((f) => { cfg[f.k] = f.def != null ? f.def : f.type === 'select' ? f.options[0][0] : ''; });
  if (spec.first) WF.steps.unshift({ uid: WF.uid++, tool, cfg, extra: [] }); else WF.steps.push({ uid: WF.uid++, tool, cfg, extra: [] });
  WF.results = []; WF.status = 'idle'; wfRender();
}
function wfRemove(uid) { WF.steps = WF.steps.filter((s) => s.uid !== uid); WF.results = []; WF.status = 'idle'; wfRender(); }
function wfMove(uid, d) { const i = WF.steps.findIndex((s) => s.uid === uid), j = i + d; if (j < 0 || j >= WF.steps.length) return; [WF.steps[i], WF.steps[j]] = [WF.steps[j], WF.steps[i]]; WF.results = []; WF.status = 'idle'; wfRender(); }
function wfCfg(uid, k, v) { const s = WF.steps.find((x) => x.uid === uid); if (s) { s.cfg[k] = v; WF.results = []; if (WF.status !== 'running') WF.status = 'idle'; } }
async function wfExtra(uid, files) {
  const s = WF.steps.find((x) => x.uid === uid); if (!s) return;
  try { for (const f of files) { const b = await f.arrayBuffer(); await wfFileObj(f.name, b); s.extra.push({ name: f.name, buffer: b }); } WF.results = []; WF.status = 'idle'; wfRender(); }
  catch (e) { toast(e.message, 'error'); }
}
function wfRemoveExtra(uid, i) { const s = WF.steps.find((x) => x.uid === uid); if (s) { s.extra.splice(i, 1); wfRender(); } }
function wfValidate() {
  if (!WF.input) return 'Choose a starting PDF first.';
  if (!WF.steps.length) return 'Add at least one step.';
  for (let i = 0; i < WF.steps.length; i++) {
    const s = WF.steps[i], spec = WF_TOOLS[s.tool], n = `Step ${i + 1} (${toolById(s.tool).name})`;
    if (spec.last && i !== WF.steps.length - 1) return `${n} must be the last step — later tools cannot read a password-protected file.`;
    if (spec.first && i !== 0) return `${n} must be the first step.`;
    if (s.tool === 'merge' && !s.extra.length) return `${n}: add at least one PDF to merge with.`;
    if ((s.tool === 'remove-pages' || s.tool === 'extract-pages') && !String(s.cfg.list).trim()) return `${n}: enter the page numbers (for example 2, 4-6).`;
    if ((s.tool === 'protect-pdf') && !s.cfg.pwd) return `${n}: enter a password.`;
    if (s.tool === 'watermark' && !String(s.cfg.text).trim()) return `${n}: enter the watermark text.`;
  }
  if (WF.input.encrypted && WF.steps[0].tool !== 'unlock-pdf') return 'The starting PDF is password-protected. Add an “Unlock PDF” step first.';
  return null;
}
/* ---- adapter: run one existing tool runner on a buffer ---- */
async function wfRunStep(step, idx, cur) {
  const tool = toolById(step.tool); await ensureTool(step.tool);
  const saved = { currentTool, loadedFiles, pageItems, completeJob: completeJob, updateProgress: updateProgress, busyFlag: busy };
  let cap = null;
  const files = [await wfFileObj(cur.name, cur.buffer)];
  if (step.tool === 'merge') { const ex = []; for (const e of step.extra) ex.push(await wfFileObj(e.name, e.buffer)); files.splice(step.cfg.where === 'before' ? 0 : 1, 0, ...ex); }
  currentTool = tool; loadedFiles = files;
  pageItems = Array.from({ length: files[0].pageCount }, (_, i) => ({ index: i, rotation: 0, deleted: false, selected: false, thumbUrl: null }));
  try {
    renderToolOptions(step.tool);
    WF_TOOLS[step.tool].fields.forEach((f) => { if (f.id) { const el = $(f.id); if (el) el.value = step.cfg[f.k]; } });
    if (step.tool === 'protect-pdf') { $('opt-protect-pwd2').value = step.cfg.pwd; }
    completeJob = (data, name, mime, summary) => { cap = { data, name, mime, summary }; };
    updateProgress = (pct, label) => { if ((jobCtl.cancel || WF.cancel) && pct < 100) { const e = new Error('Cancelled'); e.cancelled = true; throw e; } wfProgress(idx, pct, label); };
    await RUNNERS[step.tool]();
  } finally {
    completeJob = saved.completeJob; updateProgress = saved.updateProgress; currentTool = saved.currentTool; loadedFiles = saved.loadedFiles; pageItems = saved.pageItems;
  }
  if (!cap) throw new Error(`${tool.name} did not produce a result.`);
  if (cap.mime !== 'application/pdf') throw new Error(`${tool.name} produced a ${cap.mime.split('/').pop().toUpperCase()} file, which cannot be passed to the next step.`);
  const buffer = cap.data instanceof ArrayBuffer ? cap.data : cap.data.buffer.slice(cap.data.byteOffset, cap.data.byteOffset + cap.data.byteLength);
  return { name: cap.name, buffer, summary: cap.summary, pages: (await PDFDocument.load(buffer.slice(0), { updateMetadata: false }).catch(() => null))?.getPageCount() ?? null };
}
function wfProgress(idx, pct, label) {
  const n = WF.steps.length, overall = ((idx + Math.max(0, Math.min(100, pct)) / 100) / n) * 100;
  const f = $('wf-fill'); if (f) f.style.width = overall + '%';
  const t = $('wf-ptext'); if (t) t.textContent = `Step ${idx + 1} of ${n} · ${toolById(WF.steps[idx].tool).name}${label ? ' — ' + label : ''}`;
}
async function wfRun(from = 0) {
  if (busy || WF.status === 'running') return;
  const bad = wfValidate(); if (bad) { WF.err = bad; wfRender(); toast(bad, 'error'); return; }
  busy = true; jobCtl.cancel = false; WF.cancel = false; WF.status = 'running'; WF.err = null;
  if (from === 0) WF.results = [];
  let cur = from === 0 ? { name: WF.input.name, buffer: WF.input.buffer } : { name: WF.results[from - 1].name, buffer: WF.results[from - 1].buffer };
  wfRender();
  try {
    for (let i = from; i < WF.steps.length; i++) {
      WF.cur = i; wfRender(); wfProgress(i, 0, 'starting');
      const r = await wfRunStep(WF.steps[i], i, cur);
      WF.results[i] = { name: r.name, buffer: r.buffer, size: r.buffer.byteLength, pages: r.pages, summary: r.summary };
      cur = { name: r.name, buffer: r.buffer }; await tick();
    }
    WF.status = 'done'; WF.cur = -1; toast('Workflow finished.', 'success');
  } catch (e) {
    if (e && e.cancelled) { WF.status = 'cancelled'; toast('Workflow cancelled. Finished steps are kept.', 'info'); }
    else { console.error(e); WF.status = 'error'; WF.err = `Step ${WF.cur + 1} (${toolById(WF.steps[WF.cur].tool).name}) failed: ${e.message || e}`; toast(WF.err, 'error'); }
  } finally { busy = false; jobCtl.cancel = false; wfRender(); }
}
function wfCancel() { WF.cancel = true; jobCtl.cancel = true; const b = $('wf-cancel'); if (b) b.textContent = 'Cancelling…'; }
function wfDownload(i) { const r = i === 'final' ? WF.results[WF.steps.length - 1] : WF.results[i]; if (r) downloadBlob(new Blob([r.buffer], { type: 'application/pdf' }), r.name); }
function wfPreview(i) { const r = i === 'final' ? WF.results[WF.steps.length - 1] : (i === 'input' ? WF.input : WF.results[i]); if (r) openViewer({ buffer: r.buffer, name: r.name }); }
function wfClear() { WF.input = null; WF.steps = []; WF.results = []; WF.status = 'idle'; WF.err = null; WF.cur = -1; wfRender(); }
async function wfSample() { const bytes = await makeSamplePdf(1); await wfSetInput(new File([bytes], 'Sample_Document.pdf', { type: 'application/pdf' })); }
function wfExample() { WF.steps = []; ['rotate-pdf', 'watermark', 'page-numbers', 'compress'].forEach(wfAdd); }

/* ---- UI ---- */
function wfField(s, f) {
  const id = `wf-${s.uid}-${f.k}`;
  if (f.type === 'files') return `<div class="wf-f"><label>${f.label}</label><div class="wf-files">${s.extra.map((e, i) => `<span class="wf-file"><i class="fa-solid fa-file-pdf"></i>${escapeHtml(e.name)}<button type="button" aria-label="Remove ${escapeHtml(e.name)}" onclick="wfRemoveExtra(${s.uid},${i})"><i class="fa-solid fa-xmark"></i></button></span>`).join('')}<label class="btn-soft !py-1.5 !px-3 text-xs cursor-pointer"><i class="fa-solid fa-plus"></i> Add PDFs<input type="file" accept=".pdf,application/pdf" multiple class="hidden" onchange="wfExtra(${s.uid},this.files);this.value=''" /></label></div></div>`;
  if (f.type === 'select') return `<div class="wf-f"><label for="${id}">${f.label}</label><select id="${id}" class="fld" onchange="wfCfg(${s.uid},'${f.k}',this.value)">${f.options.map(([v, t]) => `<option value="${v}" ${String(s.cfg[f.k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
  return `<div class="wf-f"><label for="${id}">${f.label}</label><input id="${id}" class="fld" type="${f.type}" autocomplete="off" placeholder="${f.ph || ''}" value="${escapeHtml(s.cfg[f.k] ?? '')}" oninput="wfCfg(${s.uid},'${f.k}',this.value)" /></div>`;
}
function wfRender() {
  const v = $('workflow-view'); if (!v) return;
  const run = WF.status === 'running', res = WF.results, n = WF.steps.length;
  const input = WF.input ? `<div class="wf-input ok"><span class="wf-ic"><i class="fa-solid fa-file-pdf"></i></span><div><b>${escapeHtml(WF.input.name)}</b><small>${wfSize(WF.input.size)} · ${WF.input.encrypted ? 'password-protected' : WF.input.pageCount + ' pages'}</small></div><div class="wf-btns"><button type="button" class="btn-soft !py-1.5 text-xs" onclick="wfPreview('input')" ${WF.input.encrypted ? 'disabled' : ''}><i class="fa-regular fa-eye"></i> Preview</button><button type="button" class="btn-soft !py-1.5 text-xs" onclick="wfClear()" ${run ? 'disabled' : ''}>Reset</button></div></div>`
    : `<div class="wf-drop" id="wf-drop"><i class="fa-solid fa-cloud-arrow-up"></i><b>Choose the PDF to start with</b><small>Processed on this device only</small><div class="wf-btns"><label class="btn-primary !px-5 !py-2.5 text-sm cursor-pointer">Select PDF<input id="wf-file" type="file" accept=".pdf,application/pdf" class="hidden" onchange="wfSetInput(this.files[0]);this.value=''" /></label><button type="button" class="btn-soft !py-2.5 text-sm" onclick="wfSample()">Try sample</button></div></div>`;
  const steps = WF.steps.map((s, i) => {
    const t = toolById(s.tool), spec = WF_TOOLS[s.tool], st = run && WF.cur === i ? 'running' : res[i] ? 'done' : (WF.status === 'error' && WF.cur === i) ? 'error' : (WF.status === 'cancelled' && WF.cur === i) ? 'cancelled' : 'pending';
    return `<li class="wf-step ${st}" draggable="${run ? 'false' : 'true'}" data-uid="${s.uid}">
      <div class="wf-sh"><span class="wf-grip" title="Drag to reorder" aria-hidden="true"><i class="fa-solid fa-grip-vertical"></i></span><span class="wf-num">${i + 1}</span><span class="wf-ic"><i class="fa-solid ${t.icon}"></i></span><b>${escapeHtml(t.name)}</b><i class="fa-solid ${wfStatusIc[st]} wf-st wf-st-${st}" role="img" aria-label="${st}"></i>
        <span class="wf-btns"><button type="button" class="btn-icon" aria-label="Move step up" onclick="wfMove(${s.uid},-1)" ${run || i === 0 ? 'disabled' : ''}><i class="fa-solid fa-arrow-up"></i></button><button type="button" class="btn-icon" aria-label="Move step down" onclick="wfMove(${s.uid},1)" ${run || i === n - 1 ? 'disabled' : ''}><i class="fa-solid fa-arrow-down"></i></button><button type="button" class="btn-icon-danger" aria-label="Remove step" onclick="wfRemove(${s.uid})" ${run ? 'disabled' : ''}><i class="fa-solid fa-xmark"></i></button></span></div>
      ${spec.fields.length ? `<div class="wf-cfg">${spec.fields.map((f) => wfField(s, f)).join('')}</div>` : '<p class="wf-note">No options — runs with its standard settings.</p>'}
      ${res[i] ? `<div class="wf-res"><span><i class="fa-solid fa-check"></i> ${wfSize(res[i].size)}${res[i].pages != null ? ' · ' + res[i].pages + ' pages' : ''} — ${escapeHtml(res[i].summary || 'done')}</span><span class="wf-btns"><button type="button" class="link-btn" onclick="wfPreview(${i})">Preview</button><button type="button" class="link-btn" onclick="wfDownload(${i})">Download this step</button></span></div>` : ''}
    </li>`;
  }).join('');
  const addable = Object.keys(WF_TOOLS).map((id) => { const t = toolById(id), spec = WF_TOOLS[id]; const dis = run || (spec.first && WF.steps.some((x) => x.tool === id)) || (spec.last && WF.steps.some((x) => x.tool === id)); return `<button type="button" class="wf-add" onclick="wfAdd('${id}')" ${dis ? 'disabled' : ''}><i class="fa-solid ${t.icon}"></i>${escapeHtml(t.name)}</button>`; }).join('');
  const final = WF.status === 'done' && res[n - 1];
  v.innerHTML = `<div class="view-head"><button type="button" class="btn-icon" onclick="showView('home')" aria-label="Back to home"><i class="fa-solid fa-arrow-left"></i></button><div><h1>PDF Workflow</h1><p>Chain tools so each step works on the previous step&rsquo;s result. Everything stays on this device.</p></div></div>
  <div class="wf-grid"><div class="wf-main">
    <section class="card wf-card"><h2><span class="wf-badge">1</span> Starting PDF</h2>${input}</section>
    <section class="card wf-card"><h2><span class="wf-badge">2</span> Steps <small>${n ? n + (n === 1 ? ' step' : ' steps') + ' · drag to reorder' : ''}</small></h2>
      ${n ? `<ol class="wf-steps" id="wf-steps">${steps}</ol>` : `<div class="empty-card"><i class="fa-solid fa-diagram-project"></i><div><b>No steps yet</b><small>Add tools below, or start from an example.</small></div><button type="button" class="btn-soft !py-2 text-xs" onclick="wfExample()">Use example</button></div>`}
      <h3 class="wf-h3">Add a step</h3><div class="wf-adds">${addable}</div>
      <p class="wf-note">Only tools that take a PDF and return a PDF can be chained. Split, conversions, Edit, Sign, Redact and Crop need on-page interaction or produce other file types, so they are not offered here.</p></section>
  </div><aside class="wf-side"><section class="card wf-card wf-run">
    <h2><span class="wf-badge">3</span> Run</h2>
    ${WF.err ? `<div class="alert-bad" role="alert"><i class="fa-solid fa-circle-exclamation"></i><span>${escapeHtml(WF.err)}</span></div>` : ''}
    ${run ? `<div class="wf-prog"><div class="wf-bar"><i id="wf-fill"></i></div><p id="wf-ptext">Starting…</p></div><button type="button" id="wf-cancel" class="btn-soft w-full !py-3 text-sm" onclick="wfCancel()"><i class="fa-solid fa-ban"></i> Cancel</button><p class="wf-note">Cancelling stops at the next safe point. Finished steps are kept.</p>`
      : `<button type="button" class="btn-primary w-full !py-3.5 text-sm" onclick="wfRun(0)" ${n && WF.input ? '' : 'disabled'}>Run workflow <i class="fa-solid fa-play"></i></button>
         ${WF.status === 'error' && WF.cur > 0 && res[WF.cur - 1] ? `<button type="button" class="btn-soft w-full !py-2.5 text-sm mt-2" onclick="wfRun(${WF.cur})">Retry from step ${WF.cur + 1}</button>` : ''}`}
    ${final ? `<div class="wf-final"><i class="fa-solid fa-circle-check"></i><div><b>Workflow complete</b><small>${escapeHtml(res[n - 1].name)} · ${wfSize(res[n - 1].size)}${res[n - 1].pages != null ? ' · ' + res[n - 1].pages + ' pages' : ''}</small></div></div><div class="wf-btns2"><button type="button" class="btn-primary !py-3 text-sm" onclick="wfDownload('final')"><i class="fa-solid fa-download"></i> Download final PDF</button><button type="button" class="btn-soft !py-3 text-sm" onclick="wfPreview('final')"><i class="fa-regular fa-eye"></i> Preview</button></div>` : ''}
    <p class="wf-note"><i class="fa-solid fa-lock"></i> Intermediate files are kept in memory only, so you can download or preview any step. They disappear when you reset, close the tab, or use “Clear temporary data” in the Privacy Center.</p>
  </section></aside></div>`;
  wfBindDrag();
}
function wfBindDrag() {
  const ol = $('wf-steps'); if (!ol) return;
  ol.querySelectorAll('.wf-step').forEach((li) => {
    li.addEventListener('dragstart', (e) => { WF.drag = +li.dataset.uid; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(WF.drag)); });
    li.addEventListener('dragend', () => { li.classList.remove('dragging'); ol.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
    li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', (e) => { e.preventDefault(); const to = +li.dataset.uid; if (WF.drag == null || WF.drag === to) return; const a = WF.steps.findIndex((s) => s.uid === WF.drag), b = WF.steps.findIndex((s) => s.uid === to); const [m] = WF.steps.splice(a, 1); WF.steps.splice(b, 0, m); WF.drag = null; WF.results = []; WF.status = 'idle'; wfRender(); });
  });
}
function wfInit() {
  let v = $('workflow-view');
  if (!v) { v = document.createElement('section'); v.id = 'workflow-view'; v.className = 'hidden view-pad'; $('workspace-view').after(v); }
  wfRender();
  v.addEventListener('dragover', (e) => { if (e.target.closest('#wf-drop') && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  v.addEventListener('drop', (e) => { const d = e.target.closest('#wf-drop'); if (d && e.dataTransfer.files.length) { e.preventDefault(); wfSetInput(e.dataTransfer.files[0]); } });
}
function wfClearMemory() { WF.results = []; WF.input = null; WF.status = 'idle'; WF.err = null; if ($('workflow-view')) wfRender(); }
wfInit();
