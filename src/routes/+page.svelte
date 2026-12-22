<script>
	import { onMount } from 'svelte';
	import Admin from '../lib/Admin.svelte';
	import { chart, expired, judge, applyGrade, newStats, laneOf, keyLabel, songLength, SONG, BPM, LEAD } from '../lib/logic.js';
	import { loadConfig, addPlay } from '../lib/store.js';
	import * as audio from '../lib/audio.js';

	const HIT_Y = 1420, FIELD_Y = 340; // hit line / playfield top, stage px (design/DESIGN.md)
	const BEATS = SONG.at(-1).beat + SONG.at(-1).beats;
	const END_T = songLength() + 1; // song seconds
	const GRADE = { perfect: 'Perfect!', good: 'Good', miss: 'Miss' };
	const MODS = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock'];

	let cfg = $state(loadConfig());
	let scr = $state('attract'); // attract | count | game | thanks
	let admin = $state(false), scale = $state(1);
	let n = $state(3), now = $state(-LEAD), left = $state(0);
	let stats = $state(newStats()), fb = $state({ grade: '', id: 0 });
	let notes = $state.raw([]), pressed = $state([false, false, false, false]), flash = $state([-9, -9, -9, -9]);
	let timers = [], raf = 0, lastInput = 0, thanksAt = 0, hold;

	const clear = () => { timers.forEach((x) => { clearTimeout(x); clearInterval(x); }); timers = []; cancelAnimationFrame(raf); audio.stop(); };
	const goAttract = () => { clear(); scr = 'attract'; };

	async function countdown() {
		scr = 'count'; n = 3; stats = newStats(); fb = { grade: '', id: 0 };
		try { await audio.init(cfg.volume); } catch (e) { console.error('audio', e); goAttract(); return; } // kiosk: never hang on a dead audio device
		const iv = setInterval(() => { if (--n <= 0) { clearInterval(iv); play(); } }, 1000);
		timers.push(iv);
	}
	function play() {
		notes = chart(); flash = [-9, -9, -9, -9]; scr = 'game'; now = -LEAD; left = cfg.timerSec; lastInput = performance.now(); addPlay();
		audio.start(LEAD);
		const tick = () => {
			const t = audio.songTime();
			now = t; left = Math.max(0, cfg.timerSec - (t + LEAD));
			audio.schedule(BPM, BEATS);
			for (const i of expired(notes, t, cfg)) { notes[i].hit = 'miss'; grade('miss'); }
			if (left <= 0 || t > END_T) return end();
			if (performance.now() - lastInput > cfg.idleSec * 1000) return goAttract(); // walked away mid-song
			raf = requestAnimationFrame(tick);
		};
		tick();
	}
	function grade(g) { stats = applyGrade(stats, g); fb = { grade: g, id: fb.id + 1 }; }
	function end() {
		clear(); scr = 'thanks'; thanksAt = performance.now(); left = cfg.thanksSec;
		const iv = setInterval(() => { if (--left <= 0) goAttract(); }, 1000);
		timers.push(iv);
	}

	function hit(lane, e) {
		pressed[lane] = true;
		// event time, not handler time: subtract how long the event waited in the queue
		const t = audio.songTime() - (performance.now() - e.timeStamp) / 1000 - cfg.offsetMs / 1000;
		const r = judge(notes, lane, t, cfg);
		if (!r) return;
		notes[r.i].hit = r.grade; flash[lane] = now;
		audio.bell(notes[r.i].note, r.grade === 'perfect' ? 1 : 0.8);
		grade(r.grade);
	}

	function openAdmin() { clear(); scr = 'attract'; admin = true; }
	function onkey(e) {
		if (admin) return;
		if (e.code === 'PageDown' || (e.ctrlKey && e.shiftKey && e.code === 'KeyA')) { e.preventDefault(); openAdmin(); return; }
		if (MODS.includes(e.code)) return;
		e.preventDefault();
		if (e.repeat) return;
		lastInput = performance.now();
		const lane = laneOf(e.code, cfg.keys);
		if (scr === 'attract') countdown();
		else if (scr === 'game' && lane >= 0) hit(lane, e);
		else if (scr === 'thanks' && performance.now() - thanksAt > 3000) goAttract();
	}
	function onkeyup(e) { const lane = laneOf(e.code, cfg.keys); if (lane >= 0) pressed[lane] = false; }
	// backup admin entry: 3 s long-press on the top-left corner
	const holdStart = () => { clearTimeout(hold); hold = setTimeout(openAdmin, 3000); };
	const holdEnd = () => clearTimeout(hold);

	onMount(() => {
		const fit = () => (scale = Math.min(innerWidth / 1080, innerHeight / 1920));
		fit(); addEventListener('resize', fit);
		navigator.storage?.persist?.();
		return () => removeEventListener('resize', fit);
	});
	$effect(() => { document.documentElement.classList.toggle('adm-open', admin); });

	const flakeY = (x) => HIT_Y - FIELD_Y - (x.t - now) * cfg.speed; // flake centre, playfield px
	const visible = $derived(notes.map((x, i) => ({ ...x, i, y: flakeY(x) })).filter((x) => x.y > -100 && x.y < 1320 && x.hit !== 'perfect' && x.hit !== 'good'));
	const lit = (lane) => pressed[lane] || now - flash[lane] < 0.12;
	const mmss = (sec) => { const c = Math.ceil(sec); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
	const snow = Array.from({ length: 46 }, (_, i) => ({ x: (i * 37) % 100, s: 4 + (i % 5) * 3, d: 9 + (i % 7) * 2.3, dl: -((i * 1.7) % 16), o: 0.25 + (i % 4) * 0.15 }));
</script>

<svelte:window onkeydown={onkey} {onkeyup} />

{#snippet buttons(labels)}
	{#each [0, 1, 2, 3] as lane}
		<div class={['lbtn', 'l' + lane, { on: scr === 'game' && lit(lane) }]} style="left:{104.5 + lane * 225}px"><img src="/skin/icon-{lane}.svg" alt="" /></div>
		{#if labels}<div class="lbtn-label" style="left:{104.5 + lane * 225}px">BUTTON {lane + 1}</div>{/if}
	{/each}
{/snippet}

<div id="stage" style="transform:translate(-50%,-50%) scale({scale})">
	{#if admin}
		<Admin bind:cfg onclose={() => { admin = false; goAttract(); }} />
	{:else}
		<div class="screen {scr}" data-screen={scr}>
			<div class="bg"></div>
			<div class="snow" aria-hidden="true">{#each snow as f}<i style="left:{f.x}%;width:{f.s}px;height:{f.s}px;animation-duration:{f.d}s;animation-delay:{f.dl}s;opacity:{f.o}"></i>{/each}</div>
			<img class={['logo', { sm: scr === 'game' || scr === 'count' }]} src="/skin/logo.svg" alt="Tatweer Misr" />

			{#if scr === 'attract'}
				<div class="abs center" style="top:300px"><div class="eyebrow">Christmas 2026</div>
					<div class="display" style="font-size:240px;margin-top:36px">Jingle<br /><span class="o">Jam</span></div>
					<div class="body" style="margin-top:48px">Catch every snowflake.<br />Play the tune.</div></div>
				{#each [[110, 1120, 10, 1], [330, 1240, -15, 0.8], [590, 1100, 20, 1.1], [800, 1210, -8, 0.9]] as [x, y, r, k], lane}
					<img class="flake l{lane} deco" src="/skin/flake-{lane}.svg" alt="" style="left:{x}px;top:{y}px;transform:rotate({r}deg) scale({k})" />
				{/each}
				<div class="cta" style="top:1340px">Press any button<br /><span class="o">to start</span></div>
				{@render buttons(false)}
				<div class="footer"><b>Merry Christmas</b> · Tatweer Misr</div>
			{:else if scr === 'count'}
				<div class="abs center" style="top:300px"><div class="eyebrow">Get ready</div></div>
				<div class="lanes">{#each [0, 1, 2, 3] as lane}<div class="lane l{lane}"></div>{/each}</div><div class="hitline"></div>
				<div class="ring"></div>
				<div class="countnum" data-testid="count">{n}</div>
				<div class="abs center body" style="top:1180px">Fingers on the buttons</div>
				{@render buttons(false)}
			{:else if scr === 'game'}
				<div class="pill" style="left:90px;width:470px"><small>Score</small><strong data-testid="score">{stats.score.toLocaleString('en-US')}</strong></div>
				<div class="pill r" style="right:90px;width:350px"><small>Time</small><strong class="o" data-testid="timer">{mmss(left)}</strong></div>
				<div class="timerbar" style="left:90px;right:90px;top:316px"><i style="width:{(left / cfg.timerSec) * 100}%"></i></div>
				<div class="lanes">
					{#each [0, 1, 2, 3] as lane}
						<div class={['lane', 'l' + lane, { on: lit(lane) }]}>
							{#each visible.filter((x) => x.lane === lane) as x (x.i)}
								<img class={['flake', 'l' + lane, { missed: x.hit === 'miss' }]} src="/skin/flake-{lane}.svg" alt="" style="transform:translateY({x.y - 84}px)" />
							{/each}
						</div>
					{/each}
				</div>
				{#if stats.combo > 1}<div class="combo"><b>x{stats.combo}</b><span>COMBO</span></div>{/if}
				<div class="hitline"></div>
				{#each [0, 1, 2, 3] as lane}{#if now - flash[lane] < 0.15}<div class="burst l{lane}" style="left:{90 + lane * 225}px"></div>{/if}{/each}
				{#key fb.id}{#if fb.grade}<div class="fb {fb.grade}" data-testid="judge">{GRADE[fb.grade]}</div>{/if}{/key}
				{@render buttons(true)}
			{:else if scr === 'thanks'}
				<div class="abs center" style="top:290px"><div class="eyebrow">Merry Christmas</div>
					<div class="display" style="font-size:150px;margin-top:36px">Thank you<br />for playing!</div></div>
				<div class="scard center" style="top:850px;height:640px">
					<div class="lbl">YOUR SCORE</div>
					<div class="score-big" data-testid="final">{stats.score.toLocaleString('en-US')}</div>
					<div class="stats"><span class="g">{stats.perfect} Perfect</span><span class="i">{stats.good} Good</span><span class="m">{stats.miss} Miss</span></div>
					<div class="best">Best combo x{stats.maxCombo}</div>
				</div>
				<div class="abs center body" style="top:1580px">See you at Tatweer Misr in 2027</div>
				<div class="timerbar" style="top:1740px;left:240px;right:240px"><i class="grey" style="width:{(left / cfg.thanksSec) * 100}%"></i></div>
				<div class="abs center ret">RETURNING TO START…</div>
			{/if}
		</div>
	{/if}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="corner" onpointerdown={holdStart} onpointerup={holdEnd} onpointerleave={holdEnd} onpointercancel={holdEnd}></div>
</div>
