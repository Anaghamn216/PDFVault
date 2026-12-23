'use strict';
/* Fill the fields a PDF already has, and/or draw new text boxes and checkboxes on it. */
let formState = { fields: [], added: {} }; // added: { page: [{type, x, y, w, h, rect}] }
function fieldKind(f) {
  const L = PDFLib;
  return f instanceof L.PDFTextField ? 'text' : f instanceof L.PDFCheckBox ? 'check' : f instanceof L.PDFRadioGroup ? 'radio'
    : f instanceof L.PDFDropdown ? 'select' : f instanceof L.PDFOptionList ? 'list' : null;
}
async function initForms(first) {
  formState = { fields: [], added: {} };
  await initStage(first, 'pdf-forms');
  const doc = await loadDoc(first);
  let fields = [];
  try { fields = doc.getForm().getFields(); } catch (e) { console.warn(e); }
  formState.fields = fields.map((f) => {
    const kind = fieldKind(f);
    if (!kind || f.isReadOnly()) return null;
    const o = { name: f.getName(), kind };
    try {
      if (kind === 'text') { o.value = f.getText() || ''; o.multi = f.isMultiline(); o.max = f.getMaxLength(); }
      else if (kind === 'check') o.value = f.isChecked();
      else { o.options = f.getOptions(); const s = f.getSelected(); o.value = Array.isArray(s) ? s[0] || '' : s || ''; }
    } catch (e) { o.value = o.value ?? ''; }
    return o;
  }).filter(Boolean);
  const box = document.createElement('div');
  box.className = 'mt-4 space-y-3';
  box.innerHTML = formState.fields.length
    ? `<h4 class="px-1 text-sm font-bold">Fields in this PDF (${formState.fields.length})</h4>` + formState.fields.map((f, i) => {
      const label = `<label class="lbl" for="ff-${i}">${escapeHtml(f.name)}</label>`;
      if (f.kind === 'check') return `<label class="chk-row"><input id="ff-${i}" type="checkbox" ${f.value ? 'checked' : ''} /> ${escapeHtml(f.name)}</label>`;
      if (f.kind === 'text') return `<div>${label}${f.multi ? `<textarea id="ff-${i}" rows="3" class="fld !rounded-2xl" ${f.max ? `maxlength="${f.max}"` : ''}>${escapeHtml(f.value)}</textarea>` : `<input id="ff-${i}" type="text" class="fld" value="${escapeHtml(f.value)}" ${f.max ? `maxlength="${f.max}"` : ''} />`}</div>`;
      return `<div>${label}<select id="ff-${i}" class="fld"><option value="">— choose —</option>${f.options.map((o) => `<option ${o === f.value ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select></div>`;
    }).join('')
    : '<p class="note">This PDF has no fillable fields yet. Draw on the page to add your own.</p>';
  $('preview-body').appendChild(box);
}
async function addFormField(x, y, w, h) {
  const type = $('opt-form-type').value;
  if (type === 'check') { w = w > 0.01 ? w : 0.03; h = w * stage.canvas.width / stage.canvas.height; }
  else if (w < 0.02 || h < 0.008) { w = 0.3; h = 0.03; }
  const page = await stage.pdf.getPage(stage.page);
  const vp = page.getViewport({ scale: stage.S });
  const a = vp.convertToPdfPoint(x * vp.width, y * vp.height), b = vp.convertToPdfPoint((x + w) * vp.width, (y + h) * vp.height);
  (formState.added[stage.page] ||= []).push({ type, x, y, w, h, rect: { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]) } });
  repaintStage();
}
function undoFormField() { (formState.added[stage.page] || []).pop(); repaintStage(); }
RUNNERS['pdf-forms'] = async function () {
  const doc = await loadDoc(F0());
  const form = doc.getForm();
  const added = Object.entries(formState.added).flatMap(([p, list]) => list.map((a) => ({ ...a, page: +p })));
  if (!formState.fields.length && !added.length) throw new Error('This PDF has no fields. Draw at least one on the page first.');
  const flatten = $('opt-form-flatten').checked;
  let replaced = false;
  formState.fields.forEach((f, i) => {
    const el = $('ff-' + i);
    if (!el) return;
    if (f.kind === 'text') {
      const t = form.getTextField(f.name), v = String(el.value);
      const clean = v.split('\n').map((l) => toWinAnsi(l)).join('\n');
      if (/[^\n\x20-\x7E\u00A0-\u00FF‘’“”–—•…]/.test(v)) replaced = true;
      t.setText(clean || undefined);
    } else if (f.kind === 'check') { const c = form.getCheckBox(f.name); el.checked ? c.check() : c.uncheck(); }
    else if (el.value) {
      const c = f.kind === 'radio' ? form.getRadioGroup(f.name) : f.kind === 'select' ? form.getDropdown(f.name) : form.getOptionList(f.name);
      c.select(el.value);
    }
  });
  let n = 1;
  const names = new Set(form.getFields().map((f) => f.getName()));
  for (const a of added) {
    while (names.has('field_' + n)) n++;
    const name = 'field_' + n; names.add(name);
    const field = a.type === 'check' ? form.createCheckBox(name) : form.createTextField(name);
    const page = doc.getPage(a.page - 1);
    field.addToPage(page, { ...a.rect, borderWidth: 1, borderColor: rgb(0.4, 0.4, 0.5) });
  }
  if (flatten) form.flatten();
  completeJob(await doc.save(), pdfName('_form'), 'application/pdf',
    `Saved the form (${formState.fields.length} existing, ${added.length} new field(s))${flatten ? ', flattened' : ''}.` + (replaced ? ' Some characters outside the Latin alphabet could not be written and show as “?”.' : ''));
};
