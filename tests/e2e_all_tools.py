"""Runs every tool offline with its built-in sample file. Usage: python3 tests/e2e_all_tools.py file:///abs/path/index.html
Note: extract/edit/protect/sign/redact/unlock need user input and are covered by e2e_interactive.py."""
import sys,json,pathlib
from playwright.sync_api import sync_playwright
url=sys.argv[1]
ids=None
res=[]
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':900})
    pg=c.new_page(); errs=[]; reqs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.on('console',lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
    pg.on('request',lambda r: reqs.append(r.url) if not r.url.startswith(('file:','data:','blob:')) and not r.url.startswith(url.rsplit('/',1)[0]) else None)
    pg.goto(url); pg.wait_for_timeout(800)
    pg.click('#dpdp-ok')
    ids=pg.evaluate('TOOLS.map(t=>t.id)')
    import os
    if os.environ.get('ONLY'): ids=os.environ['ONLY'].split(',')
    print('home tool cards ok; scripts loaded lazily so far:',pg.evaluate("typeof XLSX"))
    for id in ids:
        errs.clear()
        status='?'; detail=''
        try:
            pg.evaluate("goHome()")
            pg.evaluate(f"openWorkspace('{id}')"); pg.wait_for_timeout(500)
            if id=='scan-to-pdf': pg.evaluate("loadSampleForTool()")  # the scanner has its own controls
            else: pg.click('text=Try sample',timeout=3000)
            pg.wait_for_timeout(2500)
            try:
                with pg.expect_download(timeout=25000) as d: pg.click('.scn [data-act=create]' if id=='scan-to-pdf' else '#action-btn',timeout=3000)
                f=d.value; path=f'/tmp/pdftools_out_{id}_{f.suggested_filename}'; f.save_as(path)
                status='PASS'; detail=f.suggested_filename+f' {pathlib.Path(path).stat().st_size}B'
            except Exception as e:
                toast=pg.inner_text('#toast-box')[:150].replace('\n',' ')
                status='NO-DOWNLOAD'; detail=toast or str(e)[:80]
        except Exception as e:
            status='FAIL'; detail=str(e)[:120]
        res.append((id,status,detail,list(errs)))
        print(id.ljust(14),status.ljust(12),detail,('| ERR '+' / '.join(errs)[:200]) if errs else '')
    print('external requests:',reqs)
    b.close()
