// Offline play in a browser: the first visit saves the whole game, after that it opens with no connection.
// Not used in the Windows app, where every file is already on the disk (see startOffline in src/lib/preload).
import { version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';

const CACHE = `game-${version}`;
const abs = (p) => (p.startsWith('/') ? p : '/' + p);
const FILES = [...new Set(['/', ...[...immutable, ...assets, ...prerendered].map((f) => abs(f.path))])].filter((p) => !p.endsWith('OFL.txt'));

self.addEventListener('install', (e) => {
	// no-cache: check with the server, so a new version never saves an old picture kept by the browser
	e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
	e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
	const url = new URL(e.request.url);
	if (e.request.method !== 'GET' || url.origin !== location.origin) return;
	e.respondWith(e.request.mode === 'navigate' ? page(e.request) : file(e.request));
});
// Page: newest version when online, the saved one when offline or on a very slow connection.
async function page(req) {
	const saved = await (await caches.open(CACHE)).match('/');
	if (!saved) return fetch(req);
	return Promise.race([fetch(req).then((r) => (r.ok ? r : saved)).catch(() => saved), new Promise((ok) => setTimeout(ok, 3000, saved))]);
}
async function file(req) {
	return (await (await caches.open(CACHE)).match(req, { ignoreSearch: true })) ?? fetch(req);
}
