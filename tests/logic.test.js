import test from 'node:test';
import assert from 'node:assert/strict';
import { SONG, CHORDS, lanes, chart, songLength, judge, expired, applyGrade, newStats, points, freq, laneOf, keyLabel, DEFAULTS, BPM, LEAD } from '../src/lib/logic.js';

test('song: 32 bars of 4/4, one chord per bar', () => {
	const beats = SONG.at(-1).beat + SONG.at(-1).beats;
	assert.equal(beats, 128);
	assert.equal(CHORDS.length, 32);
	assert.equal(Math.round(freq('A4')), 440);
	assert.ok(chart().at(-1).t + LEAD < DEFAULTS.timerSec, 'last note lands before the default timer ends');
});

test('lanes stay in 0..3 and repeated notes alternate', () => {
	const l = lanes(SONG);
	assert.ok(l.every((x) => x >= 0 && x <= 3));
	for (let i = 1; i < SONG.length; i++) assert.notEqual(l[i], l[i - 1], 'every note moves lane');
});

test('same-lane notes are further apart than 2× the good window (no ambiguous hits)', () => {
	const c = chart(), last = {};
	for (const n of c) { if (last[n.lane] !== undefined) assert.ok((n.t - last[n.lane]) * 1000 > 2 * DEFAULTS.goodMs, `${n.t}`); last[n.lane] = n.t; }
	assert.equal(c[0].t, 0); assert.ok(Math.abs(c[1].t - 60 / BPM) < 1e-9);
});

test('judge: perfect / good / none, nearest open note in lane', () => {
	const notes = [{ t: 1, lane: 0, hit: null }, { t: 2, lane: 0, hit: null }, { t: 1, lane: 1, hit: null }];
	assert.deepEqual(judge(notes, 0, 1.04, DEFAULTS), { i: 0, grade: 'perfect' });
	assert.deepEqual(judge(notes, 0, 0.92, DEFAULTS), { i: 0, grade: 'good' });
	assert.equal(judge(notes, 0, 1.2, DEFAULTS), null);
	assert.deepEqual(judge(notes, 0, 1.97, DEFAULTS), { i: 1, grade: 'perfect' });
	assert.equal(judge(notes, 2, 1, DEFAULTS), null);
	notes[0].hit = 'perfect';
	assert.equal(judge(notes, 0, 1.0, DEFAULTS), null, 'a hit note cannot be hit twice');
	assert.deepEqual(judge(notes, 0, 1.0, { ...DEFAULTS, goodMs: 1100 }).i, 1);
});

test('expired: only open notes past the good window', () => {
	const notes = [{ t: 1, lane: 0, hit: null }, { t: 1, lane: 1, hit: 'good' }, { t: 1.5, lane: 2, hit: null }];
	assert.deepEqual(expired(notes, 1.101, DEFAULTS), [0]);
	assert.deepEqual(expired(notes, 1.09, DEFAULTS), []);
});

test('scoring and combo', () => {
	let s = newStats();
	s = applyGrade(s, 'perfect'); s = applyGrade(s, 'good'); s = applyGrade(s, 'miss'); s = applyGrade(s, 'perfect');
	assert.deepEqual(s, { score: points('perfect', 1) + points('good', 2) + points('perfect', 1), combo: 1, maxCombo: 2, perfect: 2, good: 1, miss: 1 });
	assert.equal(points('perfect', 50), 200); assert.equal(points('perfect', 500), 200); assert.equal(points('good', 0), 50);
});

test('key map helpers', () => {
	assert.equal(laneOf('KeyJ', DEFAULTS.keys), 2);
	assert.equal(laneOf('PageDown', DEFAULTS.keys), -1);
	assert.deepEqual(['KeyD', 'Digit1', 'ArrowLeft', 'ArrowUp', 'Space'].map(keyLabel), ['D', '1', '←', '↑', 'Space']);
});
