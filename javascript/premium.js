"use strict";
// Gwent Beta: Premium-Karten (animierte Artworks als Video).
// Die Videos liegen in images/premium/<Karten-ID>.webm und werden mit tools/premium_videos.py erzeugt;
// images/premium/index.json listet die vorhandenen IDs. Fehlt eine Datei, bleibt die Karte normal.
// Welche Karten eines Decks als Premium gespielt werden, steht im Deck (deck.premium = [Kartenschlüssel]).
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
		get enabled() { const s = root.Store && root.Store.settings; return !s || s.premium !== false; },
		idOf(d) { return d && d.beta && !d.noArt ? String(d.id) : null; },
		has(d) { const id = this.idOf(d); return !!id && this.ids.has(id); },
		src(d) { return DIR + this.idOf(d) + ".webm"; },
		// Im Spiel: Karte ist Premium, wenn ihr Schlüssel im Deck ihres Besitzers als Premium markiert ist
		forCard(card, d) {
			const g = this.game;
			if (!this.enabled || !g || !g.deckInput || !this.has(d)) return false;
			const p = card.owner !== undefined ? card.owner : card.holder;
			const deck = g.deckInput[p];
			return !!(deck && deck.premium && deck.premium.includes(card.key));
		},
		// <video> als Ebene über dem normalen Bild (das Standbild bleibt als Hintergrund/Fallback)
		videoHTML(d) {
			return '<video class="pv" src="' + this.src(d) + '" muted loop autoplay playsinline preload="auto" disablepictureinpicture aria-hidden="true"></video>';
		},
		attach(artEl, d) {
			if (!artEl || artEl.querySelector("video.pv")) return;
			artEl.insertAdjacentHTML("beforeend", this.videoHTML(d));
			const v = artEl.querySelector("video.pv");
			v.addEventListener("error", () => v.remove(), { once: true });
			const p = v.play && v.play();
			if (p && p.catch) p.catch(() => {});
		}
	};
	root.Premium = Premium;
})(window);
