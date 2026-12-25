// Loads every picture and font behind the splash screen in src/app.html, so no screen ever shows half-loaded.
import { dev } from '$app/env';
import { assets } from '$app/manifest';

const keep = []; // holding the decoded pictures makes later screens instant
const picture = (src) => {
	const i = new Image();
	keep.push(i);
	i.src = src;
	return i.decode().catch(() => console.error('missing picture', src));
};

export async function preload() {
	const pics = assets.map((a) => '/' + a.path.replace(/^\//, '')).filter((p) => /\.(webp|svg)$/.test(p));
	const jobs = [...pics.map(picture), ...[200, 600, 700, 900].map((w) => document.fonts.load(`${w} 40px Montserrat`))];
	const bar = document.querySelector('#splash i');
	let done = 0;
	for (const j of jobs) j.catch(() => {}).then(() => bar && (bar.style.transform = `scaleX(${++done / jobs.length})`));
	await Promise.race([Promise.allSettled(jobs), new Promise((ok) => setTimeout(ok, 20000))]); // a lost file must not block the game
	const splash = document.getElementById('splash');
	splash?.classList.add('gone');
	setTimeout(() => splash?.remove(), 400);
}

// Web only: save the game for offline play. `idle` says when it is safe to reload into a new version.
export function startOffline(idle) {
	if (dev || '__TAURI_INTERNALS__' in window || !('serviceWorker' in navigator)) return;
	const updating = !!navigator.serviceWorker.controller;
	navigator.serviceWorker.addEventListener('controllerchange', () => updating && idle() && location.reload());
	navigator.serviceWorker.register('/service-worker.js').catch((e) => console.warn('offline play not available:', e));
}
