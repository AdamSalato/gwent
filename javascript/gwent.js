"use strict";
/*
 * Gwent-Engine
 * ------------
 * Reine Spiellogik ohne DOM. Der komplette Zustand liegt als JSON-fähiges Objekt in `game.s`.
 * Alle Zufallsentscheidungen laufen über einen Seed-basierten Zufallsgenerator – zwei Engines mit
 * gleichem Seed, gleichen Decks und gleichen Entscheidungen kommen immer zum gleichen Ergebnis.
 * Darauf bauen KI-Simulation und Online-Modus (Lockstep) auf.
 *
 * Controller-Schnittstelle (pro Spieler):
 *   chooseAction(game, p, legalActions) -> Aktion
 *   choose(game, p, request)            -> Antwort (Array von Karten-UIDs bzw. Options-ID)
 * Hooks:
 *   fx(type, data, game) -> Promise    (Animationen, Sounds, Log – darf fehlen)
 */
(function (root) {
	const ROWS = ["close", "ranged", "siege"];
	const RI = { close: 0, ranged: 1, siege: 2, agile: 0, agile_cr: 0, agile_cs: 0, agile_rs: 1, agile_crs: 0 };
	const ROWSETS = { close: [0], ranged: [1], siege: [2], agile: [0, 1], agile_cr: [0, 1], agile_cs: [0, 2], agile_rs: [1, 2], agile_crs: [0, 1, 2] };
	const ROW_SPECIAL = ["horn", "mardroeme", "shield", "shield_c", "shield_r", "shield_s", "lock", "toussaint_wine", "morale", "curse", "fullmoon"];
	const SHIELDS = ["shield", "shield_c", "shield_r", "shield_s"];
	const WEATHER_ROWS = { frost: [0], fog: [1], rain: [2] };
	// Novigrad Tavern Version: weitere Wettertypen
	const WEATHER_ROWS_NT = { frost: [0], fog: [1], rain: [2], spider_web: [0], tse_tse: [1], dragon_wrath: [2], sandstorm: [0, 1] };
	const RUNES = ["ofir_perun", "ofir_triglav", "ofir_veles", "ofir_zoria", "ofir_morana", "ofir_stribog", "ofir_chernobog", "ofir_svarog", "ofir_dazhbog", "ofir_devana"];
	const ROW_LABEL = ["Nahkampf", "Fernkampf", "Belagerung"];
	const ABORT = { abort: true };

	// ---------------------------------------------------------------- Kartendefinitionen
	// DEFS enthält immer die Karten des aktiven Spielmodus (useEdition schaltet um)
	const DEFS = {};
	const DB = { classic: {}, extended: {}, plus: {}, beta: {} };
	const CLASSES = {}, VALIDATORS = {};
	// Spielmodi: „Classic“ = Originalkarten aus The Witcher 3, „Novigrad Tavern Version“ = Gwent Classic v5.0 (15 Fraktionen)
	const EDITIONS = {
		classic: { name: "Classic", factions: ["realms", "nilfgaard", "monsters", "scoiatael", "skellige"] },
		extended: { name: "Novigrad Tavern Version", factions: ["realms", "nilfgaard", "monsters", "scoiatael", "skellige", "redania", "toussaint", "velen", "wild_hunt", "witcher_universe", "lyria_rivia", "syndicate", "zerrikania", "ofir", "novigrad"] },
		plus: { name: "Classic Plus", factions: ["realms", "nilfgaard", "monsters", "scoiatael", "skellige", "syndicate"], maxCards: 40, maxHeroes: 6 }
	};
	let ALIASES = {};
	let ACTIVE = null;
	const TEXT_BASE = { abilities: null, factions: null };
	// classicDict: Originalkarten (Classic), ntDict: Karten der Novigrad Tavern Version
	function initDefs(classicDict, ntDict, aliases, plusDict) {
		ALIASES = aliases || {};
		for (const key of Object.keys(plusDict || {})) { DB.plus[key] = normalize(key, plusDict[key]); DB.plus[key].classic = false; }
		for (const key of Object.keys(classicDict || {})) { DB.classic[key] = normalize(key, classicDict[key]); DB.classic[key].classic = true; }
		for (const key of Object.keys(ntDict || {})) { DB.extended[key] = normalize(key, ntDict[key]); DB.extended[key].classic = false; }
		ACTIVE = null;
		useEdition("classic");
		return DEFS;
	}
	// Aktiven Spielmodus setzen: Kartendaten und Fähigkeitstexte werden ausgetauscht
	function useEdition(e) {
		e = edition(e);
		if (ACTIVE === e) return DEFS;
		ACTIVE = e;
		for (const k of Object.keys(DEFS)) delete DEFS[k];
		Object.assign(DEFS, DB[e]);
		if (root.ABILITIES) {
			if (!TEXT_BASE.abilities) {
				TEXT_BASE.abilities = JSON.parse(JSON.stringify(root.ABILITIES));
				TEXT_BASE.factions = JSON.parse(JSON.stringify(root.FACTIONS || {}));
			}
			const A = root.ABILITIES, F = root.FACTIONS;
			for (const k of Object.keys(A)) delete A[k];
			Object.assign(A, JSON.parse(JSON.stringify(TEXT_BASE.abilities)));
			for (const k of Object.keys(F)) delete F[k];
			Object.assign(F, JSON.parse(JSON.stringify(TEXT_BASE.factions)));
			if (e === "extended") {
				Object.assign(A, root.ABILITIES_NT || {});
				for (const [f, v] of Object.entries(root.FACTIONS_NT || {})) F[f] = Object.assign({}, F[f] || {}, v);
			}
			if (e === "plus") {
				// Gemeinsame Fähigkeiten wie in der Novigrad-Version, Anführer bleiben klassisch
				for (const [k, v] of Object.entries(root.ABILITIES_NT || {})) if (!v.leader) A[k] = v;
				Object.assign(A, root.ABILITIES_PLUS || {});
				for (const [f, v] of Object.entries(root.FACTIONS_PLUS || {})) F[f] = Object.assign({}, F[f] || {}, v);
			}
		}
		return DEFS;
	}
	function activeEdition() { return ACTIVE; }
	function defsOf(e) { return DB[edition(e)]; }
	// Zusammengefasste Karten auf ihren Haupteintrag umrechnen
	function canonicalCards(cards) {
		const m = new Map();
		for (const [k, n] of (cards || [])) {
			const key = ALIASES[k] || k;
			m.set(key, (m.get(key) || 0) + Number(n));
		}
		return [...m.entries()];
	}
	function edition(e) { return EDITIONS[e] ? e : "classic"; }
	function inEdition(d, e) { return !!d && DB[edition(e)][d.key] === d; }
	function normalize(key, raw) {
		const parts = raw.deck.split(" ");
		let type;
		if (raw.row === "leader") type = "leader";
		else if (parts[0] === "weather") type = "weather";
		else if (parts[0] === "special") type = "special";
		else type = "unit";
		let abilities = raw.ability ? raw.ability.split(" ").filter(Boolean) : [];
		const hero = abilities[0] === "hero";
		if (hero) abilities = abilities.slice(1);
		const factions = (type === "weather" || type === "special") ? parts.slice(1) : [parts[0]];
		let target = Array.isArray(raw.target) ? raw.target.join(",") : (raw.target || "");
		if (!target && (abilities.includes("bond") || abilities.includes("muster"))) target = key;
		const rowRaw = type === "weather" ? "weather" : raw.row;
		return {
			key,
			name: raw.name,
			type,
			hero,
			abilities,
			last: abilities.length ? abilities[abilities.length - 1] : "",
			row: rowRaw,
			rows: ROWSETS[rowRaw] || [],
			agile: /^agile/.test(rowRaw || ""),
			base: Number(raw.strength) || 0,
			faction: type === "unit" || type === "leader" ? parts[0] : (parts[1] || "neutral"),
			factions,
			neutral: parts[0] === "neutral" || ((type === "weather" || type === "special") && factions.length === 0),
			img: raw.img || (parts[0] + "_" + raw.filename),
			px: Array.isArray(raw.px) && raw.px.length ? raw.px : null,
			uses: Number(raw.uses) || 0,
			tags: raw.tags ? String(raw.tags).split(" ").filter(Boolean) : [],
			armor: Number(raw.armor) || 0,
			target,
			count: Number(raw.count) || 0,
			quote: raw.quote || "",
			id: raw.id !== undefined ? Number(raw.id) : undefined,
			rowSpecial: type === "special" && abilities.some(a => ROW_SPECIAL.includes(a)),
			wrows: type === "weather" ? (ROWSETS[raw.row] || null) : null,
			isUnit: type === "unit" && !hero,
			isCombat: type === "unit"
		};
	}
	function def(key) {
		const d = DEFS[key];
		if (!d) throw new Error("Unbekannte Karte: " + key);
		return d;
	}

	// ---------------------------------------------------------------- Zufall
	const UNDO = "__undo__";
	function rngNext(state) {
		// mulberry32 – liefert [0,1)
		let t = (state.v = (state.v + 0x6D2B79F5) >>> 0);
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}
	function hashSeed(n) {
		let h = (n >>> 0) ^ 0x9E3779B9;
		h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
		h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
		return (h ^ (h >>> 16)) >>> 0;
	}

	// ---------------------------------------------------------------- Deck-Validierung
	// Zusätzlicher Regelsatz (z. B. Gwent Beta) mit eigener Spielklasse und Deckprüfung
	function registerEdition(key, meta, defs, cls, validator) {
		EDITIONS[key] = meta;
		DB[key] = defs;
		if (cls) CLASSES[key] = cls;
		if (validator) VALIDATORS[key] = validator;
		if (ACTIVE === key) { ACTIVE = null; useEdition(key); }
	}
	function deckAllows(faction, d, ed) {
		if (d.type === "leader" || d.count <= 0) return false;
		if (!inEdition(d, ed)) return false;
		if (d.type === "unit") return d.faction === faction || d.faction === "neutral";
		return d.factions.length === 0 || d.factions.includes(faction);
	}
	function validateDeck(deck, ed) {
		const errors = [];
		if (!deck || typeof deck !== "object") return { ok: false, errors: ["Ungültiges Deck"] };
		ed = edition(ed);
		if (VALIDATORS[ed]) { if (!EDITIONS[ed].factions.includes(deck.faction)) return { ok: false, errors: ["Fraktion ist im Modus „" + EDITIONS[ed].name + "“ nicht verfügbar"], stats: {} }; return VALIDATORS[ed](deck); }
		if (!EDITIONS[ed].factions.includes(deck.faction)) errors.push("Fraktion ist im Modus „" + EDITIONS[ed].name + "“ nicht verfügbar");
		const D = DB[ed];
		const ld = D[deck.leader];
		if (!ld || ld.type !== "leader") errors.push("Ungültiger Anführer");
		else if (ld.faction !== deck.faction) errors.push("Anführer passt nicht zur Fraktion");
		else if (!inEdition(ld, ed)) errors.push("Anführer ist im Modus „" + EDITIONS[ed].name + "“ nicht verfügbar");
		let units = 0, specials = 0, total = 0, strength = 0, heroes = 0;
		for (const entry of canonicalCards(deck.cards)) {
			const [key, n] = entry;
			const d = D[key];
			if (!d) { errors.push("Unbekannte Karte: " + key); continue; }
			if (!inEdition(d, ed)) { errors.push(d.name + " gibt es im Modus „" + EDITIONS[ed].name + "“ nicht"); continue; }
			if (!deckAllows(deck.faction, d, ed)) { errors.push(d.name + " ist in dieser Fraktion nicht erlaubt"); continue; }
			if (n > d.count) errors.push(d.name + ": maximal " + d.count + "×");
			total += n;
			if (d.type === "unit") { units += n; strength += d.base * n; if (d.hero) heroes += n; }
			else specials += n;
		}
		if (units < 22) errors.push("Mindestens 22 Einheiten nötig (" + units + ")");
		if (specials > 10) errors.push("Höchstens 10 Spezialkarten erlaubt (" + specials + ")");
		if (EDITIONS[ed].maxCards && total > EDITIONS[ed].maxCards) errors.push("Höchstens " + EDITIONS[ed].maxCards + " Karten erlaubt (" + total + ")");
		if (EDITIONS[ed].maxHeroes && heroes > EDITIONS[ed].maxHeroes) errors.push("Höchstens " + EDITIONS[ed].maxHeroes + " Helden erlaubt (" + heroes + ")");
		return { ok: errors.length === 0, errors, stats: { units, specials, total, strength, heroes } };
	}

	// ---------------------------------------------------------------- Spiel
	class Game {
		constructor(opts) {
			this.controllers = opts.controllers || [null, null];
			this.hooks = opts.hooks || {};
			this.sim = !!opts.sim;
			this._abortRes = null;
			this._abort = new Promise(res => (this._abortRes = res));
			// Simulationen der KI schalten den globalen Modus nicht um (sonst stört ein abgebrochenes Spiel das neue)
			if (opts.state) { this.s = opts.state; if (!this.sim) useEdition(this.s.edition || "classic"); return; }
			const seed = (opts.seed >>> 0) || 1;
			const ed = edition(opts.edition || ACTIVE || "classic");
			useEdition(ed);
			this.s = {
				seed,
				edition: ed,
				limbo: [],
				banished: [],
				zoria: [false, false],
				rng: [{ v: hashSeed(seed) }, { v: hashSeed(seed + 101) }, { v: hashSeed(seed + 202) }],
				uid: 0,
				players: [0, 1].map(p => this._makePlayer(p, opts.decks[p], (opts.names || [])[p])),
				rows: [0, 1].map(() => [0, 1, 2].map(() => ({ cards: [], special: [] }))),
				weather: [],
				round: 0,
				history: [],
				first: null,
				cur: null,
				phase: "setup",
				flags: { scorchCancelled: false, decoyCancelled: false, randomRespawn: false, medicCount: 1, spyMult: 1, worshipBoost: 1, halfWeather: [false, false], whiteflame: false },
				over: false,
				winner: undefined,
				forfeit: null,
				turn: 0
			};
		}

		// ---------- Hilfen
		_makePlayer(p, deck, name) {
			const pl = {
				name: name || ("Spieler " + (p + 1)),
				faction: deck.faction,
				title: deck.title || "",
				leader: null,
				leaderAvailable: false,
				health: 2,
				passed: false,
				deck: [],
				hand: [],
				grave: [],
				factionUses: 0,
				// Zusatzwerte der Novigrad Tavern Version
				leaderUses: 0, coins: 0, forced: null, wf: 3, sigUsed: false, vd: 0, fleetN: 0, fleetLater: 0, aamad: 0, usedLeaders: [], retake: 1, oncePerGame: false
			};
			return pl;
		}
		get nt() { return this.s.edition === "extended"; }
		get px() { return this.s.edition === "plus"; }
		get ext() { return this.s.edition !== "classic"; }
		// Kartendaten dieses Spiels (unabhängig davon, welcher Modus gerade im Menü aktiv ist)
		get D() { return DB[this.s.edition] || DEFS; }
		def(key) {
			const d = this.D[key];
			if (!d) throw new Error("Unbekannte Karte: " + key);
			return d;
		}
		newCard(key, holder, token = false) {
			return { uid: ++this.s.uid, key, holder, owner: holder, locked: false, token, noRemove: false, power: this.def(key).base };
		}
		rand(stream, n) { return Math.floor(rngNext(this.s.rng[stream]) * n); }
		d(card) { return this.D[card.key]; }
		P(p) { return this.s.players[p]; }
		row(side, r) { return this.s.rows[side][r]; }
		name(p) { return this.s.players[p].name; }
		async fx(type, data) { if (this.hooks.fx && !this.sim) await this.hooks.fx(type, data || {}, this); }
		log(text, data) { if (this.undo) this.undo.logs++; return this.fx("log", Object.assign({ text }, data || {})); }
		// Ausspielen zurücknehmen: nur für lokale Spieler (nicht online), solange noch keine Auswahl beantwortet wurde
		async execUndoable(p, a) {
			const ctrl = this.controllers[p];
			if (this.sim || !(ctrl && ctrl.canUndo) || !a || a.type === "pass") return this.execute(p, a);
			const snap = JSON.stringify(this.s);
			this.undo = { p, asked: false, logs: 0 };
			try { await this.execute(p, a); }
			catch (e) {
				if (!(e && e.undoPlay)) throw e;
				const st = JSON.parse(snap);
				for (const k of Object.keys(this.s)) delete this.s[k];
				Object.assign(this.s, st);
				const n = this.undo.logs;
				this.undo = null;
				this.actor = null; this.pxSrc = null;
				await this.fx("undo", { p, logs: n });
				return "undo";
			} finally { this.undo = null; }
		}

		boardCards(side) {
			const out = [];
			for (const row of this.s.rows[side]) for (const c of row.cards) out.push(c);
			return out;
		}
		locate(uid) {
			const s = this.s;
			for (let side = 0; side < 2; side++) {
				for (let r = 0; r < 3; r++) {
					const row = s.rows[side][r];
					let i = row.cards.findIndex(c => c.uid === uid);
					if (i >= 0) return { zone: "row", side, r, i, card: row.cards[i] };
					i = row.special.findIndex(c => c.uid === uid);
					if (i >= 0) return { zone: "special", side, r, i, card: row.special[i] };
				}
				const pl = s.players[side];
				for (const z of ["hand", "deck", "grave"]) {
					const i = pl[z].findIndex(c => c.uid === uid);
					if (i >= 0) return { zone: z, side, i, card: pl[z][i] };
				}
				if (pl.leader && pl.leader.uid === uid) return { zone: "leader", side, card: pl.leader };
			}
			const i = s.weather.findIndex(c => c.uid === uid);
			if (i >= 0) return { zone: "weather", i, card: s.weather[i] };
			const j = (s.limbo || []).findIndex(c => c.uid === uid);
			if (j >= 0) return { zone: "limbo", i: j, card: s.limbo[j] };
			return null;
		}
		findCard(uid) { const l = this.locate(uid); return l ? l.card : null; }
		detach(card) {
			const l = this.locate(card.uid);
			if (!l) return null;
			const s = this.s;
			if (l.zone === "row") s.rows[l.side][l.r].cards.splice(l.i, 1);
			else if (l.zone === "special") s.rows[l.side][l.r].special.splice(l.i, 1);
			else if (l.zone === "weather") s.weather.splice(l.i, 1);
			else if (l.zone === "limbo") s.limbo.splice(l.i, 1);
			else if (l.zone === "leader") { /* Anführer bleibt */ }
			else s.players[l.side][l.zone].splice(l.i, 1);
			return l;
		}

		// ---------- Effekte & Stärke
		weatherRows() {
			if (this.ext) {
				const g = this.weatherGrid();
				return [0, 1, 2].map(r => g[0][r].length > 0 || g[1][r].length > 0);
			}
			const active = [false, false, false];
			for (const c of this.s.weather) {
				for (const a of this.d(c).abilities) if (WEATHER_ROWS[a]) for (const r of WEATHER_ROWS[a]) active[r] = true;
			}
			return active;
		}
		// Zeilen, die eine Wetterkarte trifft (Novigrad Tavern Version)
		weatherCover(card) {
			const d = this.d(card);
			const out = [];
			for (const a of d.abilities) {
				let rows = WEATHER_ROWS_NT[a];
				if (a === "storm" || a === "white_frost") rows = card.wr || d.wrows || (a === "storm" ? [1, 2] : [0, 1]);
				if (rows) for (const r of rows) out.push({ r, t: a === "storm" || a === "white_frost" ? "frost" : a });
			}
			return out;
		}
		// [Seite][Reihe] -> Liste der aktiven Wettertypen
		weatherGrid() {
			const g = [[[], [], []], [[], [], []]];
			if (!this.ext) {
				const w = this.weatherRows();
				for (let r = 0; r < 3; r++) if (w[r]) { g[0][r].push("frost"); g[1][r].push("frost"); }
				return g;
			}
			for (const c of this.s.weather) for (const x of this.weatherCover(c)) { if (!g[0][x.r].includes(x.t)) g[0][x.r].push(x.t); if (!g[1][x.r].includes(x.t)) g[1][x.r].push(x.t); }
			for (let side = 0; side < 2; side++) if (this.s.zoria && this.s.zoria[side] && !g[side][0].includes("frost")) g[side][0].push("frost");
			return g;
		}
		has(card, ab) { return this.d(card).abilities.includes(ab); }
		isHero(card) { return card.heroOv !== undefined && card.heroOv !== null ? card.heroOv : this.d(card).hero; }
		isU(card) { return this.d(card).type === "unit" && !this.isHero(card); }
		baseOf(card) { return (card.baseOv !== undefined && card.baseOv !== null ? card.baseOv : this.d(card).base) + (card.plus || 0) + (card.perm || 0); }
		immortal(card) { return this.ext && this.active(card, "immortal"); }
		killable(card) { return this.isU(card) && !this.immortal(card); }
		rowsOf(d) { return d.rows && d.rows.length ? d.rows : [RI[d.row] !== undefined ? RI[d.row] : 0]; }
		active(card, ab) { return !card.locked && this.has(card, ab); }
		isShielded(side, r) {
			const row = this.row(side, r);
			return row.special.some(c => SHIELDS.some(a => this.active(c, a))) || row.cards.some(c => SHIELDS.some(a => this.active(c, a)));
		}
		calcPower(card, side, r, wrows) {
			const d = this.d(card);
			const f = this.s.flags;
			if (d.type !== "unit") return 0;
			if (this.ext) return this.calcPowerNT(card, side, r, wrows);
			let total = d.base;
			if (d.hero) return total;
			if (d.abilities.includes("spy")) total = Math.floor(f.spyMult * total);
			const row = this.row(side, r);
			if (this.active(card, "inspire")) {
				const insp = this.boardCards(side).filter(c => this.active(c, "inspire"));
				if (insp.length > 1) total = Math.max(...insp.map(c => this.d(c).base));
			}
			if (wrows[r]) total = f.halfWeather[side] ? Math.max(Math.min(1, total), Math.floor(total / 2)) : Math.min(1, total);
			if (this.active(card, "bond")) {
				const n = row.cards.filter(c => this.active(c, "bond") && this.d(c).target === d.target).length;
				if (n > 1) total *= n;
			}
			const morale = row.cards.concat(row.special).filter(c => this.active(c, "morale")).length - (this.active(card, "morale") ? 1 : 0);
			total += Math.max(0, morale);
			total += 2 * row.special.filter(c => this.has(c, "toussaint_wine")).length;
			if (d.last.startsWith("witcher_") && !card.locked) {
				const n = this.boardCards(side).filter(c => this.d(c).last === d.last).length;
				if (n > 1) total += (n - 1) * 2;
			}
			if (this.active(card, "whorshipped")) {
				const w = this.boardCards(side).filter(c => this.active(c, "whorshipper")).length;
				total += w * f.worshipBoost;
			}
			const horns = row.special.filter(c => this.has(c, "horn")).length + row.cards.filter(c => this.active(c, "horn")).length - (this.active(card, "horn") ? 1 : 0);
			if (horns > 0) total *= 2;
			return total;
		}
		calcPowerNT(card, side, r, grid) {
			const d = this.d(card);
			const f = this.s.flags;
			let total = this.baseOf(card) * (card.mult || 1);
			if (this.isHero(card)) return Math.round(total + (this.px && d.px ? this.auraBonus(card, side, r, true) : 0));
			if (d.abilities.includes("spy") || d.abilities.includes("emissary")) total = Math.floor(f.spyMult * total);
			const row = this.row(side, r);
			if (this.active(card, "inspire")) {
				const insp = this.boardCards(side).filter(c => this.active(c, "inspire"));
				if (insp.length > 1) total = Math.max(...insp.map(c => this.baseOf(c)));
			}
			const types = grid[side][r];
			const hit = types.some(t => !(t === "fog" && d.abilities.includes("fog_summoning")) && !(t === "sandstorm" && d.abilities.includes("sandstorm_immunity"))) && !(d.px && this.weatherImmune(card, types));
			if (hit) {
				const lim = d.abilities.includes("adaptive") ? 2 : 1;
				total = f.halfWeather[side] ? Math.max(Math.min(lim, total), Math.floor(total / 2)) : Math.min(lim, total);
			}
			if (this.active(card, "bond")) {
				const n = row.cards.filter(c => this.active(c, "bond") && this.d(c).target === d.target).length;
				if (n > 1) total *= n;
			}
			const morale = row.cards.concat(row.special).filter(c => this.active(c, "morale")).length - (this.active(card, "morale") ? 1 : 0);
			total += Math.max(0, morale);
			total += 3 * row.special.filter(c => this.has(c, "toussaint_wine")).length;
			if (d.last.startsWith("witcher_") && !card.locked) {
				const n = this.boardCards(side).filter(c => this.d(c).last === d.last).length;
				if (n > 1) total += (n - 1) * 2;
			}
			if (this.active(card, "whorshipped")) {
				const w = this.boardCards(side).filter(c => this.active(c, "whorshipper")).length;
				total += w * f.worshipBoost;
			}
			if (this.px) total += this.auraBonus(card, side, r);
			const horns = row.special.filter(c => this.has(c, "horn")).length + row.cards.filter(c => this.active(c, "horn")).length - (this.active(card, "horn") ? 1 : 0);
			if (horns > 0) total *= 2;
			return Math.max(0, Math.round(total));
		}
		recalc() {
			if (this.ext) {
				this.syncDoors();
				const grid = this.weatherGrid();
				for (let side = 0; side < 2; side++) {
					for (let r = 0; r < 3; r++) for (const c of this.row(side, r).cards) c.power = this.calcPower(c, side, r, grid);
					for (const z of ["hand", "deck", "grave"]) for (const c of this.s.players[side][z]) c.power = this.d(c).base + (c.perm || 0);
				}
				return;
			}
			const wrows = this.weatherRows();
			for (let side = 0; side < 2; side++) {
				for (let r = 0; r < 3; r++) {
					for (const c of this.row(side, r).cards) c.power = this.calcPower(c, side, r, wrows);
				}
				for (const z of ["hand", "deck", "grave"]) for (const c of this.s.players[side][z]) c.power = this.d(c).base;
			}
		}
		rowTotal(side, r) { return this.row(side, r).cards.reduce((a, c) => a + c.power, 0); }
		total(side) { return this.rowTotal(side, 0) + this.rowTotal(side, 1) + this.rowTotal(side, 2) + (this.nt ? (this.s.players[side].aamad || 0) : 0); }

		// ---------- Zonenbewegungen
		resetCard(card) {
			card.locked = false;
			card.noRemove = false;
			delete card.poison; delete card.hurt;
			delete card.mult; delete card.baseOv; delete card.plus; delete card.heroOv; delete card.shieldC; delete card.immUsed; delete card.copy; delete card.hg; delete card.armor; delete card.trek; delete card.wdir;
		}
		toGrave(card) {
			const l = this.locate(card.uid);
			if (l) this.detach(card);
			if (l && l.zone === "row") card.died = this.s.round;
			this.resetCard(card);
			card.power = this.d(card).base;
			if (card.token) return;
			const owner = this.d(card).type === "unit" ? card.holder : (card.holder !== undefined ? card.holder : card.owner);
			this.s.players[owner].grave.push(card);
		}
		insertRandom(p, card) {
			const deck = this.s.players[p].deck;
			card.holder = p;
			this.resetCard(card);
			const i = this.rand(1 + p, deck.length + 1);
			deck.splice(i, 0, card);
		}
		async draw(p, n = 1) {
			const pl = this.s.players[p];
			let drawn = 0;
			for (let i = 0; i < n; i++) {
				if (!pl.deck.length) break;
				const c = pl.deck.pop();
				c.holder = p;
				pl.hand.push(c);
				drawn++;
			}
			if (drawn && this.nt && this.s.phase === "play" && pl.leader && this.d(pl.leader).abilities[0] === "ofir_aamad") pl.aamad = (pl.aamad || 0) + drawn;
			if (drawn) {
				this.recalc();
				await this.fx("draw", { p, n: drawn });
			}
			return drawn;
		}

		async placeUnit(card, side, r, effects = true, opts = {}) {
			const row = this.row(side, r);
			if (!opts.staged) {
				row.cards.push(card);
				card.holder = side;
				card.pt = this.s.turn;
			}
			if (this.px && card.armor === undefined && this.D[card.key].armor) card.armor = this.D[card.key].armor;
			const d = this.d(card);
			if (this.ext && this.isU(card)) {
				const curse = row.special.find(c => this.has(c, "curse"));
				if (curse) {
					this.recalc();
					await this.fx("place", { uid: card.uid, side, r, from: opts.from });
					await this.fx("anim", { uid: card.uid, name: "curse" });
					await this.log("Fluch! " + d.name + " wird vernichtet.");
					this.toGrave(curse);
					await this.destroy(card, false, { force: true });
					this.recalc();
					await this.fx("update");
					return;
				}
			}
			const lockCard = row.special.find(c => this.has(c, "lock"));
			if (lockCard && d.isUnit && d.abilities.length) {
				card.locked = true;
				this.toGrave(lockCard);
				this.recalc();
				await this.fx("anim", { uid: card.uid, name: "lock" });
				await this.log(d.name + " wurde gesperrt – Fähigkeit aufgehoben.");
			}
			this.recalc();
			if (!opts.staged) await this.fx("place", { uid: card.uid, side, r, from: opts.from });
			if (effects && !card.locked) await this.onPlaced(card, side, r);
			if (this.ext && effects && this.locate(card.uid)) await this.checkAmbush(card, side, r);
			this.recalc();
			await this.fx("update");
		}
		async placeAuto(card, p, effects = true, opts = {}) {
			const d = this.d(card);
			const side = this.spyLike(d) ? 1 - p : p;
			const r = this.rowsOf(d)[0];
			await this.placeUnit(card, side, r, effects, opts);
		}
		async placeSpecial(card, p, side, r) {
			card.holder = p;
			this.row(side, r).special.push(card);
			this.recalc();
			await this.fx("place", { uid: card.uid, side, r, special: true });
			const d = this.d(card);
			if (d.abilities.includes("mardroeme")) await this.transformRow(side, r);
			if (d.abilities.includes("horn")) await this.fx("anim", { uid: card.uid, name: "horn" });
			if (d.abilities.includes("morale") || d.abilities.includes("toussaint_wine")) await this.fx("anim", { uid: card.uid, name: "morale" });
			if (SHIELDS.some(a => d.abilities.includes(a))) await this.fx("anim", { uid: card.uid, name: "shield" });
			this.recalc();
			await this.fx("update");
		}

		async onPlaced(card, side, r) {
			const d = this.d(card);
			for (const ab of d.abilities) {
				if (!this.locate(card.uid)) return; // Karte schon weg (z. B. verwandelt)
				if (this.ext && await this.onPlacedNT(card, side, r, ab)) continue;
				switch (ab) {
					case "spy":
						await this.fx("anim", { uid: card.uid, name: "spy" });
						await this.draw(1 - side, 2);
						break;
					case "muster": await this.muster(card, side, r); break;
					case "medic": await this.medic(side, card); break;
					case "morale": await this.fx("anim", { uid: card.uid, name: "morale" }); break;
					case "horn": await this.fx("anim", { uid: card.uid, name: "horn" }); break;
					case "bond": {
						const bonds = this.row(side, r).cards.filter(c => this.active(c, "bond") && this.d(c).target === d.target);
						if (bonds.length > 1) await this.fx("anims", { uids: bonds.map(c => c.uid), name: "bond" });
						break;
					}
					case "berserker":
						if (this.hasMardroeme(side, r)) { await this.transform(card, side, r); return; }
						break;
					case "mardroeme": await this.transformRow(side, r); break;
					case "scorch": await this.scorchAll(card); break;
					case "scorch_c": await this.scorchRow(1 - side, 0); break;
					case "scorch_r": await this.scorchRow(1 - side, 1); break;
					case "scorch_s": await this.scorchRow(1 - side, 2); break;
					case "witch_hunt": await this.witchHunt(side, r); break;
				}
			}
			if (this.px && d.px && this.locate(card.uid)) await this.runPx(card, "deploy", { p: this.spyLike(d) ? 1 - side : side, side, r });
		}

		hasMardroeme(side, r) {
			const row = this.row(side, r);
			return row.special.some(c => this.has(c, "mardroeme")) || row.cards.some(c => this.active(c, "mardroeme"));
		}
		async transform(card, side, r) {
			const d = this.d(card);
			if (!d.target || !this.D[d.target]) return;
			this.detach(card);
			const bear = this.newCard(d.target, side, false);
			await this.log(d.name + " verwandelt sich in " + this.D[d.target].name + ".");
			await this.placeUnit(bear, side, r, true);
		}
		async transformRow(side, r) {
			const bers = this.row(side, r).cards.filter(c => this.active(c, "berserker"));
			for (const b of bers) if (this.locate(b.uid)) await this.transform(b, side, r);
		}

		async muster(card, side, r) {
			const d = this.d(card);
			const pl = this.s.players[side];
			// Helden rufen nur Nicht-Helden (Ciri/Geralt holen Plötze, nicht einander)
			// Sammeln wirkt nur in eine Richtung: Gaunter O'Dimm ruft „Dunkelheit“, Krabbspinnen-Koloss ruft Krabbspinnen –
			// umgekehrt nicht (wie im Witcher-3-Original)
			const HEADS = ["ntr_gaunter_odimm", "mo_arachas_behemoth"];
			const pred = c => c.uid !== card.uid && this.d(c).target === d.target && !(d.hero && this.d(c).hero) && !(HEADS.includes(c.key) && !HEADS.includes(card.key));
			const pulled = pl.hand.filter(pred).concat(pl.deck.filter(pred));
			if (!pulled.length) return;
			await this.fx("anim", { uid: card.uid, name: "muster" });
			await this.log("Sammeln: " + pulled.length + " weitere " + (pulled.length === 1 ? "Karte" : "Karten") + " von " + d.name + ".");
			const plan = pulled.map(c => {
				const from = this.locate(c.uid).zone;
				this.detach(c);
				const cd = this.d(c);
				return { c, from, rr: this.rowsOf(cd).includes(r) ? r : this.rowsOf(cd)[0] };
			});
			// Alle gerufenen Karten gleichzeitig aufs Feld legen – die Reihe wird nur einmal neu sortiert
			// (vorher kamen sie einzeln und die Reihe hat sich bei jeder Karte verschoben)
			for (const x of plan) { this.row(side, x.rr).cards.push(x.c); x.c.holder = side; x.c.pt = this.s.turn; }
			this.recalc();
			await this.fx("place", { uid: plan[0].c.uid, side, r: plan[0].rr, from: plan[0].from, batch: plan.map(x => x.c.uid) });
			for (const x of plan) if (this.locate(x.c.uid)) await this.placeUnit(x.c, side, x.rr, true, { from: x.from, staged: true });
		}

		async medic(side, srcCard) {
			const f = this.s.flags;
			for (let i = 0; i < f.medicCount; i++) {
				const pool = this.s.players[side].grave.filter(c => this.isU(c));
				if (!pool.length) return;
				let pick;
				if (f.randomRespawn) pick = pool[this.rand(0, pool.length)];
				else {
					const ans = await this.ask(side, { kind: "cards", source: "grave", purpose: "revive", title: "Sanitäter: Einheit wiederbeleben", hint: "Wähle eine Einheit aus deinem Friedhof.", options: pool.map(c => c.uid), min: 1, max: 1 });
					pick = pool.find(c => c.uid === ans[0]) || pool[0];
				}
				if (srcCard) await this.fx("anim", { uid: srcCard.uid, name: "medic" });
				this.detach(pick);
				await this.log(this.name(side) + " belebt " + this.d(pick).name + " wieder.");
				// Bewegliche (agile) Einheiten: Reihe wählen lassen – außer bei zufälliger Wiederbelebung und Spionen
				const pd = this.d(pick), rows = this.rowsOf(pd);
				if (rows.length > 1 && !f.randomRespawn && !this.spyLike(pd)) {
					const w = this.weatherRows();
					const def = rows.slice().sort((a, b) => (w[a] ? 1 : 0) - (w[b] ? 1 : 0))[0];
					const id = String(await this.option(side, pd.name + ": In welche Reihe?", rows.map(r => ({ id: "r" + r, label: ROW_LABEL[r], row: { side, r } })), "r" + def, { show: [pick.uid] }));
					const m = /^r(\d)/.exec(id);
					const r = m && rows.includes(Number(m[1])) ? Number(m[1]) : def;
					await this.placeUnit(pick, side, r, true, { from: "grave" });
				} else await this.placeAuto(pick, side, true, { from: "grave" });
			}
		}

		async destroy(card, effects = true, o = {}) {
			const l = this.locate(card.uid);
			if (!l) return false;
			const wasLocked = card.locked;
			const side = l.side;
			const r = l.r;
			const d = this.d(card);
			if (this.ext && l.zone === "row" && !o.roundEnd && !o.force && d.type === "unit") {
				if (this.immortal(card)) return false;
				const pl = this.s.players[side];
				const lab = this.leaderAb(side);
				if (lab === "novigrad_sigismund" && !pl.sigUsed && !this.isHero(card)) {
					pl.sigUsed = true;
					await this.fx("anim", { uid: card.uid, name: "shield" });
					await this.fx("notify", { text: "Sigismund Dijkstra verhindert die Vernichtung von " + d.name, icon: "novigrad" });
					return false;
				}
				if (card.shieldC) {
					card.shieldC = false;
					await this.fx("anim", { uid: card.uid, name: "comrade" });
					await this.log("Kamerad: " + d.name + " wird gerettet.");
					return false;
				}
				if (lab === "imlerith_general" && this.has(card, "door_o")) { await this.log("Imlerith schützt " + d.name + "."); return false; }
			}
			this.toGrave(card);
			this.recalc();
			await this.fx("remove", { uid: card.uid });
			if (this.px && d.px && effects && !wasLocked && l.zone === "row" && !o.roundEnd && !this.s.over) await this.runPx(card, "death", { p: side, side, r });
			if (this.ext && l.zone === "row" && !o.roundEnd && d.type === "unit") {
				for (let q = 0; q < 2; q++) {
					const vp = this.s.players[q];
					if (vp.faction !== "velen") continue;
					vp.vd += 1 + this.boardCards(q).filter(c => this.active(c, "soothsayer")).length;
				}
			}
			if (effects && !wasLocked && l.zone === "row" && d.abilities.includes("avenger") && !this.s.over && this.s.history.length <= 2) {
				await this.avenger(card, side, r);
			}
			return true;
		}
		async killMany(cards) {
			if (!cards.length) return;
			await this.fx("scorch", { uids: cards.map(c => c.uid) });
			await this.log("Vernichtet: " + cards.map(c => this.d(c).name + " (" + c.power + ")").join(", ") + ".");
			for (const c of cards) await this.destroy(c, true);
			this.recalc();
			await this.fx("update");
		}
		async avenger(card, side, r) {
			const d = this.d(card);
			const t = d.target;
			const td = this.D[t];
			if (!td) return;
			const pl = this.s.players[side];
			const tr = td.rows && td.rows.length ? (td.rows.includes(r) ? r : td.rows[0]) : r;
			await this.log("Rächer: " + d.name + " ruft " + td.name + ".");
			if (td.abilities.includes("muster") && !pl.deck.some(c => c.key === t) && !pl.hand.some(c => c.key === t)) {
				if (t === card.key) return;
				for (let i = 0; i < Math.max(1, td.count); i++) await this.placeUnit(this.newCard(t, side, true), side, tr, true);
			} else if (t === card.key) {
				if (this.locate(card.uid)) this.detach(card);
				await this.placeUnit(card, side, tr, true, { from: "grave" });
			} else {
				let c = pl.deck.find(x => x.key === t) || pl.hand.find(x => x.key === t);
				let from = "deck";
				if (c) { from = this.locate(c.uid).zone; this.detach(c); }
				else c = this.newCard(t, side, true);
				await this.placeUnit(c, side, tr, true, { from });
			}
		}

		async scorchAll(exclude) {
			if (this.s.flags.scorchCancelled) { await this.log("Versengen ist in dieser Runde aufgehoben."); return; }
			let cands = [];
			for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) {
				if (this.isShielded(side, r)) continue;
				for (const c of this.row(side, r).cards) if (this.killable(c) && (!exclude || c.uid !== exclude.uid)) cands.push(c);
			}
			if (!cands.length) return;
			const max = Math.max(...cands.map(c => c.power));
			if (max <= 0) return;
			await this.killMany(cands.filter(c => c.power === max));
		}
		async scorchRow(side, r) {
			if (this.s.flags.scorchCancelled) { await this.log("Versengen ist in dieser Runde aufgehoben."); return; }
			if (this.isShielded(side, r)) return;
			if (this.rowTotal(side, r) < 10) return;
			const units = this.row(side, r).cards.filter(c => this.killable(c));
			if (!units.length) return;
			const max = Math.max(...units.map(c => c.power));
			await this.killMany(units.filter(c => c.power === max));
		}
		async witchHunt(side, r) {
			const os = 1 - side;
			if (this.isShielded(os, r) || this.s.flags.scorchCancelled) return;
			const units = this.row(os, r).cards.filter(c => this.isU(c));
			if (!units.length) return;
			const min = Math.min(...units.map(c => c.power));
			await this.killMany(units.filter(c => c.power === min));
		}
		canScorchRow(side, r) {
			return !this.isShielded(side, r) && this.rowTotal(side, r) >= 10 && this.row(side, r).cards.some(c => this.isU(c));
		}

		async seize(p) {
			const os = 1 - p;
			if (this.isShielded(os, 0)) return;
			const units = this.row(os, 0).cards.filter(c => this.isU(c));
			if (!units.length) return;
			const min = Math.min(...units.map(c => c.power));
			const targets = units.filter(c => c.power === min);
			await this.fx("anims", { uids: targets.map(c => c.uid), name: "seize" });
			await this.log(this.name(p) + " ergreift " + targets.map(c => this.d(c).name).join(", ") + ".");
			for (const c of targets) {
				this.detach(c);
				await this.placeUnit(c, p, 0, false);
			}
		}
		async knockback(side, r) {
			const units = this.row(side, r).cards.filter(c => this.isU(c));
			if (!units.length) return;
			await this.fx("anims", { uids: units.map(c => c.uid), name: "knockback" });
			for (const c of units) {
				this.detach(c);
				await this.placeUnit(c, side, Math.min(2, r + 1), false);
			}
		}

		async playWeather(card, p) {
			card.holder = p;
			const d = this.d(card);
			if (this.ext) return this.playWeatherNT(card, p);
			if (d.abilities.includes("clear")) {
				this.s.weather.push(card);
				this.recalc();
				await this.fx("place", { uid: card.uid, weather: true });
				await this.fx("weather", { name: "clear" });
				await this.clearWeather();
				return;
			}
			const dup = this.s.weather.some(c => this.d(c).last === d.last);
			this.s.weather.push(card);
			this.recalc();
			await this.fx("place", { uid: card.uid, weather: true });
			if (dup) {
				this.toGrave(card);
				this.recalc();
				await this.fx("update");
			} else {
				await this.fx("weather", { name: d.last === "fog" && d.abilities.includes("rain") ? "storm" : d.last });
			}
		}
		async playWeatherNT(card, p) {
			const d = this.d(card);
			if (d.abilities.includes("clear")) {
				this.s.weather.push(card);
				this.recalc();
				await this.fx("place", { uid: card.uid, weather: true });
				await this.fx("weather", { name: "clear" });
				await this.clearWeather();
				return;
			}
			if (d.abilities.includes("storm")) {
				const score = rows => { card.wr = rows; const before = this.total(1 - p) - this.total(p); this.s.weather.push(card); this.recalc(); const v = before - (this.total(1 - p) - this.total(p)); this.s.weather.pop(); this.recalc(); return v; };
				const a = score([0, 1]), b = score([1, 2]);
				const id = await this.option(p, "Skellige-Sturm: Welche Reihen?", [{ id: "cr", label: "Nah- + Fernkampf" }, { id: "rs", label: "Fern- + Belagerung" }], a >= b ? "cr" : "rs", { show: [card.uid] });
				card.wr = id === "cr" ? [0, 1] : [1, 2];
			}
			const cover = this.weatherCover(card).map(x => x.r + x.t).sort().join();
			const dup = this.s.weather.some(c => this.weatherCover(c).map(x => x.r + x.t).sort().join() === cover);
			this.s.weather.push(card);
			this.recalc();
			await this.fx("place", { uid: card.uid, weather: true });
			if (dup) {
				this.toGrave(card);
				this.recalc();
				await this.fx("update");
				return;
			}
			const w = d.abilities.includes("storm") ? "storm" : d.abilities.includes("white_frost") ? "frost" : d.last;
			await this.fx("weather", { name: ["frost", "fog", "rain", "storm", "clear"].includes(w) ? w : (w === "spider_web" ? "frost" : w === "tse_tse" ? "fog" : w === "dragon_wrath" ? "rain" : "storm") });
			if (d.abilities.includes("fog")) {
				for (let side = 0; side < 2; side++) {
					const pl = this.s.players[side];
					const fog = pl.deck.concat(pl.grave).filter(c => this.has(c, "fog_summoning"));
					for (const c of fog) {
						const from = this.locate(c.uid).zone;
						this.detach(c);
						await this.log(this.d(c).name + " erscheint aus dem Nebel.");
						await this.placeAuto(c, side, true, { from });
					}
				}
			}
		}
		async clearWeather() {
			if (this.s.zoria) this.s.zoria = [false, false];
			for (const c of this.s.weather.slice()) this.toGrave(c);
			this.recalc();
			await this.fx("update");
		}

		async decoySwap(p, decoy, target) {
			const l = this.locate(target.uid);
			if (!l || l.zone !== "row") return;
			this.detach(target);
			this.resetCard(target);
			target.holder = p;
			this.s.players[p].hand.push(target);
			this.recalc();
			await this.log(this.name(p) + " holt " + this.d(target).name + " mit " + this.d(decoy).name + " zurück auf die Hand.");
			if (this.d(decoy).type === "special") {
				decoy.holder = l.side;
				this.row(l.side, l.r).cards.push(decoy);
				this.recalc();
				await this.fx("place", { uid: decoy.uid, side: l.side, r: l.r });
			} else await this.placeUnit(decoy, l.side, l.r, true);
			await this.fx("update");
		}

		// ---------- Aktionen
		static actionKey(a) {
			if (!a) return "";
			return [a.type, a.uid || "", a.zone || "", a.row ? a.row.side + ":" + a.row.r : "", a.target || ""].join("|");
		}
		canPlay(p) { return this.legalActions(p).length > 1; }

		cardActions(p, card) {
			const d = this.d(card);
			const f = this.s.flags;
			const out = [];
			const op = 1 - p;
			const push = o => out.push(Object.assign({ type: "play", uid: card.uid }, o));
			if (d.type === "weather") { push({ zone: "weather" }); return out; }
			if (d.type === "special") {
				const ab = d.abilities;
				if (ab.includes("decoy")) {
					if (f.decoyCancelled) return out;
					for (let r = 0; r < 3; r++) for (const c of this.row(p, r).cards) if (this.isU(c)) push({ target: c.uid });
					return out;
				}
				if (d.rowSpecial) {
					if (ab.includes("lock")) {
						for (let r = 0; r < 3; r++) if (!this.isShielded(op, r) && !this.row(op, r).special.some(c => c.key === card.key)) push({ row: { side: op, r } });
					} else if (ab.includes("curse")) {
						for (const side of [op, p]) for (let r = 0; r < 3; r++) if (!this.row(side, r).special.some(c => this.has(c, "curse"))) push({ row: { side, r } });
					} else if (ab.includes("shield_c") || ab.includes("shield_r") || ab.includes("shield_s")) {
						const r = ab.includes("shield_c") ? 0 : ab.includes("shield_r") ? 1 : 2;
						if (!this.row(p, r).special.some(c => c.key === card.key)) push({ row: { side: p, r } });
					} else {
						for (let r = 0; r < 3; r++) {
							if (ab.includes("toussaint_wine") && r === 2) continue;
							const sp = this.row(p, r).special;
							if (sp.some(c => c.key === card.key)) continue;
							if (ab.includes("horn") && sp.some(c => this.has(c, "horn"))) continue;
							push({ row: { side: p, r } });
						}
					}
					return out;
				}
				if (ab.includes("scorch")) { if (!f.scorchCancelled) push({}); return out; }
				if (ab.includes("knockback")) {
					for (const r of [0, 1]) if (!this.isShielded(op, r)) push({ row: { side: op, r } });
					return out;
				}
				push({});
				return out;
			}
			if (d.type === "unit") {
				const side = this.spyLike(d) ? op : p;
				const rows = this.rowsOf(d);
				for (const r of rows) push({ row: { side, r } });
				if (d.abilities.includes("decoy") && !f.decoyCancelled) {
					for (const r of rows) for (const c of this.row(p, r).cards) if (this.isU(c)) push({ target: c.uid });
				}
			}
			return out;
		}
		leaderActions(p) {
			const pl = this.s.players[p];
			if (!pl.leaderAvailable || this.s.flags.whiteflame) return [];
			const ab = this.d(pl.leader).abilities[0];
			const op = 1 - p;
			const out = [];
			if (this.px && this.d(pl.leader).px) return [{ type: "leader" }];
			if (this.nt && !["meve_princess", "carlo_varese", "cyrus_hemmelfart", "alzur_maker"].includes(ab)) {
				if (ab === "king_bran" || ab === "madman_lugos") return [];
				if (((root.ABILITIES || {})[ab] || {}).passive) return [];
				return [{ type: "leader" }];
			}
			switch (ab) {
				case "alzur_maker":
					for (const c of this.boardCards(p)) if (this.isU(c)) out.push({ type: "leader", target: c.uid });
					break;
				case "anna_henrietta_duchess":
					for (let r = 0; r < 3; r++) if (this.row(op, r).special.some(c => this.has(c, "horn"))) out.push({ type: "leader", row: { side: op, r } });
					break;
				case "meve_princess":
				case "carlo_varese":
					for (let r = 0; r < 3; r++) if (this.canScorchRow(op, r)) out.push({ type: "leader", row: { side: op, r } });
					break;
				case "cyrus_hemmelfart":
					for (let r = 0; r < 3; r++) if (!this.isShielded(op, r) && !this.row(op, r).special.some(c => c.key === "spe_dimeritium_shackles")) out.push({ type: "leader", row: { side: op, r } });
					break;
				// „2 Karten abwerfen, dann 1 beliebige Karte aus dem Deck ziehen“ – nur mit mindestens 2 Handkarten
				case "eredin_destroyer":
				case "radovid_stern":
					if (pl.hand.length >= 2) out.push({ type: "leader" });
					break;
				default:
					out.push({ type: "leader" });
			}
			return out;
		}
		factionActions(p) {
			const pl = this.s.players[p];
			if (this.nt && pl.faction === "toussaint") return this.toussaintTargets(p).map(c => ({ type: "faction", target: c.uid }));
			if (pl.factionUses <= 0) return [];
			if (pl.faction === "witcher_universe" || pl.faction === "redania") return [{ type: "faction" }];
			if (pl.faction === "ofir") return pl.deck.some(c => this.d(c).type === "weather") ? [{ type: "faction" }] : [];
			if (pl.faction === "lyria_rivia") {
				const out = [];
				for (let r = 0; r < 3; r++) if (!this.row(p, r).special.some(c => c.key === "spe_lyria_rivia_morale")) out.push({ type: "faction", row: { side: p, r } });
				return out;
			}
			return [];
		}
		legalActions(p) {
			const out = [{ type: "pass" }];
			const fp = this.s.players[p];
			if (this.ext && fp.forced) {
				const fc = fp.hand.find(c => c.uid === fp.forced);
				const acts = fc ? this.cardActions(p, fc) : [];
				if (acts.length) return out.concat(acts);
			}
			for (const c of this.s.players[p].hand) out.push(...this.cardActions(p, c));
			out.push(...this.leaderActions(p));
			out.push(...this.factionActions(p));
			return out;
		}

		async execute(p, a) {
			const pl = this.s.players[p];
			this.s.turn++;
			if (a.type === "pass") {
				pl.passed = true;
				await this.log(this.name(p) + " passt.", { p, kind: "pass" });
				await this.fx("pass", { p });
				if (this.px) await this.triggerAllPx("pass", [p]);
				return;
			}
			if (a.type === "play") {
				const i = pl.hand.findIndex(c => c.uid === a.uid);
				if (i < 0) return;
				const card = pl.hand[i];
				pl.hand.splice(i, 1);
				card.holder = p;
				this.recalc();
				const d = this.d(card);
				await this.fx("play", { p, uid: card.uid, key: card.key });
				const where = a.row ? (a.row.side !== p ? " (gegnerische " : " (") + ["Nahkampf", "Fernkampf", "Belagerung"][a.row.r] + ")" : "";
				await this.log(this.name(p) + " spielt " + d.name + (d.type === "unit" && !a.target ? " [" + d.base + "]" : "") + where + ".", { p, key: card.key, kind: "play" });
				await this.resolvePlay(p, card, a);
				if (this.px && (d.type === "special" || d.type === "weather")) await this.specialPlayed(p);
				return;
			}
			if (a.type === "leader") return this.executeLeader(p, a);
			if (a.type === "faction") return this.executeFaction(p, a);
		}

		async resolvePlay(p, card, a) {
			const d = this.d(card);
			if (d.type === "weather") return this.playWeather(card, p);
			if (a.target) {
				const t = this.findCard(a.target);
				if (t) return this.decoySwap(p, card, t);
			}
			if (d.type === "special") {
				const ab = d.abilities;
				if (d.rowSpecial) return this.placeSpecial(card, p, a.row.side, a.row.r);
				if (this.px && d.px && d.px.some(e => e.on === "play")) { await this.runPx(card, "play", { p, side: p }); this.toGrave(card); this.recalc(); await this.fx("update"); return; }
				if (this.ext && await this.resolveSpecialNT(p, card, a)) { this.recalc(); await this.fx("update"); return; }
				if (ab.includes("scorch")) {
					await this.scorchAll(null);
					this.toGrave(card);
				} else if (ab.includes("cintra_slaughter")) {
					const targets = this.boardCards(p).filter(c => this.active(c, "cintra_slaughter"));
					await this.killMany(targets);
					this.toGrave(card);
					await this.draw(p, targets.length);
				} else if (ab.includes("seize")) {
					await this.seize(p);
					this.toGrave(card);
				} else if (ab.includes("knockback")) {
					await this.knockback(a.row.side, a.row.r);
					this.toGrave(card);
				} else if (ab.includes("bank")) {
					this.toGrave(card);
					await this.draw(p, 1);
				} else this.toGrave(card);
				this.recalc();
				await this.fx("update");
				return;
			}
			if (d.type === "unit") return this.placeUnit(card, a.row.side, a.row.r, true, { from: "hand" });
		}

		async playWeatherFromDeck(p, ab) {
			const deck = this.s.players[p].deck;
			const c = deck.find(x => x.key === "spe_" + ab) || deck.find(x => this.d(x).type === "weather" && this.d(x).abilities.length === 1 && this.d(x).abilities[0] === ab);
			if (!c) { await this.log("Keine passende Wetterkarte im Deck."); return; }
			this.detach(c);
			await this.playWeather(c, p);
		}
		async leaderHorn(p, r) {
			if (this.row(p, r).special.some(c => this.has(c, "horn"))) return;
			await this.placeSpecial(this.newCard("spe_horn", p, true), p, p, r);
		}

		async executeLeader(p, a, free = false) {
			const pl = this.s.players[p];
			const op = 1 - p;
			const wasAvail = pl.leaderAvailable;
			pl.leaderAvailable = false;
			const ld = this.d(pl.leader);
			const ab = ld.abilities[0];
			if (!free && this.nt && ab === "holger_blakhand") { pl.leaderUses = Math.max(0, (pl.leaderUses || 1) - 1); pl.leaderAvailable = pl.leaderUses > 0; }
			if (free) pl.leaderAvailable = wasAvail;
			await this.fx("leader", { p });
			await this.log(this.name(p) + " nutzt die Anführerfähigkeit von " + ld.name + ".", { p, key: pl.leader.key, kind: "leader" });
			const askCards = (side, req) => this.ask(side, req);
			if (this.px && ld.px) {
				if (!free && ld.uses > 1) { pl.leaderUses = Math.max(0, (pl.leaderUses || ld.uses) - 1); pl.leaderAvailable = pl.leaderUses > 0; }
				await this.runPx(pl.leader, "use", { p, side: p, r: a.row ? a.row.r : undefined });
				this.recalc(); await this.fx("update"); return;
			}
			if (this.nt && await this.executeLeaderNT(p, a, ab)) { this.recalc(); await this.fx("update"); return; }
			switch (ab) {
				case "foltest_king": await this.playWeatherFromDeck(p, "fog"); break;
				case "emhyr_imperial": await this.playWeatherFromDeck(p, "rain"); break;
				case "francesca_pureblood": await this.playWeatherFromDeck(p, "frost"); break;
				case "foltest_lord":
				case "vilgefortz_sorcerer":
					await this.fx("weather", { name: "clear" });
					await this.clearWeather();
					break;
				case "foltest_siegemaster": await this.leaderHorn(p, 2); break;
				case "eredin_commander": await this.leaderHorn(p, 0); break;
				case "francesca_beautiful": await this.leaderHorn(p, 1); break;
				case "foltest_steelforged": await this.scorchRow(op, 2); break;
				case "foltest_son": await this.scorchRow(op, 1); break;
				case "francesca_queen":
				case "cosimo_malaspina": await this.scorchRow(op, 0); break;
				case "emhyr_emperor": {
					const hand = this.s.players[op].hand.slice();
					const picks = [];
					while (picks.length < 3 && hand.length) picks.push(hand.splice(this.rand(0, hand.length), 1)[0].uid);
					await this.fx("reveal", { p, uids: picks, title: "3 zufällige Karten aus der Hand des Gegners" });
					break;
				}
				case "emhyr_relentless": {
					const pool = this.s.players[op].grave.filter(c => this.isU(c));
					if (!pool.length) break;
					const ans = await askCards(p, { kind: "cards", source: "grave_op", purpose: "toHand", title: "Karte aus dem gegnerischen Friedhof nehmen", options: pool.map(c => c.uid), min: 1, max: 1 });
					const c = pool.find(x => x.uid === ans[0]) || pool[0];
					this.detach(c);
					c.holder = p;
					this.s.players[p].hand.push(c);
					await this.log(this.name(p) + " nimmt " + this.d(c).name + " aus dem gegnerischen Friedhof.");
					break;
				}
				case "eredin_bringer_of_death": {
					const pool = pl.grave.filter(c => this.isU(c));
					if (!pool.length) break;
					const ans = await askCards(p, { kind: "cards", source: "grave", purpose: "toHand", title: "Einheit aus deinem Friedhof auf die Hand nehmen", options: pool.map(c => c.uid), min: 1, max: 1 });
					const c = pool.find(x => x.uid === ans[0]) || pool[0];
					this.detach(c);
					c.holder = p;
					pl.hand.push(c);
					break;
				}
				case "anna_henrietta_ladyship": {
					const pool = pl.grave.filter(c => this.isU(c));
					if (!pool.length) break;
					const ans = await askCards(p, { kind: "cards", source: "grave", purpose: "revive", title: "Einheit wiederbeleben und spielen", options: pool.map(c => c.uid), min: 1, max: 1 });
					const c = pool.find(x => x.uid === ans[0]) || pool[0];
					this.detach(c);
					await this.placeAuto(c, p, true, { from: "grave" });
					break;
				}
				case "eredin_destroyer":
				case "radovid_stern": {
					if (pl.hand.length < 2) break;
					const n = 2;
					if (n > 0) {
						const ans = await askCards(p, { kind: "cards", source: "hand", purpose: "discard", title: "2 Karten abwerfen", options: pl.hand.map(c => c.uid), min: n, max: n });
						const picked = this.pickValid(pl.hand, ans, n);
						for (const c of picked) this.toGrave(c);
						this.recalc();
						await this.fx("update");
					}
					if (pl.deck.length) {
						const ans = await askCards(p, { kind: "cards", source: "deck", purpose: "toHand", title: "1 Karte aus deinem Deck ziehen", options: pl.deck.map(c => c.uid), min: 1, max: 1, sort: true });
						const c = pl.deck.find(x => x.uid === ans[0]) || pl.deck[pl.deck.length - 1];
						this.detach(c);
						c.holder = p;
						pl.hand.push(c);
						await this.fx("draw", { p, n: 1 });
					}
					break;
				}
				case "eredin_king": {
					const seen = new Set();
					const pool = pl.deck.filter(c => this.d(c).type === "weather" && !seen.has(c.key) && seen.add(c.key));
					if (!pool.length) { await this.log("Keine Wetterkarte im Deck."); break; }
					const ans = await askCards(p, { kind: "cards", source: "deck", purpose: "weather", title: "Wetterkarte aus dem Deck spielen", options: pool.map(c => c.uid), min: 1, max: 1 });
					const c = pool.find(x => x.uid === ans[0]) || pool[0];
					this.detach(c);
					await this.playWeather(c, p);
					break;
				}
				case "crach_an_craite":
					for (const side of [p, op]) for (const c of this.s.players[side].grave.slice()) { this.detach(c); this.insertRandom(side, c); }
					this.recalc();
					await this.fx("update");
					break;
				case "queen_calanthe": {
					const pool = pl.hand.filter(c => this.isU(c));
					if (!pool.length) break;
					const ans = await askCards(p, { kind: "cards", source: "hand", purpose: "playUnit", title: "Einheit aus der Hand spielen", options: pool.map(c => c.uid), min: 1, max: 1 });
					const c = pool.find(x => x.uid === ans[0]) || pool[0];
					this.detach(c);
					await this.placeAuto(c, p, true, { from: "hand" });
					await this.draw(p, 1);
					break;
				}
				case "fake_ciri": {
					if (!pl.hand.length) break;
					const ans = await askCards(p, { kind: "cards", source: "hand", purpose: "discard", title: "1 Karte abwerfen", options: pl.hand.map(c => c.uid), min: 1, max: 1 });
					for (const c of this.pickValid(pl.hand, ans, 1)) this.toGrave(c);
					await this.draw(p, 2);
					break;
				}
				case "radovid_ruthless":
					this.s.flags.scorchCancelled = true;
					await this.fx("notify", { text: "Versengen ist für diese Runde aufgehoben", icon: "realms" });
					break;
				case "anna_henrietta_grace":
					this.s.flags.decoyCancelled = true;
					await this.fx("notify", { text: "Köder sind für diese Runde aufgehoben", icon: "toussaint" });
					break;
				case "alzur_maker": {
					const t = this.findCard(a.target);
					if (t) await this.killMany([t]);
					await this.placeAuto(this.newCard("wu_koshchey", p, true), p, true);
					break;
				}
				case "anna_henrietta_duchess": {
					const sp = this.row(a.row.side, a.row.r).special;
					const horn = sp.find(c => this.has(c, "horn"));
					if (horn) { this.toGrave(horn); this.recalc(); await this.fx("update"); }
					break;
				}
				case "meve_princess":
				case "carlo_varese":
					await this.scorchRow(a.row.side, a.row.r);
					break;
				case "francis_bedlam": {
					const spies = this.boardCards(0).concat(this.boardCards(1)).filter(c => this.isU(c) && this.has(c, "spy"));
					await this.killMany(spies);
					break;
				}
				case "cyprian_wiley": await this.seize(p); break;
				case "gudrun_bjornsdottir": await this.placeAuto(this.newCard("sy_flyndr_crew", p, true), p, true); break;
				case "cyrus_hemmelfart": await this.placeSpecial(this.newCard("spe_dimeritium_shackles", p, true), p, a.row.side, a.row.r); break;
				case "azar_javed": {
					const heroes = this.boardCards(op).filter(c => this.d(c).hero);
					if (!heroes.length) break;
					const min = Math.min(...heroes.map(c => c.power));
					await this.killMany([heroes.find(c => c.power === min)]);
					break;
				}
				case "baal_zebuth": {
					const g = this.s.players[op].grave;
					if (!g.length) break;
					const n = Math.min(2, g.length);
					const ans = await askCards(p, { kind: "cards", source: "grave_op", purpose: "toDeckOp", title: "2 Karten zurück ins gegnerische Deck mischen", options: g.map(c => c.uid), min: n, max: n });
					for (const c of this.pickValid(g, ans, n)) { this.detach(c); this.insertRandom(op, c); }
					this.recalc();
					await this.fx("update");
					break;
				}
				case "rarog": {
					const g = pl.grave;
					if (!g.length) break;
					const c = g[this.rand(0, g.length)];
					this.detach(c);
					c.holder = p;
					pl.hand.push(c);
					for (const x of g.slice()) { this.detach(x); this.insertRandom(p, x); }
					this.recalc();
					await this.fx("draw", { p, n: 1 });
					break;
				}
				case "francesca_hope": {
					const moves = this.hopeMoves(p);
					for (const m of moves) { this.detach(m.card); this.row(p, m.to).cards.push(m.card); }
					this.recalc();
					await this.fx("update");
					break;
				}
			}
			this.recalc();
			await this.fx("update");
		}
		hopeMoves(p) {
			const moves = [];
			for (const r of [0, 1]) {
				for (const c of this.row(p, r).cards.slice()) {
					if (this.d(c).row !== "agile") continue;
					const before = c.power;
					const to = 1 - r;
					const row = this.row(p, r), dest = this.row(p, to);
					row.cards.splice(row.cards.indexOf(c), 1);
					dest.cards.push(c);
					this.recalc();
					const after = c.power;
					dest.cards.splice(dest.cards.indexOf(c), 1);
					row.cards.push(c);
					this.recalc();
					if (after > before) moves.push({ card: c, to, gain: after - before });
				}
			}
			return moves;
		}
		pickValid(pool, ans, n) {
			const out = [];
			for (const uid of (ans || [])) {
				const c = pool.find(x => x.uid === uid);
				if (c && !out.includes(c)) out.push(c);
			}
			for (const c of pool) { if (out.length >= n) break; if (!out.includes(c)) out.push(c); }
			return out.slice(0, n);
		}

		async executeFaction(p, a) {
			const pl = this.s.players[p];
			if (this.nt && pl.faction === "toussaint") { await this.toussaintTransform(p, a.target); return; }
			pl.factionUses = Math.max(0, pl.factionUses - 1);
			if (pl.faction === "redania") {
				await this.fx("notify", { text: this.name(p) + " setzt einen Zug aus", icon: "redania" });
				await this.log(this.name(p) + " setzt einen Zug aus (Redanien).");
			} else if (pl.faction === "ofir") {
				const seen = new Set();
				const pool = pl.deck.filter(c => this.d(c).type === "weather" && !seen.has(c.key) && seen.add(c.key));
				const c = (await this.pick(p, pool, { source: "deck", purpose: "weather", title: "Ofir: Wetterkarte aus dem Deck spielen" }))[0];
				if (c) { this.detach(c); await this.log(this.name(p) + " spielt " + this.d(c).name + " (Ofir)."); await this.playWeather(c, p); }
			} else if (pl.faction === "witcher_universe") {
				await this.fx("notify", { text: this.name(p) + " setzt einen Zug aus", icon: "witcher_universe" });
				await this.log(this.name(p) + " setzt einen Zug aus (Fraktionsfähigkeit).");
			} else if (pl.faction === "lyria_rivia") {
				await this.placeSpecial(this.newCard("spe_lyria_rivia_morale", p, true), p, p, a.row.r);
				await this.log(this.name(p) + " nutzt den Moralschub von Lyria & Rivia.");
			}
		}

		// ---------- Entscheidungen
		async race(promise) {
			const r = await Promise.race([promise, this._abort]);
			if (this.s.over && this.s.forfeit !== null && !this.sim) throw ABORT;
			if (r === ABORT) throw ABORT;
			return r;
		}
		async ask(p, req) {
			req.p = p;
			const ctrl = this.controllers[p];
			if (this.undo && this.undo.p === p && !this.undo.asked && !req.redraw) req.cancelable = true;
			if (this.undo) this.undo.asked = true;
			let ans = ctrl && ctrl.choose ? await this.race(Promise.resolve(ctrl.choose(this, p, req))) : null;
			if (ans === UNDO && req.cancelable) throw { undoPlay: true };
			if (req.kind === "option") {
				// Reihenwahl mit Position (Beta): Antwort „r1@3“ = Reihe r1, Position 3
				if (req.posPick && typeof ans === "string") { const m = /^(.+)@(\d+)$/.exec(ans); if (m && req.options.some(o => o.id === m[1])) return ans; }
				if (!req.options.some(o => o.id === ans)) ans = req.options[0].id;
				return ans;
			}
			if (!Array.isArray(ans)) ans = [];
			ans = ans.filter(u => req.options.includes(u));
			ans = [...new Set(ans)].slice(0, req.max);
			while (ans.length < req.min) {
				const extra = req.options.find(u => !ans.includes(u));
				if (extra === undefined) break;
				ans.push(extra);
			}
			return ans;
		}
		forfeit(p) {
			if (this.s.over) return;
			this.s.over = true;
			this.s.forfeit = p;
			this.s.winner = 1 - p;
			this._abortRes(ABORT);
		}

		// ---------- Ablauf
		async run() {
			try {
				await this.setup();
				while (!this.s.over) {
					await this.playRound();
				}
			} catch (e) {
				// Nach Aufgabe/Abbruch laufen evtl. noch Reste des alten Zuges – deren Fehler sind egal
				if (e !== ABORT && !(this.s.over && this.s.forfeit !== null)) throw e;
			}
			this.s.phase = "over";
			await this.fx("gameEnd", { winner: this.s.winner, forfeit: this.s.forfeit });
			return this.s.winner;
		}

		async setup() {
			const s = this.s;
			// Decks aufbauen und mischen
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				const deck = this.deckInput[p];
				pl.leader = this.newCard(deck.leader, p);
				for (const [key, n] of deck.cards) for (let i = 0; i < n; i++) pl.deck.push(this.newCard(key, p));
				for (let i = pl.deck.length - 1; i > 0; i--) {
					const j = this.rand(1 + p, i + 1);
					[pl.deck[i], pl.deck[j]] = [pl.deck[j], pl.deck[i]];
				}
				pl.factionUses = pl.faction === "lyria_rivia" ? 1 : 0;
				if (this.nt && ["redania", "ofir"].includes(pl.faction)) pl.factionUses = 1;
			}
			const abs = [0, 1].map(p => this.d(s.players[p].leader).abilities[0]);
			if (this.nt) {
				for (let p = 0; p < 2; p++) {
					const meta = (root.ABILITIES || {})[abs[p]] || {};
					s.players[p].leaderAvailable = !meta.passive;
					if (abs[p] === "holger_blakhand") s.players[p].leaderUses = 2;
					switch (abs[p]) {
						case "eredin_treacherous": s.flags.spyMult = 2; break;
						case "vilgefortz_magician_kovir": s.flags.spyMult = 0.5; break;
						case "meve_white_queen": s.flags.medicCount = 2; break;
						case "zerrikanterment": s.flags.worshipBoost *= 2; break;
					}
				}
			} else if (this.px && [0, 1].some(p => this.d(s.players[p].leader).px)) {
				for (let p = 0; p < 2; p++) {
					const ld = this.d(s.players[p].leader);
					const meta = (root.ABILITIES || {})[abs[p]] || {};
					s.players[p].leaderAvailable = ld.px ? true : (!PASSIVE.includes(abs[p]) && !meta.passive);
					if (ld.uses > 1) s.players[p].leaderUses = ld.uses;
					if (!ld.px) switch (abs[p]) {
						case "eredin_treacherous": s.flags.spyMult = 2; break;
						case "king_bran": s.flags.halfWeather[p] = true; break;
					}
				}
			} else if (abs.includes("emhyr_whiteflame")) {
				s.flags.whiteflame = true;
				s.players.forEach(pl => (pl.leaderAvailable = false));
			} else {
				for (let p = 0; p < 2; p++) {
					const meta = (root.ABILITIES || {})[abs[p]] || {};
					s.players[p].leaderAvailable = !PASSIVE.includes(abs[p]) && !meta.passive;
					switch (abs[p]) {
						case "emhyr_invader": s.flags.randomRespawn = true; break;
						case "eredin_treacherous": s.flags.spyMult = 2; break;
						case "vilgefortz_magician_kovir": s.flags.spyMult = 0.5; break;
						case "king_bran": s.flags.halfWeather[p] = true; break;
						case "meve_white_queen": s.flags.medicCount = 2; break;
						case "zerrikanterment": s.flags.worshipBoost *= 2; break;
					}
				}
			}
			this.recalc();
			await this.fx("setup");
			for (let p = 0; p < 2; p++) await this.draw(p, this.nt ? (abs[p] === "francesca_daisy" ? 13 : s.players[p].faction === "wild_hunt" ? 11 : 10) : 10);
			if (this.nt) {
				for (let p = 0; p < 2; p++) if (abs[p] === "francesca_daisy") {
					const pl = s.players[p];
					const back = await this.pick(p, pl.hand.slice(), { min: Math.min(2, pl.hand.length), max: 2, source: "hand", purpose: "discard", title: "Gänseblümchen: 2 Karten zurück ins Deck mischen" });
					for (const c of back) { this.detach(c); this.insertRandom(p, c); }
					this.recalc();
					await this.fx("update");
				}
			} else if (!s.flags.whiteflame) {
				for (let p = 0; p < 2; p++) if (abs[p] === "francesca_daisy") await this.draw(p, 1);
			}
			if (s.flags.whiteflame) await this.fx("notify", { text: "Emhyr: Weiße Flamme hebt die Anführerfähigkeiten auf", icon: "nilfgaard" });
			if (s.flags.medicCount === 2) await this.fx("notify", { text: "Weiße Königin: Sanitäter beleben 2 Einheiten", icon: "lyria_rivia" });
			for (let p = 0; p < 2; p++) {
				if (s.players[p].faction === "syndicate" && !this.px) {
					await this.placeAuto(this.newCard("sy_sigi_reuven", p, false), p, true);
				}
				if (this.nt && abs[p] === "ofir_aamad_crown" && DEFS.ofir_ofieri_prince) {
					await this.placeAuto(this.newCard("ofir_ofieri_prince", p, false), p, true);
				}
			}
			// Wer beginnt?
			// Classic Plus: keine Fraktionsfähigkeiten – immer Münzwurf
			const scoia = this.px ? [] : [0, 1].filter(p => s.players[p].faction === "scoiatael");
			if (scoia.length === 1) {
				const p = scoia[0];
				const ans = await this.ask(p, { kind: "option", purpose: "first", title: "Scoia'tael: Wer soll beginnen?", options: [{ id: "me", label: "Ich beginne" }, { id: "op", label: "Gegner beginnt" }] });
				s.first = ans === "me" ? p : 1 - p;
				await this.fx("notify", { text: this.name(s.first) + " beginnt (Scoia'tael-Fähigkeit)", icon: "scoiatael", first: s.first });
			} else {
				s.first = this.rand(0, 2);
				await this.fx("coin", { first: s.first });
				await this.fx("notify", { text: this.name(s.first) + " beginnt (Münzwurf)", icon: "coin", first: s.first });
			}
			// Karten tauschen (beide gleichzeitig – getrennte Zufallsströme)
			s.phase = "redraw";
			await Promise.all([0, 1].map(p => this.redraw(p)));
			s.phase = "play";
		}
		async redraw(p) {
			const pl = this.s.players[p];
			const n = this.nt && (pl.faction === "novigrad" || pl.faction === "toussaint") ? 3 : 2;
			for (let i = 0; i < n; i++) {
				if (!pl.deck.length) break;
				const ans = await this.ask(p, { kind: "cards", source: "hand", redraw: true, purpose: "redraw", step: i, left: n - i, title: "Karten tauschen (" + (n - i) + " übrig)", hint: "Wähle eine Karte zum Tauschen – oder beende das Tauschen.", options: pl.hand.map(c => c.uid), min: 0, max: 1 });
				if (!ans.length) break;
				const card = pl.hand.find(c => c.uid === ans[0]);
				if (!card) break;
				const drawn = pl.deck.pop();
				pl.hand.splice(pl.hand.indexOf(card), 1);
				pl.hand.push(drawn);
				this.insertRandom(p, card);
				this.recalc();
				await this.fx("redrawn", { p, out: card.uid, in: drawn.uid });
			}
			await this.fx("redrawDone", { p });
		}

		async startRound() {
			const s = this.s;
			s.round++;
			s.flags.scorchCancelled = false;
			s.flags.decoyCancelled = false;
			for (const pl of s.players) pl.passed = false;
			for (let side = 0; side < 2; side++) for (const c of this.boardCards(side)) c.noRemove = false;
			await this.fx("roundStart", { round: s.round });
			const prev = s.history[s.round - 2];
			if (false) for (let p = 0; p < 2; p++) if (s.players[p].faction === "syndicate") {
				s.players[p].coins = (s.players[p].coins || 0) + 2;
				await this.fx("notify", { text: this.name(p) + " erhält 2 Kronen (Syndikat)", icon: "syndicate" });
			}
			if (this.nt) await this.roundStartNT();
			else for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				if (pl.faction === "witcher_universe") pl.factionUses = 1;
				if (!prev) continue;
				if (pl.faction === "realms" && prev.winner === p && pl.deck.length && !this.px) {
					await this.draw(p, 1);
					await this.fx("notify", { text: this.name(p) + " zieht eine Karte (Nördliche Königreiche)", icon: "realms" });
				}
				if (pl.faction === "toussaint" && prev.winner !== p && pl.deck.length) {
					await this.draw(p, 1);
					await this.fx("notify", { text: this.name(p) + " zieht eine Karte (Toussaint)", icon: "toussaint" });
				}
				if (pl.faction === "zerrikania" && prev.winner !== p) {
					const pool = pl.grave.filter(c => this.isU(c));
					if (pool.length) {
						await this.fx("notify", { text: this.name(p) + " belebt eine Einheit wieder (Zerrikanien)", icon: "zerrikania" });
						let pick;
						if (s.flags.randomRespawn) pick = pool[this.rand(0, pool.length)];
						else {
							const ans = await this.ask(p, { kind: "cards", source: "grave", purpose: "revive", title: "Zerrikanien: Einheit wiederbeleben", options: pool.map(c => c.uid), min: 1, max: 1 });
							pick = pool.find(c => c.uid === ans[0]) || pool[0];
						}
						this.detach(pick);
						await this.placeAuto(pick, p, true, { from: "grave" });
					}
				}
			}
			if (s.round === 3 && !this.px) {
				for (let p = 0; p < 2; p++) {
					const pl = s.players[p];
					if (pl.faction !== "skellige") continue;
					const pool = pl.grave.filter(c => this.isU(c));
					if (!pool.length) continue;
					await this.fx("notify", { text: this.name(p) + ": Skellige-Fähigkeit – 2 Einheiten kehren zurück", icon: "skellige" });
					for (let i = 0; i < 2 && pool.length; i++) {
						const c = pool.splice(this.rand(0, pool.length), 1)[0];
						this.detach(c);
						await this.placeAuto(c, p, true, { from: "grave" });
					}
				}
			}
			this.recalc();
			await this.fx("update");
		}

		async playRound() {
			const s = this.s;
			await this.startRound();
			const prev = s.history[s.round - 2];
			let cur;
			if (s.round === 1) cur = s.first;
			else if (prev && prev.winner !== null) cur = prev.winner;
			else cur = s.round % 2 === 0 ? 1 - s.first : s.first;
			const scoiaNT = [0, 1].filter(p => s.players[p].faction === "scoiatael");
			if (this.nt && s.round > 1 && scoiaNT.length === 1) {
				const p = scoiaNT[0];
				const ans = await this.ask(p, { kind: "option", purpose: "first", title: "Scoia'tael: Wer beginnt Runde " + s.round + "?", options: [{ id: "me", label: "Ich beginne" }, { id: "op", label: "Gegner beginnt" }] });
				cur = ans === "me" ? p : 1 - p;
				await this.fx("notify", { text: this.name(cur) + " beginnt (Scoia'tael-Fähigkeit)", icon: "scoiatael", first: cur });
			}
			for (let p = 0; p < 2; p++) if (!this.canPlay(p)) s.players[p].passed = true;
			let firstTurn = true;
			while (!(s.players[0].passed && s.players[1].passed)) {
				if (s.players[cur].passed) cur = 1 - cur;
				s.cur = cur;
				await this.fx("turn", { p: cur, first: firstTurn, opPassed: s.players[1 - cur].passed });
				firstTurn = false;
				for (;;) {
					const legal = this.legalActions(cur);
					const ctrl = this.controllers[cur];
					let a = await this.race(Promise.resolve(ctrl.chooseAction(this, cur, legal)));
					const key = Game.actionKey(a);
					const match = legal.find(x => Game.actionKey(x) === key);
					if (!match) {
						if (ctrl && ctrl.remote) throw new Error("Ungültige Aktion vom Gegner (Desync): " + key);
						a = { type: "pass" };
					} else a = match;
					if (await this.execUndoable(cur, a) !== "undo") break;
				}
				if (s.over) return;
				if (this.nt) { await this.turnEndNT(cur); if (s.over) return; }
				if (this.px) { await this.turnEndPx(cur); if (s.over) return; }
				const pl = s.players[cur];
				if (!pl.passed && !this.canPlay(cur)) {
					pl.passed = true;
					await this.log(this.name(cur) + " hat keine Karten mehr und passt.", { p: cur, kind: "pass" });
					await this.fx("pass", { p: cur, auto: true });
				}
				await this.fx("turnEnd", { p: cur });
				cur = 1 - cur;
			}
			s.cur = null;
			await this.endRound();
		}

		async endRound() {
			const s = this.s;
			if (this.px && !s.over) {
				const first = s.first === null ? 0 : s.first;
				await this.triggerAllPx("roundEnd", [first, 1 - first]);
			}
			this.recalc();
			const t = [this.total(0), this.total(1)];
			let diff = t[0] - t[1];
			let nilfDraw = false;
			if (diff === 0) {
				const n0 = !this.px && s.players[0].faction === "nilfgaard", n1 = !this.px && s.players[1].faction === "nilfgaard";
				if (n0 !== n1) { diff = n0 ? 1 : -1; nilfDraw = true; }
			}
			const winner = diff > 0 ? 0 : diff < 0 ? 1 : null;
			s.history.push({ winner, scores: t, nilfDraw });
			// Rundenende-Effekte
			if (this.ext) await this.roundEndNT();
			for (let p = 0; p < 2; p++) {
				if (this.nt || this.px || s.players[p].faction !== "monsters") continue;
				const units = this.boardCards(p).filter(c => this.isU(c) && !c.noRemove);
				if (units.length) {
					const c = units[this.rand(0, units.length)];
					c.noRemove = true;
					await this.log(this.name(p) + ": " + this.d(c).name + " bleibt liegen (Monster).");
				}
			}
			for (let p = 0; p < 2; p++) {
				for (const c of this.boardCards(p)) {
					if (!this.active(c, "resilience")) continue;
					const last = this.d(c).last;
					const same = this.boardCards(p).filter(x => this.d(x).abilities.includes(last));
					if (same.length >= 2) {
						c.noRemove = true;
						await this.fx("anim", { uid: c.uid, name: "resilience" });
					}
				}
			}
			for (let p = 0; p < 2; p++) {
				if (winner === p) continue;
				s.players[p].health = Math.max(0, s.players[p].health - 1);
			}
			if (s.players[0].health === 0 || s.players[1].health === 0) {
				s.over = true;
				const h0 = s.players[0].health, h1 = s.players[1].health;
				s.winner = h0 === 0 && h1 === 0 ? null : h0 === 0 ? 1 : 0;
			}
			await this.fx("roundEnd", { winner, scores: t, nilfDraw, round: s.round });
			await this.log("Runde " + s.round + ": " + t[0] + " : " + t[1] + " – " + (winner === null ? "Unentschieden" : this.name(winner) + " gewinnt" + (nilfDraw ? " (Nilfgaard)" : "")) + ".", { kind: "round" });
			// Feld räumen (nach der letzten Runde bleibt das Brett liegen)
			if (s.over) { this.recalc(); await this.fx("update"); return; }
			for (let side = 0; side < 2; side++) {
				for (let r = 0; r < 3; r++) {
					const row = this.row(side, r);
					for (const c of row.special.slice()) if (!c.noRemove) this.toGrave(c);
					for (const c of row.cards.slice()) {
						if (c.noRemove) continue;
						if (!this.locate(c.uid)) continue;
						await this.destroy(c, true, { roundEnd: true });
					}
				}
			}
			for (const c of s.weather.slice()) this.toGrave(c);
			if (this.ext) s.zoria = [false, false];
			this.recalc();
			await this.fx("update");
		}
		async roundEndNT() {
			const s = this.s;
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				pl.forced = null;
				if (this.nt && pl.faction === "monsters" && pl.retake > 0) {
					const pool = this.boardCards(p).filter(c => this.isU(c) && !c.noRemove);
					const c = (await this.pick(p, pool, { min: 0, max: 1, purpose: "retake", title: "Monster: Eine Einheit zurück auf die Hand nehmen? (1× pro Partie)", hint: "Ohne Auswahl bestätigen, um die Fähigkeit aufzuheben." }))[0];
					if (c) { pl.retake = 0; this.toHand(p, c); await this.log(this.name(p) + " nimmt " + this.d(c).name + " zurück auf die Hand (Monster)."); await this.fx("update"); }
				}
				for (const c of this.boardCards(p)) if (this.immortal(c) && !c.immUsed) { c.noRemove = true; c.immUsed = true; await this.fx("anim", { uid: c.uid, name: "immortal" }); }
				if (pl.fleetLater > 0) { const n = pl.fleetLater; pl.fleetLater = 0; await this.draw(p, n); }
			}
		}

		// =====================================================================================
		// Classic Plus: datengesteuerte Effekte (d.px)
		// =====================================================================================
		pxOf(card, on) { const d = this.d(card); return d.px ? d.px.filter(e => e.on === on) : []; }
		hasTag(card, tag) { return !tag || this.d(card).tags.includes(tag); }
		async runPx(card, on, ctx) {
			for (const e of this.pxOf(card, on)) {
				if (this.s.over) return;
				await this.pxDo(card, e, ctx);
			}
		}
		pxTargets(p, e, card) {
			const z = e.z || "board";
			const ok = c => this.d(c).type === "unit" && !this.d(c).hero && this.hasTag(c, e.tag) && (!card || c.uid !== card.uid || e.t === "self");
			const pl = this.s.players[p];
			if (z === "hand") return pl.hand.filter(ok);
			if (z === "deck") return pl.deck.filter(ok);
			if (z === "grave") return pl.grave.filter(ok);
			if (z === "hdg") return pl.hand.concat(pl.deck, pl.grave).filter(ok);
			if (z === "hd") return pl.hand.concat(pl.deck).filter(ok);
			if (z === "hg") return pl.hand.concat(pl.grave).filter(ok);
			if (z === "every") return this.boardCards(p).filter(c => ok(c) && !this.isHero(c)).concat(pl.hand.filter(ok), pl.deck.filter(ok));
			return this.boardCards(p).filter(c => ok(c) && !this.isHero(c));
		}
		enemyTargets(p, e) {
			const op = 1 - p;
			const out = [];
			for (let r = 0; r < 3; r++) {
				if (this.isShielded(op, r)) continue;
				for (const c of this.row(op, r).cards) if (this.killable(c) && this.hasTag(c, e.tag) && (!e.only || (e.only === "poisoned" ? c.poison > 0 : e.only === "hurt" ? c.hurt : true))) out.push(c);
			}
			return out;
		}
		addBoost(c, n, perm) {
			const l = this.locate(c.uid);
			if (perm || !l || l.zone !== "row") c.perm = (c.perm || 0) + n;
			else c.plus = (c.plus || 0) + n;
		}
		async damage(c, n, poison) {
			if (!this.locate(c.uid) || n <= 0) return;
			const src = this.pxSrc;
			if (!poison && src && src.uid !== c.uid) await this.fx("shot", { from: src.uid, to: c.uid, n, type: "dmg", p: src.holder });
			await this.log((poison ? "Gift → " : src && src.uid !== c.uid ? this.d(src).name + " → " : "") + this.d(c).name + ": " + n + " Schaden.", { kind: "dmg", p: src ? src.holder : undefined });
			const a = Math.min(c.armor || 0, n);
			c.armor = (c.armor || 0) - a;
			n -= a;
			if (n > 0) { c.plus = (c.plus || 0) - n; c.hurt = true; }
			this.recalc();
			await this.fx("anim", { uid: c.uid, name: poison ? "curse" : "scorch" });
			if (this.baseOf(c) <= 0) await this.killMany([c]);
			else if (n > 0 && !poison && this.pxOf(c, "hurt").length) {
				const l = this.locate(c.uid);
				if (l && l.zone === "row" && !c.locked) await this.runPx(c, "hurt", { p: l.side, side: l.side, r: l.r });
			}
		}
		// Gift: vergiftete Einheiten verlieren am Ende jedes Zuges ihres Besitzers 1 Stärke je Giftstufe
		async poisonTick(side) {
			for (const c of this.boardCards(side).slice()) {
				if (!c.poison || !this.locate(c.uid) || this.isHero(c)) continue;
				await this.damage(c, c.poison, true);
			}
		}
		// Zugende-Effekte (z. B. Schützen, Langschiffe) und Gift
		async turnEndPx(p) {
			for (const c of this.boardCards(p).slice()) {
				if (this.s.over) return;
				const l = this.locate(c.uid);
				if (!l || l.zone !== "row" || c.locked || !this.pxOf(c, "turnEnd").length) continue;
				await this.runPx(c, "turnEnd", { p: this.spyLike(this.d(c)) ? 1 - l.side : l.side, side: l.side, r: l.r });
			}
			await this.poisonTick(p);
			this.recalc();
			await this.fx("update");
		}
		// Rundenende (vor der Wertung) bzw. beim Passen: Finisher-Effekte
		async triggerAllPx(on, sides) {
			for (const p of sides) for (const c of this.boardCards(p).slice()) {
				if (this.s.over) return;
				const l = this.locate(c.uid);
				if (!l || l.zone !== "row" || c.locked || !this.pxOf(c, on).length) continue;
				await this.runPx(c, on, { p: this.spyLike(this.d(c)) ? 1 - l.side : l.side, side: l.side, r: l.r });
			}
			this.recalc();
			await this.fx("update");
		}
		async discardCard(p, c) {
			if (!this.locate(c.uid)) return;
			this.toGrave(c);
			await this.log(this.name(p) + " wirft " + this.d(c).name + " ab.");
			if (this.pxOf(c, "discard").length) await this.runPx(c, "discard", { p, side: p });
		}
		// merkt sich die auslösende Karte, damit die Oberfläche Geschosse von ihr aus zeigen kann
		async pxDo(card, e, ctx) {
			const pv = this.pxSrc;
			this.pxSrc = card;
			try { return await this.pxDoInner(card, e, ctx); } finally { this.pxSrc = pv; }
		}
		async pxDoInner(card, e, ctx) {
			const p = ctx.p, side = ctx.side === undefined ? p : ctx.side, op = 1 - p;
			const pl = this.s.players[p];
			const nm = this.d(card).name;
			const k = e.k || 1;
			switch (e.fx) {
				case "boost": {
					let list;
					if (e.t === "self") list = this.locate(card.uid) ? [card] : [];
					else {
						const pool = this.pxTargets(p, e, card);
						if (e.t === "pick") list = await this.pick(p, pool, { purpose: "buffOwn", title: nm + ": Welche Einheit verstärken (+" + e.n + ")?" });
						else if (e.t === "rand") { const pp = pool.slice(); list = []; while (list.length < k && pp.length) list.push(pp.splice(this.rand(0, pp.length), 1)[0]); }
						else if (e.t === "row") { const l = this.locate(card.uid); const rr = l && l.zone === "row" ? l.r : ctx.r; list = rr === undefined ? [] : pool.filter(c => { const x = this.locate(c.uid); return x.zone === "row" && x.r === rr && x.side === p; }); }
						else list = pool;
					}
					for (const c of list) this.addBoost(c, e.n, e.perm);
					this.recalc();
					if (list.length && (e.z || "board") === "board") await this.fx("anims", { uids: list.map(c => c.uid), name: "morale" });
					else if (list.length) await this.log(nm + ": " + list.length + " Karte(n) erhalten +" + e.n + ".");
					break;
				}
				case "damage": {
					let list = [];
					const pool = this.enemyTargets(p, e);
					if (e.t === "pick") list = await this.pick(p, pool, { purpose: "damageOp", title: nm + ": Welche Einheit trifft der Schaden (" + e.n + ")?", extra: { n: e.n } });
					else if (e.t === "rand") { const kk = e.kPer === "spies" ? this.spyCount(p) : k; for (let i = 0; i < kk; i++) { const pp = this.enemyTargets(p, e); if (pp.length) await this.damage(pp[this.rand(0, pp.length)], e.n); } break; }
					else if (e.t === "strongest") { if (pool.length) { const mx = Math.max(...pool.map(c => c.power)); list = [pool.find(c => c.power === mx)]; } }
					else if (e.t === "row") { const lc = this.locate(card.uid); const l = lc && lc.zone === "row" ? lc.r : ctx.r; list = pool.filter(c => this.locate(c.uid).r === l); }
					else if (e.t === "weather") { const g = this.weatherGrid(); list = pool.filter(c => { const l = this.locate(c.uid); return g[op][l.r].length > 0; }); }
					else list = pool;
					for (const c of list) await this.damage(c, e.n);
					break;
				}
				case "armor": {
					let list;
					if (e.t === "self") list = [card];
					else if (e.t === "pick") list = await this.pick(p, this.pxTargets(p, e, card), { purpose: "buffOwn", title: nm + ": Wer erhält Rüstung (" + e.n + ")?" });
					else if (e.t === "row") { const l = this.locate(card.uid); list = l ? this.pxTargets(p, e, card).filter(c => this.locate(c.uid).r === l.r) : []; }
					else list = this.pxTargets(p, e, card);
					for (const c of list) c.armor = (c.armor || 0) + e.n;
					if (list.length) await this.fx("anims", { uids: list.map(c => c.uid), name: "shield" });
					break;
				}
				case "armorToPower": {
					const list = this.boardCards(p).filter(c => (c.armor || 0) > 0);
					for (const c of list) { c.plus = (c.plus || 0) + c.armor; c.armor = 0; }
					this.recalc();
					if (list.length) await this.fx("anims", { uids: list.map(c => c.uid), name: "morale" });
					break;
				}
				case "draw": await this.draw(p, e.n); break;
				case "discard": {
					if (e.from === "hand") {
						const picked = await this.pick(p, pl.hand.slice(), { min: Math.min(e.n, pl.hand.length), max: e.n, source: "hand", purpose: "discardPx", title: nm + ": " + e.n + " Karte(n) abwerfen" });
						for (const c of picked) await this.discardCard(p, c);
					} else if (e.t === "pick") {
						const picked = await this.pick(p, pl.deck.slice(), { min: 0, max: e.n, source: "deck", purpose: "discardPx", title: nm + ": Bis zu " + e.n + " Karten aus dem Deck abwerfen" });
						for (const c of picked) await this.discardCard(p, c);
					} else {
						for (let i = 0; i < e.n && pl.deck.length; i++) await this.discardCard(p, pl.deck[pl.deck.length - 1]);
					}
					break;
				}
				case "revive": {
					const pool = pl.grave.filter(c => this.d(c).type === "unit" && !this.d(c).hero && this.hasTag(c, e.tag) && c.uid !== card.uid);
					let c;
					if (e.t === "rand") c = pool[this.rand(0, pool.length)];
					else c = (await this.pick(p, pool, { source: "grave", purpose: "revive", title: nm + ": Einheit wiederbeleben" }))[0];
					if (c) { this.detach(c); await this.placeAuto(c, p, true, { from: "grave" }); }
					break;
				}
				case "reviveSelf": {
					const l = this.locate(card.uid);
					if (l && l.zone === "grave") { this.detach(card); await this.log(nm + " kehrt zurück."); await this.placeAuto(card, p, true, { from: "grave" }); }
					break;
				}
				case "summon": {
					const pool = pl.deck.concat(pl.hand).filter(c => c.key === e.key && c.uid !== card.uid).slice(0, e.n || 1);
					for (const c of pool) { const from = this.locate(c.uid).zone; this.detach(c); await this.placeAuto(c, p, true, { from }); }
					break;
				}
				case "spawn": {
					if (!this.D[e.key]) break;
					for (let i = 0; i < k; i++) await this.placeAuto(this.newCard(e.key, p, true), p, true);
					break;
				}
				case "consume": {
					const fromBoard = e.from !== "grave";
					const pool = fromBoard ? this.boardCards(p).filter(c => c.uid !== card.uid && this.isU(c)) : pl.grave.filter(c => this.d(c).type === "unit" && c.uid !== card.uid);
					const t = (await this.pick(p, pool, { min: e.opt ? 0 : 1, source: fromBoard ? "board" : "grave", purpose: "consume", title: nm + ": Welche Einheit verschlingen?" }))[0];
					if (!t) break;
					let gain;
					if (fromBoard) { gain = t.power; await this.fx("anim", { uid: t.uid, name: "scorch" }); const ok = await this.destroy(t, true); if (!ok) gain = 0; }
					else { gain = this.d(t).base + (t.perm || 0); this.detach(t); this.s.banished.push(t); }
					if (gain > 0 && this.locate(card.uid)) { this.addBoost(card, gain, false); await this.log(nm + " verschlingt " + this.d(t).name + " (+" + gain + ")."); }
					this.recalc();
					break;
				}
				case "lock": {
					const pool = this.enemyTargets(p, e).filter(c => !c.locked);
					const t = (await this.pick(p, pool, { purpose: "destroyOp", title: nm + ": Welche Einheit sperren?" }))[0];
					if (t) { t.locked = true; this.recalc(); await this.fx("anim", { uid: t.uid, name: "lock" }); await this.log(this.d(t).name + " wird gesperrt."); }
					break;
				}
				case "coins": pl.coins = (pl.coins || 0) + e.n; await this.log(this.name(p) + " erhält " + e.n + " Kronen (" + pl.coins + ")."); break;
				case "pay": {
					if ((pl.coins || 0) < e.cost) break;
					const id = await this.option(p, nm + ": " + e.cost + " Kronen zahlen?", [{ id: "yes", label: "Zahlen (" + pl.coins + " vorhanden)" }, { id: "no", label: "Nicht zahlen" }], "yes", { show: [card.uid] });
					if (id !== "yes") break;
					pl.coins -= e.cost;
					await this.log(this.name(p) + " zahlt " + e.cost + " Kronen.");
					for (const t of [].concat(e.then || [])) await this.pxDo(card, t, ctx);
					break;
				}
				case "reload": {
					let list = this.boardCards(p).filter(c => c.uid !== card.uid && this.hasTag(c, "machine") && !c.locked && this.pxOf(c, "deploy").length);
					if (e.t === "pick") list = await this.pick(p, list, { purpose: "reload", title: nm + ": Welche Maschine feuert erneut?" });
					if (list.length) await this.log(nm + ": " + list.map(c => this.d(c).name).join(", ") + " feuert erneut.");
					for (const c of list) for (const x of this.pxOf(c, "deploy")) if (x.fx !== "reload" && this.locate(c.uid)) await this.pxDo(c, x, { p, side: p });
					break;
				}
				case "weather":
					if (e.type === "pick") {
						const seen = new Set();
						const pool = pl.deck.filter(c => this.d(c).type === "weather" && !seen.has(c.key) && seen.add(c.key));
						const c = (await this.pick(p, pool, { source: "deck", purpose: "weather", title: nm + ": Wetterkarte aus dem Deck spielen" }))[0];
						if (c) { this.detach(c); await this.playWeather(c, p); }
					} else await this.fetchWeather(p, e.type);
					break;
				case "clearWeather": await this.fx("weather", { name: "clear" }); await this.clearWeather(); break;
				case "horn": await this.leaderHorn(p, e.r); break;
				case "scorchRow": {
					let r = e.r;
					if (r === undefined) {
						const rows = [0, 1, 2].filter(x => this.canScorchRow(op, x));
						if (!rows.length) break;
						const id = await this.option(p, nm + ": Welche gegnerische Reihe versengen?", rows.map(x => ({ id: "r" + x, label: ["Nahkampf", "Fernkampf", "Belagerung"][x] + " (" + this.rowTotal(op, x) + ")" })), "r" + rows.sort((a, b) => this.rowTotal(op, b) - this.rowTotal(op, a))[0]);
						r = Number(String(id).slice(1));
					}
					await this.scorchRow(op, r);
					break;
				}
				case "recall": case "stealGrave": {
					const src = e.fx === "recall" ? pl.grave : this.s.players[op].grave;
					const pool = src.filter(c => this.isU(c));
					const c = (await this.pick(p, pool, { source: e.fx === "recall" ? "grave" : "grave_op", purpose: "toHand", title: nm + ": Einheit auf die Hand nehmen" }))[0];
					if (c) { this.toHand(p, c); await this.fx("draw", { p, n: 1 }); await this.log(this.name(p) + " nimmt " + this.d(c).name + " auf die Hand."); }
					break;
				}
				case "cycle": {
					await this.draw(p, e.n || 1);
					const back = await this.pick(p, pl.hand.slice(), { min: Math.min(e.back || 1, pl.hand.length), max: e.back || 1, source: "hand", purpose: "discard", title: nm + ": " + (e.back || 1) + " Handkarte(n) unter das Deck legen" });
					for (const c of back) this.toBottom(p, c);
					this.recalc();
					break;
				}
				case "tutor": {
					const pool = pl.deck.filter(c => e.type ? this.d(c).type === e.type : this.hasTag(c, e.tag));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "toHand", title: nm + ": Karte aus dem Deck auf die Hand nehmen" }))[0];
					if (c) { this.toHand(p, c); await this.fx("draw", { p, n: 1 }); }
					break;
				}
				case "recast": {
					const seen = new Set();
					const pool = pl.grave.filter(c => this.d(c).type === "special" && !seen.has(c.key) && seen.add(c.key) && this.cardActions(p, c).length);
					const c = (await this.pick(p, pool, { source: "grave", purpose: "playNow", title: nm + ": Spezialkarte aus dem Friedhof erneut spielen" }))[0];
					if (c) await this.playCardNow(p, c);
					break;
				}
				case "sacrificeStrike": {
					const pool = this.boardCards(p).filter(c => this.isU(c) && (!card || c.uid !== card.uid));
					const sug = pool.slice().sort((a, b) => (this.pxOf(b, "death").length - this.pxOf(a, "death").length) || (b.power - a.power));
					const t = (await this.pick(p, pool, { min: 0, max: 1, purpose: "fx", title: nm + ": Welche eigene Einheit opfern?", extra: { suggest: sug.slice(0, 1).map(c => c.uid) } }))[0];
					if (!t) break;
					const v = t.power;
					await this.killMany([t]);
					const en = this.enemyTargets(p, e);
					if (en.length && v > 0) { const mx = Math.max(...en.map(c => c.power)); await this.damage(en.find(c => c.power === mx), v); }
					break;
				}
				case "move": await this.movePick(p, op, e.n || 1, nm + ": Gegnerische Einheiten verschieben"); break;
				case "shift": await this.shiftPick(p, e.n || 1, nm + ": Eigene Einheit" + ((e.n || 1) > 1 ? "en" : "") + " verschieben", card); break;
				case "wander": {
					const l = this.locate(card.uid);
					if (!l || l.zone !== "row") break;
					let dir = card.wdir || (l.r === 2 ? -1 : 1);
					if (l.r + dir > 2 || l.r + dir < 0) dir = -dir;
					card.wdir = dir;
					this.moveUnit(card, l.side, l.r + dir);
					await this.log(nm + " wandert in die " + ROW_LABEL[l.r + dir] + "-Reihe.");
					await this.pxMoved(card, l.r);
					break;
				}
				case "pull": {
					// Gegnerische Einheiten in eine Reihe mit Wetter ziehen
					for (let i = 0; i < (e.n || 1); i++) {
						const g = this.weatherGrid();
						const wr = [0, 1, 2].filter(r => g[op][r].length > 0);
						if (!wr.length) { if (i === 0) await this.log(nm + ": Kein Wetter auf der gegnerischen Seite."); break; }
						const pool = this.enemyTargets(p, {}).filter(c => !this.isHero(c) && !wr.includes(this.locate(c.uid).r));
						if (!pool.length) break;
						const sug = pool.slice().sort((a, b) => b.power - a.power);
						const t = (await this.pick(p, pool, { min: 0, max: 1, purpose: "move", title: nm + ": Welche gegnerische Einheit ins Unwetter ziehen?", extra: { suggest: sug.slice(0, 1).map(c => c.uid) } }))[0];
						if (!t) break;
						const from = this.locate(t.uid).r;
						let r = wr[0];
						if (wr.length > 1) { const id = await this.option(p, this.d(t).name + ": In welche Reihe?", wr.map(x => ({ id: "r" + x, label: ROW_LABEL[x] })), "r" + wr[0], { show: [t.uid] }); r = Number(String(id).slice(1)); if (!wr.includes(r)) r = wr[0]; }
						this.moveUnit(t, op, r);
						await this.log(nm + " zieht " + this.d(t).name + " ins Unwetter (" + ROW_LABEL[r] + ").");
						await this.fx("anim", { uid: t.uid, name: "frost" });
						await this.pxMoved(t, from);
					}
					this.recalc();
					break;
				}
				case "regicide": {
					const opl = this.s.players[op];
					if (opl.leaderAvailable) {
						opl.leaderAvailable = false; opl.leaderUses = 0;
						await this.log(nm + ": Der gegnerische Anführer verliert seine Fähigkeit!");
						await this.fx("update");
					} else {
						const pool = this.enemyTargets(p, {});
						if (pool.length) { const mx = Math.max(...pool.map(c => c.power)); const t = pool.find(c => c.power === mx); t.poison = (t.poison || 0) + (e.n || 3); await this.fx("anim", { uid: t.uid, name: "curse" }); await this.log(nm + ": " + this.d(t).name + " wird vergiftet."); }
					}
					break;
				}
				case "special": {
					const seen = new Set();
					const pool = pl.deck.filter(c => this.d(c).type === "special" && !seen.has(c.key) && seen.add(c.key));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "playNow", title: nm + ": Spezialkarte aus dem Deck spielen" }))[0];
					if (c) await this.playCardNow(p, c);
					break;
				}
				case "steal": {
					const pool = this.enemyTargets(p, e).filter(c => e.max === undefined || c.power <= e.max);
					const t = (await this.pick(p, pool, { purpose: "destroyOp", title: nm + ": Welche Einheit übernehmen?" }))[0];
					if (t) { const l = this.locate(t.uid); this.detach(t); await this.log(this.d(t).name + " wechselt die Seite."); await this.placeUnit(t, p, l.r, false); }
					break;
				}
				case "poison": {
					let list = [];
					const pool = this.enemyTargets(p, e).filter(c => !this.isHero(c));
					if (e.t === "pick") list = await this.pick(p, pool, { purpose: "damageOp", title: nm + ": Welche Einheit vergiften?" });
					else if (e.t === "rand") { const pp = pool.slice(); while (list.length < k && pp.length) list.push(pp.splice(this.rand(0, pp.length), 1)[0]); }
					else if (e.t === "strongest") { if (pool.length) { const mx = Math.max(...pool.map(c => c.power)); list = [pool.find(c => c.power === mx)]; } }
					else if (e.t === "row") { const lc = this.locate(card.uid); const rr = lc && lc.zone === "row" ? lc.r : ctx.r; list = pool.filter(c => this.locate(c.uid).r === rr); }
					else list = pool;
					for (const c of list) c.poison = (c.poison || 0) + (e.n || 1);
					if (list.length) { await this.fx("anims", { uids: list.map(c => c.uid), name: "curse" }); await this.log(nm + " vergiftet " + list.map(c => this.d(c).name).join(", ") + "."); }
					break;
				}
				case "cleanse": {
					const list = this.boardCards(p).filter(c => c.poison);
					for (const c of list) c.poison = 0;
					if (list.length) await this.fx("anims", { uids: list.map(c => c.uid), name: "medic" });
					break;
				}
				case "venom": {
					// jede vergiftete gegnerische Einheit erleidet sofort ihren Giftschaden
					for (const c of this.boardCards(op).filter(c => c.poison && !this.isHero(c))) await this.damage(c, c.poison * (e.n || 1), true);
					break;
				}
				case "sacrifice": {
					const pool = this.boardCards(p).filter(c => this.isU(c) && (!card || c.uid !== card.uid));
					const sug = pool.slice().sort((a, b) => (this.pxOf(b, "death").length - this.pxOf(a, "death").length) || (a.power - b.power));
					const t = (await this.pick(p, pool, { min: e.opt ? 0 : 1, purpose: "fx", title: nm + ": Welche eigene Einheit opfern?", extra: { suggest: sug.slice(0, 1).map(c => c.uid) } }))[0];
					if (t) await this.killMany([t]);
					break;
				}
				case "drawPer": {
					const n = Math.min(e.max || 9, e.what === "spies" ? this.spyCount(p) : 0);
					if (n) await this.draw(p, n);
					break;
				}
				case "kill": {
					const pool = this.enemyTargets(p, e).filter(c => e.max === undefined || c.power <= e.max);
					if (!pool.length) break;
					let t;
					if (e.t === "strongest") { const mx = Math.max(...pool.map(c => c.power)); t = pool.find(c => c.power === mx); }
					else t = (await this.pick(p, pool, { purpose: "destroyOp", title: nm + ": Welche Einheit vernichten?" }))[0];
					if (t) await this.killMany([t]);
					break;
				}
			}
		}
		// Bonus aus dauerhaften Auren (Classic Plus)
		auraBonus(card, side, r, selfOnly) {
			let bonus = 0;
			const d = this.d(card);
			if (!selfOnly) for (const x of this.boardCards(side)) {
				if (x.uid === card.uid || x.locked) continue;
				for (const e of this.pxOf(x, "aura")) {
					if (e.fx !== "tagAura" || !this.hasTag(card, e.tag)) continue;
					if (e.scope === "row" && this.locate(x.uid).r !== r) continue;
					bonus += e.n;
				}
			}
			if (!selfOnly && (card.armor || 0) > 0 && this.boardCards(side).some(x => !x.locked && this.pxOf(x, "aura").some(e => e.fx === "armorBonus" && (e.scope !== "row" || this.locate(x.uid).r === r)))) bonus += card.armor;
			if (!selfOnly) for (const x of this.row(side, r).special) for (const e of this.pxOf(x, "aura")) if (e.fx === "tagAura" && this.hasTag(card, e.tag)) bonus += e.n;
			if (!card.locked) for (const e of this.pxOf(card, "aura")) {
				if (e.fx === "selfPer") {
					let n = 0;
					if (e.what === "spies") for (let rr = 0; rr < 3; rr++) n += this.row(1 - side, rr).cards.filter(c => c.owner === side && this.spyLike(this.d(c))).length;
					else if (e.what === "coins") n = this.s.players[side].coins || 0;
					else if (e.what === "tag") n = this.boardCards(side).filter(c => c.uid !== card.uid && this.hasTag(c, e.tag)).length;
					else if (e.what === "grave") n = this.s.players[side].grave.filter(c => this.hasTag(c, e.tag)).length;
					else if (e.what === "poisoned") n = this.boardCards(1 - side).filter(c => c.poison > 0).length;
					else if (e.what === "specials") n = this.s.players[side].grave.filter(c => this.d(c).type !== "unit").length;
					bonus += e.n * (e.max ? Math.min(n, e.max) : n);
				}
				if (e.fx === "weatherLord" && this.weatherGrid()[side][r].some(t => e.type === "any" || t === e.type)) bonus += e.n;
			}
			return bonus;
		}
		spyCount(side) { let n = 0; for (let rr = 0; rr < 3; rr++) n += this.row(1 - side, rr).cards.filter(c => c.owner === side && this.spyLike(this.d(c))).length; return n; }
		weatherImmune(card, types) {
			for (const e of this.pxOf(card, "aura")) if (e.fx === "weatherLord" && !card.locked && types.every(t => e.type === "any" || t === e.type)) return true;
			return false;
		}
		async specialPlayed(p) {
			const pl = this.s.players[p];
			for (const c of pl.hand.concat(pl.deck)) for (const e of this.pxOf(c, "special")) if (e.fx === "boost") c.perm = (c.perm || 0) + e.n;
		}

		// =====================================================================================
		// Novigrad Tavern Version (Regeln von Gwent Classic v5.0)
		// =====================================================================================
		spyLike(d) { return d.abilities.includes("spy") || (this.ext && (d.abilities.includes("emissary") || d.abilities.includes("ofiri_envoy"))); }
		leaderAb(p) { const pl = this.s.players[p]; return pl.leader ? this.d(pl.leader).abilities[0] : ""; }
		async pick(p, pool, o = {}) {
			pool = pool.filter(Boolean);
			if (!pool.length) return [];
			const max = Math.min(o.max === undefined ? 1 : o.max, pool.length);
			const min = Math.min(o.min === undefined ? 1 : o.min, max);
			if (max <= 0) return [];
			const req = Object.assign({ kind: "cards", source: o.source || "board", purpose: o.purpose || "pick", title: o.title || "Auswahl", hint: o.hint, options: pool.map(c => c.uid), min, max, src: this.pxSrc ? this.pxSrc.uid : undefined }, o.extra || {});
			const ans = await this.ask(p, req);
			return ans.map(u => pool.find(c => c.uid === u)).filter(Boolean);
		}
		async option(p, title, options, def, extra) {
			const src = this.actor || this.pxSrc;
			return this.ask(p, Object.assign({ kind: "option", purpose: "opt", title, options, def, src: src ? src.uid : undefined }, extra || {}));
		}
		topCards(p, n) { const d = this.s.players[p].deck; return d.slice(Math.max(0, d.length - n)).reverse(); }
		shuffleDeck(p) {
			const deck = this.s.players[p].deck;
			for (let i = deck.length - 1; i > 0; i--) { const j = this.rand(1 + p, i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
		}
		toHand(p, card) {
			if (this.locate(card.uid)) this.detach(card);
			this.resetCard(card);
			card.holder = p;
			this.s.players[p].hand.push(card);
		}
		toBottom(p, card) {
			if (this.locate(card.uid)) this.detach(card);
			this.resetCard(card);
			card.holder = p;
			this.s.players[p].deck.unshift(card);
		}
		moveUnit(card, side, r) {
			const l = this.locate(card.uid);
			if (!l || l.zone !== "row") return;
			this.row(l.side, l.r).cards.splice(l.i, 1);
			card.holder = side;
			this.row(side, r).cards.push(card);
		}
		testMove(card, side, r) {
			const l = this.locate(card.uid);
			const src = this.row(l.side, l.r);
			src.cards.splice(l.i, 1);
			const dst = this.row(side, r);
			dst.cards.push(card);
			this._noSync = true;
			this.recalc();
			const v = this.total(side);
			dst.cards.pop();
			src.cards.splice(l.i, 0, card);
			this.recalc();
			this._noSync = false;
			return v;
		}
		actionLabel(p, a) {
			if (a.zone === "weather") return "Wetter ausspielen";
			if (a.target) { const t = this.findCard(a.target); return "Tauschen mit " + (t ? this.d(t).name : "Karte"); }
			if (a.row) return (a.row.side !== p ? "Gegnerische " : "Eigene ") + ROW_LABEL[a.row.r] + "reihe";
			return "Ausspielen";
		}
		suggestAction(p, card, acts) {
			// einfache Bewertung: Einheit in die Reihe legen, in der sie am meisten bringt
			let best = 0, bestV = -Infinity;
			acts.forEach((a, i) => {
				let v = 0;
				if (a.row && this.d(card).type === "unit") {
					const row = this.row(a.row.side, a.row.r);
					const h = card.holder;
					card.holder = a.row.side;
					row.cards.push(card);
					this._noSync = true;
					this.recalc();
					v = (this.total(p) - this.total(1 - p));
					row.cards.pop();
					card.holder = h;
					this.recalc();
					this._noSync = false;
				}
				if (v > bestV) { bestV = v; best = i; }
			});
			return best;
		}
		// Karte sofort ausspielen – egal wo sie gerade liegt (Deck, Hand, Friedhof, Zwischenablage)
		async playCardNow(p, card, o = {}) {
			const d = this.d(card);
			let acts = this.cardActions(p, card);
			if (o.row !== undefined) acts = acts.filter(a => a.row && a.row.r === o.row && a.row.side === p);
			if (!acts.length) return false;
			let a = acts[0];
			if (acts.length > 1) {
				const opts = acts.map((x, i) => ({ id: "a" + i, label: this.actionLabel(p, x) }));
				const id = await this.option(p, d.name + ": Wohin ausspielen?", opts, "a" + this.suggestAction(p, card, acts), { show: [card.uid] });
				a = acts[Number(String(id).slice(1))] || acts[0];
			}
			const l = this.locate(card.uid);
			const from = l ? l.zone : "deck";
			if (l) this.detach(card);
			card.holder = p;
			await this.log(this.name(p) + " spielt " + d.name + (a.row ? " (" + (a.row.side !== p ? "gegnerische " : "") + ROW_LABEL[a.row.r] + ")" : "") + ".", { p, key: card.key, kind: "play" });
			if (d.type === "unit" && a.row && !a.target) { await this.placeUnit(card, a.row.side, a.row.r, true, { from }); return true; }
			await this.resolvePlay(p, card, a);
			return true;
		}
		async drawFrom(p, from) {
			const deck = this.s.players[from].deck;
			if (!deck.length) return 0;
			const c = deck.pop();
			c.holder = p;
			this.s.players[p].hand.push(c);
			const pl = this.s.players[p];
			if (this.leaderAb(p) === "ofir_aamad" && this.s.phase === "play") pl.aamad = (pl.aamad || 0) + 1;
			this.recalc();
			await this.fx("draw", { p, n: 1 });
			return 1;
		}
		// Ziehen durch Spione/Gesandte – Weiße Flamme darf aus dem gegnerischen Deck ziehen
		async spyDraw(p, n) {
			const pl = this.s.players[p];
			for (let i = 0; i < n; i++) {
				if (this.leaderAb(p) === "emhyr_whiteflame" && pl.wf > 0 && this.s.players[1 - p].deck.length) {
					const id = await this.option(p, "Weiße Flamme: Aus welchem Deck ziehen?", [{ id: "own", label: "Eigenes Deck" }, { id: "op", label: "Deck des Gegners (" + pl.wf + " übrig)" }], "op");
					if (id === "op") { pl.wf--; await this.drawFrom(p, 1 - p); continue; }
				}
				await this.draw(p, 1);
			}
		}
		async peekBottom(p, n, title) {
			const top = this.topCards(p, n);
			if (!top.length) return;
			const picked = await this.pick(p, top, { min: 0, max: top.length, source: "deck", purpose: "bottom", title, hint: "Markierte Karten kommen unter das Deck, der Rest bleibt oben." });
			for (const c of picked) this.toBottom(p, c);
			if (picked.length) await this.log(this.name(p) + " legt " + picked.length + " Karte(n) unter das Deck.");
		}
		openDoor(side, r) {
			const row = this.row(side, r);
			if (row.special.some(c => c.key === "spe_dimensional_door")) return false;
			if (!DEFS.spe_dimensional_door) return false;
			const door = this.newCard("spe_dimensional_door", side, true);
			row.special.push(door);
			return true;
		}
		openDoors(side) { return [0, 1, 2].filter(r => this.row(side, r).special.some(c => c.key === "spe_dimensional_door")); }
		syncDoors() {
			if (this._noSync) return;
			for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) {
				const row = this.row(side, r);
				const i = row.special.findIndex(c => c.key === "spe_dimensional_door");
				if (i >= 0 && !row.cards.some(c => this.active(c, "door_o"))) row.special.splice(i, 1);
			}
		}
		async fetchWeather(p, ab) {
			const c = this.s.players[p].deck.find(x => this.d(x).type === "weather" && this.d(x).abilities.includes(ab));
			if (!c) return;
			this.detach(c);
			await this.log(this.name(p) + " spielt " + this.d(c).name + " aus dem Deck.");
			await this.playWeather(c, p);
		}
		async sacrifice(p, except, minPow) {
			const pool = this.boardCards(p).filter(c => c.uid !== except.uid && this.isU(c) && c.power >= minPow);
			if (!pool.length) return;
			const max = Math.max(...pool.map(c => c.power));
			const t = pool.find(c => c.power === max);
			await this.log("Preis des Wunsches: " + this.d(t).name + " wird geopfert.");
			await this.killMany([t]);
		}

		async onPlacedNT(card, side, r, ab) {
			const d = this.d(card);
			const p = this.spyLike(d) ? 1 - side : side;
			const op = 1 - p;
			const pl = this.s.players[p];
			switch (ab) {
				case "spy":
					await this.fx("anim", { uid: card.uid, name: "spy" });
					await this.spyDraw(p, 2);
					if (this.leaderAb(side) === "novigrad_sigismund2") {
						await this.fx("notify", { text: this.name(side) + " zieht 1 Karte (Sigismund Dijkstra)", icon: "novigrad" });
						await this.draw(side, 1);
					}
					return true;
				case "emissary": {
					await this.fx("anim", { uid: card.uid, name: "emissary" });
					const id = await this.option(p, d.name + ": Gesandter", [{ id: "draw", label: "1 Karte ziehen" }, { id: "look", label: "Oberste 4 ansehen" }], "draw", { show: [card.uid] });
					if (id === "draw") await this.spyDraw(p, 1);
					else await this.peekBottom(p, 4, "Gesandter: Karten unter das Deck legen");
					return true;
				}
				case "ofiri_envoy": {
					await this.fx("anim", { uid: card.uid, name: "ofiri_envoy" });
					let used = false;
					for (let i = 0; i < 2; i++) {
						if (!used && this.s.players[op].deck.length) {
							const id = await this.option(p, d.name + ": Aus welchem Deck ziehen? (" + (i + 1) + "/2)", [{ id: "own", label: "Eigenes Deck" }, { id: "op", label: "Deck des Gegners (1×)" }], i === 0 ? "op" : "own", { show: [card.uid] });
							if (id === "op") { used = true; await this.drawFrom(p, op); continue; }
						}
						await this.draw(p, 1);
					}
					return true;
				}
				case "witch_hunt": {
					const os = 1 - side;
					if (this.isShielded(os, r) || this.s.flags.scorchCancelled) return true;
					const units = this.row(os, r).cards.filter(c => this.killable(c));
					if (!units.length) return true;
					const min = Math.min(...units.map(c => c.power));
					const t = await this.pick(side, units.filter(c => c.power === min), { purpose: "destroyOp", title: d.name + ": Welche Einheit vernichten?" });
					if (t[0]) await this.killMany([t[0]]);
					return true;
				}
				case "cull": await this.cull(card); return true;
				case "comrade": {
					const pool = this.boardCards(side).filter(c => this.isU(c));
					const t = (await this.pick(side, pool, { purpose: "protect", title: d.name + ": Welche Einheit beschützen?" }))[0];
					if (!t) return true;
					t.shieldC = true;
					await this.fx("anim", { uid: t.uid, name: "comrade" });
					if (t.uid !== card.uid) {
						const id = await this.option(side, "Soll " + d.name + " sich auch selbst schützen?", [{ id: "yes", label: "Ja, auch schützen" }, { id: "no", label: "Nein" }], "yes", { show: [card.uid] });
						if (id === "yes") card.shieldC = true;
					}
					await this.log(this.name(side) + " schützt " + this.d(t).name + " (Kamerad).");
					return true;
				}
				case "necrophage": {
					const pool = this.s.players[side].grave.filter(c => this.isU(c));
					const picked = await this.pick(side, pool, { min: 0, max: 2, source: "grave", purpose: "toDeck", title: d.name + ": Bis zu 2 Einheiten ins Deck mischen" });
					for (const c of picked) { this.detach(c); this.insertRandom(side, c); }
					if (picked.length) await this.log(this.name(side) + " mischt " + picked.length + " Einheit(en) zurück ins Deck.");
					return true;
				}
				case "goetia": {
					const spl = this.s.players[side];
					if (!spl.deck.length) return true;
					const c = (await this.pick(side, spl.deck.slice(), { source: "deck", purpose: "toHand", title: d.name + ": Karte aus dem Deck nehmen" }))[0];
					if (c) { this.toHand(side, c); await this.fx("draw", { p: side, n: 1 }); }
					const back = (await this.pick(side, spl.hand.slice(), { source: "hand", purpose: "discard", title: d.name + ": Welche Handkarte ins Deck mischen?" }))[0];
					if (back) { this.detach(back); this.insertRandom(side, back); }
					this.recalc();
					await this.fx("update");
					return true;
				}
				case "invoke": {
					if (!d.target) return true;
					const pool = this.s.players[side].deck.filter(c => c.key !== card.key && c.key.startsWith(d.target));
					const seen = new Set();
					const uniq = pool.filter(c => !seen.has(c.key) && seen.add(c.key));
					const c = (await this.pick(side, uniq, { source: "deck", purpose: "playUnit", title: d.name + ": Welche Karte rufen?" }))[0];
					if (c) { await this.fx("anim", { uid: card.uid, name: "invoke" }); await this.playCardNow(side, c); }
					return true;
				}
				case "summon_one_of": {
					const keys = (d.target || "").split(/[ ,]+/).filter(Boolean);
					const spl = this.s.players[side];
					const pool = spl.deck.concat(spl.hand, spl.grave).filter(c => keys.includes(c.key));
					const c = (await this.pick(side, pool, { source: "deck", purpose: "playUnit", title: d.name + ": Welche Karte herbeirufen?" }))[0];
					if (c) { await this.fx("anim", { uid: card.uid, name: "summon_one_of" }); await this.playCardNow(side, c); }
					return true;
				}
				case "aerondight": {
					const units = this.boardCards(side).filter(c => this.isU(c));
					if (!units.length) return true;
					const max = Math.max(...units.map(c => this.baseOf(c)));
					const t = (await this.pick(side, units.filter(c => this.baseOf(c) === max), { purpose: "buffOwn", title: "Aerondight: Wer erhält das Schwert?" }))[0];
					if (!t) return true;
					this.moveUnit(t, side, 2);
					t.mult = 3;
					this.recalc();
					await this.fx("anim", { uid: t.uid, name: "aerondight" });
					await this.log(this.d(t).name + " führt Aerondight (×3, Belagerung).");
					return true;
				}
				case "bait": {
					const pool = this.s.players[side].deck.filter(c => this.has(c, "bond"));
					const c = (await this.pick(side, pool, { source: "deck", purpose: "playUnit", title: d.name + ": Karte mit Enger Bindung spielen" }))[0];
					if (c) await this.playCardNow(side, c);
					return true;
				}
				case "door_o": {
					const open = this.openDoors(side).length;
					const allowed = this.leaderAb(side) === "caranthir_navigator" ? 2 : 1;
					if (open < allowed && this.openDoor(side, r)) {
						await this.fx("anim", { uid: card.uid, name: "door_o" });
						await this.log("Ein Dimensionstor öffnet sich (" + ROW_LABEL[r] + ").");
					}
					return true;
				}
				case "sage": await this.peekBottom(side, 4, d.name + ": Karten unter das Deck legen"); return true;
				case "zirael": {
					const top = this.topCards(side, 5);
					if (!top.length) return true;
					const picked = await this.pick(side, top, { min: 0, max: 2, source: "deck", purpose: "toHand", title: d.name + ": Bis zu 2 Karten auf die Hand nehmen" });
					for (const c of picked) this.toHand(side, c);
					this.shuffleDeck(side);
					if (picked.length) await this.fx("draw", { p: side, n: picked.length });
					return true;
				}
				case "naglfar": {
					const pool = this.s.players[side].deck.filter(c => /naglfar/i.test(this.d(c).name) && c.uid !== card.uid);
					const picked = await this.pick(side, pool, { min: 0, max: 2, source: "deck", purpose: "playUnit", title: d.name + ": Bis zu 2 Naglfar-Karten spielen" });
					for (const c of picked) if (this.locate(c.uid)) await this.playCardNow(side, c);
					return true;
				}
				case "omen": {
					if (!DEFS.nv_catanddog) return true;
					const c = this.newCard("nv_catanddog", side, false);
					this.s.players[side].hand.push(c);
					await this.fx("anim", { uid: card.uid, name: "omen" });
					await this.fx("draw", { p: side, n: 1 });
					await this.log(this.name(side) + " erhält " + this.d(c).name + ".");
					return true;
				}
				case "trade": {
					const spl = this.s.players[side], opl = this.s.players[1 - side];
					const runes = spl.deck.filter(c => RUNES.includes(c.key));
					if (!runes.length) return true;
					const pool = opl.deck.filter(c => this.d(c).type === "unit");
					const t = (await this.pick(side, pool, { source: "deck_op", purpose: "toHand", title: d.name + ": Welche Karte kaufen?" }))[0];
					if (!t) return true;
					const rune = runes[this.rand(0, runes.length)];
					this.toHand(side, t);
					this.toHand(1 - side, rune);
					this.shuffleDeck(1 - side);
					await this.fx("anim", { uid: card.uid, name: "trade" });
					await this.log(this.name(side) + " kauft " + this.d(t).name + " – der Gegner erhält " + this.d(rune).name + ".");
					await this.fx("draw", { p: side, n: 1 });
					return true;
				}
				case "clairvoyance": {
					const opHand = this.s.players[1 - side].hand;
					const id = await this.option(side, d.name + ": Hellsicht", [{ id: "deck", label: "Oberste 3 eigene Karten" }, { id: "hand", label: "3 gegnerische Handkarten" }], opHand.length >= 3 ? "hand" : "deck", { show: [card.uid] });
					let uids;
					if (id === "hand") { const h = opHand.slice(); uids = []; while (uids.length < 3 && h.length) uids.push(h.splice(this.rand(0, h.length), 1)[0].uid); }
					else uids = this.topCards(side, 3).map(c => c.uid);
					await this.fx("anim", { uid: card.uid, name: "clairvoyance" });
					if (uids.length) await this.fx("reveal", { p: side, uids, title: id === "hand" ? "3 zufällige Handkarten des Gegners" : "Die obersten 3 Karten deines Decks" });
					return true;
				}
				case "wish1": case "wish2": case "wish3": {
					const minPow = ab === "wish3" ? 7 : 6;
					const cost = this.boardCards(side).filter(c => c.uid !== card.uid && this.isU(c) && c.power >= minPow);
					if (!cost.length) { await this.log("Der Dschinn verlangt eine eigene Einheit mit Stärke ≥ " + minPow + " – kein Wunsch."); return true; }
					if (ab === "wish1") {
						const h = this.s.players[1 - side].hand.slice();
						if (!h.length) return true;
						const pool = [];
						while (pool.length < 3 && h.length) pool.push(h.splice(this.rand(0, h.length), 1)[0]);
						const t = (await this.pick(side, pool, { source: "hand_op", purpose: "toHand", title: "Dschinn: Welche gegnerische Karte stehlen?" }))[0];
						if (t) { this.toHand(side, t); await this.fx("draw", { p: side, n: 1 }); await this.log(this.name(side) + " stiehlt eine Karte."); }
					} else if (ab === "wish2") {
						const top = this.topCards(side, 3);
						if (!top.length) return true;
						const t = (await this.pick(side, top, { source: "deck", purpose: "toHand", title: "Dschinn: Welche Karte nehmen?" }))[0];
						if (t) { this.toHand(side, t); await this.fx("draw", { p: side, n: 1 }); }
					} else {
						const pool = this.boardCards(1 - side).filter(c => this.killable(c));
						if (!pool.length) return true;
						const t = (await this.pick(side, pool, { purpose: "destroyOp", title: "Dschinn: Welche gegnerische Einheit vernichten?" }))[0];
						const tl = t && this.locate(t.uid);
						if (t && tl && !this.isShielded(tl.side, tl.r)) await this.killMany([t]);
					}
					await this.sacrifice(side, card, minPow);
					return true;
				}
				case "doppler": {
					const units = this.row(1 - side, r).cards.filter(c => this.isU(c));
					const t = (await this.pick(side, units, { purpose: "buffOwn", title: d.name + ": In welche Einheit verwandeln?" }))[0];
					if (!t) return true;
					card.baseOv = this.d(t).base;
					card.copy = t.key;
					this.recalc();
					await this.fx("anim", { uid: card.uid, name: "doppler" });
					await this.log(d.name + " wird zu einer Kopie von " + this.d(t).name + " (" + this.d(t).base + ").");
					return true;
				}
				case "clear":
					if (d.type === "unit") { await this.fx("weather", { name: "clear" }); await this.clearWeather(); }
					return true;
				case "frost": case "fog": case "rain": case "storm": case "white_frost": case "sandstorm":
					if (d.type === "unit") await this.fetchWeather(side, ab);
					return true;
				case "ambush": case "immortal": case "soothsayer": case "monster_toussaint": case "fog_summoning": case "sandstorm_immunity": case "adaptive":
					return true;
			}
			return false;
		}

		async cull(card) {
			if (this.s.flags.scorchCancelled) return;
			let cands = [];
			for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) {
				if (this.isShielded(side, r)) continue;
				for (const c of this.row(side, r).cards) if (this.killable(c) && (!card || c.uid !== card.uid)) cands.push(c);
			}
			if (!cands.length) return;
			const min = Math.min(...cands.map(c => c.power));
			await this.killMany(cands.filter(c => c.power === min));
		}
		async checkAmbush(card, side, r) {
			const d = this.d(card);
			if (d.type !== "unit" || this.spyLike(d) || d.abilities.includes("ambush")) return;
			const amb = this.row(1 - side, r).cards.find(c => this.active(c, "ambush"));
			if (!amb) return;
			const owner = 1 - side;
			await this.fx("anim", { uid: amb.uid, name: "ambush" });
			await this.log("Hinterhalt! " + this.name(owner) + " zieht 2 Karten.");
			await this.destroy(amb, false, { force: true });
			await this.draw(owner, 2);
		}

		async resolveSpecialNT(p, card, a) {
			const d = this.d(card);
			const ab = d.abilities[0];
			const op = 1 - p;
			const enemyRowUnits = r => this.isShielded(op, r) ? [] : this.row(op, r).cards.filter(c => this.isU(c));
			switch (ab) {
				case "cull": await this.cull(null); break;
				case "decoration": {
					const t = (await this.pick(p, this.boardCards(p).filter(c => this.isU(c)), { purpose: "buffOwn", title: "Auszeichnung: Welche Einheit wird Held?" }))[0];
					if (t) { t.heroOv = true; await this.fx("anim", { uid: t.uid, name: "decoration" }); await this.log(this.d(t).name + " wird zum Helden befördert."); }
					break;
				}
				case "royal_decree": {
					this.toGrave(card);
					await this.royalDecree(p);
					return true;
				}
				case "skellige_fleet": {
					const pl = this.s.players[p];
					const rest = Math.max(0, 3 - pl.fleetN - pl.fleetLater);
					this.toGrave(card);
					if (!rest) { await this.log("Skellige-Flotte: In dieser Runde wurden schon 3 Karten gezogen."); return true; }
					const id = await this.option(p, "Skellige-Flotte", [{ id: "now", label: "Jetzt 1 Karte ziehen" }, { id: "later", label: "Am Rundenende " + Math.min(2, rest) + " Karten" }], "now", { show: [card.uid] });
					if (id === "now") { pl.fleetN++; await this.draw(p, 1); }
					else { pl.fleetLater += Math.min(2, rest); await this.log(this.name(p) + " zieht am Rundenende " + Math.min(2, rest) + " Karten (Skellige-Flotte)."); }
					return true;
				}
				case "chernobog": case "perun": {
					const r = ab === "chernobog" ? 0 : 1;
					const t = (await this.pick(p, this.row(p, r).cards.filter(c => this.isU(c)), { purpose: "buffOwn", title: d.name + ": Welche Einheit stärken?" }))[0];
					if (t) { if (ab === "chernobog") t.mult = (t.mult || 1) * 2; else t.plus = (t.plus || 0) + 5; await this.fx("anim", { uid: t.uid, name: ab }); }
					break;
				}
				case "morana": case "svarog": {
					const t = (await this.pick(p, enemyRowUnits(ab === "morana" ? 0 : 2), { purpose: "destroyOp", title: d.name + ": Welche Einheit schwächen?" }))[0];
					if (t) { t.baseOv = 1; t.plus = 0; t.mult = 1; await this.fx("anim", { uid: t.uid, name: ab }); }
					break;
				}
				case "devana":
					for (const t of enemyRowUnits(1)) { t.baseOv = 2; t.plus = 0; t.mult = 1; }
					break;
				case "triglav": {
					const pool = this.boardCards(op).filter(c => { const l = this.locate(c.uid); return this.d(c).type === "unit" && this.isHero(c) && !this.isShielded(l.side, l.r); });
					const t = (await this.pick(p, pool, { purpose: "destroyOp", title: d.name + ": Welchem Helden den Status nehmen?" }))[0];
					if (t) { t.heroOv = false; await this.fx("anim", { uid: t.uid, name: "triglav" }); await this.log(this.d(t).name + " verliert den Heldenstatus."); }
					break;
				}
				case "veles": {
					const units = this.boardCards(p).filter(c => this.isU(c));
					if (units.length) {
						const max = Math.max(...units.map(c => this.baseOf(c)));
						const t = (await this.pick(p, units.filter(c => this.baseOf(c) === max), { purpose: "buffOwn", title: "Veles: Welche Einheit?" }))[0];
						if (t) { this.moveUnit(t, p, 2); t.mult = (t.mult || 1) * 2; await this.fx("anim", { uid: t.uid, name: "veles" }); }
					}
					break;
				}
				case "zoria":
					if (!this.isShielded(op, 0)) { this.s.zoria[op] = true; await this.fx("weather", { name: "frost" }); await this.log("Zorja lässt die gegnerische Nahkampfreihe gefrieren."); }
					break;
				case "stribog": {
					const units = enemyRowUnits(1);
					if (units.length) {
						const min = Math.min(...units.map(c => c.power));
						for (const t of units.filter(c => c.power === min)) { this.detach(t); await this.placeUnit(t, p, 1, false); }
					}
					break;
				}
				default: return false;
			}
			this.toGrave(card);
			return true;
		}

		leaderOptions(p) {
			const pl = this.s.players[p];
			const keep = [pl.leaderAvailable, this.s.flags.whiteflame, pl.leaderUses];
			pl.leaderAvailable = true; this.s.flags.whiteflame = false; if (!pl.leaderUses) pl.leaderUses = 1;
			const out = this.leaderActions(p);
			[pl.leaderAvailable, this.s.flags.whiteflame, pl.leaderUses] = keep;
			return out;
		}
		async royalDecree(p) {
			const pl = this.s.players[p];
			const meta = (root.ABILITIES || {})[this.leaderAb(p)] || {};
			if (meta.passive) { await this.log("Königlicher Erlass: Der Anführer hat nur eine passive Fähigkeit."); return; }
			const acts = this.leaderOptions(p);
			if (!acts.length) { await this.log("Königlicher Erlass: Die Anführerfähigkeit kann gerade nicht genutzt werden."); return; }
			let a = acts[0];
			if (acts.length > 1) {
				const id = await this.option(p, "Königlicher Erlass: Ziel wählen", acts.map((x, i) => ({ id: "a" + i, label: this.actionLabel(p, x) })), "a0");
				a = acts[Number(String(id).slice(1))] || acts[0];
			}
			await this.executeLeader(p, a, true);
		}

		async movePick(p, side, max, title) {
			// Karten auf einer Seite verschieben (Francesca Reinblut / Hoffnung)
			const pool = this.boardCards(side).filter(c => this.d(c).type === "unit" && (side === p || this.isHero(c) || !this.isShielded(side, this.locate(c.uid).r)) && !(this.px && side !== p && this.isHero(c)));
			const better = side === p ? (a, b) => a > b : (a, b) => a < b;
			const gains = pool.map(c => {
				const l = this.locate(c.uid);
				const cur = this.total(side);
				let best = null;
				for (const r of [0, 1, 2]) if (r !== l.r) { const v = this.testMove(c, side, r); if (better(v, best === null ? cur : best.v)) best = { r, v }; }
				return { c, best, gain: best ? Math.abs(best.v - cur) : 0 };
			}).filter(x => x.best).sort((a, b) => b.gain - a.gain);
			const suggest = gains.slice(0, max).map(x => x.c.uid);
			const picked = await this.pick(p, pool, { min: 0, max, purpose: "move", title, extra: { suggest } });
			for (const c of picked) {
				const l = this.locate(c.uid);
				if (!l) continue;
				const rows = [0, 1, 2].filter(r => r !== l.r);
				const g = gains.find(x => x.c.uid === c.uid);
				const id = await this.option(p, this.d(c).name + ": In welche Reihe?", rows.map(r => ({ id: "r" + r, label: ROW_LABEL[r] })), "r" + (g ? g.best.r : rows[0]), { show: [c.uid] });
				const r = Number(String(id).slice(1));
				this.moveUnit(c, side, rows.includes(r) ? r : rows[0]);
				if (this.px) { await this.log(this.d(c).name + " wird in die " + ROW_LABEL[this.locate(c.uid).r] + "-Reihe verschoben."); await this.pxMoved(c, l.r); }
			}
			this.recalc();
			await this.fx("update");
		}

		// Classic Plus: eigene Einheiten verschieben (Manöver)
		async shiftPick(p, max, title, exclude) {
			const pool = this.boardCards(p).filter(c => this.d(c).type === "unit" && (!exclude || c.uid !== exclude.uid));
			if (!pool.length) return;
			const cur = this.total(p);
			const plan = pool.map(c => {
				const l = this.locate(c.uid);
				let r = null, score = 0;
				if (this.pxOf(c, "journey").length) { r = c.trek ? 0 : 2; if (r === l.r) r = null; else score = c.trek ? 20 : 8; }
				if (r === null) {
					let best = null;
					for (const rr of [0, 1, 2]) if (rr !== l.r) { const v = this.testMove(c, p, rr); if (best === null || v > best.v) best = { r: rr, v }; }
					r = best.r; score = best.v - cur + (this.pxOf(c, "moved").length && !c.locked ? 3 : 0);
				}
				return { c, r, score };
			}).sort((a, b) => b.score - a.score);
			const suggest = plan.filter(x => x.score > 0).slice(0, max).map(x => x.c.uid);
			const picked = await this.pick(p, pool, { min: 0, max, purpose: "move", title, extra: { suggest } });
			for (const c of picked) {
				const l = this.locate(c.uid);
				if (!l || l.zone !== "row") continue;
				const rows = [0, 1, 2].filter(r => r !== l.r);
				const g = plan.find(x => x.c.uid === c.uid);
				const id = await this.option(p, this.d(c).name + ": In welche Reihe?", rows.map(r => ({ id: "r" + r, label: ROW_LABEL[r] })), "r" + (g && rows.includes(g.r) ? g.r : rows[0]), { show: [c.uid] });
				const r = Number(String(id).slice(1));
				this.moveUnit(c, p, rows.includes(r) ? r : rows[0]);
				await this.log(this.d(c).name + " wechselt in die " + ROW_LABEL[this.locate(c.uid).r] + "-Reihe.");
				await this.pxMoved(c, l.r);
			}
			this.recalc();
			await this.fx("update");
		}
		// Nach einer Reihenänderung: Reise-Fortschritt und „Bewegt“-Effekte
		async pxMoved(c, from) {
			const l = this.locate(c.uid);
			if (!l || l.zone !== "row" || l.r === from || this.s.over) return;
			this.recalc();
			await this.fx("update");
			const ctx = { p: this.spyLike(this.d(c)) ? 1 - l.side : l.side, side: l.side, r: l.r };
			if (this.pxOf(c, "journey").length) {
				if (l.r === 2) c.trek = 1;
				else if (l.r === 0 && c.trek) {
					c.trek = 0;
					await this.log(this.d(c).name + " hat die Reise Nahkampf → Belagerung → Nahkampf vollendet!");
					await this.runPx(c, "journey", ctx);
				}
			}
			if (!c.locked && this.pxOf(c, "moved").length) await this.runPx(c, "moved", ctx);
		}

		async executeLeaderNT(p, a, ab) {
			const pl = this.s.players[p];
			const op = 1 - p;
			const opl = this.s.players[op];
			const grave = side => this.s.players[side].grave;
			switch (ab) {
				case "foltest_king": {
					const seen = new Set();
					const pool = pl.deck.filter(c => this.d(c).type === "weather" && (this.has(c, "fog") || this.has(c, "rain")) && !seen.has(c.key) && seen.add(c.key));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "weather", title: "Nebel oder Regen spielen" }))[0];
					if (c) { this.detach(c); await this.playWeather(c, p); } else await this.log("Kein Nebel oder Regen im Deck.");
					return true;
				}
				case "emhyr_imperial": {
					const c = (await this.pick(p, grave(op).filter(c => this.isU(c)), { source: "grave_op", purpose: "toHand", title: "Einheit aus dem gegnerischen Friedhof nehmen" }))[0];
					if (c) { this.toHand(p, c); await this.fx("draw", { p, n: 1 }); }
					const b = (await this.pick(p, pl.hand.slice(), { source: "hand", purpose: "discard", title: "Welche Handkarte kommt unter dein Deck?" }))[0];
					if (b) this.toBottom(p, b);
					return true;
				}
				case "emhyr_emperor": {
					const h = opl.hand.slice(), pool = [];
					while (pool.length < 4 && h.length) pool.push(h.splice(this.rand(0, h.length), 1)[0]);
					const c = (await this.pick(p, pool, { source: "hand_op", purpose: "force", title: "Welche Karte muss der Gegner als Nächstes spielen?" }))[0];
					if (c) { opl.forced = c.uid; await this.fx("notify", { text: this.name(op) + " muss im nächsten Zug „" + this.d(c).name + "“ spielen", icon: "nilfgaard" }); }
					return true;
				}
				case "emhyr_relentless": {
					const t = (await this.pick(p, this.boardCards(p).filter(c => this.d(c).type === "unit"), { purpose: "destroyOwn", title: "Eigene Karte vernichten" }))[0];
					if (t) await this.killMany([t]);
					const pool = pl.deck.filter(c => this.has(c, "spy") || this.has(c, "emissary"));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "toHand", title: "Spion oder Gesandten auf die Hand nehmen" }))[0];
					if (c) { this.toHand(p, c); await this.fx("draw", { p, n: 1 }); }
					return true;
				}
				case "emhyr_invader": {
					for (const side of [p, op]) {
						const pool = grave(side).filter(c => this.d(c).type === "unit");
						const c = (await this.pick(p, pool, { source: side === p ? "grave" : "grave_op", purpose: side === p ? "revive" : "reviveOp", title: side === p ? "Eigene Karte aus dem Friedhof spielen" : "Karte aus dem gegnerischen Friedhof (für den Gegner) spielen" }))[0];
						if (c) { this.detach(c); await this.placeAuto(c, side, true, { from: "grave" }); }
					}
					return true;
				}
				case "eredin_commander": {
					const picked = await this.pick(p, this.boardCards(p).filter(c => this.d(c).type === "unit"), { min: 0, max: 2, purpose: "retake", title: "Bis zu 2 Karten zurück auf die Hand" });
					for (const c of picked) this.toHand(p, c);
					return true;
				}
				case "francesca_pureblood": await this.movePick(p, op, 3, "Bis zu 3 gegnerische Karten verschieben"); return true;
				case "francesca_hope": await this.movePick(p, p, 4, "Bis zu 4 eigene Karten verschieben"); return true;
				case "crach_an_craite": {
					const keep = (await this.pick(p, pl.grave.slice(), { min: 0, max: 1, source: "grave", purpose: "keepGrave", title: "Eine Karte im Friedhof behalten?" }))[0];
					for (const side of [p, op]) for (const c of this.s.players[side].grave.slice()) { if (keep && c.uid === keep.uid) continue; this.detach(c); this.insertRandom(side, c); }
					return true;
				}
				case "birna": {
					const pool = pl.deck.filter(c => this.has(c, "mardroeme") || this.has(c, "berserker"));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "playUnit", title: "Mardroeme oder Berserker nehmen" }))[0];
					if (c) { if (this.d(c).type === "unit") await this.playCardNow(p, c); else { this.toHand(p, c); await this.fx("draw", { p, n: 1 }); } }
					return true;
				}
				case "holger_blakhand": {
					const pool = this.boardCards(p).concat(this.boardCards(op)).filter(c => this.isU(c));
					const t = (await this.pick(p, pool, { purpose: "holger", title: "Stärke welcher Einheit festlegen?" }))[0];
					if (t) {
						const own = this.locate(t.uid).side === p;
						const opts = [];
						for (let i = 0; i <= 10; i++) opts.push({ id: "v" + i, label: String(i) });
						const id = await this.option(p, "Neue Stärke für " + this.d(t).name, opts, own ? "v10" : "v0", { show: [t.uid] });
						const v = Math.max(0, Math.min(10, Number(String(id).slice(1)) || 0));
						t.baseOv = v; t.plus = 0; t.mult = 1; t.hg = true;
						await this.log(this.d(t).name + " hat jetzt Grundstärke " + v + ".");
					}
					return true;
				}
				case "radovid_king_redania": case "nibras": {
					const pool = [];
					for (let i = pl.deck.length - 1; i >= 0 && pool.length < 3; i--) {
						const c = pl.deck[i], d = this.d(c);
						if (d.type === "unit" && !this.spyLike(d)) pool.push(c);
					}
					const c = (await this.pick(p, pool, { source: "deck", purpose: "playUnit", title: "Eine Einheit sofort spielen" }))[0];
					if (c) await this.playCardNow(p, c);
					this.shuffleDeck(p);
					return true;
				}
				case "radovid_mad_king": {
					const all = [];
					for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) for (const c of this.row(side, r).cards) if (this.d(c).type === "unit" && !this.immortal(c) && (this.isHero(c) || !this.isShielded(side, r))) all.push(c);
					if (!all.length) return true;
					const max = Math.max(...all.map(c => c.power));
					const t = (await this.pick(p, all.filter(c => c.power === max), { purpose: "destroyOp", title: "Welche stärkste Karte vernichten?" }))[0];
					if (t) await this.killMany([t]);
					return true;
				}
				case "radovid_strategist": {
					const t = (await this.pick(p, this.boardCards(p).filter(c => this.d(c).type === "unit" && this.isHero(c)), { purpose: "retake", title: "Welchen Helden zurücknehmen?" }))[0];
					if (t) this.toHand(p, t);
					return true;
				}
				case "anna_henrietta_duchess": {
					const c = (await this.pick(p, pl.grave.filter(c => this.d(c).type === "unit" && this.d(c).hero), { source: "grave", purpose: "revive", title: "Helden aus dem Friedhof spielen" }))[0];
					if (c) await this.playCardNow(p, c);
					return true;
				}
				case "anna_henrietta_ladyship": {
					const base = {};
					for (const d of Object.values(DEFS)) if (d.abilities.includes("monster_toussaint") && d.target) base[d.target] = d.key;
					const t = (await this.pick(p, this.boardCards(p).filter(c => base[c.key]), { purpose: "pick", title: "Welches Monster zurückverwandeln?" }))[0];
					if (t) { this.detach(t); this.resetCard(t); t.key = base[t.key]; this.s.limbo.push(t); if (!(await this.playCardNow(p, t))) { this.detach(t); await this.placeAuto(t, p, false); } }
					return true;
				}
				case "anna_henrietta_little_weasel": {
					const pool = this.boardCards(op).filter(c => { const l = this.locate(c.uid); return this.d(c).type === "unit" && this.isHero(c) && !this.isShielded(l.side, l.r); });
					const t = (await this.pick(p, pool, { purpose: "destroyOp", title: "Welchem Helden den Status nehmen?" }))[0];
					if (t) { t.heroOv = false; await this.log(this.d(t).name + " verliert den Heldenstatus."); }
					return true;
				}
				case "lady_wood_whispess": {
					const pool = pl.grave.filter(c => this.isU(c) && c.died === this.s.round);
					const picked = await this.pick(p, pool, { min: 0, max: 3, source: "grave", purpose: "toHand", title: "Bis zu 3 in dieser Runde gefallene Einheiten" });
					for (const c of picked) this.toHand(p, c);
					if (picked.length) await this.fx("draw", { p, n: picked.length });
					return true;
				}
				case "lady_wood_weavess": {
					const c = pl.deck.find(x => this.has(x, "curse"));
					if (c) await this.playCardNow(p, c); else await this.log("Kein Fluch im Deck.");
					return true;
				}
				case "ghost_tree": {
					const all = [];
					for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) if (!this.isShielded(side, r)) for (const c of this.row(side, r).cards) if (this.killable(c)) all.push(c);
					if (!all.length) return true;
					const min = Math.min(...all.map(c => c.power));
					const t = (await this.pick(p, all.filter(c => c.power === min), { purpose: "destroyOp", title: "Welche schwächste Einheit vernichten?" }))[0];
					if (t) await this.killMany([t]);
					return true;
				}
				case "auberon_king": {
					const pool = pl.deck.concat(pl.grave).filter(c => this.has(c, "door_o"));
					const picked = await this.pick(p, pool, { min: 0, max: pool.length, source: "deck", purpose: "navigators", title: "Navigatoren auf die Hand nehmen" });
					for (const c of picked) this.toHand(p, c);
					if (picked.length) {
						await this.fx("draw", { p, n: picked.length });
						const back = await this.pick(p, pl.hand.filter(c => !picked.includes(c)), { min: picked.length, max: picked.length, source: "hand", purpose: "discard", title: picked.length + " Handkarte(n) ins Deck mischen" });
						for (const c of back) { this.detach(c); this.insertRandom(p, c); }
					}
					return true;
				}
				case "winter_queen": {
					const seen = new Set();
					const pool = pl.deck.filter(c => this.d(c).type === "special" && !seen.has(c.key) && seen.add(c.key));
					const c = (await this.pick(p, pool, { source: "deck", purpose: "playNow", title: "Spezialkarte aus dem Deck spielen" }))[0];
					if (c && !(await this.playCardNow(p, c))) await this.log("Die Karte kann gerade nicht gespielt werden.");
					return true;
				}
				case "cyrus_hemmelfart1": {
					if (!DEFS.nv_inquisitional_pyres) return true;
					const c = this.newCard("nv_inquisitional_pyres", p, true);
					this.s.limbo.push(c);
					if (!(await this.playCardNow(p, c))) this.detach(c);
					return true;
				}
				case "nibras_gale": {
					const top = this.topCards(op, 3);
					if (!top.length) return true;
					const c = (await this.pick(p, top, { source: "deck_op", purpose: "toHand", title: "Eine Karte nehmen – der Rest kommt in den gegnerischen Friedhof" }))[0];
					for (const x of top) { if (c && x.uid === c.uid) this.toHand(p, x); else { this.detach(x); this.toGrave(x); } }
					if (c) await this.fx("draw", { p, n: 1 });
					return true;
				}
			}
			return false;
		}

		// Runde-Start-Effekte (Bran, Lugos, Wilde Jagd …)
		async roundStartNT() {
			const s = this.s;
			const prev = s.history[s.round - 2];
			s.zoria = [false, false];
			s.flags.halfWeather = [false, false];
			for (let side = 0; side < 2; side++) for (const c of this.boardCards(side)) if (c.hg) { delete c.baseOv; delete c.hg; }
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				pl.aamad = 0; pl.vd = 0; pl.fleetN = 0; pl.fleetLater = 0;
				if (pl.faction === "witcher_universe") pl.factionUses = 1;
				if (pl.faction === "wild_hunt" && s.round > 1) await this.wildHuntLeader(p);
				if (prev && pl.faction === "realms" && prev.winner !== p && pl.deck.length) {
					await this.draw(p, 1);
					await this.fx("notify", { text: this.name(p) + " zieht eine Karte (Nördliche Königreiche)", icon: "realms" });
				}
				if (prev && pl.faction === "zerrikania" && prev.winner !== p) {
					const pool = pl.grave.filter(c => this.isU(c));
					if (pool.length) {
						await this.fx("notify", { text: this.name(p) + " belebt eine Einheit wieder (Zerrikanien)", icon: "zerrikania" });
						const c = (await this.pick(p, pool, { source: "grave", purpose: "revive", title: "Zerrikanien: Einheit wiederbeleben" }))[0];
						if (c) { this.detach(c); await this.placeAuto(c, p, true, { from: "grave" }); }
					}
				}
			}
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				const ab = this.leaderAb(p);
				if (!pl.leaderAvailable || s.over) continue;
				if (ab === "king_bran") {
					const id = await this.option(p, "Bran: Fähigkeit jetzt nutzen?", [{ id: "yes", label: "Ja – Sturm ziehen, Wetter halbieren" }, { id: "no", label: "Später" }], s.round >= 2 ? "yes" : "no");
					if (id === "yes") {
						pl.leaderAvailable = false;
						await this.fx("leader", { p });
						s.flags.halfWeather[p] = true;
						const storm = pl.deck.find(c => this.has(c, "storm"));
						if (storm) { this.toHand(p, storm); await this.fx("draw", { p, n: 1 }); }
						await this.log(this.name(p) + " nutzt Bran: Wetter wirkt diese Runde nur halb.");
					}
				}
				if (ab === "madman_lugos" && s.players[1 - p].hand.length) {
					const id = await this.option(p, "Wahnsinniger Lugos: Fähigkeit jetzt nutzen?", [{ id: "yes", label: "Ja" }, { id: "no", label: "Später" }], s.round >= 2 ? "yes" : "no");
					if (id === "yes") {
						pl.leaderAvailable = false;
						await this.fx("leader", { p });
						const h = s.players[1 - p].hand.slice(), pool = [];
						while (pool.length < 2 && h.length) pool.push(h.splice(this.rand(0, h.length), 1)[0]);
						const c = (await this.pick(p, pool, { source: "hand_op", purpose: "force", title: "Welche Karte muss der Gegner abwerfen?" }))[0];
						if (c) { this.toGrave(c); await this.log(this.name(1 - p) + " muss " + this.d(c).name + " abwerfen."); }
					}
				}
			}
			this.recalc();
		}
		async wildHuntLeader(p) {
			const pl = this.s.players[p];
			if (!pl.usedLeaders.includes(pl.leader.key)) pl.usedLeaders.push(pl.leader.key);
			const keys = Object.values(DEFS).filter(d => d.type === "leader" && d.faction === "wild_hunt" && !pl.usedLeaders.includes(d.key)).map(d => d.key);
			if (!keys.length) return;
			const cards = keys.map(k => this.newCard(k, p, true));
			this.s.limbo.push(...cards);
			const c = (await this.pick(p, cards, { source: "leader", purpose: "leaderPick", title: "Wilde Jagd: Neuen Anführer für diese Runde wählen" }))[0] || cards[0];
			for (const x of cards) this.detach(x);
			pl.leader = c;
			pl.usedLeaders.push(c.key);
			const meta = (root.ABILITIES || {})[this.d(c).abilities[0]] || {};
			pl.leaderAvailable = !meta.passive;
			await this.fx("notify", { text: this.name(p) + ": neuer Anführer – " + this.d(c).name, icon: "wild_hunt" });
			await this.log(this.name(p) + " führt jetzt mit " + this.d(c).name + ".");
		}

		// Effekte am Ende eines Zuges
		async turnEndNT(p) {
			const pl = this.s.players[p];
			pl.forced = null;
			if (this.s.over) return;
			// Velen: für vernichtete Einheiten ziehen
			for (let q = 0; q < 2; q++) {
				const vp = this.s.players[q];
				if (q !== p || vp.faction !== "velen") continue;
				if (vp.vd > 0 && vp.deck.length) await this.fx("notify", { text: this.name(q) + " zieht " + vp.vd + " Karte(n) (Velen)", icon: "velen" });
				while (vp.vd > 0 && vp.deck.length && !this.s.over) {
					vp.vd--;
					if (this.leaderAb(q) === "lady_wood_brewess" && vp.deck.length >= 2) {
						const top = this.topCards(q, 2);
						const c = (await this.pick(q, top, { source: "deck", purpose: "playNow", title: "Gebräu-Hexe: Welche Karte sofort spielen?" }))[0];
						const other = top.find(x => !c || x.uid !== c.uid);
						if (c && !(await this.playCardNow(q, c))) this.toHand(q, c);
						if (other && this.locate(other.uid) && this.locate(other.uid).zone === "deck") { this.detach(other); this.insertRandom(q, other); }
					} else await this.draw(q, 1);
				}
				vp.vd = 0;
			}
			// Wilde Jagd: offene Dimensionstore
			if (pl.faction === "wild_hunt") {
				for (const r of this.openDoors(p)) {
					if (!pl.deck.length || this.s.over) break;
					const c = pl.deck.pop();
					this.s.limbo.push(c);
					const d = this.d(c);
					await this.fx("reveal", { p, uids: [c.uid], title: "Dimensionstor (" + ROW_LABEL[r] + ")", all: true });
					let played = false;
					if (d.type === "unit") {
						if (this.rowsOf(d).includes(r) && !this.spyLike(d)) {
							this.detach(c);
							await this.log("Durch das Dimensionstor kommt " + d.name + ".");
							await this.placeUnit(c, p, r, true, { from: "deck" });
							played = true;
						}
					} else {
						const id = await this.option(p, "Dimensionstor: " + d.name + " spielen?", [{ id: "play", label: "Spielen" }, { id: "back", label: "Zurück ins Deck" }], "play", { show: [c.uid] });
						if (id === "play") played = await this.playCardNow(p, c);
					}
					if (!played && this.locate(c.uid) && this.locate(c.uid).zone === "limbo") { this.detach(c); this.insertRandom(p, c); }
				}
			}
			this.recalc();
			await this.fx("update");
		}

		toussaintTargets(p) {
			return this.boardCards(p).filter(c => this.active(c, "monster_toussaint") && this.d(c).target && this.D[this.d(c).target] && (c.pt === undefined || c.pt < this.s.turn));
		}
		async toussaintTransform(p, uid) {
			const c = this.findCard(uid);
			if (!c) return;
			const d = this.d(c);
			const t = d.target;
			this.detach(c);
			this.resetCard(c);
			c.key = t;
			this.s.limbo.push(c);
			await this.fx("notify", { text: d.name + " verwandelt sich in " + this.D[t].name, icon: "toussaint" });
			await this.log(this.name(p) + ": " + d.name + " verwandelt sich in " + this.D[t].name + ".");
			if (!(await this.playCardNow(p, c))) { if (this.locate(c.uid)) this.detach(c); await this.placeAuto(c, p, true); }
		}
	}
	const PASSIVE = ["emhyr_whiteflame", "emhyr_invader", "eredin_treacherous", "francesca_daisy", "king_bran", "vilgefortz_magician_kovir", "meve_white_queen", "zerrikanterment"];

	// Komfort-Fabrik: Game mit Decks
	function gameClass(ed) { return CLASSES[edition(ed)] || Game; }
	function makeGame(opts) { const C = gameClass(opts.state ? opts.state.edition : opts.edition); return new C(opts); }
	function createGame(opts) {
		const g = makeGame(opts);
		g.deckInput = opts.decks.map(d => ({ faction: d.faction, leader: d.leader, cards: canonicalCards(d.cards), title: d.title, normal: Array.isArray(d.normal) ? d.normal.filter(k => typeof k === "string").slice(0, 60) : [] }));
		return g;
	}

	const Engine = { UNDO, Game, createGame, makeGame, gameClass, registerEdition, initDefs, useEdition, activeEdition, defsOf, DB, def, DEFS, validateDeck, deckAllows, canonicalCards, EDITIONS, inEdition, edition, ROWS, RI, PASSIVE, ABORT };
	root.GwentEngine = Engine;
	if (typeof module !== "undefined") module.exports = Engine;
})(typeof window !== "undefined" ? window : globalThis);
