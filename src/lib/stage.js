// Canvas playfield (1920x1080): lanes, strings, flakes, rings, particles, snow. Look = approved design v3.
export const W = 1920, H = 1080;
export const C = { ox: '#570F16', deep: '#5C040D', cream: '#FAE2B5', rose: '#F5AEA6', dusty: '#AD675B', lift: '#741A22', line: '#8A3A3C', gold: '#F2C062' };
// Field geometry: the game fills the screen, the how-to demo uses the left 1160 px.
export const GAME = { x: 0, w: 1920, top: 166, hy: 880, flake: 220, ring: 210, stripe: 28 };
export const DEMO = { x: 0, w: 1160, top: 0, hy: 830, flake: 190, ring: 180, stripe: 28 };
export const laneX = (f, i) => f.x + (f.w / 4) * (i + 0.5);

const TAU = Math.PI * 2;
let img = {}, spr = {};
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { console.error('missing', src); ok(null); }; i.src = src; });
const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); return c; };
const disc = (c, x, y, r, fill, stroke, lw) => { c.beginPath(); c.arc(x, y, r, 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } };

export async function loadStage() {
	const names = ['flake', 'flakeCream', 'flakeDusty', 'stripeH'];
	const got = await Promise.all([...names.map((n) => load(`/skin/${n}.webp`)), load('/skin/emblem.svg')]);
	names.forEach((n, i) => (img[n] = got[i])); img.emblem = got[4];
	const flake = (src, ring, glow) => canvas(260, 260, (c) => {
		if (glow) { const g = c.createRadialGradient(130, 130, 30, 130, 130, 130); g.addColorStop(0, 'rgba(242,192,98,.75)'); g.addColorStop(1, 'rgba(242,192,98,0)'); c.fillStyle = g; c.fillRect(0, 0, 260, 260); }
		if (img[src]) c.drawImage(img[src], 14, 10, 232, 240);
	});
	// arms turn slowly, the emblem in the middle stays upright (brand rule: never at an angle)
	spr.arms = flake('flake'); spr.armsLit = flake('flakeCream'); spr.armsGold = flake('flakeCream', C.gold, true); spr.armsMiss = flake('flakeDusty');
	const hub = (edge) => canvas(100, 100, (c) => { disc(c, 50, 50, 45, C.deep, edge, 5); if (img.emblem) c.drawImage(img.emblem, 30, 30, 40, 40); });
	spr.hub = hub(C.rose); spr.hubLit = hub(C.cream); spr.hubGold = hub(C.gold);
	const ring = (on) => canvas(260, 260, (c) => { disc(c, 130, 130, 112, C.ox); disc(c, 130, 130, 100, on ? C.cream : C.deep, C.cream, 10); if (img.flakeDusty) c.drawImage(img.flakeDusty, 63, 60, 134, 140); });
	spr.ring = ring(false); spr.ringOn = ring(true);
	spr.tile = img.stripeH && canvas(159, 28, (c) => c.drawImage(img.stripeH, 0, 0, 159, 28));
}

