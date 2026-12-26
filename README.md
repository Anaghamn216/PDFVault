# PDFVault — Your Documents. Your Device. Your Privacy.

100% offline PDF suite.

30 PDF tools that run **entirely in your browser**: no uploads, accounts, analytics or CDNs. A Content Security Policy blocks all network access.

| Category | Tools |
|---|---|
| Organize | Merge, Split, Remove Pages, Extract Pages, Organize, Scan to PDF |
| Optimize | Compress, Repair, OCR PDF |
| Convert from PDF | PDF to JPG, Word, Excel, PowerPoint, PDF/A |
| Convert to PDF | JPG, Word, Excel, PowerPoint, HTML |
| Edit | Rotate, Page Numbers, Watermark, Crop, Edit, Forms |
| Security | Unlock, Protect, Sign, Redact, Compare |

## App icon
The app icon (`assets/icon.svg` and the PNG sizes) is original artwork made for this app; no third-party licence applies to it.

## Version 4
- **My Files** — folders kept in this browser (IndexedDB): import, scan, view, rename, move, download, share, and open any file in a tool. Results of tools opened from a folder are saved back into it. Files are not encrypted by the app.
- **New tools** — OCR PDF (English, Kannada, Hindi), PDF to PDF/A-2b (image-based; not yet checked with a PDF/A validator), PDF Forms (fill and add fields).
- **Organize PDF** — drag to reorder (mouse and touch), add blank pages.
- **Phone layout, downloads and install** — main action button stays in reach, Share button, iPhone home-screen saving, full-bleed app icons, Install button. Installing needs the app served over https.
- **OCR languages** — add `lib/ocr/lang-<code>.js` (base64 of `<code>.traineddata.gz` from `@tesseract.js-data/<code>`) and list it in `js/shared/ocr.js` and the option menus. Engine: Tesseract.js (Apache-2.0).

## Earlier release
- **Global search / command palette** — `Ctrl+K` / `Cmd+K` (or the search box, the sidebar, the mobile bottom bar). Searches name, description, category and keywords across all 30 tools plus pages and actions; arrow keys, Enter, Esc; shows recently used tools and an empty state. Fully offline (local registry).
- **Recent activity** — home-screen list of recently opened tools with last-used date. Stores only `{tool id, time}`. Clear or turn off at any time (home, Settings, Privacy Center). Storage errors are swallowed.
- **PDF Workflow** — chain existing tools (Unlock → Repair → Merge → Remove/Extract pages → Rotate → Compress → Watermark → Page numbers → Protect). Each step runs the tool's own engine on the previous step's output through a small adapter, so no PDF logic is duplicated. Drag or use arrows to reorder, per-step options, progress with current step, cancel, clear errors, retry from a failed step, preview/download any intermediate or the final PDF. Intermediates live in memory only. Split, conversions, Edit, Sign, Redact and Crop are not chainable (interactive or non-PDF output) and are deliberately not offered.
- **Advanced PDF viewer** — "Open viewer" in the preview card, plus previews from the workflow. Lazy rendering (only pages near the viewport are drawn, far pages are released), zoom, fit width / fit page, page navigation, multi-select (click, Ctrl/Shift), rotate left/right, drag-reorder thumbnails (Organize PDF), full screen, keyboard control, mobile layout. "Apply to tool" pushes selection/rotation/order into Remove, Extract, Rotate and Organize.
- **Privacy Center** — live status: local processing, a network self-test that proves the Content Security Policy blocks external requests, external origins observed, offline/service-worker state, storage use, memory documents, activity settings and automatic clean-up. "Clear temporary data" asks for confirmation and never touches the offline cache or app files.
- **Responsive shell** — fixed sidebar on desktop (≥1100 px), collapsible drawer on tablet, compact top bar + bottom navigation on phones, no horizontal scrolling.

## Design
- **Layout:** one slim sticky top bar (logo, Tools / Workflow / Privacy, a search button with the Ctrl/Cmd+K hint, theme and settings) on every screen size — no sidebar. On phones the bar compacts and a bottom navigation appears.
- **Home:** centred hero ("Your Documents. Your Device. Your Privacy."), a large command-style search, quick links, sticky category tabs, a bento row (Workflow and Privacy Center), recent activity, then the tool grid. Cards have a soft pointer-following spotlight on hover.
- **Look:** near-black obsidian in dark mode and light zinc in light mode, 1px hairline borders with a faint inner highlight, one luminous accent, Inter set tight. No gradients on text or buttons.
- **Palettes (Settings → Appearance):** ten colour palettes with gradient accents: Institute (default — deep purple to maroon, inspired by the look of the BoS Live site, not its branding), Signal, Aurora, Sunset, Ocean, Ultramarine, Ember, Orchid, Citron, Mono. Each has its own light and dark tuning. Each tool category has its own colour on the tool cards. Backgrounds: Spotlight, Fine grid, Dots, Slow aurora, Film grain, Plain.
- **Icons:** the Lucide set (ISC licence, `assets/LUCIDE-LICENSE.txt`) as CSS masks in `css/icons.css`, so every icon in the app is the same 1.6 px line style.
- **App icon** (`assets/icon.svg`, PNGs rendered from it): ink tile, paper page, vermilion folded corner, keyhole cut-out.
- Tokens and components: `css/design.css`. Text contrast was audited (WCAG AA) for the palettes in light and dark.

