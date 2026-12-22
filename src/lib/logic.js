// Pure game rules (no DOM/audio) so they are unit-testable with `node --test`.

// Jingle Bells, James Lord Pierpont 1857 (public domain). Verse + chorus in G, "note/beats" (default 1 beat).
const VERSE = `D4 B4 A4 G4 D4/3 D4/.5 D4/.5  D4 B4 A4 G4 E4/4  E4 C5 B4 A4 F#4/4  D5 D5 C5 A4 B4/4
	D4 B4 A4 G4 D4/4  D4 B4 A4 G4 E4/3 E4  E4 C5 B4 A4 D5 D5 D5 D5  E5 D5 C5 A4 G4/2 D5/2`;
const CHORUS = `B4 B4 B4/2 B4 B4 B4/2 B4 D5 G4/1.5 A4/.5 B4/4  C5 C5 C5/1.5 C5/.5 C5 B4 B4 B4/.5 B4/.5 B4 A4 A4 B4 A4/2 D5/2
	B4 B4 B4/2 B4 B4 B4/2 B4 D5 G4/1.5 A4/.5 B4/4  C5 C5 C5 C5 C5 B4 B4 B4/.5 B4/.5 D5 D5 C5 A4 G4/4`;
// Backing chord per bar (32 bars, 4 beats each).
export const CHORDS = 'G G G C C D D G G G G C C D D G  G G G G C G A D G G G G C G D G'.split(/\s+/);
export const TRIADS = { G: ['G3', 'B3', 'D4'], C: ['C3', 'E3', 'G3'], D: ['D3', 'F#3', 'A3'], A: ['A2', 'C#3', 'E3'] };
export const BPM = 132;
export const LEAD = 2; // seconds of fall-in before the first note

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name) {
	const m = /^([A-G])(#?)(\d)$/.exec(name);
	if (!m) throw new Error('bad note ' + name);
	return 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] ? 1 : 0);
}
export const freq = (name) => 440 * 2 ** ((midi(name) - 69) / 12);

export function parse(src) {
	let beat = 0;
	return src.trim().split(/\s+/).map((tok) => {
		const [note, b = '1'] = tok.split('/');
		const n = { note, beat, beats: +b, midi: midi(note) };
		beat += +b;
		return n;
	});
}
export const SONG = parse(VERSE + ' ' + CHORUS);

// Lanes follow the melody contour: up = right, down = left, repeated note = alternate. Bounces at the edges.
export function lanes(song) {
	let lane = 1, dir = 1;
	return song.map((n, i) => {
		if (i > 0) {
			let d = Math.sign(n.midi - song[i - 1].midi);
			if (d === 0) d = dir = -dir;
			lane = lane + d < 0 || lane + d > 3 ? lane - d : lane + d;
		}
		return lane;
	});
}

// Chart in song seconds (t = 0 is the first beat).
export function chart(song = SONG, bpm = BPM) {
	const ln = lanes(song), spb = 60 / bpm;
	return song.map((n, i) => ({ t: n.beat * spb, lane: ln[i], note: n.note, hit: null }));
}
export const songLength = (song = SONG, bpm = BPM) => (song.at(-1).beat + song.at(-1).beats) * 60 / bpm;

export const DEFAULTS = {
	timerSec: 60,
	perfectMs: 45,
	goodMs: 100,
	speed: 900, // fall speed, px per second
	offsetMs: 0, // input/audio latency calibration: + if hits register early
	keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], // KeyboardEvent.code (layout independent: works with Arabic layout active)
	volume: 0.8,
	idleSec: 20,
	thanksSec: 10
};
export const RESERVED = ['PageDown', 'Escape']; // admin / close: never a lane key

// Nearest open note in `lane` within the good window → { i, grade } or null. dt in seconds.
export function judge(notes, lane, t, cfg) {
	let best = -1, bestDt = Infinity;
	for (let i = 0; i < notes.length; i++) {
		const n = notes[i];
		if (n.hit || n.lane !== lane) continue;
		const dt = Math.abs(t - n.t);
		if (dt < bestDt) { best = i; bestDt = dt; }
	}
	if (best < 0 || bestDt * 1000 > cfg.goodMs) return null;
	return { i: best, grade: bestDt * 1000 <= cfg.perfectMs ? 'perfect' : 'good' };
}
// Open notes whose good window has fully passed → their indices (caller marks them 'miss').
export const expired = (notes, t, cfg) => notes.flatMap((n, i) => (!n.hit && (t - n.t) * 1000 > cfg.goodMs ? [i] : []));

// Perfect 100 / Good 50, combo multiplier grows to ×2 at 50 combo.
export const points = (grade, combo) => Math.round((grade === 'perfect' ? 100 : 50) * (1 + Math.min(combo, 50) / 50));

export function applyGrade(s, grade) {
	if (grade === 'miss') return { ...s, miss: s.miss + 1, combo: 0 };
	const combo = s.combo + 1;
	return { ...s, [grade]: s[grade] + 1, combo, maxCombo: Math.max(s.maxCombo, combo), score: s.score + points(grade, combo) };
}
export const newStats = () => ({ score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0 });

export const laneOf = (code, keys) => keys.indexOf(code);
const ARROWS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
export const keyLabel = (code) => ARROWS[code] ?? code.replace(/^Key|^Digit/, '');
