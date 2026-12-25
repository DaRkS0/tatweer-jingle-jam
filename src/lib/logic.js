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

// Chart in song seconds (t = 0 is the first beat). Long phrase-ending notes are gold; the chorus adds two-button notes.
// Loops the song until `untilSec`, so an admin timer longer than one play-through still has notes.
export function chart(song = SONG, bpm = BPM, untilSec = 0) {
	const ln = lanes(song), spb = 60 / bpm, total = song.at(-1).beat + song.at(-1).beats, out = [];
	for (let off = 0; off === 0 || off * spb < untilSec; off += total) {
		song.forEach((n, i) => {
			const t = (off + n.beat) * spb;
			out.push({ t, lane: ln[i], note: n.note, gold: n.beats >= 3, pair: false, hit: null });
			// a whole-bar note leaves the player waiting: answer it with a chord tone halfway through
			if (n.beats >= 4 && n.beat + n.beats < total) {
				const next = ln[i + 1], lane = [0, 1, 2, 3].find((x) => x !== ln[i] && x !== next && (x + ln[i]) % 2) ?? [0, 1, 2, 3].find((x) => x !== ln[i] && x !== next);
				out.push({ t: t + 2 * spb, lane, note: harmony(n), gold: false, pair: false, hit: null });
			}
			// chorus: two buttons at once on strong beats, every 2 bars, then every bar for the last 8 bars
			const every = n.beat >= 96 ? 4 : n.beat >= 64 ? 8 : 0;
			if (!every || n.beat % every || n.beats >= 3) return;
			const free = [2, 3, 1].map((d) => (ln[i] + d) % 4).find((l) => song.every((m, j) => ln[j] !== l || Math.abs(m.beat - n.beat) >= 1));
			if (free === undefined) return;
			out.at(-1).pair = true; // never follows an answer note: pairs skip notes of 3+ beats
			out.push({ t, lane: free, note: harmony(n), gold: false, pair: true, hit: null });
		});
	}
	return out;
}
// Chord tone below the melody note, one octave up from the backing.
function harmony(n) {
	const chord = TRIADS[CHORDS[Math.floor(n.beat / 4)]].map((x) => x.replace(/\d/, (d) => +d + 1));
	return chord.filter((x) => midi(x) < n.midi).at(-1) ?? n.note;
}
export const songLength = (song = SONG, bpm = BPM) => (song.at(-1).beat + song.at(-1).beats) * 60 / bpm;

export const DEFAULTS = {
	timerSec: 60,
	perfectMs: 55,
	goodMs: 130,
	speed: 560, // fall speed, px per second (landscape: about 1.3 s from top to ring)
	offsetMs: 0, // input/audio latency calibration: + if hits register early
	keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], // KeyboardEvent.code (layout independent: works with Arabic layout active)
	volume: 0.8,
	idleSec: 20,
	thanksSec: 12,
	howSec: 9, // how-to screen; 0 skips it
	best: false // show "score to beat" on the start screen (memory only, never stored)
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

// Perfect 100 / Good 50, growing to x2 at 50 combo. Gold flakes x3, Jingle Rush x2.
export const points = (grade, combo, gold = false, rush = false) =>
	Math.round((grade === 'perfect' ? 100 : 50) * (1 + Math.min(combo, 50) / 50) * (gold ? 3 : 1) * (rush ? 2 : 1));

export const RUSH_SEC = 8;
const FILL = { perfect: 0.05, good: 0.03, miss: -0.08 };
export const newStats = () => ({ score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0, gold: 0, fill: 0, rush: false, rushes: 0 });

// `fill` is the rush meter (0..1). The caller starts the rush when it reaches 1 and ends it after RUSH_SEC.
export function applyGrade(s, grade, gold = false) {
	const fill = s.rush ? s.fill : Math.max(0, Math.min(1, s.fill + FILL[grade] + (gold && grade !== 'miss' ? 0.08 : 0)));
	if (grade === 'miss') return { ...s, miss: s.miss + 1, combo: 0, fill };
	const combo = s.combo + 1;
	return { ...s, [grade]: s[grade] + 1, combo, maxCombo: Math.max(s.maxCombo, combo), gold: s.gold + (gold ? 1 : 0), fill, score: s.score + points(grade, combo, gold, s.rush) };
}
// How much of the band is playing: 0 bass + bells, 1 drums, 2 glockenspiel, 3 everything (rush).
export const bandLevel = (s) => (s.rush ? 3 : s.combo >= 20 ? 2 : s.combo >= 8 ? 1 : 0);

export function rating(s) {
	const all = s.perfect + s.good + s.miss, acc = all ? (s.perfect + s.good * 0.7) / all : 0;
	if (acc >= 0.85) return { stars: 3, title: 'Sleigh bell superstar' };
	if (acc >= 0.55) return { stars: 2, title: 'Carol captain' };
	return { stars: 1, title: 'Jingle rookie' };
}

export const laneOf = (code, keys) => keys.indexOf(code);
const ARROWS = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
export const keyLabel = (code) => ARROWS[code] ?? code.replace(/^Key|^Digit/, '');
