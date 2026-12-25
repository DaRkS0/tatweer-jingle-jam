<script>
	import { DEFAULTS, RESERVED, keyLabel } from './logic.js';
	import { saveConfig, plays, wipePlays } from './store.js';
	import * as audio from './audio.js';
	import { PUBLIC_ADMIN_PASSWORD } from '$app/env/public';

	let { cfg = $bindable(), onclose } = $props();
	let ok = $state(false), pw = $state(''), bad = $state(false);
	let mapping = $state(-1), held = $state([false, false, false, false]);
	let count = $state(plays()), wipeAsk = $state(false);
	const FIELDS = [
		['Game timer (s)', 'timerSec', 10, 300, 1],
		['Perfect window (± ms)', 'perfectMs', 10, 200, 1],
		['Good window (± ms)', 'goodMs', 20, 300, 1],
		['Fall speed (px/s)', 'speed', 300, 1400, 10],
		['Input offset (ms, + if hits feel late)', 'offsetMs', -200, 200, 1],
		['Idle → attract (s)', 'idleSec', 5, 300, 1],
		['How-to screen (s, 0 = skip)', 'howSec', 0, 60, 1],
		['Thank-you screen (s)', 'thanksSec', 3, 60, 1]
	];

	function submit() { if (pw === PUBLIC_ADMIN_PASSWORD) ok = true; else { bad = true; pw = ''; } }
	function close() {
		for (const [, k, min, max] of FIELDS) cfg[k] = Math.min(max, Math.max(min, Number.isFinite(+cfg[k]) && cfg[k] !== null && cfg[k] !== '' ? +cfg[k] : DEFAULTS[k]));
		if (cfg.goodMs < cfg.perfectMs) cfg.goodMs = cfg.perfectMs;
		saveConfig($state.snapshot(cfg)); onclose();
	}
	function onkey(e) {
		if (e.code === 'Escape') { e.preventDefault(); if (mapping >= 0) mapping = -1; else if (ok) close(); else onclose(); return; }
		if (!ok) return;
		const lane = cfg.keys.indexOf(e.code);
		if (mapping >= 0) {
			e.preventDefault();
			if (RESERVED.includes(e.code) || /^(Shift|Control|Alt|Meta)/.test(e.code)) return;
			if (lane >= 0) cfg.keys[lane] = cfg.keys[mapping]; // key already used by another lane: swap
			cfg.keys[mapping] = e.code; mapping = -1;
		} else if (lane >= 0 && document.activeElement?.tagName !== 'INPUT') held[lane] = true;
	}
	const onkeyup = (e) => { const lane = cfg.keys.indexOf(e.code); if (lane >= 0) held[lane] = false; };
	function wipe() { if (!wipeAsk) { wipeAsk = true; setTimeout(() => (wipeAsk = false), 5000); return; } wipePlays(); count = plays(); wipeAsk = false; }
	const reset = () => { Object.assign(cfg, structuredClone(DEFAULTS)); audio.setVolume(cfg.volume); };
	async function testSound() { await audio.init(cfg.volume).catch(() => {}); audio.bell('G4'); }
</script>

<svelte:window onkeydown={onkey} {onkeyup} />

<div class="screen adm" data-screen="admin">
	<h1>Admin</h1>
	<div class="sub">JINGLE JAM · TATWEER MISR CHRISTMAS 2026</div>
	{#if !ok}
		<div class="card"><h3>Password</h3>
			<form class="pw" onsubmit={(e) => { e.preventDefault(); submit(); }}>
				<!-- svelte-ignore a11y_autofocus -->
				<input type="password" bind:value={pw} autofocus aria-label="Admin password" />
				<button class="btn" type="submit">Open</button>
			</form>
			{#if bad}<div class="sub err">Wrong password</div>{/if}
			<div class="sub">Enter to open · Esc to cancel</div>
		</div>
	{:else}
		<div class="card"><h3>Buttons</h3>
			<div class="keys">
				{#each cfg.keys as k, i}
					<button class={['kb', 'l' + i, { on: held[i], map: mapping === i }]} onclick={() => (mapping = i)}>
						<span>Lane {i + 1}</span><b>{mapping === i ? 'Press…' : keyLabel(k)}</b>
					</button>
				{/each}
			</div>
			<div class="sub">Click a lane, then press the Arduino button (or key) for it · pressing a mapped button lights its lane · Esc cancels</div>
		</div>
		<div class="card"><h3>Game</h3>
			{#each FIELDS as [label, k, min, max, step]}
				<label class="fr"><span>{label}</span><input type="number" {min} {max} {step} bind:value={cfg[k]} aria-label={label} /></label>
			{/each}
			<label class="fr"><span>Show "score to beat" on the start screen (kept until the app restarts)</span><input type="checkbox" bind:checked={cfg.best} style="width:44px;height:44px" /></label>
			<label class="fr"><span>Volume {Math.round(cfg.volume * 100)}%</span>
				<input type="range" min="0" max="1" step="0.05" bind:value={cfg.volume} oninput={() => audio.setVolume(cfg.volume)} aria-label="Volume" />
				<button class="btn g" onclick={testSound}>Test</button></label>
		</div>
		<div class="card"><h3>Stats</h3>
			<div class="fr"><span>Games played on this machine</span><b class="n" data-testid="plays">{count}</b></div>
			<div class="row"><button class="btn danger" onclick={wipe}>{wipeAsk ? 'Press again to reset' : 'Reset play count'}</button>
				<button class="btn g" onclick={reset}>Restore defaults</button></div>
		</div>
		<button class="btn save" onclick={close}>Save &amp; close</button>
		<div class="sub" style="text-align:center">No personal data stored · Esc = save &amp; close</div>
	{/if}
</div>
