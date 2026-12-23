"""Input-driven tools (extract, edit, redact, protect). Needs: pip install playwright pypdf.
Usage: python3 tests/e2e_interactive.py file:///abs/path/index.html"""
import sys
from playwright.sync_api import sync_playwright
url=sys.argv[1]
def box(pg): return pg.evaluate("(()=>{const r=stage.canvas.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()")
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':1000})
    pg=c.new_page(); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(700); pg.click('#dpdp-ok')
    def run(id,prep,name):
        errs.clear(); pg.evaluate("goHome()"); pg.evaluate(f"openWorkspace('{id}')"); pg.wait_for_timeout(500)
        pg.click('text=Try sample'); pg.wait_for_timeout(2500); prep()
        try:
            with pg.expect_download(timeout=20000) as d: pg.click('#action-btn')
            f=d.value; path=f'/tmp/i_{id}.{f.suggested_filename.split(".")[-1]}'; f.save_as(path); print(id.ljust(14),'PASS',f.suggested_filename,'errs:',errs); return path
        except Exception as e:
            print(id.ljust(14),'FAIL',pg.inner_text('#toast-box')[:120].replace('\n',' '),errs); return None
    run('extract-pages',lambda: pg.evaluate("toggleSelectPageItem(0)"),'x')
    def edit():
        r=box(pg); pg.mouse.click(r['x']+r['w']*.3,r['y']+r['h']*.3)
    run('edit-pdf',edit,'x')
    def red():
        r=box(pg); pg.mouse.move(r['x']+r['w']*.1,r['y']+r['h']*.1); pg.mouse.down(); pg.mouse.move(r['x']+r['w']*.7,r['y']+r['h']*.2,steps=5); pg.mouse.up()
    rp=run('redact-pdf',red,'x')
    def prot():
        pg.fill('#opt-protect-pwd','Secret#123'); pg.fill('#opt-protect-pwd2','Secret#123')
    pp=run('protect-pdf',prot,'x')
    up=None
    b.close()
from pypdf import PdfReader
if pp:
    r=PdfReader(pp); print('protect: encrypted=',r.is_encrypted,'wrong pw ->',r.decrypt('bad'),'right pw ->',r.decrypt('Secret#123'),'pages',len(r.pages))
if rp:
    r=PdfReader(rp); print('redact: pages',len(r.pages),'text:',repr(r.pages[0].extract_text()[:80]))
if up:
    r=PdfReader(up); print('unlock: encrypted=',r.is_encrypted,'pages',len(r.pages))
