"use strict";
// Gwent Beta: Premium-Karten (animierte Artworks als Video).
// Die Videos liegen in images/premium/<Karten-ID>.webm und werden mit tools/premium_videos.py erzeugt;
// images/premium/index.json listet die vorhandenen IDs. Fehlt eine Datei, bleibt die Karte normal.
// Standard: jede Karte mit Video läuft animiert. Karten, die im Deck bewusst normal gespielt werden sollen,
// stehen in deck.normal = [Kartenschlüssel]. Videos spielen nur, solange sie sichtbar sind.
(function (root) {
	const DIR = "images/premium/";
	const Premium = {
		ids: new Set(),
		ready: false,
		game: null,
		load() {
			if (this._p) return this._p;
			this._p = fetch(DIR + "index.json", { cache: "no-cache" })
				.then(r => (r.ok ? r.json() : []))
				.then(list => { this.ids = new Set((Array.isArray(list) ? list : list.ids || []).map(String)); })
				.catch(() => {})
				.then(() => { this.ready = true; root.dispatchEvent(new Event("premium-ready")); });
			return this._p;
		},
		// Animationen global abschaltbar (Einstellungen), z. B. für schwache Geräte
		// Nicht gesetzt = Standard: am PC an, auf Handy/Tablet aus (Akku/Leistung)
		get mobile() { try { return matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 600; } catch (e) { return false; } },
		get enabled() {
			const s = root.Store && root.Store.settings;
			const v = s ? s.premium : undefined;
			return v === true || v === false ? v : !this.mobile;
		},
		idOf(d) { return d && d.beta && !d.noArt ? String(d.artId || d.id) : null; },
		has(d) { const id = this.idOf(d); return !!id && this.ids.has(id); },
		src(d) { return DIR + this.idOf(d) + ".webm"; },
		// Im Spiel: animiert, außer der Besitzer hat die Karte in seinem Deck auf „normal“ gestellt
		forCard(card, d) {
			if (!this.enabled || !this.has(d)) return false;
			const g = this.game;
			// Jadefigur: animiert, wenn die verwandelnde Karte (Koralle / Artefaktkompression) Premium ist
			const p = card.jade ? card.jade[0] : card.owner !== undefined ? card.owner : card.holder;
			const key = card.jade ? card.jade[1] : card.key;
			const deck = g && g.deckInput && g.deckInput[p];
			return !(deck && deck.normal && deck.normal.includes(key));
		},
		// <video> als Ebene über dem normalen Bild (das Standbild bleibt als Hintergrund/Fallback)
		videoHTML(d) {
			return '<video class="pv" src="' + this.src(d) + '" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true"></video>';
		},
		attach(artEl, d) {
			if (!artEl || artEl.querySelector("video.pv")) return;
			artEl.insertAdjacentHTML("beforeend", this.videoHTML(d));
			const v = artEl.querySelector("video.pv");
			v.addEventListener("error", () => v.remove(), { once: true });
			this.watch(v);
		},
		// Nur sichtbare Videos laufen lassen (Deckbuilder-Raster, Hand, Brett) – spart Leistung
		watch(v) {
			if (v._pvw) return;
			v._pvw = true;
			v.addEventListener("error", () => v.remove(), { once: true });
			if (!this.io) {
				this.io = new IntersectionObserver(entries => {
					for (const e of entries) {
						const vid = e.target;
						if (e.isIntersecting && this.enabled) { const p = vid.play(); if (p && p.catch) p.catch(() => {}); }
						else if (!vid.paused) vid.pause();
					}
				}, { rootMargin: "120px" });
			}
			this.io.observe(v);
		},
		scan(node) {
			if (!node || node.nodeType !== 1) return;
			if (node.matches && node.matches("video.pv")) this.watch(node);
			else if (node.querySelectorAll) node.querySelectorAll("video.pv").forEach(v => this.watch(v));
		}
	};
	// Alle neu eingefügten Premium-Videos automatisch beobachten
	const start = () => {
		new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => Premium.scan(n)); }).observe(document.body, { childList: true, subtree: true });
		Premium.scan(document.body);
	};
	if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
	root.Premium = Premium;
})(window);
