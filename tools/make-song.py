"""Renders static/audio/jingle-bells.mp3: the full backing song, in time with the chart in src/lib/logic.js.
Needs: node, fluidsynth, fluid-soundfont-gm (FluidR3, MIT licence), ffmpeg, `pip install mido`.
The tune is Jingle Bells (James Lord Pierpont, 1857, public domain). The arrangement is ours.
Run from the repo root: python3 tools/make-song.py"""
import json, os, random, subprocess, sys, tempfile
import mido

SF2 = os.environ.get('SF2', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
d = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    "import * as L from './src/lib/logic.js'; const m=L.midi; console.log(JSON.stringify({song:L.SONG,chords:L.CHORDS,tri:Object.fromEntries(Object.entries(L.TRIADS).map(([k,v])=>[k,v.map(m)])),bpm:L.BPM,intro:L.INTRO_BEATS}))"]))
SONG, CHORDS, TRI, BPM, INTRO = d['song'], d['chords'], d['tri'], d['bpm'], d['intro']
TPB = 480
random.seed(7)
tracks = {}
def track(name, prog, ch, vol, pan=64, rev=50):
    tracks[name] = dict(ch=ch, ev=[], head=[('program_change', dict(program=prog))] + [('control_change', dict(control=c, value=v)) for c, v in ((7, vol), (10, pan), (91, rev))])
def note(name, beat, dur, pitch, vel, human=0.008):
    t = max(0, beat + INTRO + random.uniform(-human, human)); vel = max(1, min(127, int(vel + random.uniform(-5, 5))))
    tracks[name]['ev'] += [(t, 1, pitch, vel), (t + dur, 0, pitch, 0)]

#      name       GM  ch vol pan reverb
track('glock',     9, 0, 100, 74, 80)
track('celesta',   8, 1,  88, 52, 70)
track('pizz',     45, 2, 100, 40, 60)
track('brass',    61, 3,  92, 70, 55)
track('trumpet',  56, 4,  84, 58, 55)
track('strings',  48, 5,  70, 56, 80)
track('piano',     0, 6,  84, 46, 40)
track('bass',     32, 7, 112, 64, 15)
track('choir',    52, 8,  74, 64, 90)
track('drums',     0, 9, 104, 64, 30)
track('horns',    60, 10, 74, 36, 70)

