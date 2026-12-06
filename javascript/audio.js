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
