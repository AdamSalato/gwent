"use strict";
// Einstellungen, eigene Decks und Statistiken im localStorage
(function (root) {
	const KEY = "gwent.v4.";
	const DEFAULT_SETTINGS = {
		name: "",
		music: true,
		musicVol: 35,
		sfx: true,
		sfxVol: 70,
		speed: "normal",
		aiLevel: "normal",
		confirmPass: true,
		lastDeck: "starter:0",
		opDeck: "random"
	};
	function load(k, fallback) {
		try {
			const v = localStorage.getItem(KEY + k);
			return v ? JSON.parse(v) : fallback;
		} catch (e) { return fallback; }
	}
	function save(k, v) {
		try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* Speicher voll / privat */ }
	}

	const Store = {
		settings: Object.assign({}, DEFAULT_SETTINGS, load("settings", {})),
		saveSettings() { save("settings", this.settings); },
		set(k, v) { this.settings[k] = v; this.saveSettings(); },

		decks: load("decks", []),
		saveDecks() { save("decks", this.decks); },
		newId() { return "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
		upsertDeck(deck) {
			if (!deck.id) deck.id = this.newId();
			deck.updated = Date.now();
			const i = this.decks.findIndex(d => d.id === deck.id);
			if (i >= 0) this.decks[i] = deck; else this.decks.push(deck);
			this.saveDecks();
			return deck;
		},
		deleteDeck(id) {
			this.decks = this.decks.filter(d => d.id !== id);
			this.saveDecks();
		},

		// Alle wählbaren Decks: Starter + eigene
		allDecks() {
			const starters = (root.premade_deck || []).map((d, i) => ({
				ref: "starter:" + i,
				starter: true,
				title: d.title.replace(/^[^-]+ - /, ""),
				fullTitle: d.title,
				description: d.description || "",
				faction: d.faction,
				leader: d.leader,
				cards: d.cards.map(c => [c[0], Number(c[1])])
			}));
			const own = this.decks.map(d => Object.assign({ ref: "own:" + d.id, starter: false, fullTitle: d.title }, d));
			return starters.concat(own);
		},
		getDeck(ref) {
			return this.allDecks().find(d => d.ref === ref) || this.allDecks()[0];
		},

		stats: load("stats", { ai: [0, 0, 0], online: [0, 0, 0], streak: 0, best: 0 }),
		addResult(mode, res) {
			// res: 0 = Sieg, 1 = Niederlage, 2 = Unentschieden
			const st = this.stats;
			if (!st[mode]) st[mode] = [0, 0, 0];
			st[mode][res]++;
			if (res === 0) { st.streak++; st.best = Math.max(st.best, st.streak); } else st.streak = 0;
			save("stats", st);
		}
	};
	root.Store = Store;
})(window);
