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
		edition: "classic",
		lastDeckBy: { classic: "starter:classic:0", extended: "starter:extended:0" },
		opDeckBy: { classic: "random", extended: "random" }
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

		// Aktueller Spielmodus
		get edition() { return this.settings.edition === "beta" ? "beta" : "classic"; },
		setEdition(e) { this.set("edition", e === "beta" ? "beta" : "classic"); },
		// Sprache der Gwent-Beta-Karten (de/en)
		get lang() { return this.settings.lang === "en" ? "en" : "de"; },
		get lastDeck() { return (this.settings.lastDeckBy || {})[this.edition] || "starter:" + this.edition + ":0"; },
		setLastDeck(ref) { this.settings.lastDeckBy = Object.assign({}, this.settings.lastDeckBy, { [this.edition]: ref }); this.saveSettings(); },
		get opDeck() { return (this.settings.opDeckBy || {})[this.edition] || "random"; },
		setOpDeck(ref) { this.settings.opDeckBy = Object.assign({}, this.settings.opDeckBy, { [this.edition]: ref }); this.saveSettings(); },

		starterList(ed) {
			const E = root.GwentEngine;
			ed = ["extended", "plus", "beta"].includes(ed) ? ed : "classic";
			if (ed === "beta") {
				const D = E.defsOf("beta");
				const en = this.lang === "en";
				return (root.beta_premade_decks || []).map((d, i) => ({
					ref: "starter:beta:" + i, starter: true, edition: "beta",
					title: en ? d.titleEn || d.title : d.title, fullTitle: (en ? d.titleEn || d.title : d.title) + " (" + ((root.FACTIONS || {})[d.faction] || {}).short + ")",
					description: (en ? d.descriptionEn || d.description : d.description) + (en ? " Leader: " : " Anführer: ") + ((D[d.leader] || {}).name || "") + ".",
					faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards)
				}));
			}
			if (ed === "plus") {
				const D = E.defsOf("plus");
				return (root.plus_premade_decks || []).map((d, i) => ({
					ref: "starter:plus:" + i, starter: true, edition: "plus",
					title: d.title, fullTitle: d.title + " (" + ((root.FACTIONS || {})[d.faction] || {}).short + ")",
					description: d.description + " Anführer: " + ((D[d.leader] || {}).name || "") + ".",
					faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards)
				}));
			}
			const F = Object.assign({}, root.FACTIONS || {}, ed === "extended" ? root.FACTIONS_NT || {} : {});
			const D = E.defsOf(ed);
			const src = ed === "classic" ? (root.default_decks || []) : (root.nt_premade_decks || []);
			const seen = {};
			const roman = ["I", "II", "III", "IV", "V", "VI"];
			const perFac = {};
			src.forEach(d => { perFac[d.faction] = (perFac[d.faction] || 0) + 1; });
			return src.map((d, i) => {
				seen[d.faction] = (seen[d.faction] || 0) + 1;
				const single = perFac[d.faction] === 1;
				const fac = Object.assign({}, (root.FACTIONS || {})[d.faction] || {}, F[d.faction] || {});
				const L = (D[d.leader] || {}).name || "";
				return {
					ref: "starter:" + ed + ":" + i, starter: true, edition: ed,
					title: (fac.short || d.faction) + (single ? "" : " " + roman[seen[d.faction] - 1]),
					fullTitle: (fac.name || d.faction) + " – Starterdeck" + (single ? "" : " " + seen[d.faction]),
					description: d.description && d.description !== "TBD" ? d.description : (ed === "classic" ? "Classic-Starterdeck mit " : "Starterdeck mit ") + L.replace(/^[^-–:]+[-–:]\s*/, "") + (ed === "classic" ? "." : " (" + L.split(/[:–-]/)[0].trim() + ")."),
					faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards)
				};
			});
		},
		// Alle wählbaren Decks des aktuellen (oder angegebenen) Modus: Starter + eigene
		allDecks(ed) {
			ed = ed || this.edition;
			const own = this.decks.filter(d => (d.edition || "extended") === ed).map(d => Object.assign({ ref: "own:" + d.id, starter: false, fullTitle: d.title }, d, { edition: ed, cards: root.GwentEngine.canonicalCards(d.cards) }));
			return this.starterList(ed).concat(own);
		},
		getDeck(ref) {
			if (ref && /^starter:\d+$/.test(ref)) ref = "starter:extended:" + ref.split(":")[1];
			let d = null;
			if (ref && ref.startsWith("starter:")) d = this.starterList(ref.split(":")[1]).find(x => x.ref === ref);
			else if (ref && ref.startsWith("own:")) {
				const o = this.decks.find(x => "own:" + x.id === ref);
				if (o) d = Object.assign({ ref, starter: false, fullTitle: o.title, edition: o.edition || "extended" }, o, { cards: root.GwentEngine.canonicalCards(o.cards) });
			}
			return d || this.allDecks()[0];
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
