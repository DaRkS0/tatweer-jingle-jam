// Web Audio: the AudioContext clock is the game clock. If there is no working audio device the game falls back to the
// page clock and plays silently, so a kiosk never freezes. Everything is synthesised: no samples to license or load.
import { freq, CHORDS, TRIADS } from './logic.js';

let ctx, master, wet, bus, noiseBuf, dead = false;
let startAt = 0, nextStep = 0, level = 0, skew = null;

export async function init(volume) {
	try {
		if (!ctx) {
			ctx = new AudioContext({ latencyHint: 'interactive' });
			master = ctx.createGain();
			const comp = ctx.createDynamicsCompressor(); // two-button notes + full band must not clip
			comp.threshold.value = -14; comp.ratio.value = 5;
			master.connect(comp).connect(ctx.destination);
			const rev = ctx.createConvolver(); rev.buffer = hall(1.8);
			wet = ctx.createGain(); wet.gain.value = 0.32; wet.connect(rev).connect(master);
			const n = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate), d = n.getChannelData(0);
			for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
			noiseBuf = n;
		}
		master.gain.value = volume;
		if (ctx.state !== 'running') {
			await Promise.race([ctx.resume(), new Promise((_, no) => setTimeout(() => no(new Error('audio resume timed out')), 1500))]);
			if (ctx.state !== 'running') throw new Error('audio context ' + ctx.state);
		}
		dead = false;
	} catch (e) { console.warn('no audio, playing silently:', e); dead = true; }
}
export const setVolume = (v) => { if (master) master.gain.value = v; };

function hall(sec) { // decaying stereo noise = a soft hall
	const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
	for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
	return b;
}

// The audio clock can advance in coarse steps, so ride the smooth page clock and steer it gently towards the audio clock.
function clock() {
	const p = performance.now() / 1000;
	if (dead || !ctx) return p;
	const want = ctx.currentTime - p;
	skew = skew === null || Math.abs(want - skew) > 0.05 ? want : skew + (want - skew) * 0.05;
	return p + skew;
}
// Song clock: seconds since song beat 0 (negative during the lead-in).
export const songTime = () => clock() - startAt;
export function start(lead) {
	stop(); skew = null; level = 0; nextStep = 0;
	startAt = clock() + lead;
	if (!dead && ctx) { bus = ctx.createGain(); bus.connect(master); }
}
export function stop() { if (bus) { const b = bus; bus = null; b.gain.setTargetAtTime(0, ctx.currentTime, 0.08); setTimeout(() => b.disconnect(), 600); } }
export const setLevel = (l) => { level = l; };

const on = () => ctx && !dead;
function tone(f, at, dur, peak, type = 'sine', out = bus || master, send = 0, attack = 0.005) {
	const o = ctx.createOscillator(), g = ctx.createGain();
	o.type = type; o.frequency.value = f;
	g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	o.connect(g).connect(out);
	if (send) { const w = ctx.createGain(); w.gain.value = send; g.connect(w).connect(wet); }
	o.start(at); o.stop(at + dur + 0.05);
	return o;
}
function hiss(at, dur, peak, type, f, out = bus || master) {
	const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
	s.buffer = noiseBuf; hp.type = type; hp.frequency.value = f;
	g.gain.setValueAtTime(peak, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	s.connect(hp).connect(g).connect(out); s.start(at); s.stop(at + dur + 0.02);
}

// Melody note, played the moment the flake is hit.
export function bell(note, vel = 1, gold = false) {
	if (!on()) return;
	const f = freq(note), at = ctx.currentTime;
	tone(f, at, 1.6, 0.34 * vel, 'triangle', master, 0.8);
	tone(f * 2, at, 1.1, 0.13 * vel, 'sine', master, 0.6);
	tone(f * 3.01, at, 0.6, 0.06 * vel, 'sine', master, 0.4);
	tone(f * 5.4, at, 0.18, 0.04 * vel, 'sine', master);
	if (gold) [1, 1.26, 1.5, 2].forEach((r, i) => tone(f * 2 * r, at + 0.05 + i * 0.045, 0.7, 0.07, 'sine', master, 0.8));
}
export function miss() { if (on()) { const o = tone(120, ctx.currentTime, 0.16, 0.14, 'sine', master); o.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.14); } }
export function tick(last = false) { if (on()) tone(freq(last ? 'G5' : 'D5'), ctx.currentTime, last ? 0.9 : 0.3, 0.25, 'triangle', master, 0.5); }
export function rush() { if (on()) ['G4', 'B4', 'D5', 'G5', 'B5', 'D6', 'G6'].forEach((n, i) => tone(freq(n), ctx.currentTime + i * 0.05, 0.9, 0.12, 'triangle', master, 0.9)); }
export function fanfare() {
	if (!on()) return;
	const at = ctx.currentTime + 0.1;
	[['D4', 0], ['G4', 0.16], ['B4', 0.32], ['D5', 0.48], ['G5', 0.72], ['D5', 0.72], ['B4', 0.72]].forEach(([n, d]) => tone(freq(n), at + d, 1.6, 0.2, 'triangle', master, 0.9));
	for (let i = 0; i < 10; i++) hiss(at + 0.7 + i * 0.07, 0.1, 0.05, 'highpass', 7500, master);
}

// Look-ahead scheduler in half-beats, call every frame. The band grows with `level` (see bandLevel in logic.js).
export function schedule(bpm, totalBeats) {
	if (!bus || !on()) return;
	const half = 30 / bpm, now = ctx.currentTime;
	// startAt lives on the smoothed clock, which tracks ctx.currentTime
	while (startAt + nextStep * half < now + 0.2) {
		const at = startAt + nextStep * half, pos = nextStep % (totalBeats * 2), beat = Math.floor(pos / 2) % 4, off = pos % 2;
		const chord = TRIADS[CHORDS[Math.floor(pos / 8)]];
		nextStep++;
		if (at < now) continue;
		if (!off) {
			if (beat % 2 === 0) tone(freq(beat === 0 ? chord[0] : chord[2]) / 2, at, half * 3.2, 0.24, 'triangle');
			else chord.forEach((n) => tone(freq(n), at, half * 1.6, 0.045, 'triangle', bus, 0.3));
			hiss(at, 0.12, 0.05, 'highpass', 7000);
		}
		if (level >= 1) {
			if (!off && beat % 2 === 0) { const k = tone(130, at, 0.2, 0.4, 'sine'); k.frequency.setValueAtTime(130, at); k.frequency.exponentialRampToValueAtTime(48, at + 0.12); }
			if (!off && beat % 2) hiss(at, 0.13, 0.13, 'bandpass', 1900);
			if (off) hiss(at, 0.05, 0.03, 'highpass', 9000);
		}
		if (level >= 2) tone(freq(chord[[0, 1, 2, 1][pos % 4]]) * 4, at, 0.35, 0.035, 'sine', bus, 0.6);
		if (level >= 3 && !off && beat % 2 === 0) chord.forEach((n) => tone(freq(n) * 2, at, half * 4, 0.028, 'sawtooth', wet, 0, 0.08));
	}
}
