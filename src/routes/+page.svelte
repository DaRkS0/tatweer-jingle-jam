<script>
	import { onMount } from 'svelte';
	import Admin from '../lib/Admin.svelte';
	import { chart, expired, judge, applyGrade, newStats, rating, laneOf, songLength, SONG, BPM, LEAD, INTRO_BEATS, RUSH_SEC } from '../lib/logic.js';
	import { loadConfig, addPlay } from '../lib/store.js';
	import * as audio from '../lib/audio.js';
	import { preload, startOffline } from '../lib/preload.js';
	import { W, H, C, GAME, DEMO, laneX, loadStage, drawSnow, drawField, drawFx, hitFx, burst, confetti, clearFx } from '../lib/stage.js';

	const MODS = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock'];
	const STEPS = [['Snowflakes fall', 'down four strings'], ['Hit the matching button', 'when a flake reaches its ring'], ['Keep the combo going', 'until the song ends']];
	const fmt = (n) => Math.round(n).toLocaleString('en-US');
	const mmss = (s) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

	let cfg = $state(loadConfig());
	let scr = $state('attract'); // attract | how | count | game | thanks
	let ready = false; // no input until everything is loaded
	let admin = $state(false), scale = $state(1);
	let n = $state(3), left = $state(0), shownScore = $state(0), best = $state(0), newBest = $state(false);
	let stats = $state.raw(newStats()), banner = $state.raw({ text: '', sub: '', id: 0 }), tried = $state([false, false, false, false]);
	let pressed = $state([false, false, false, false]);
	let canvas, notes = [], timers = [], lastInput = 0, thanksAt = 0, howAt = 0, rushEnd = 0, hold, now = 0, demoT = 0, songEnd = 0, shake = 0;
	const result = $derived(rating(stats));

	const clear = () => { timers.forEach((x) => { clearTimeout(x); clearInterval(x); }); timers = []; };
	const every = (fn, ms) => timers.push(setInterval(fn, ms));
	function goAttract() { clear(); audio.stop(); clearFx(); pressed = [false, false, false, false]; scr = 'attract'; }

	async function begin() {
		await audio.init(cfg.volume);
		if (cfg.howSec > 0) { clear(); scr = 'how'; howAt = performance.now(); tried = [false, false, false, false]; demoT = 0; notes = demoNotes(); }
		else countdown();
	}
	// how-to demo: a few flakes on a loop that the screen plays by itself
	const demoNotes = () => [[1, 0], [1.6, 1], [2.2, 2], [2.8, 3], [3.4, 1]].map(([t, lane]) => ({ t, lane, hit: null, gold: false, pair: false }));

	function countdown() {
		clear(); clearFx(); scr = 'count'; n = 3; stats = newStats(); notes = []; audio.tick();
		every(() => { if (--n <= 0) play(); else audio.tick(); }, 900);
	}
	function play() {
		clear(); notes = chart(SONG, BPM, cfg.timerSec); songEnd = notes.at(-1).t + 2.5; scr = 'game'; left = cfg.timerSec; rushEnd = 0; banner = { text: '', sub: '', id: 0 };
		lastInput = performance.now(); addPlay(); audio.start({ lead: LEAD, intro: (INTRO_BEATS * 60) / BPM, length: songLength(), until: cfg.timerSec - LEAD });
	}
	function end() {
		clear(); scr = 'thanks'; thanksAt = performance.now(); shownScore = 0; clearFx();
		newBest = cfg.best && stats.score > best; best = Math.max(best, stats.score);
		audio.stop(1.5); // the last chord rings out under the score
		if (result.stars > 1) confetti();
	}

	function say(text, sub = '') { banner = { text, sub, id: banner.id + 1 }; }
	function grade(lane, g, gold) {
		const was = stats;
		stats = applyGrade(stats, g, gold);
		hitFx(GAME, lane, g, gold);
		if (g === 'miss') { if (was.combo >= 10) shake = 1; }
		else if ([10, 25, 50, 75, 100, 150].includes(stats.combo)) say(`${stats.combo} combo`, 'Keep it going');
		if (stats.fill >= 1 && !stats.rush) {
			stats = { ...stats, rush: true, rushes: stats.rushes + 1 }; rushEnd = now + RUSH_SEC;
			say('Jingle rush', 'Double points');
			for (let i = 0; i < 4; i++) burst(laneX(GAME, i), GAME.hy, { gold: true, n: 26, power: 1.6 });
		}
	}
	function hit(lane, e) {
		// event time, not handler time: subtract how long the event waited in the queue
		const t = audio.songTime() - (performance.now() - e.timeStamp) / 1000 - cfg.offsetMs / 1000;
		const r = judge(notes, lane, t, cfg);
		if (!r) return;
		const x = notes[r.i]; x.hit = r.grade;
		grade(lane, r.grade, x.gold);
	}

	function frame(c, dt) {
		const p = performance.now(), sec = p / 1000;
		c.setTransform(1, 0, 0, 1, 0, 0);
		if (scr === 'game') {
			now = audio.songTime(); left = Math.max(0, cfg.timerSec - (now + LEAD));
			for (const i of expired(notes, now, cfg)) { notes[i].hit = 'miss'; grade(notes[i].lane, 'miss', false); }
			if (stats.rush && now > rushEnd) { stats = { ...stats, rush: false, fill: 0 }; }
			if (left <= 0 || now > songEnd) end();
			else if (p - lastInput > cfg.idleSec * 1000) goAttract(); // walked away mid-song
		}
		drawSnow(c, sec, dt, scr === 'thanks' ? C.deep : C.ox, scr === 'game' && stats.rush ? 7 : 1);
		if (shake > 0) { shake = Math.max(0, shake - dt * 4); c.translate(Math.sin(sec * 90) * 9 * shake, 0); }
		const beat = (((now * BPM) / 60) % 1 + 1) % 1;
		if (scr === 'game') drawField(c, GAME, { t: now, speed: cfg.speed, notes, pressed, rush: stats.rush, beat });
		else if (scr === 'count') drawField(c, { ...GAME, top: 0 }, { t: sec, speed: 1, notes: [], pressed, rush: false, beat: 1 });
		else if (scr === 'how') {
			demoT += dt; if (demoT > 4.4) { demoT = 0; notes = demoNotes(); }
			const auto = [...pressed];
			for (const x of notes) { if (!x.hit && demoT >= x.t) { x.hit = 'perfect'; hitFx(DEMO, x.lane, 'perfect', false); } if (demoT >= x.t && demoT < x.t + 0.16) auto[x.lane] = true; }
			drawField(c, DEMO, { t: demoT, speed: 520, notes, pressed: auto, rush: false, beat: 1 });
			if (p - howAt > cfg.howSec * 1000) countdown();
		} else if (scr === 'thanks') {
			shownScore = stats.score * Math.min(1, 1 - (1 - Math.min(1, (p - thanksAt) / 1400)) ** 3);
			if (p - thanksAt > cfg.thanksSec * 1000) goAttract();
		}
		drawFx(c, dt);
	}

	function openAdmin() { goAttract(); admin = true; }
	function onkey(e) {
		if (admin || !ready) return;
		if (e.code === 'PageDown' || (e.ctrlKey && e.shiftKey && e.code === 'KeyA')) { e.preventDefault(); openAdmin(); return; }
		if (MODS.includes(e.code)) return;
		e.preventDefault();
		if (e.repeat) return;
		press(laneOf(e.code, cfg.keys), e);
	}
	// one button press, from the USB buttons, a keyboard or a touch on a lane
	function press(lane, e) {
		lastInput = performance.now();
		if (lane >= 0) pressed[lane] = true;
		if (scr === 'attract') begin();
		else if (scr === 'how' && performance.now() - howAt > 400) {
			if (lane < 0) return countdown();
			audio.click(); burst(laneX(DEMO, lane), DEMO.hy, { n: 14 });
			tried[lane] = true;
			if (tried.every(Boolean)) timers.push(setTimeout(() => scr === 'how' && countdown(), 450));
		} else if (scr === 'game' && lane >= 0) hit(lane, e);
		else if (scr === 'thanks' && performance.now() - thanksAt > 3000) goAttract();
	}
	function onkeyup(e) { const lane = laneOf(e.code, cfg.keys); if (lane >= 0) pressed[lane] = false; }
	// touch or mouse: each lane is a button (for testing on a phone or a touch screen)
	const touches = new Map();
	function ontouch(e) {
		if (admin || !ready || e.target.closest('.corner')) return;
		const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / scale, f = scr === 'how' ? DEMO : GAME;
		const lane = x >= f.x && x < f.x + f.w ? Math.floor((x - f.x) / (f.w / 4)) : -1;
		if (lane >= 0) touches.set(e.pointerId, lane);
		press(lane, e);
	}
	function onlift(e) {
		if (scr !== 'game' && !admin) audio.init(cfg.volume); // iPhones only unlock sound when the finger lifts
		if (touches.has(e.pointerId)) { pressed[touches.get(e.pointerId)] = false; touches.delete(e.pointerId); }
	}
	// backup admin entry: 3 s long-press on the top-left corner
	const holdStart = () => { clearTimeout(hold); hold = setTimeout(openAdmin, 3000); };
	const holdEnd = () => clearTimeout(hold);

	onMount(() => {
		const fit = () => (scale = Math.min(innerWidth / W, innerHeight / H));
		fit(); addEventListener('resize', fit);
		const c = canvas.getContext('2d', { alpha: false });
		let raf = 0, prev = performance.now();
		const loop = (p) => { const dt = Math.min(0.05, Math.max(0, (p - prev) / 1000)); prev = p; if (!admin) frame(c, dt); raf = requestAnimationFrame(loop); };
		audio.load();
		Promise.all([preload(), loadStage()]).then(() => { ready = true; startOffline(() => scr === 'attract' && !admin); });
		raf = requestAnimationFrame(loop);
		// QA hook
		window.__jj = () => ({ scr, now: audio.songTime(), left, stats, notes, best, music: audio.playing() });
		return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); clear(); };
	});
