"""Turn site/index.html + build/ (precompiled app.js, app.css, icons) into dist/ for GitHub Pages.
Usage (from insig/): python finalize.py [--test]
--test writes test-dist/ that uses the local mock server and no captcha."""
import sys, os, re, shutil, hashlib, json
test = '--test' in sys.argv
src = open('site/index.html', encoding='utf-8').read()
app = open('build/app.js', encoding='utf-8').read()
css = open('build/app.css', encoding='utf-8').read()
root = 'test-dist' if test else 'dist'
shutil.rmtree(root, ignore_errors=True)
out = f'{root}/app'; os.makedirs(out)

def cut(s, a, b, new=''):
    i = s.index(a); j = s.index(b, i) + len(b); return s[:i] + new + s[j:]

h = src
# styles: drop the in-browser Tailwind compiler, use the saved CSS
h = h.replace('<script src="https://cdn.tailwindcss.com/3.4.17"></script>\n', '')
h = cut(h, '<script>\ntailwind.config', '</script>\n')
here = os.path.dirname(os.path.abspath(__file__)); vend = os.path.join(here, 'vendor')
if not os.path.isdir(vend): vend = 'repo/dev/vendor'
ver = hashlib.sha1((app + css + ''.join(open(os.path.join(vend, f), encoding='utf-8').read() for f in sorted(os.listdir(vend)))).encode()).hexdigest()[:10]
h = cut(h, '<style type="text/tailwindcss">', '</style>\n', f'<link rel="stylesheet" href="app.css?v={ver}">\n')
# fonts: don't block the first paint
h = re.sub(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/css2[^"]+)">',
           r'<link rel="preload" as="style" href="\1"><link rel="stylesheet" href="\1" media="print" id="gfont">', h)
h = h.replace('<link rel="apple-touch-icon" href="icon-192.png">', '<link rel="apple-touch-icon" href="apple-touch-icon.png">')
# scripts: drop Babel, load the precompiled app
h = h.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.5/babel.min.js"></script>\n', '')
# open tabs check for a newer build and offer a reload (an open tab otherwise keeps old code until reloaded)
UPDATE_JS = r"""<script>(function () {
  var el = document.querySelector('script[src^="app.js?v="]'), mine = el ? el.getAttribute('src') : '', last = 0, shown = false;
  function check() {
    if (shown || Date.now() - last < 60000) return; last = Date.now();
    fetch('./?check=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = t.match(/app\.js\?v=[a-z0-9]+/); if (!m || !mine || m[0] === mine) return;
      if (document.visibilityState === 'hidden') { location.reload(); return; }
      shown = true; var b = document.createElement('div'); b.setAttribute('role', 'status');
      b.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:12px;padding:10px 10px 10px 16px;border-radius:12px;background:#101828;color:#fff;font:500 14px/1.3 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(16,24,40,.25);max-width:calc(100vw - 24px)';
      b.innerHTML = '<span>A new version of the app is ready.</span>';
      var k = document.createElement('button'); k.textContent = 'Reload'; k.style.cssText = 'border:0;border-radius:8px;padding:8px 14px;background:#fff;color:#101828;font:600 14px Inter,system-ui,sans-serif;cursor:pointer';
      k.onclick = function () { location.reload(); }; b.appendChild(k); document.body.appendChild(b);
    }).catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
  setInterval(check, 5 * 60000);
})();</script>"""
h = cut(h, '<script type="text/babel" data-presets="react">', '</script>',
        f'<script src="app.js?v={ver}"></script>\n<script>if (\'serviceWorker\' in navigator && location.protocol === \'https:\') addEventListener(\'load\', () => navigator.serviceWorker.register(\'sw.js\'));</script>\n' + UPDATE_JS)
assert 'babel' not in h.lower() and 'text/tailwindcss' not in h and 'cdn.tailwindcss' not in h

h = re.sub(r'src="vendor/([a-z-]+\.js)"', rf'src="vendor/\1?v={ver}"', h)
if test:
    # the real app against the local test server in sectest/ (see serve.mjs)
    h = re.sub(r'src="vendor/supabase\.js[^"]*"', 'src="/shim.js"', h)
    key = os.environ.get('TEST_SITEKEY', '')
    app = re.sub(r'TURNSTILE_SITEKEY="[^"]*"', f'TURNSTILE_SITEKEY="{key}"', app)
# runs first: refuse to load inside someone else's page, and show the font once it has loaded
h = h.replace('<meta charset="utf-8">', """<meta charset="utf-8">
<script>if (self !== top) { document.documentElement.style.display = 'none'; try { top.location = self.location.href; } catch (e) {} throw new Error('framed'); }
addEventListener('DOMContentLoaded', function () { var f = document.getElementById('gfont'); if (f) f.media = 'all'; });</script>""", 1)
# only code from this site and Cloudflare's bot check may run; inline scripts are allowed by their exact content
import base64
hashes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(m.encode()).digest()).decode() + "'" for m in re.findall(r'<script>(.*?)</script>', h, re.S))
SB = 'https://otddjsdplvposiqsbudh.supabase.co'
csp = '; '.join(["default-src 'none'", f"script-src 'self' https://challenges.cloudflare.com {hashes}", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com', "img-src 'self' data: blob: https:", f"connect-src 'self' {SB} {SB.replace('https', 'wss')} https://challenges.cloudflare.com",
    'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://player.vimeo.com', "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"])
h = h.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{csp}">\n<meta name="referrer" content="strict-origin-when-cross-origin">', 1)
assert not re.search(r'<[^>]+ on[a-z]+=', h), 'inline handler would be blocked'

shutil.copytree(vend, f'{out}/vendor')
open(f'{out}/index.html', 'w', encoding='utf-8').write(h)
open(f'{out}/app.js', 'w', encoding='utf-8').write(app)
open(f'{out}/app.css', 'w', encoding='utf-8').write(css)
for f in ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']:
    shutil.copy(f'build/{f}', f'{out}/{f}')
shutil.copy('site/icon.svg', f'{out}/icon.svg')
m = json.load(open('site/manifest.webmanifest', encoding='utf-8'))
m['icons'] = [
    {'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
    {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
    {'src': 'icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
    {'src': 'icon.svg', 'sizes': 'any', 'type': 'image/svg+xml', 'purpose': 'any'},
]
m['orientation'] = 'portrait'
m['id'] = './'
json.dump(m, open(f'{out}/manifest.webmanifest', 'w', encoding='utf-8'), indent=2)
open(f'{out}/sw.js', 'w', encoding='utf-8').write('''/* Keeps the app's files on the phone so it opens fast. Never caches logins or business data. */
const V = 'insig-%s';
const CDN = ['fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// notifications from the push function
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '.INSIG Workforce', { body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: 'icon-192.png', data: { url: d.url || '#' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '#', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(c => c.url.startsWith(self.registration.scope));
    if (w) return w.focus().then(f => (f || w).navigate ? (f || w).navigate(url) : null).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put('./', c)); return res; }).catch(() => caches.match('./')));
    return;
  }
  if (u.origin === location.origin || CDN.includes(u.hostname)) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
  }
});
''' % ver)
# the home page about the product sits at the main address; the app lives in app/
shutil.copy('home/index.html', f'{root}/index.html')
# replaces the service worker the app used to register at the main address, then removes itself
open(f'{root}/sw.js', 'w', encoding='utf-8').write("self.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(() => self.registration.unregister())));\n")
print(root, ver, {f: os.path.getsize(f'{out}/{f}') for f in os.listdir(out) if os.path.isfile(f'{out}/{f}')})
