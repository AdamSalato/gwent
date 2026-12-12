"use strict";
// Soundeffekte (eigene MP3s) und Hintergrundmusik (YouTube, optional) – beides getrennt abschaltbar.
(function (root) {
	const SFX_FILES = ["ally", "card", "clear", "cold", "common1", "common2", "common3", "discard", "explaining", "fog", "game_buy", "game_lose", "game_opening", "game_start", "game_win", "hero", "horn", "knockback", "lock", "med", "menu_buy", "menu_opening", "moral", "pass", "rain", "redraw", "resilience", "round_lose", "round_win", "round1_start", "scorch", "seize", "shield", "spy", "turn_me", "turn_op", "warning"];
	const cache = {};
	let unlocked = false;
	let last = { name: "", t: 0 };

	const Sound = {
		play(name, opts = {}) {
			const st = root.Store.settings;
			if (!st.sfx || !unlocked || !SFX_FILES.includes(name)) return;
			const now = performance.now();
			if (last.name === name && now - last.t < 60) return;
			last = { name, t: now };
			try {
				let base = cache[name];
				if (!base) { base = cache[name] = new Audio("sfx/" + name + ".mp3"); base.preload = "auto"; }
				const a = base.paused ? base : base.cloneNode();
				a.volume = Math.max(0, Math.min(1, (st.sfxVol / 100) * (opts.vol || 1)));
				a.currentTime = 0;
				const pr = a.play();
				if (pr && pr.catch) pr.catch(() => {});
			} catch (e) { /* ignorieren */ }
		},
		// Kurze, dezente Effekt-Sounds per Web Audio (ohne Dateien): whoosh, hit, orb, chime, zap, slash, fire, pop, stamp
		fx(name, opts = {}) {
			const st = root.Store.settings;
			if (!st.sfx || !unlocked) return;
			try {
				const ac = Sound.ac || (Sound.ac = new (root.AudioContext || root.webkitAudioContext)());
				if (ac.state === "suspended") ac.resume();
				const vol = (st.sfxVol / 100) * (opts.vol || 1) * 0.5;
				const t0 = ac.currentTime;
				const out = ac.createGain(); out.gain.value = vol; out.connect(ac.destination);
				const noise = dur => {
					const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
					const ch = b.getChannelData(0);
					for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
					const s = ac.createBufferSource(); s.buffer = b; return s;
				};
				const env = (g, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec); };
				const tone = (type, f0, f1, a, peak, dec, dest = out) => {
					const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + a + dec);
					const g = ac.createGain(); env(g, a, peak, dec); o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + a + dec + .05);
				};
				const nz = (dur, ftype, f0, f1, q, a, peak, dec) => {
					const s = noise(dur); const f = ac.createBiquadFilter(); f.type = ftype; f.Q.value = q;
					f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
					const g = ac.createGain(); env(g, a, peak, dec); s.connect(f); f.connect(g); g.connect(out); s.start(t0); s.stop(t0 + dur);
				};
				switch (name) {
					case "whoosh": nz(.24, "bandpass", 700, 2600, 1.2, .06, .5, .17); break;
					case "fire": nz(.3, "lowpass", 500, 1800, .7, .05, .6, .24); nz(.3, "bandpass", 1200, 400, 2, .08, .25, .2); break;
					case "hit": tone("sine", 160, 60, .005, .7, .16); nz(.08, "highpass", 1800, 900, .7, .002, .35, .07); break;
					case "orb": tone("sine", 520, 880, .04, .18, .22); nz(.22, "bandpass", 1500, 3000, 3, .05, .12, .16); break;
					case "pop": tone("sine", 380, 900, .004, .22, .09); tone("triangle", 900, 1400, .004, .07, .06); break;
					case "stamp": tone("sine", 120, 55, .003, .6, .22); nz(.1, "lowpass", 1200, 300, .7, .002, .4, .08); break;
					case "chime": tone("sine", 1320, 1300, .005, .22, .5); tone("sine", 1980, 1960, .005, .1, .35); break;
					case "zap": nz(.32, "highpass", 2500, 5000, .8, .003, .55, .3); tone("sawtooth", 140, 50, .003, .18, .25); break;
					case "slash": nz(.12, "bandpass", 2600, 5200, 1.5, .01, .45, .1); setTimeout(() => Sound.fx("slash2", opts), 55); break;
					case "slash2": nz(.12, "bandpass", 3000, 6000, 1.5, .01, .35, .1); break;
				}
			} catch (e) { /* ignorieren */ }
		},
		unlock() {
			if (unlocked) return;
			unlocked = true;
			Music.sync();
		}
	};

	// ---------------------------------------------------------------- Musik via YouTube
	const VIDEO = "UE9fPWy1_o4";
	const Music = {
		player: null,
		ready: false,
		loading: false,
		failed: false,
		ensure() {
			if (this.player || this.loading || this.failed) return;
			this.loading = true;
			const host = document.createElement("div");
			host.id = "yt-music";
			host.style.cssText = "position:fixed;width:1px;height:1px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
			document.body.appendChild(host);
			const prev = root.onYouTubeIframeAPIReady;
			root.onYouTubeIframeAPIReady = () => {
				if (prev) try { prev(); } catch (e) {}
				try {
					this.player = new YT.Player("yt-music", {
						videoId: VIDEO,
						playerVars: { autoplay: 0, controls: 0, loop: 1, playlist: VIDEO, rel: 0, modestbranding: 1, playsinline: 1 },
						events: {
							onReady: () => { this.ready = true; this.sync(); },
							onError: () => { this.failed = true; }
						}
					});
				} catch (e) { this.failed = true; }
			};
			const s = document.createElement("script");
			s.src = "https://www.youtube.com/iframe_api";
			s.onerror = () => { this.failed = true; this.loading = false; };
			document.head.appendChild(s);
		},
		sync() {
			const st = root.Store.settings;
			if (!unlocked) return;
			if (st.music) this.ensure();
			if (!this.ready || !this.player) return;
			try {
				this.player.setVolume(st.musicVol);
				if (st.music) this.player.playVideo(); else this.player.pauseVideo();
			} catch (e) {}
		}
	};

	root.Sound = Sound;
	root.Music = Music;
	["pointerdown", "keydown"].forEach(ev => document.addEventListener(ev, () => Sound.unlock(), { once: true, capture: true }));
})(window);