/* ---- effects ---- */
let parts = [], rings = [], pops = [];
const snow = Array.from({ length: 80 }, (_, i) => ({ x: (i * 397) % W, y: (i * 811) % H, r: 2 + (i % 4) * 0.9, v: 30 + (i % 5) * 22, p: i }));
export const clearFx = () => { parts = []; rings = []; pops = []; };
export function burst(x, y, { gold = false, n = 18, power = 1 } = {}) {
	if (parts.length > 500) return;
	for (let i = 0; i < n; i++) {
		const a = Math.random() * TAU, v = (180 + Math.random() * 460) * power;
		parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180 * power, r: 9 + Math.random() * 16, a: 1, life: 0.55 + Math.random() * 0.5, age: 0, col: gold ? (i % 3 ? C.gold : '#fff') : [C.cream, C.rose, '#fff'][i % 3] });
	}
}
export function confetti() { for (let i = 0; i < 130; i++) parts.push({ x: Math.random() * W, y: -20 - Math.random() * 500, vx: (Math.random() - 0.5) * 120, vy: 240 + Math.random() * 260, r: 9 + Math.random() * 14, life: 5, age: 0, col: [C.cream, C.rose, '#fff', C.gold][i % 4], float: true }); }
const LABEL = { perfect: 'PERFECT!', good: 'GOOD', miss: 'MISS' };
export function hitFx(f, lane, grade, gold, cream) {
	const x = laneX(f, lane);
	pops = pops.filter((p) => p.lane !== lane);
	pops.push({ lane, x, y: f.hy - f.ring * 0.5 - 150, text: gold && grade !== 'miss' ? 'GOLD! ×3' : LABEL[grade], miss: grade === 'miss', age: 0 });
	if (grade === 'miss') return;
	rings.push({ x, y: f.hy, r: f.ring / 2, age: 0, gold, cream });
	burst(x, f.hy, { gold, n: gold ? 38 : grade === 'perfect' ? 20 : 10, power: gold ? 1.5 : 1 });
}
function star(c, x, y, r) { c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); }

/* ---- drawing ---- */
export function drawSnow(c, t, dt, bg, speed = 1) {
	c.globalAlpha = 1; c.fillStyle = bg; c.fillRect(0, 0, W, H);
	c.fillStyle = C.rose;
	for (const s of snow) {
		s.y += s.v * dt * speed; if (s.y > H + 10) s.y = -10;
		c.globalAlpha = 0.25 + (s.p % 4) * 0.1; c.beginPath(); c.arc(s.x + Math.sin(t * 0.6 + s.p) * 26, s.y, s.r, 0, TAU); c.fill();
	}
	c.globalAlpha = 1;
}
function stripe(c, f, scroll) {
	if (!spr.tile) return;
	c.save(); c.beginPath(); c.rect(f.x, f.hy - 14, f.w, 28); c.clip();
	for (let x = f.x - 159 + (scroll % 159); x < f.x + f.w; x += 159) c.drawImage(spr.tile, x, f.hy - 14);
	c.restore();
}
const blit = (c, s, x, y, size, rot = 0) => { if (!s) return; if (!rot) return c.drawImage(s, x - size / 2, y - size / 2, size, size); c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(s, -size / 2, -size / 2, size, size); c.restore(); };

