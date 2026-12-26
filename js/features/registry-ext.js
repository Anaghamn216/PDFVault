'use strict';
/* Shared tool registry helpers: keywords for search + the list of tools the Workflow builder can chain.
   TOOLS (js/core/registry.js) stays the single source of truth for id/name/description/category/icon. */
const TOOL_KEYWORDS = {
  'ocr-pdf': 'scan text recognise recognize searchable hindi kannada ಕನ್ನಡ', 'pdf-to-pdfa': 'archive pdfa long term standard', 'pdf-forms': 'fill form fields checkbox application',
  'merge': 'combine join concatenate append together', 'split': 'divide cut separate pages ranges zip', 'remove-pages': 'delete discard drop pages trash',
  'extract-pages': 'pull select pick pages subset', 'organize-pdf': 'reorder arrange sort pages rearrange', 'scan-to-pdf': 'camera scanner photo image capture document',
  'compress': 'shrink reduce size smaller optimise optimize', 'repair': 'fix damaged corrupt recover broken', 'pdf-to-jpg': 'image png picture export render',
  'pdf-to-word': 'docx doc editable text convert', 'pdf-to-excel': 'xlsx csv spreadsheet table convert', 'pdf-to-ppt': 'powerpoint pptx slides presentation',
  'jpg-to-pdf': 'image photo png picture convert', 'word-to-pdf': 'docx doc txt convert document', 'excel-to-pdf': 'xlsx xls csv spreadsheet convert',
  'ppt-to-pdf': 'powerpoint pptx slides presentation convert', 'html-to-pdf': 'web page markup convert', 'rotate-pdf': 'turn flip orientation landscape portrait',
  'page-numbers': 'number pagination footer header', 'watermark': 'stamp confidential draft overlay text', 'crop-pdf': 'trim margins cut edges',
  'edit-pdf': 'annotate text highlight draw write', 'unlock-pdf': 'password remove decrypt open', 'protect-pdf': 'password encrypt secure lock',
  'sign-pdf': 'signature sign autograph', 'redact-pdf': 'black out hide sensitive censor', 'compare-pdf': 'diff difference changes versions',
};
/* PDF-in -> PDF-out tools that the workflow can chain, with the options each step exposes.
   `ids` map to the real option controls the tool itself reads, so no processing logic is duplicated. */
const WF_TOOLS = {
  'unlock-pdf': { first: true, fields: [{ k: 'pwd', id: 'opt-unlock-pwd', label: 'PDF password', type: 'password' }] },
  'repair': { fields: [] },
  'merge': { fields: [{ k: 'extra', type: 'files', label: 'PDF files to merge with' }, { k: 'where', type: 'select', label: 'Place the extra files', options: [['after', 'After the current PDF'], ['before', 'Before the current PDF']] }] },
  'remove-pages': { fields: [{ k: 'list', id: 'opt-remove-list', label: 'Pages to remove', type: 'text', ph: 'e.g. 2, 4-6' }] },
  'extract-pages': { fields: [{ k: 'list', id: 'opt-extract-list', label: 'Pages to keep', type: 'text', ph: 'e.g. 1, 3-4' }] },
  'rotate-pdf': { fields: [{ k: 'deg', id: 'opt-rot-deg', label: 'Rotate all pages', type: 'select', options: [['90', '90° clockwise'], ['270', '90° counter-clockwise'], ['180', '180°']] }] },
  'compress': { fields: [{ k: 'level', id: 'opt-compress-level', label: 'Level', type: 'select', options: [['recommended', 'Recommended'], ['extreme', 'Extreme'], ['less', 'Light']] }] },
  'watermark': { fields: [{ k: 'text', id: 'opt-wm-text', label: 'Text', type: 'text', def: 'CONFIDENTIAL' }, { k: 'pos', id: 'opt-wm-pos', label: 'Layout', type: 'select', options: [['center', 'Diagonal centre'], ['tiled', 'Tiled'], ['bottom', 'Footer']] }, { k: 'opacity', id: 'opt-wm-opacity', label: 'Opacity', type: 'select', options: [['0.2', '20%'], ['0.3', '30%'], ['0.5', '50%']], def: '0.3' }] },
  'page-numbers': { fields: [{ k: 'pos', id: 'opt-pn-pos', label: 'Position', type: 'select', options: [['bottom-right', 'Bottom right'], ['bottom-center', 'Bottom centre'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right']] }, { k: 'format', id: 'opt-pn-format', label: 'Format', type: 'select', options: [['pageof', 'Page 1 of N'], ['number', '1, 2, 3…'], ['dash', '- 1 -']] }] },
  'protect-pdf': { last: true, fields: [{ k: 'pwd', id: 'opt-protect-pwd', label: 'Password', type: 'password' }] },
};
function toolById(id) { return TOOLS.find((t) => t.id === id); }
function categoryTitle(id) { const c = CATEGORIES.find((x) => x.id === id); return c ? c.title : id; }
