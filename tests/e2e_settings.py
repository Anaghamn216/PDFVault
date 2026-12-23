"""Settings feature checks. Usage: python3 tests/e2e_settings.py file:///abs/path/index.html"""
import sys,json
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
url=sys.argv[1]; ok=lambda c,m: print(('PASS ' if c else 'FAIL ')+m)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(offline=True,accept_downloads=True); pg=c.new_page(); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(500); pg.click('#dpdp-ok')
    # appearance applies + persists
    pg.evaluate("setSetting('mode','dark');setSetting('theme','ember');setSetting('font','serif');setSetting('tint','mint');setSetting('size',120);setSetting('corners','pill')")
    d=pg.evaluate("({m:document.documentElement.dataset.mode,a:document.documentElement.dataset.accent,f:document.documentElement.dataset.font,b:document.documentElement.dataset.tint,s:document.documentElement.style.fontSize,ff:getComputedStyle(document.body).fontFamily})")
    ok(d['m']=='dark' and d['a']=='ember' and d['f']=='serif' and d['b']=='mint' and d['s']=='120%' and 'Georgia' in d['ff'],f'appearance applied {d}')
    pg.reload(); pg.wait_for_timeout(500)
    ok(pg.evaluate("document.documentElement.dataset.accent")=='ember' and pg.evaluate("SETTINGS.size")==120,'appearance persists after reload')
    pg.evaluate("resetSettings()")
    # settings dialog tabs render
    pg.evaluate("openSettings()")
    for t in ['behave','privacy','data','look']: pg.evaluate(f"_tab='{t}';renderSettings()")
    ok(pg.is_visible('#settings-overlay'),'settings dialog tabs render'); pg.keyboard.press('Escape')
    # strip metadata
    pg.evaluate("setSetting('stripMeta',true)"); pg.evaluate("openWorkspace('rotate-pdf')"); pg.wait_for_timeout(400); pg.click('text=Try sample'); pg.wait_for_timeout(2000)
    with pg.expect_download(timeout=20000) as d1: pg.click('#action-btn')
    d1.value.save_as('/tmp/strip.pdf'); m=PdfReader('/tmp/strip.pdf').metadata
    ok(not m or not any([m.get('/Title'),m.get('/Author'),m.get('/Producer'),m.get('/Creator'),m.get('/Subject'),m.get('/Keywords')]),f'metadata stripped: {dict(m) if m else None}')
    pg.evaluate("setSetting('stripMeta',false)")
    # auto download off
    pg.evaluate("setSetting('autoDownload',false)"); pg.evaluate("goHome()"); pg.evaluate("openWorkspace('rotate-pdf')"); pg.wait_for_timeout(400); pg.click('text=Try sample'); pg.wait_for_timeout(2000)
    got=[]; pg.on('download',lambda d: got.append(d)); pg.click('#action-btn'); pg.wait_for_timeout(3500)
    ok(len(got)==0 and pg.is_visible('#download-again-btn'),'auto-download off: no download until button pressed')
    with pg.expect_download(timeout=10000) as d2: pg.click('#download-again-btn')
    ok(d2.value.suggested_filename.endswith('.pdf'),'manual Download button works'); pg.evaluate("setSetting('autoDownload',true)")
    # clear after job
    pg.evaluate("setSetting('clearAfter',true)"); pg.evaluate("goHome()"); pg.evaluate("openWorkspace('rotate-pdf')"); pg.wait_for_timeout(400); pg.click('text=Try sample'); pg.wait_for_timeout(2000)
    with pg.expect_download(timeout=20000): pg.click('#action-btn')
    pg.wait_for_timeout(2500); ok(pg.evaluate("loadedFiles.length")==0,'files cleared from memory after job')
    # export/import
    pg.evaluate("setSetting('theme','orchid')")
    with pg.expect_download() as de: pg.evaluate("exportSettings()")
    de.value.save_as('/tmp/s.json'); pg.evaluate("resetSettings()")
    pg.evaluate("setSetting('theme','signal')"); pg.set_input_files('#set-import','/tmp/s.json') if pg.query_selector('#set-import') else pg.evaluate("openSettings();_tab='data';renderSettings()")
    if pg.query_selector('#set-import'): pg.set_input_files('#set-import','/tmp/s.json'); pg.wait_for_timeout(500)
    ok(pg.evaluate("SETTINGS.theme")=='orchid','export/import settings round-trip')
    # idle clear + recent toggle
    pg.evaluate("setSetting('rememberRecent',false)"); pg.evaluate("goHome()"); ok('off' in pg.inner_text('#recent-box'),'recent tools hidden and "tracking is off" card shown when disabled')
    ok(not errs,f'no script errors {errs}'); b.close()
