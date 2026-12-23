"""Sign (placement) + Unlock (wrong/right password) checks."""
from playwright.sync_api import sync_playwright
import sys
from pypdf import PdfReader
url=sys.argv[1]
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':1000})
    pg=c.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(700); pg.click('#dpdp-ok')
    pg.evaluate("openWorkspace('sign-pdf')"); pg.wait_for_timeout(500); pg.click('text=Try sample'); pg.wait_for_timeout(2500)
    pg.evaluate("stage.canvas.scrollIntoView({block:'start'})"); pg.wait_for_timeout(200)
    r=pg.evaluate("(()=>{const r=stage.canvas.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()")
    pg.mouse.click(r['x']+r['w']*.6,r['y']+min(r['h']*.4,600)); pg.wait_for_timeout(300)
    print('placed',pg.evaluate("sigState.placed"))
    with pg.expect_download(timeout=20000) as d: pg.click('#action-btn')
    d.value.save_as('/tmp/signed.pdf'); print('sign out pages',len(PdfReader('/tmp/signed.pdf').pages),errs)
    pg.evaluate("goHome()"); pg.evaluate("openWorkspace('unlock-pdf')"); pg.wait_for_timeout(500); pg.click('text=Try sample'); pg.wait_for_timeout(2000)
    pg.fill('#options-panel input[type=password]','wrong'); pg.click('#action-btn'); pg.wait_for_timeout(1500); print('wrong pw ->',pg.inner_text('#toast-box')[:90].replace('\n',' '))
    pg.fill('#options-panel input[type=password]','demo123')
    with pg.expect_download(timeout=20000) as d: pg.click('#action-btn')
    d.value.save_as('/tmp/unlocked.pdf'); r=PdfReader('/tmp/unlocked.pdf'); print('unlock encrypted=',r.is_encrypted,'pages',len(r.pages),'text',repr(r.pages[0].extract_text()[:40]),errs)
    b.close()
