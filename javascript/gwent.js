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
(function gwentRules(root) {
	(root.GWENT_CODE = root.GWENT_CODE || []).push(gwentRules); // für den Versionsabgleich online
	const ROWS = ["close", "ranged", "siege"];
	const RI = { close: 0, ranged: 1, siege: 2, agile: 0, agile_cr: 0, agile_cs: 0, agile_rs: 1, agile_crs: 0 };
	const ROWSETS = { close: [0], ranged: [1], siege: [2], agile: [0, 1], agile_cr: [0, 1], agile_cs: [0, 2], agile_rs: [1, 2], agile_crs: [0, 1, 2] };
	const ROW_SPECIAL = ["horn", "mardroeme", "shield", "shield_c", "shield_r", "shield_s", "lock", "morale"];
	const SHIELDS = ["shield", "shield_c", "shield_r", "shield_s"];
	const WEATHER_ROWS = { frost: [0], fog: [1], rain: [2] };
	const ROW_LABEL = ["Nahkampf", "Fernkampf", "Belagerung"];
	const ABORT = { abort: true };

	// ---------------------------------------------------------------- Kartendefinitionen
	// DEFS enthält immer die Karten des aktiven Spielmodus (useEdition schaltet um)
	const DEFS = {};
	const DB = { classic: {}, beta: {} };
	const CLASSES = {}, VALIDATORS = {};
	// Spielmodi: „Classic“ = Originalkarten aus The Witcher 3; „Gwent Beta“ meldet sich über registerEdition an (beta.js)
	const EDITIONS = {
		classic: { name: "Classic", factions: ["realms", "nilfgaard", "monsters", "scoiatael", "skellige"] }
	};
	let ALIASES = {};
	let ACTIVE = null;
	function initDefs(classicDict, aliases) {
		ALIASES = aliases || {};
		for (const key of Object.keys(classicDict || {})) { DB.classic[key] = normalize(key, classicDict[key]); DB.classic[key].classic = true; }
		ACTIVE = null;
		useEdition("classic");
		return DEFS;
	}
	// Aktiven Spielmodus setzen: Kartendaten werden ausgetauscht
	function useEdition(e) {
		e = edition(e);
		if (ACTIVE === e) return DEFS;
		ACTIVE = e;
		for (const k of Object.keys(DEFS)) delete DEFS[k];
		Object.assign(DEFS, DB[e]);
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
				grave: []
			};
			return pl;
		}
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
			const active = [false, false, false];
			for (const c of this.s.weather) {
				for (const a of this.d(c).abilities) if (WEATHER_ROWS[a]) for (const r of WEATHER_ROWS[a]) active[r] = true;
			}
			return active;
		}
		// [Seite][Reihe] -> Liste der aktiven Wettertypen
		weatherGrid() {
			const g = [[[], [], []], [[], [], []]];
			const w = this.weatherRows();
			for (let r = 0; r < 3; r++) if (w[r]) { g[0][r].push("frost"); g[1][r].push("frost"); }
			return g;
		}
		has(card, ab) { return this.d(card).abilities.includes(ab); }
		isHero(card) { return card.heroOv !== undefined && card.heroOv !== null ? card.heroOv : this.d(card).hero; }
		isU(card) { return this.d(card).type === "unit" && !this.isHero(card); }
		baseOf(card) { return (card.baseOv !== undefined && card.baseOv !== null ? card.baseOv : this.d(card).base) + (card.plus || 0) + (card.perm || 0); }
		killable(card) { return this.isU(card); }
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
			let total = d.base;
			if (d.hero) return total;
			if (d.abilities.includes("spy")) total = Math.floor(f.spyMult * total);
			const row = this.row(side, r);
			if (wrows[r]) total = f.halfWeather[side] ? Math.max(Math.min(1, total), Math.floor(total / 2)) : Math.min(1, total);
			if (this.active(card, "bond")) {
				const n = row.cards.filter(c => this.active(c, "bond") && this.d(c).target === d.target).length;
				if (n > 1) total *= n;
			}
			const morale = row.cards.concat(row.special).filter(c => this.active(c, "morale")).length - (this.active(card, "morale") ? 1 : 0);
			total += Math.max(0, morale);
			if (d.last.startsWith("witcher_") && !card.locked) {
				const n = this.boardCards(side).filter(c => this.d(c).last === d.last).length;
				if (n > 1) total += (n - 1) * 2;
			}
			const horns = row.special.filter(c => this.has(c, "horn")).length + row.cards.filter(c => this.active(c, "horn")).length - (this.active(card, "horn") ? 1 : 0);
			if (horns > 0) total *= 2;
			return total;
		}
		recalc() {
			const wrows = this.weatherRows();
			for (let side = 0; side < 2; side++) {
				for (let r = 0; r < 3; r++) {
					for (const c of this.row(side, r).cards) c.power = this.calcPower(c, side, r, wrows);
				}
				for (const z of ["hand", "deck", "grave"]) for (const c of this.s.players[side][z]) c.power = this.d(c).base;
			}
		}
		rowTotal(side, r) { return this.row(side, r).cards.reduce((a, c) => a + c.power, 0); }
		total(side) { return this.rowTotal(side, 0) + this.rowTotal(side, 1) + this.rowTotal(side, 2) + (0); }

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
			const d = this.d(card);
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
			if (d.abilities.includes("morale")) await this.fx("anim", { uid: card.uid, name: "morale" });
			if (SHIELDS.some(a => d.abilities.includes(a))) await this.fx("anim", { uid: card.uid, name: "shield" });
			this.recalc();
			await this.fx("update");
		}

		async onPlaced(card, side, r) {
			const d = this.d(card);
			for (const ab of d.abilities) {
				if (!this.locate(card.uid)) return; // Karte schon weg (z. B. verwandelt)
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
				}
			}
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
			this.toGrave(card);
			this.recalc();
			await this.fx("remove", { uid: card.uid });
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
		async clearWeather() {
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
					if (ab.includes("curse")) {
						for (const side of [op, p]) for (let r = 0; r < 3; r++) if (!this.row(side, r).special.some(c => this.has(c, "curse"))) push({ row: { side, r } });
					} else {
						for (let r = 0; r < 3; r++) {
							const sp = this.row(p, r).special;
							if (sp.some(c => c.key === card.key)) continue;
							if (ab.includes("horn") && sp.some(c => this.has(c, "horn"))) continue;
							push({ row: { side: p, r } });
						}
					}
					return out;
				}
				if (ab.includes("scorch")) { if (!f.scorchCancelled) push({}); return out; }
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
			switch (ab) {
				case "eredin_destroyer":
				case "radovid_stern":
					if (pl.hand.length >= 2) out.push({ type: "leader" });
					break;
				default:
					out.push({ type: "leader" });
			}
			return out;
		}
		legalActions(p) {
			const out = [{ type: "pass" }];
			const fp = this.s.players[p];
			for (const c of this.s.players[p].hand) out.push(...this.cardActions(p, c));
			out.push(...this.leaderActions(p));
			return out;
		}

		async execute(p, a) {
			const pl = this.s.players[p];
			this.s.turn++;
			if (a.type === "pass") {
				pl.passed = true;
				await this.log(this.name(p) + " passt.", { p, kind: "pass" });
				await this.fx("pass", { p });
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
				return;
			}
			if (a.type === "leader") return this.executeLeader(p, a);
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
				if (ab.includes("scorch")) {
					await this.scorchAll(null);
					this.toGrave(card);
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
			if (free) pl.leaderAvailable = wasAvail;
			await this.fx("leader", { p });
			await this.log(this.name(p) + " nutzt die Anführerfähigkeit von " + ld.name + ".", { p, key: pl.leader.key, kind: "leader" });
			const askCards = (side, req) => this.ask(side, req);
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
		// resume: gespeicherte Partie fortsetzen – der Stand stammt vom Beginn eines Zuges (Ereignis „turn“)
		async run(o = {}) {
			try {
				if (o.resume) await this.playRound(true);
				else await this.setup();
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
			}
			const abs = [0, 1].map(p => this.d(s.players[p].leader).abilities[0]);
			if (abs.includes("emhyr_whiteflame")) {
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
			for (let p = 0; p < 2; p++) await this.draw(p, 10);
			if (!s.flags.whiteflame) {
				for (let p = 0; p < 2; p++) if (abs[p] === "francesca_daisy") await this.draw(p, 1);
			}
			if (s.flags.whiteflame) await this.fx("notify", { text: "Emhyr: Weiße Flamme hebt die Anführerfähigkeiten auf", icon: "nilfgaard" });
			if (s.flags.medicCount === 2) await this.fx("notify", { text: "Weiße Königin: Sanitäter beleben 2 Einheiten", icon: "lyria_rivia" });
			for (let p = 0; p < 2; p++) {
			}
			// Wer beginnt?
			const scoia = [0, 1].filter(p => s.players[p].faction === "scoiatael");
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
			await this.bothPlayers(p => this.redraw(p));
			s.phase = "play";
		}
		async bothPlayers(fn) {
			if (this.hotseat) return [await fn(0), await fn(1)];
			return Promise.all([0, 1].map(fn));
		}
		async redraw(p) {
			const pl = this.s.players[p];
			const n = 2;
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
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				if (!prev) continue;
				if (pl.faction === "realms" && prev.winner === p && pl.deck.length) {
					await this.draw(p, 1);
					await this.fx("notify", { text: this.name(p) + " zieht eine Karte (Nördliche Königreiche)", icon: "realms" });
				}
			}
			if (s.round === 3) {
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

		async playRound(resume) {
			const s = this.s;
			if (!resume) await this.startRound();
			const prev = s.history[s.round - 2];
			let cur;
			if (s.round === 1) cur = s.first;
			else if (prev && prev.winner !== null) cur = prev.winner;
			else cur = s.round % 2 === 0 ? 1 - s.first : s.first;
			if (resume) cur = s.cur;
			else for (let p = 0; p < 2; p++) if (!this.canPlay(p)) s.players[p].passed = true;
			let firstTurn = !resume;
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
			this.recalc();
			const t = [this.total(0), this.total(1)];
			let diff = t[0] - t[1];
			let nilfDraw = false;
			if (diff === 0) {
				const n0 = s.players[0].faction === "nilfgaard", n1 = s.players[1].faction === "nilfgaard";
				if (n0 !== n1) { diff = n0 ? 1 : -1; nilfDraw = true; }
			}
			const winner = diff > 0 ? 0 : diff < 0 ? 1 : null;
			s.history.push({ winner, scores: t, nilfDraw });
			// Rundenende-Effekte
			for (let p = 0; p < 2; p++) {
				if (s.players[p].faction !== "monsters") continue;
				const units = this.boardCards(p).filter(c => this.isU(c) && !c.noRemove);
				if (units.length) {
					const c = units[this.rand(0, units.length)];
					c.noRemove = true;
					await this.log(this.name(p) + ": " + this.d(c).name + " bleibt liegen (Monster).");
				}
			}
			for (let p = 0; p < 2; p++) {
				for (const c of this.boardCards(p)) {
					continue;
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
			this.recalc();
			await this.fx("update");
		}


		// ---------- Auswahlhilfen
		spyLike(d) { return d.abilities.includes("spy"); }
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
		// Karte sofort ausspielen – egal wo sie gerade liegt (Deck, Hand, Friedhof, Zwischenablage)
		async sacrifice(p, except, minPow) {
			const pool = this.boardCards(p).filter(c => c.uid !== except.uid && this.isU(c) && c.power >= minPow);
			if (!pool.length) return;
			const max = Math.max(...pool.map(c => c.power));
			const t = pool.find(c => c.power === max);
			await this.log("Preis des Wunsches: " + this.d(t).name + " wird geopfert.");
			await this.killMany([t]);
		}


	}
	const PASSIVE = ["emhyr_whiteflame", "emhyr_invader", "eredin_treacherous", "francesca_daisy", "king_bran"];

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
