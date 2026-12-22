// Web Audio: the AudioContext clock is the game clock, so a context that won't run throws instead of freezing the game.
// shortcut: melody + backing are synthesised (bell/celesta + bass/pad/sleigh bells); swap bell() for sampled notes if Hussein rejects the tone.
import { freq, CHORDS, TRIADS } from './logic.js';

let ctx, master, bus, startAt = 0, nextBeat = 0, noise;

export async function init(volume) {
	ctx ||= new AudioContext({ latencyHint: 'interactive' });
	if (!master) { master = ctx.createGain(); master.connect(ctx.destination); }
	master.gain.value = volume;
	if (ctx.state !== 'running') {
		await Promise.race([ctx.resume(), new Promise((_, no) => setTimeout(() => no(new Error('audio resume timed out')), 3000))]);
		if (ctx.state !== 'running') throw new Error('audio context ' + ctx.state);
	}
}
export const setVolume = (v) => master && (master.gain.value = v);

// Song clock: seconds since song beat 0 (negative during the lead-in).
export const songTime = () => (ctx ? ctx.currentTime - startAt : 0);
export function start(lead) { stop(); bus = ctx.createGain(); bus.connect(master); startAt = ctx.currentTime + lead; nextBeat = 0; }
export function stop() { if (bus) { const b = bus; bus = null; b.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => b.disconnect(), 400); } }

function tone(f, at, dur, peak, type = 'sine', out = bus || master) {
	const o = ctx.createOscillator(), g = ctx.createGain();
	o.type = type; o.frequency.value = f;
	g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.05);
}

// Melody note: bell/celesta = fundamental + a few inharmonic-ish partials with fast decay. Played the moment the flake is hit.
export function bell(note, vel = 1) {
	if (!ctx) return;
	const f = freq(note), at = ctx.currentTime;
	tone(f, at, 1.4, 0.35 * vel, 'triangle', master);
	tone(f * 2, at, 0.9, 0.12 * vel, 'sine', master);
	tone(f * 3.01, at, 0.5, 0.06 * vel, 'sine', master);
	tone(f * 4.2, at, 0.25, 0.04 * vel, 'sine', master);
}

function bells(at) { // sleigh-bell shake: short high-passed noise burst
	noise ||= (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
	const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
	s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000;
	g.gain.setValueAtTime(0.05, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
	s.connect(hp).connect(g).connect(bus); s.start(at); s.stop(at + 0.2);
}

// Look-ahead scheduler, call every frame: oom-pah backing (bass on 1 & 3, soft chord on 2 & 4) + sleigh bells on every beat.
export function schedule(bpm, totalBeats) {
	if (!bus) return;
	const spb = 60 / bpm;
	while (nextBeat < totalBeats && startAt + nextBeat * spb < ctx.currentTime + 0.25) {
		const at = startAt + nextBeat * spb, chord = TRIADS[CHORDS[Math.floor(nextBeat / 4)]], beat = nextBeat % 4;
		if (at >= ctx.currentTime) {
			if (beat % 2 === 0) tone(freq(beat === 0 ? chord[0] : chord[2]) / 2, at, spb * 1.6, 0.22, 'triangle');
			else chord.forEach((n) => tone(freq(n), at, spb * 0.8, 0.045, 'triangle'));
			bells(at);
		}
		nextBeat++;
	}
}