// g: { t: song seconds, speed, notes, pressed[4], rush, beat: 0..1 phase }
export function drawField(c, f, g) {
	const lw = f.w / 4, bottom = H, near = [9, 9, 9, 9];
	for (const n of g.notes) if (!n.hit && n.t - g.t > -0.13) near[n.lane] = Math.min(near[n.lane], n.t - g.t);
	for (let i = 0; i < 4; i++) {
		const lit = g.pressed[i] ? 1 : g.rush ? 0.55 + 0.45 * (1 - g.beat) : 0;
		if (lit) { c.globalAlpha = lit; c.fillStyle = C.lift; c.fillRect(f.x + i * lw, f.top, lw, bottom - f.top); c.globalAlpha = 1; }
	}
	c.fillStyle = C.line; for (let i = 1; i < 4; i++) c.fillRect(f.x + i * lw - 1, f.top, 2, bottom - f.top);
	for (let i = 0; i < 4; i++) { c.fillStyle = g.pressed[i] || g.rush ? C.cream : C.rose; c.fillRect(laneX(f, i) - 2, f.top, 4, f.hy - f.top); }
	stripe(c, f, g.t * (g.rush ? 420 : 90) + 1e4);

	const pulse = 1 + 0.045 * (1 - g.beat) ** 2;
	for (let i = 0; i < 4; i++) {
		const x = laneX(f, i), on = g.pressed[i], s = (f.ring / 200) * 260 * (on ? 0.94 : pulse);
		blit(c, on ? spr.ringOn : spr.ring, x, f.hy, s);
		if (near[i] < 0.6) { // closing dots show when to press
			const k = Math.max(0, near[i]) / 0.6; c.strokeStyle = C.cream; c.lineWidth = 5; c.setLineDash([1, 15]); c.lineCap = 'round'; c.globalAlpha = 0.9 - k * 0.7;
			c.beginPath(); c.arc(x, f.hy, f.ring * (0.6 + k * 0.45), 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
		}
	}

	c.save(); c.beginPath(); c.rect(f.x, f.top, f.w, H - f.top); c.clip();
	const size = (f.flake / 240) * 260;
	const seen = g.notes.filter((n) => { const y = f.hy - (n.t - g.t) * g.speed; n.y = y; return y > f.top - 140 && y < H + 140 && n.hit !== 'perfect' && n.hit !== 'good'; });
	c.fillStyle = C.cream; // bar between the two flakes of a two-button note
	for (const n of seen) if (n.pair && !n.hit) { const m = seen.find((o) => o.t === n.t && o.lane > n.lane && !o.hit); if (m) c.fillRect(laneX(f, n.lane), n.y - 5, laneX(f, m.lane) - laneX(f, n.lane), 10); }
	for (const n of seen) {
		const x = laneX(f, n.lane), miss = n.hit === 'miss', close = Math.abs(n.t - g.t) < 0.13;
		c.globalAlpha = miss ? Math.max(0, 1 - (g.t - n.t) * 1.6) : 1;
		const rot = (n.t * 0.9 + g.t * 0.5) % TAU;
		blit(c, miss ? spr.armsMiss : n.gold ? spr.armsGold : close || g.rush || n.pair ? spr.armsLit : spr.arms, x, n.y, n.gold ? size * 1.14 : size, rot);
		blit(c, n.gold ? spr.hubGold : close || g.rush || n.pair ? spr.hubLit : spr.hub, x, n.y, size * 0.4);
	}
	c.restore(); c.globalAlpha = 1;
}
export function drawFx(c, dt) {
	for (const r of rings) {
		r.age += dt; const k = r.age / 0.38; if (k >= 1) continue;
		c.globalAlpha = 1 - k; c.strokeStyle = r.gold ? C.gold : C.cream; c.lineWidth = 12 * (1 - k) + 2; c.beginPath(); c.arc(r.x, r.y, r.r * (1 + k * 0.75), 0, TAU); c.stroke();
		blit(c, r.gold ? spr.armsGold : spr.armsLit, r.x, r.y, r.r * 2.2 * (1 + k * 0.6), k * 0.8);
	}
	rings = rings.filter((r) => r.age < 0.38);
	for (const p of parts) {
		p.age += dt; if (!p.float) p.vy += 900 * dt; else p.x += Math.sin(p.age * 3 + p.r) * 1.4;
		p.x += p.vx * dt; p.y += p.vy * dt;
		c.globalAlpha = Math.max(0, 1 - p.age / p.life); c.fillStyle = p.col; star(c, p.x, p.y, p.r);
	}
	parts = parts.filter((p) => p.age < p.life && p.y < H + 60);
	c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 46px Fieldwork, Montserrat, sans-serif';
	for (const p of pops) {
		p.age += dt; const k = p.age / 0.55; if (k >= 1) continue;
		const s = k < 0.2 ? 0.7 + k * 1.75 : 1.05 - Math.min(0.05, (k - 0.2) * 0.2);
		c.save(); c.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1; c.translate(p.x, p.y - k * 26); c.scale(s, s);
		if (p.miss) { c.fillStyle = C.rose; c.fillText(p.text, 0, 0); }
		else { const w = c.measureText(p.text).width + 64; c.fillStyle = C.cream; c.beginPath(); c.roundRect(-w / 2, -37, w, 74, 37); c.fill(); c.fillStyle = '#691311'; c.fillText(p.text, 0, 3); }
		c.restore();
	}
	pops = pops.filter((p) => p.age < 0.55); c.globalAlpha = 1;
}