## Settings (gear icon)
- **Appearance:** Light / Dark / System mode; 7 colour themes (Vault, Ocean, Aurora, Violet, Sunset, Forest, Graphite); 5 fonts (Inter, System, Serif, Monospace, Easy-read); text size 85–135 %; 6 background effects (soft glow, mesh, grid, dots, animated, plain); corner style; high contrast; compact layout; reduce motion.
- **Behaviour:** auto-download or manual Download button; remember recent tools; warn before leaving with files loaded.
- **Privacy:** clear loaded files after each job; auto-clear when idle (5/15/30 min); remove metadata from saved PDFs; link to the DPDP notice.
- **Data:** export / import settings (JSON), restore defaults, clear all saved data.
Text and background colours were checked with an automated contrast audit (WCAG AA, 4.5:1) for all 7 themes in light and dark mode.

## Credit & purpose
Designed by **Anagha M N** with the help of **Claude**. Files are never uploaded anywhere. For **educational and experimental purposes only — not for commercial use.** This note is shown at the bottom of the app.

## Large files
Before reading a file, a memory guard compares its size with what the device can spare (about half of reported RAM, with a per-tool multiplier; hard ceiling 1 GB) and refuses oversize files with a clear message instead of freezing. Canvases are capped at ~16 megapixels, thumbnails at the first 150 pages, and a **Cancel** button stops a running job. Work still runs on the main thread, so very large jobs can be slow — they are not guaranteed on every device.

## Run
- **Locally:** open `index.html` (double-click). No server or build step.
- **GitHub Pages:** push to `main`; Settings → Pages → Source: *GitHub Actions*. The workflow runs the audit then deploys. Over HTTPS a service worker caches every file so the app is installable and works offline.

## Structure
```
index.html            shell + markup, strict CSP, DPDP notice, settings dialog
css/                  fonts-icons.css, tailwind.css (compiled), theme.css (settings/modal parts), features.css, design.css (tokens + look), icons.css (Lucide)
lib/                  bundled libraries (PDF.js + worker, pdf-lib, JSZip, SheetJS, mammoth, PptxGenJS, jsPDF, html2canvas)
js/features/          search, activity, workflow, viewer, privacy, nav, registry-ext (shared tool keywords + chainable-tool spec)
js/core/              helpers, registry, workspace, preview, samples, jobs, loader (lazy tabs), ux (theme/settings/recents), dpdp
js/shared/            page-organizer.js, stage.js (shared by edit/sign/redact)
js/tools/<tool>.js    one file per tool tab (30 files)
tests/                offline-check.mjs (static), e2e_*.py (Playwright)
docs/                 DPDP_NOTICE.md, TEST_REPORT.md
```
Each tab loads only its own script and the libraries it needs, the first time it is opened, so a problem in one tool cannot break the others. PDF.js and pdf-lib load at start.

## DPDP Act, 2023 notice
Shown on first visit and reopenable from the footer or Settings. The designer is named in `DPDP_CONFIG` (`js/core/dpdp.js`); add a contact email there if you want one. Informational only — not legal advice.

## Test
```
node tests/offline-check.mjs                      # static: CSP, no remote refs, 30 tool files, assets, DPDP
pip install playwright pypdf && playwright install chromium
python3 tests/e2e_all_tools.py   file:///ABS/PATH/index.html
python3 tests/e2e_interactive.py file:///ABS/PATH/index.html
python3 tests/e2e_sign_unlock.py file:///ABS/PATH/index.html
python3 tests/e2e_settings.py    file:///ABS/PATH/index.html
python3 tests/e2e_features.py    file:///ABS/PATH/index.html   # palette, activity, workflow, viewer, privacy, responsive
```
See `docs/TEST_REPORT.md` for results and what was **not** tested (large files, scanned/corrupt PDFs, other browsers, mobile devices). 1 GB inputs are a target, not a guarantee.

## Licenses
App code: MIT. Bundled libraries and fonts (Inter, Font Awesome Free, PDF.js, pdf-lib, JSZip, SheetJS, mammoth, PptxGenJS, jsPDF, html2canvas) keep their own licenses, included in their files under `lib/` and `css/`.

## Version 8
- **Faster start:** scripts no longer block the page; the PDF engine worker, fonts and large tool files load after the first screen.
- **OCR:** Kannada and English + Kannada added, with a Fast / Most accurate choice. Several pages are read in parallel on capable devices.
- **Device folder:** in My Files, choose a folder and files are saved there as normal files (`<folder>/PDFVault/`). Needs a browser with folder access (desktop Chrome or Edge, and newer Chrome on Android). iPhone, iPad and Firefox keep using browser storage.
- Releasing an update: change `CACHE` in `sw.js` and `APP_VERSION` in `js/core/settings.js`. Change `LIB_CACHE` only if a file in `lib/` changes.
