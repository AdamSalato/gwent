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
		premium: null,
		edition: "classic",
		lastDeckBy: { classic: "starter:classic:0", beta: "starter:beta:0" },
		opDeckBy: { classic: "random", beta: "random" }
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
			ed = ed === "beta" ? "beta" : "classic";
			if (ed === "beta") {
				const D = E.defsOf("beta");
				const en = this.lang === "en";
				return (root.beta_premade_decks || []).map((d, i) => ({
					ref: "starter:beta:" + (d.refId || (d.gwentdb ? "gwentdb-" + d.gwentdb : i)),
					starter: true, edition: "beta", flag: d.flag || "", tournament: d.flag === "Turnier Deck", event: d.event || "",
					title: en ? d.titleEn || d.title : d.title, fullTitle: (en ? d.titleEn || d.title : d.title) + " (" + ((root.FACTIONS || {})[d.faction] || {}).short + ")",
					description: (en ? d.descriptionEn || d.description : d.description) + (en ? " Leader: " : " Anführer: ") + ((D[d.leader] || {}).name || "") + ".",
					faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards)
				}));
			}
			const D = E.defsOf(ed);
			const src = root.default_decks || [];
			const seen = {};
			const roman = ["I", "II", "III", "IV", "V", "VI"];
			const perFac = {};
			src.forEach(d => { perFac[d.faction] = (perFac[d.faction] || 0) + 1; });
			return src.map((d, i) => {
				seen[d.faction] = (seen[d.faction] || 0) + 1;
				const single = perFac[d.faction] === 1;
				const fac = (root.FACTIONS || {})[d.faction] || {};
				const L = (D[d.leader] || {}).name || "";
				return {
					ref: "starter:" + ed + ":" + i, starter: true, edition: ed,
					title: d.title || ((fac.short || d.faction) + (single ? "" : " " + roman[seen[d.faction] - 1])),
					flag: d.flag || "",
					fullTitle: d.title ? d.title + " – " + (fac.name || d.faction) : (fac.name || d.faction) + " – Starterdeck" + (single ? "" : " " + seen[d.faction]),
					description: d.description && d.description !== "TBD" ? d.description : "Classic-Starterdeck mit " + L.replace(/^[^-–:]+[-–:]\s*/, "") + ".",
					faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards)
				};
			});
		},
		// Alle wählbaren Decks des aktuellen (oder angegebenen) Modus: Starter + eigene
		allDecks(ed) {
			ed = ed || this.edition;
			const own = this.decks.filter(d => d.edition === ed).map(d => Object.assign({ ref: "own:" + d.id, starter: false, fullTitle: d.title }, d, { edition: ed, cards: root.GwentEngine.canonicalCards(d.cards) }));
			return this.starterList(ed).concat(own);
		},
		getDeck(ref) {
			let d = null;
			if (ref && ref.startsWith("starter:")) d = this.starterList(ref.split(":")[1]).find(x => x.ref === ref);
			else if (ref && ref.startsWith("own:")) {
				const o = this.decks.find(x => "own:" + x.id === ref);
				if (o) d = Object.assign({ ref, starter: false, fullTitle: o.title, edition: o.edition || "classic" }, o, { cards: root.GwentEngine.canonicalCards(o.cards) });
			}
			return d || this.allDecks()[0];
		},

		// Laufende Partie gegen die KI (Stand zu Beginn des eigenen Zuges)
		savedGame() { const g = load("game", null); return g && g.v === 1 && g.state && g.decks ? g : null; },
		saveGame(g) { save("game", Object.assign({ v: 1, at: Date.now() }, g)); },
		clearGame() { try { localStorage.removeItem(KEY + "game"); } catch (e) {} },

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
