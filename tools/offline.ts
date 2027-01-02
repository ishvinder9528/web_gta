import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

/** Runs in the browser. `NAME` and `FILES` are filled in by the build. */
const WORKER = `const NAME = '%NAME%', FILES = %FILES%;
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('monsoon-mile-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  // The page itself comes from the internet when that answers soon, so that a new version is seen at once.
  if (request.mode === 'navigate') {
    const kept = () => caches.match('./', { cacheName: NAME, ignoreVary: true });
    e.respondWith(Promise.race([fetch(request), new Promise((_, late) => setTimeout(late, 3000))]).then((r) => (r.ok ? r : kept().then((k) => k ?? r))).catch(() => kept().then((k) => k ?? fetch(request))));
    return;
  }
  // Servers that answer differently by origin would otherwise hide the kept copy from the page's own script.
  e.respondWith(caches.match(request, { cacheName: NAME, ignoreVary: true }).then((k) => k ?? fetch(request)));
});
`;

/** Writes a service worker that keeps every file of the build. Its name changes whenever any of them does. */
export function offline(): Plugin {
  let out = 'dist';
  return {
    name: 'offline', apply: 'build',
    configResolved(config) { out = join(config.root, config.build.outDir); },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.endsWith('.map')).map((f) => join(f.parentPath, f.name)).sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(f));
      const names = files.map((f) => `./${relative(out, f).split(sep).join('/')}`).map((f) => (f === './index.html' ? './' : f));
      writeFileSync(join(out, 'sw.js'), WORKER.replace('%NAME%', `monsoon-mile-${hash.digest('hex').slice(0, 12)}`).replace('%FILES%', JSON.stringify(names)));
    },
  };
}