</script>

<svelte:window onkeydown={onkey} {onkeyup} onpointerup={onlift} onpointercancel={onlift} onblur={() => (pressed = [false, false, false, false])} />

{#snippet star(x, y, s, d = 0)}<svg class="star" viewBox="-50 -50 100 100" style="left:{x - s / 2}px;top:{y - s / 2}px;width:{s}px;animation-delay:{d}s"><path d="M0-50Q5-5 50 0 5 5 0 50-5 5-50 0-5-5 0-50Z" /></svg>{/snippet}
{#snippet pic(name, x, y, w, cls = '')}<img src="/skin/{name}.webp" alt="" class={['abs', cls]} style="left:{x}px;top:{y}px;width:{w}px" />{/snippet}
{#snippet logo(y, w)}<img src="/skin/logo.svg" alt="Tatweer Misr" class="abs" style="left:{960 - w / 2}px;top:{y}px;width:{w}px" />{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div id="stage" onpointerdown={ontouch} style="transform:translate(-50%,-50%) scale({scale})" data-screen={admin ? 'admin' : scr}>
	<canvas bind:this={canvas} width={W} height={H} class="abs" style="left:0;top:0"></canvas>
	{#if scr === 'attract'}
		<div class="frame"><i class="h t"></i><i class="h b"></i><i class="v l"></i><i class="v r"></i>
			{#each ['tr', 'tl', 'br', 'bl'] as k}<span class="corner-img {k}"><img src="/skin/corner.webp" alt="" /></span>{/each}</div>
		{@render pic('flakeDusty', 110, 560, 300, 'spin')}{@render pic('flakeDusty', 1500, 170, 230, 'spin rev')}{@render pic('flakeDusty', 1380, 420, 90, 'spin')}{@render pic('flakeDusty', 470, 330, 84, 'spin rev')}
		{@render pic('hollyTL', 0, 0, 430)}{@render pic('hollyBR', 1480, 634, 440)}
		{@render logo(118, 330)}
		<h1 class="abs center thin" style="top:238px;font-size:170px;letter-spacing:.06em">Jingle</h1>
		<h1 class="abs center fat cream" style="top:396px;font-size:330px">Jam</h1>
		<div class="abs center cta" style="top:732px">Press any button to start</div>
		{#each [0, 1, 2, 3] as i}<div class="ring" style="left:{690 + i * 180 - 69}px;animation-delay:{i * 0.45}s"><img src="/skin/flakeDusty.webp" alt="" /></div>{/each}
		{@render star(420, 560, 54)}{@render star(1520, 610, 60, 0.7)}{@render star(610, 220, 30, 1.2)}{@render star(1330, 330, 34, 0.4)}
		{#if cfg.best && best}<div class="abs center" style="top:972px;font-size:30px;font-weight:700">Score to beat: {fmt(best)}</div>{/if}
	{:else if scr === 'how'}
		<div class="abs" style="left:1160px;top:0;width:760px;height:1080px;background:var(--cream)"><i class="sv" style="left:0;top:0;height:1080px;width:28px"></i></div>
		<div class="abs ink" style="left:1262px;top:0">
			<h1 class="abs thin" style="top:120px;font-size:84px;letter-spacing:.04em">How to</h1><h1 class="abs fat" style="top:200px;font-size:150px">Play</h1>
			{#each STEPS as [h, s], i}<b class="abs fat" style="top:{424 + i * 165}px;font-size:104px">{i + 1}</b>
				<div class="abs" style="left:102px;top:{430 + i * 165}px;font-size:37px;font-weight:700;line-height:1">{h}</div><div class="abs" style="left:102px;top:{486 + i * 165}px;font-size:31px;font-weight:600;line-height:1">{s}</div>{/each}
		</div>
		{@render pic('hollyBR', 1712, 872, 208)}
		<div class="abs trybar" data-testid="try"><span>Try all four buttons to begin</span>{#each tried as ok}<i class={{ ok }}></i>{/each}</div>
	{:else if scr === 'count'}
		{@render pic('hollyTL', 0, 0, 400)}{@render pic('hollyTL', 1520, 0, 400, 'flip')}
		<svg class="abs" viewBox="0 0 400 400" style="left:640px;top:120px;width:640px" aria-hidden="true"><g fill="none" stroke="#CC8469" stroke-width="2"><circle cx="200" cy="200" r="197" fill="#5C040D" stroke-width="3" /><circle cx="200" cy="200" r="184" /><circle cx="200" cy="200" r="150" /><circle cx="200" cy="200" r="142" /></g>
			<g class="dots">{#each Array(48) as _, i}<circle cx={200 + 168 * Math.cos((i * Math.PI) / 24)} cy={200 + 168 * Math.sin((i * Math.PI) / 24)} r={i % 6 ? 2.2 : 5} fill={i % 6 ? '#CC8469' : '#FAE2B5'} />{/each}</g></svg>
		<h1 class="abs center thin" style="top:318px;font-size:44px;letter-spacing:.06em">Get ready</h1>
		{#key n}<div class="abs center fat cream pop" style="top:352px;font-size:280px" data-testid="count">{n}</div>{/key}
		{@render pic('bow', 875, 790, 170)}
		<div class="abs pill" style="top:1002px">Hands on the buttons</div>
	{:else if scr === 'game'}
		<div class="hud">
			<div style="left:60px"><small>Score</small><b data-testid="score">{fmt(stats.score)}</b></div>
			<div style="left:430px;width:300px" class={{ on: stats.rush }}><small>{stats.rush ? 'Jingle rush ×2' : 'Jingle rush'}</small><span class="meter"><i class={{ run: stats.rush }} style={stats.rush ? `animation-duration:${RUSH_SEC}s` : `transform:scaleX(${stats.fill})`}></i></span></div>
			<div style="left:1190px;width:240px;text-align:center"><small>Combo</small>{#key stats.combo}<b class="bump">x{stats.combo}</b>{/key}</div>
			<div style="right:60px;text-align:right"><small>Time</small><b data-testid="timer" class={{ hurry: left <= 10 }}>{mmss(left)}</b></div>
		</div>
		{@render logo(44, 300)}
		{@render pic('bow', 875, 785, 170)}{@render pic('pL', -14, 948, 160)}{@render pic('pR', 1770, 948, 164)}
		{#key banner.id}{#if banner.text}<div class={['abs center banner', { big: banner.text === 'Jingle rush' }]}><div class="fat cream">{banner.text}</div><div class="thin">{banner.sub}</div></div>{/if}{/key}
	{:else if scr === 'thanks'}
		{@render pic('hollyTL', 0, 0, 370)}{@render pic('flakeDusty', 1580, 60, 200, 'spin')}{@render pic('flakeDusty', 1450, 190, 80, 'spin rev')}
		{@render logo(66, 300)}
		<h1 class="abs center thin" style="top:172px;font-size:104px;letter-spacing:.05em">Thank you</h1><h1 class="abs center fat" style="top:272px;font-size:116px">For playing</h1>
		<div class="abs ink band"><i class="sh" style="top:-12px"></i><i class="sh" style="bottom:-10px"></i>
			<div class="abs" style="left:200px;top:46px;font-size:40px;font-weight:700">Your score{#if newBest}<em>New best!</em>{/if}</div>
			<div class="abs fat" style="left:192px;top:86px;font-size:196px;letter-spacing:-.02em" data-testid="final">{fmt(shownScore)}</div>
			<div class="abs rate" style="left:1010px;top:36px;width:720px" data-testid="rating">{#each [1, 2, 3] as i}<svg viewBox="-50 -50 100 100" class={{ off: i > result.stars }} style="animation-delay:{0.5 + i * 0.25}s"><path d="M0-50Q5-5 50 0 5 5 0 50-5 5-50 0-5-5 0-50Z" /></svg>{/each}<span>{result.title}</span></div>
			{#each [[stats.perfect, 'perfect'], [stats.good, 'good'], [stats.miss, 'missed'], [stats.maxCombo, 'best combo']] as [v, l], i}<div class="abs" style="left:{980 + i * 195}px;top:126px;width:195px;text-align:center"><b class="fat" style="font-size:92px">{v}</b><div style="font-size:30px;font-weight:600;margin-top:14px">{l}</div></div>{/each}
		</div>
		{@render pic('bow', 150, 806, 230)}<img src="/skin/lockup.svg" alt="It's giving Christmas" class="abs" style="left:740px;top:820px;width:440px" />{@render pic('postmark', 1490, 812, 380)}
		<div class="abs center" style="top:1000px;font-size:32px;font-weight:600">See you in 2027</div>
	{/if}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="corner" onpointerdown={holdStart} onpointerup={holdEnd} onpointerleave={holdEnd} onpointercancel={holdEnd}></div>
	{#if admin}<Admin bind:cfg onclose={() => (admin = false)} />{/if}
</div>
