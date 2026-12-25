// The song is one recording (static/audio/jingle-bells.mp3, made by tools/make-song.py) that plays from start to finish.
// Buttons never change the music: they only score. The AudioContext clock is the game clock, so flakes and song stay together.
// If there is no working audio device the game falls back to the page clock and plays silently, so a kiosk never freezes.
import { freq } from './logic.js';

const SONG_URL = '/audio/jingle-bells.mp3';
let ctx, master, comp, bus, song, dead = false;
let startAt = 0, skew = null, lag = 0, plan = null;

// Fetched and decoded while the start screen shows, so the game never waits for it.
export async function load() {
	try {
		const data = await (await fetch(SONG_URL)).arrayBuffer();
		song = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
		if (plan) place(); // a game started before the song was ready: join in at the right spot
	} catch (e) { console.error('song not loaded', e); }
}
export async function init(volume) {
	try {
		if (!ctx) {
			ctx = new AudioContext({ latencyHint: 'interactive' });
			master = ctx.createGain(); master.connect(ctx.destination);
			comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.connect(master); // menu sounds only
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

// The audio clock can advance in coarse steps, so ride the smooth page clock and steer it gently towards the audio clock.
function clock() {
	const p = performance.now() / 1000;
	if (dead || !ctx) return p;
	const want = ctx.currentTime - p;
	skew = skew === null || Math.abs(want - skew) > 0.05 ? want : skew + (want - skew) * 0.05;
	lag += (Math.min(0.3, ctx.outputLatency || ctx.baseLatency || 0) - lag) * 0.05; // time from the clock to the speaker
	return p + skew;
}
// Song clock: seconds since song beat 0 as the player hears it (negative during the lead-in).
export const songTime = () => clock() - startAt - lag;

// lead: seconds until beat 0 · intro: seconds of recording before beat 0 · length: seconds per play-through · until: play at least this long
export function start({ lead, intro, length, until }) {
	stop(0.05); skew = null;
	startAt = clock() + lead;
	plan = { intro, length, until };
	place();
}
function place() {
	if (dead || !ctx || !song || bus) return;
	bus = ctx.createGain(); bus.connect(master);
	const { intro, length, until } = plan;
	for (let i = 0; i === 0 || i * length < until; i++) {
		const s = ctx.createBufferSource(); s.buffer = song; s.connect(bus);
		let at = startAt + i * length - (i ? 0 : intro), from = i ? intro : 0;
		if (at < ctx.currentTime) { from += ctx.currentTime - at; at = ctx.currentTime; }
		if (from < song.duration) s.start(at, from);
	}
}
export function stop(fade = 0.3) {
	plan = null;
	if (!bus) return;
	const b = bus; bus = null;
	b.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); setTimeout(() => b.disconnect(), fade * 1000 + 400);
}
export const playing = () => !!bus;

/* ---- menu sounds: never during a song ---- */
function tone(f, delay, dur, peak, type = 'triangle') {
	if (!ctx || dead) return;
	const at = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
	o.type = type; o.frequency.value = f;
	g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	o.connect(g).connect(comp); o.start(at); o.stop(at + dur + 0.05);
}
export const click = () => tone(880, 0, 0.07, 0.18, 'sine');
export const tick = () => tone(freq('D5'), 0, 0.3, 0.22);
export const chime = () => ['G4', 'B4', 'D5', 'G5'].forEach((n, i) => { tone(freq(n), i * 0.11, 1.2, 0.16); tone(freq(n) * 2, i * 0.11, 0.7, 0.05, 'sine'); });
