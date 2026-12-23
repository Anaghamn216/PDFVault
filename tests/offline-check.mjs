// Static offline/privacy/structure audit. Run: node tests/offline-check.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('../', import.meta.url).pathname;
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const html = readFileSync(join(root, 'index.html'), 'utf8');
const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
ok(csp.includes("default-src 'none'"), "CSP default-src 'none'");
ok(!/connect-src[^;]*(https?:|\*)/.test(csp), 'CSP connect-src has no remote hosts');
ok(!/<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i.test(html), 'index.html has no remote resources');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (['tests', '.git', 'docs', '.github'].includes(e.name) ? [] : walk(join(d, e.name))) : [join(d, e.name)]);
const code = walk(root).filter((f) => /\.(js|css|html)$/.test(f) && !f.includes('/lib/'));
let remote = 0;
for (const f of code) {
  // The Privacy Center deliberately requests a never-resolving .invalid address to PROVE the CSP blocks it. Allow-listed by exact host only.
  const t = readFileSync(f, 'utf8').replaceAll('https://pdfvault-selftest.invalid/ping', 'SELFTEST-URL');
  if (/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\s*\(\s*["'`]https?:/.test(t) || /@import\s+url\(["']?https?:/.test(t) || /<script[^>]+src=["']https?:/.test(t)) { remote++; console.log('  remote ref in', f); }
}
ok(remote === 0, 'No remote network calls in app code/CSS');
const sf = readFileSync(join(root, 'js/features/privacy.js'), 'utf8');
ok((sf.match(/https?:\/\/[a-z0-9.-]+\.invalid/g) || []).length === 1, 'Only one deliberate blocked-request URL exists (privacy self-test)');
for (const f of ['search', 'activity', 'workflow', 'viewer', 'privacy', 'nav', 'registry-ext']) ok(existsSync(join(root, 'js/features/' + f + '.js')), 'Feature module present: ' + f);
const reg = readFileSync(join(root, 'js/core/registry.js'), 'utf8');
const ids = [...reg.matchAll(/\{ id: '([^']+)', cat:/g)].map((m) => m[1]);
ok(ids.length === 30, `30 tools registered (found ${ids.length})`);
const missing = ids.filter((id) => !existsSync(join(root, 'js/tools', id + '.js')));
ok(missing.length === 0, 'Every tool has its own js/tools/<id>.js file' + (missing.length ? ' missing: ' + missing : ''));
const loader = readFileSync(join(root, 'js/core/loader.js'), 'utf8');
for (const m of loader.matchAll(/'(lib\/[^']+|js\/shared\/[^']+)'/g)) ok(existsSync(join(root, m[1])), 'Asset exists: ' + m[1]);
ok(html.includes('id="dpdp-overlay"') && html.includes('Digital Personal Data Protection Act'), 'DPDP Act notice present');
ok(html.includes('openDpdpNotice()'), 'Footer link to DPDP notice present');
process.exit(fail ? 1 : 0);