CH = 64 # beat where the chorus starts
def under(p, beat): # chord tone below the melody
    tones = [x + 12 * o for x in TRI[CHORDS[int(beat // 4)]] for o in range(-1, 4)]
    return max(x for x in tones if x < p - 2)

for n in SONG:
    b, L, p = n['beat'], n['beats'], n['midi']
    acc = 8 if b % 4 == 0 else 0
    if b < CH:
        note('celesta', b, L * .95, p + 12, 92 + acc); note('pizz', b, .4, p, 96 + acc)
        if b >= 32: note('glock', b, L, p + 24, 78 + acc); note('trumpet', b, L * .85, p, 70 + acc)
        if L >= 3: # little answer while the note rings
            for i, x in enumerate(TRI[CHORDS[int(b // 4)]]): note('glock', b + 2 + i * .5, .5, x + 36, 66)
    else:
        big = b >= CH + 32
        note('brass', b, L * .88, p, 98 + acc); note('brass', b, L * .88, under(p, b), 84); note('trumpet', b, L * .88, p + (12 if big else 0), (92 if big else 84) + acc)
        note('glock', b, L, p + 24, 88 + acc); note('strings', b, L * .98, p + 12, 88)
        if big: note('choir', b, L * .98, p, 100); note('choir', b, L * .98, under(p, b), 88)
        if L >= 4 and b < 124:
            for i, x in enumerate([0, 1, 2, 1]): note('horns', b + 2 + i * .5, .45, TRI[CHORDS[int(b // 4)]][x] + 12, 94)

for bar, c in enumerate(CHORDS):
    b, t = bar * 4, TRI[c]; root = t[0] - 12 if t[0] - 12 >= 31 else t[0]
    last = bar == len(CHORDS) - 1; chorus = b >= CH
    nxt = TRI[CHORDS[min(bar + 1, len(CHORDS) - 1)]][0] - 12
    walk = [root, root + 4, root + 7, nxt - 1 if nxt > root else nxt + 1] if chorus else [root, None, root + 7 if root < 40 else root - 5, None]
    if last: note('bass', b, 3.6, root, 108); note('piano', b, 3.6, root, 90); [note('piano', b, 3.6, x + 12, 86) for x in t]; [note('strings', b, 3.8, x + 12, 86) for x in t]; continue
    for i, x in enumerate(walk):
        if x: note('bass', b + i, .9 if chorus else 1.6, x, 104 if i % 2 == 0 else 92)
    for i in ((1, 3) if not chorus else (.5, 1, 2.5, 3)):
        for x in t: note('piano', b + i, .35, x + 12, 74 if i % 1 == 0 else 62)
    if b >= 16:
        for x in t: note('strings', b, 3.9, x + 12, 58 if not chorus else 66)

# drums: sleigh bells all the way, brushes in the verse, full kit in the chorus
SLEIGH, KICK, SNARE, BRUSH, HAT, OPEN, RIDE, CRASH, TOM1, TOM2 = 83, 36, 38, 39, 42, 46, 51, 49, 47, 45
def dr(b, p, v): note('drums', b, .2, p, v, .004)
for b8 in range(-INTRO * 2, 124 * 2):
    b = b8 / 2; on = b8 % 2 == 0; beat = b % 4; chorus = b >= CH
    dr(b, SLEIGH, 112 if on else 74); dr(b, 54, 64 if on else 38)
    if b < 0: continue
    if on and beat in (0, 2): dr(b, KICK, 104 if chorus else 84)
    if chorus and beat == 2.5: dr(b, KICK, 78)
    if on and beat in (1, 3): dr(b, SNARE, 100 if chorus else 52)
    if b >= 16: dr(b, RIDE if chorus else HAT, (76 if on else 54) if chorus else (54 if on else 36))
for b in (32, CH, CH + 32): dr(b, CRASH, 104)
for s in (28, CH - 4, CH + 28): # fills
    for i in range(4): dr(s + 2 + i * .5, [SNARE, TOM1, TOM2, SNARE][i], 78 + i * 9)
for i, x in enumerate([67, 71, 74, 79]): note('glock', -2 + i * .5, .5, x + 12, 82) # pick-up into the tune
dr(124, CRASH, 112); dr(124, KICK, 110)
for i in range(6): dr(124 + i * .25, SLEIGH, 110 - i * 12)
for i, x in enumerate([67, 71, 74, 79, 83, 86, 91]): note('glock', 124.5 + i * .25, 1.5, x + 12, 86)

mid = mido.MidiFile(ticks_per_beat=TPB); m = mido.MidiTrack(); mid.tracks.append(m); m.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(BPM)))
for t in tracks.values():
    m = mido.MidiTrack(); mid.tracks.append(m)
    for kind, kw in t['head']: m.append(mido.Message(kind, channel=t['ch'], time=0, **kw))
    now = 0
    for beat, on, p, v in sorted(t['ev'], key=lambda e: (e[0], e[1])):
        tick = round(beat * TPB); m.append(mido.Message('note_on' if on else 'note_off', channel=t['ch'], note=p, velocity=v, time=tick - now)); now = tick

out = 'static/audio/jingle-bells.mp3'; os.makedirs('static/audio', exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    mid.save(tmp + '/s.mid')
    subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.6', '-r', '44100', '-o', 'synth.reverb.room-size=0.7', '-o', 'synth.reverb.level=0.6', '-F', tmp + '/s.wav', SF2, tmp + '/s.mid'], check=True)
    if len(sys.argv) > 1: subprocess.run(['cp', tmp + '/s.wav', sys.argv[1]], check=True)
    secs = (INTRO + 128) * 60 / BPM + 1.5
    shape = 'highpass=f=32,acompressor=threshold=-18dB:ratio=2:attack=15:release=180'
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', tmp + '/s.wav', '-t', str(secs), '-af', shape + ',ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    gain = -14 - float(log.rsplit('I:', 1)[1].split('LUFS')[0]) # one fixed gain, so the chorus stays bigger than the verse
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp + '/s.wav', '-t', str(secs), '-af', f'{shape},volume={gain:.2f}dB,alimiter=limit=0.87:level=false,afade=t=out:st={secs - 1.5}:d=1.5', '-ar', '44100', '-b:a', '160k', out], check=True)
print(out, os.path.getsize(out) // 1024, 'KB')
