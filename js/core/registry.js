'use strict';
/* =========================================================================
   Tool directory + application state
   ========================================================================= */
const CATEGORIES = [
  { id: 'organize', title: 'Organize PDF', icon: 'fa-layer-group' },
  { id: 'optimize', title: 'Optimize PDF', icon: 'fa-bolt' },
  { id: 'from-pdf', title: 'Convert from PDF', icon: 'fa-file-export' },
  { id: 'to-pdf', title: 'Convert to PDF', icon: 'fa-file-import' },
  { id: 'edit', title: 'Edit PDF', icon: 'fa-pen-to-square' },
  { id: 'security', title: 'PDF Security', icon: 'fa-shield-halved' },
];

const PDF_EXT = ['pdf'];
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'];

const TOOLS = [
  // ---- Organize
  { id: 'merge', cat: 'organize', name: 'Merge PDF', desc: 'Combine several PDFs into one document, in exactly the order you choose.', icon: 'fa-object-group', exts: PDF_EXT, multi: true, btn: 'Merge PDF', pick: 'Select PDF files' },
  { id: 'split', cat: 'organize', name: 'Split PDF', desc: 'Cut a PDF into single pages, fixed-size parts or custom page ranges.', icon: 'fa-scissors', exts: PDF_EXT, multi: false, btn: 'Split PDF', pick: 'Select PDF file' },
  { id: 'remove-pages', cat: 'organize', name: 'Remove Pages', desc: 'Pick the pages you do not want and delete them visually.', icon: 'fa-trash-can', exts: PDF_EXT, multi: false, btn: 'Remove pages', pick: 'Select PDF file' },
  { id: 'extract-pages', cat: 'organize', name: 'Extract Pages', desc: 'Pull selected pages out into a brand-new PDF (or one PDF per page).', icon: 'fa-file-export', exts: PDF_EXT, multi: false, btn: 'Extract pages', pick: 'Select PDF file' },
  { id: 'organize-pdf', cat: 'organize', name: 'Organize PDF', desc: 'Reorder, rotate and delete pages with a visual thumbnail grid.', icon: 'fa-grip', exts: PDF_EXT, multi: false, btn: 'Save organized PDF', pick: 'Select PDF file' },
  { id: 'scan-to-pdf', cat: 'organize', name: 'Scan to PDF', desc: 'Capture pages with your camera or pick photos and turn them into a PDF.', icon: 'fa-camera', exts: IMG_EXT, multi: true, btn: 'Save scan as PDF', pick: 'Select images' },

  // ---- Optimize
  { id: 'compress', cat: 'optimize', name: 'Compress PDF', desc: 'Shrink file size by recompressing the images inside your PDF.', icon: 'fa-compress', exts: PDF_EXT, multi: false, btn: 'Compress PDF', pick: 'Select PDF file' },
  { id: 'repair', cat: 'optimize', name: 'Repair PDF', desc: 'Rebuild a damaged PDF structure and recover the readable pages.', icon: 'fa-screwdriver-wrench', exts: PDF_EXT, multi: false, btn: 'Repair PDF', pick: 'Select PDF file' },

  { id: 'ocr-pdf', cat: 'optimize', name: 'OCR PDF', desc: 'Make scans and photos searchable and copyable (English, Kannada and Hindi), fully offline.', icon: 'fa-scan-text', exts: ['pdf', ...IMG_EXT], multi: false, btn: 'Run OCR', pick: 'Select PDF or image' },

  // ---- From PDF
  { id: 'pdf-to-jpg', cat: 'from-pdf', name: 'PDF to JPG', desc: 'Turn every page into a JPG or PNG image, bundled in a ZIP.', icon: 'fa-image', exts: PDF_EXT, multi: false, btn: 'Convert to images', pick: 'Select PDF file' },
  { id: 'pdf-to-word', cat: 'from-pdf', name: 'PDF to Word', desc: 'Extract the text of your PDF into an editable Word (.docx) document.', icon: 'fa-file-word', exts: PDF_EXT, multi: false, btn: 'Convert to Word', pick: 'Select PDF file' },
  { id: 'pdf-to-excel', cat: 'from-pdf', name: 'PDF to Excel', desc: 'Pull tables and rows out of a PDF into an Excel sheet or CSV.', icon: 'fa-file-excel', exts: PDF_EXT, multi: false, btn: 'Convert to Excel', pick: 'Select PDF file' },
  { id: 'pdf-to-ppt', cat: 'from-pdf', name: 'PDF to PowerPoint', desc: 'Make a widescreen PowerPoint deck with one slide per PDF page.', icon: 'fa-file-powerpoint', exts: PDF_EXT, multi: false, btn: 'Convert to PowerPoint', pick: 'Select PDF file' },

  { id: 'pdf-to-pdfa', cat: 'from-pdf', name: 'PDF to PDF/A', desc: 'Save a long-term archive copy in the PDF/A-2b standard.', icon: 'fa-box-archive', exts: PDF_EXT, multi: false, btn: 'Convert to PDF/A', pick: 'Select PDF file' },

  // ---- To PDF
  { id: 'jpg-to-pdf', cat: 'to-pdf', name: 'JPG to PDF', desc: 'Combine JPG, PNG or WebP images into a PDF with page size and margin control.', icon: 'fa-images', exts: IMG_EXT, multi: true, btn: 'Convert to PDF', pick: 'Select images' },
  { id: 'word-to-pdf', cat: 'to-pdf', name: 'Word to PDF', desc: 'Convert .docx and .txt documents into clean, searchable PDFs.', icon: 'fa-file-pdf', exts: ['docx', 'txt'], multi: false, btn: 'Convert to PDF', pick: 'Select Word / TXT file' },
  { id: 'excel-to-pdf', cat: 'to-pdf', name: 'Excel to PDF', desc: 'Turn spreadsheets and CSV files into neatly formatted PDF tables.', icon: 'fa-table', exts: ['xlsx', 'xls', 'csv'], multi: false, btn: 'Convert to PDF', pick: 'Select Excel / CSV file' },
  { id: 'ppt-to-pdf', cat: 'to-pdf', name: 'PowerPoint to PDF', desc: 'Convert the text of a .pptx deck (or slide images) into a PDF.', icon: 'fa-display', exts: ['pptx', ...IMG_EXT], multi: true, btn: 'Convert to PDF', pick: 'Select PowerPoint file' },
  { id: 'html-to-pdf', cat: 'to-pdf', name: 'HTML to PDF', desc: 'Render HTML markup or an .html file into a multi-page PDF.', icon: 'fa-code', exts: ['html', 'htm'], multi: false, btn: 'Convert HTML to PDF', pick: 'Select HTML file' },

  // ---- Edit
  { id: 'rotate-pdf', cat: 'edit', name: 'Rotate PDF', desc: 'Rotate every page, or rotate individual pages from the thumbnail grid.', icon: 'fa-rotate', exts: PDF_EXT, multi: false, btn: 'Rotate PDF', pick: 'Select PDF file' },
  { id: 'page-numbers', cat: 'edit', name: 'Add Page Numbers', desc: 'Stamp page numbers wherever you like, in the format you like.', icon: 'fa-list-ol', exts: PDF_EXT, multi: false, btn: 'Add page numbers', pick: 'Select PDF file' },
  { id: 'watermark', cat: 'edit', name: 'Add Watermark', desc: 'Stamp text across your pages with custom colour, opacity and layout.', icon: 'fa-stamp', exts: PDF_EXT, multi: false, btn: 'Add watermark', pick: 'Select PDF file' },
  { id: 'crop-pdf', cat: 'edit', name: 'Crop PDF', desc: 'Trim margins on every page with a live preview of the crop area.', icon: 'fa-crop-simple', exts: PDF_EXT, multi: false, btn: 'Crop PDF', pick: 'Select PDF file' },
  { id: 'edit-pdf', cat: 'edit', name: 'Edit PDF', desc: 'Add text, highlights, boxes and freehand drawing straight onto the page.', icon: 'fa-pen-to-square', exts: PDF_EXT, multi: false, btn: 'Save edited PDF', pick: 'Select PDF file' },

  { id: 'pdf-forms', cat: 'edit', name: 'PDF Forms', desc: 'Fill in form fields, or add your own text boxes and checkboxes.', icon: 'fa-list-checks', exts: PDF_EXT, multi: false, btn: 'Save form', pick: 'Select PDF file' },

  // ---- Security
  { id: 'unlock-pdf', cat: 'security', name: 'Unlock PDF', desc: 'Remove password protection and restrictions from a PDF you own.', icon: 'fa-unlock', exts: PDF_EXT, multi: false, btn: 'Unlock PDF', pick: 'Select PDF file' },
  { id: 'protect-pdf', cat: 'security', name: 'Protect PDF', desc: 'Encrypt a PDF with a password (AES-grade standard encryption).', icon: 'fa-lock', exts: PDF_EXT, multi: false, btn: 'Protect PDF', pick: 'Select PDF file' },
  { id: 'sign-pdf', cat: 'security', name: 'Sign PDF', desc: 'Type, draw or upload a signature and place it anywhere on your PDF.', icon: 'fa-signature', exts: PDF_EXT, multi: false, btn: 'Sign PDF', pick: 'Select PDF file' },
  { id: 'redact-pdf', cat: 'security', name: 'Redact PDF', desc: 'Black out sensitive areas and permanently remove what is underneath.', icon: 'fa-eraser', exts: PDF_EXT, multi: false, btn: 'Redact PDF', pick: 'Select PDF file' },
  { id: 'compare-pdf', cat: 'security', name: 'Compare PDF', desc: 'See a side-by-side text comparison of two PDFs and spot every change.', icon: 'fa-code-compare', exts: PDF_EXT, multi: true, btn: 'Compare PDFs', pick: 'Select two PDF files' },
];

/* ---- state ---- */
let activeCategory = 'all';
let currentTool = null;
let loadedFiles = [];   // [{ name, size, type, buffer, pageCount, encrypted }]
let pageItems = [];     // [{ index, rotation, deleted, selected, thumbUrl }]
let lastResultBlob = null;
let lastResultName = 'document.pdf';
let busy = false;
let webcamStream = null;
let scannedFrames = [];
let redactRects = {};   // { pageNum: [{x,y,w,h}] }  (normalised 0-1, top-left origin)
let editItems = {};     // { pageNum: [item] }
let sigState = { page: 1, x: 0.55, y: 0.78, w: 0.24, png: null, aspect: 0.3, placed: false };
const stage = { pdf: null, page: 1, total: 1, base: null, canvas: null, S: 1.4, drag: null };


