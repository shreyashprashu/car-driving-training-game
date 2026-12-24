import { createHash } from 'node:crypto'; import fs from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
/** Writes sw.js with the exact list of built files, so the installed game also opens without internet. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    const skip = /\.map$|viewer/, files = Object.keys(bundle).filter(f => !skip.test(f)), all = ['./', ...files.filter(f => f !== 'index.html').map(f => './' + f), './icon.svg', './icon-192.png', './manifest.webmanifest'], h = createHash('sha1');
    for (const f of files) { const b = bundle[f]; h.update(f); h.update(b.type === 'chunk' ? b.code : b.source as string); }
    const id = 'half-clutch-' + h.digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='${id}',F=${JSON.stringify(all)},S=${JSON.stringify(fs.existsSync('public/vo') ? fs.readdirSync('public/vo') : [])};
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('half-clutch-')&&n!==V).map(n=>caches.delete(n)))).then(()=>caches.open('hc-voice')).then(c=>c.keys().then(k=>Promise.all(k.filter(q=>!S.some(f=>q.url.endsWith(f))).map(q=>c.delete(q))))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
if(r.url.includes('/vo/')){e.respondWith(caches.open('hc-voice').then(c=>c.match(r,{ignoreVary:true}).then(m=>m||fetch(r).then(n=>{if(n.ok)c.put(r,n.clone());return n}))));return}
if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>caches.match('./',{ignoreSearch:true,ignoreVary:true})));return}
e.respondWith(caches.match(r,{ignoreVary:true}).then(m=>m||fetch(r)))});
` });
  },
});
export default defineConfig({ base: './', plugins: [offline()], build: { target: 'es2021', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 }, server: { port: 5188, strictPort: true, host: '127.0.0.1' }, preview: { port: 5189, strictPort: true, host: '127.0.0.1' } });
