"use strict";
/*
 * Gwent Beta (v0.9.24) – eigener Regelsatz
 * -----------------------------------------
 * Eigene Spielklasse auf Basis der Engine (gleiche Controller-, KI- und Online-Schnittstelle).
 * Regeln: 3 frei wählbare Reihen mit Positionen (max. 9 Einheiten), Hazards/Boons pro Reihe,
 * Rüstung, Sperre, Spionage, Resilienz, Zugbeginn/-ende, Timer, Anführer als einmal spielbare Einheit,
 * Ziehen 10/2/1, Mulligan 3/1/1, Gleichstand = beide gewinnen die Runde.
 * Kartendaten: cards_beta.js (BETA_CARDS), Karteneffekte: beta_fx.js (BETA_FX).
 */
(function betaRules(root) {
	(root.GWENT_CODE = root.GWENT_CODE || []).push(betaRules); // für den Versionsabgleich online
	const E = root.GwentEngine || (typeof require !== "undefined" ? require("./gwent.js") : null);
	const LIMIT = 9;
	let LANG = "de";
	const T = (de, en) => (LANG === "en" ? en : de);
	const ROWN = () => [T("Nahkampf", "Melee"), T("Fernkampf", "Ranged"), T("Belagerung", "Siege")];

	// ---------------------------------------------------------------- Reiheneffekte (Client-Werte)
	const ROWFX = {
		frost: { id: "113302", hazard: true, dmg: 2, icon: "frost" },
		fog: { id: "113305", hazard: true, dmg: 2, icon: "fog" },
		rain: { id: "113312", hazard: true, dmg: 1, icon: "rain" },
		storm: { id: "113203", hazard: true, dmg: 2, icon: "storm" },
		heatwave: { id: "200018", hazard: true, dmg: 2, icon: "frost" },
		ragh: { id: "113101", hazard: true, dmg: 2, icon: "fog" },
		dream: { id: "201637", hazard: true, dmg: 4, icon: "storm" },
		pit: { id: "200228", hazard: true, dmg: 3, icon: "rain" },
		bloodmoon: { id: "201747", hazard: true, dmg: 2, icon: "frost" },
		froth: { id: "201749", boon: true, n: 1, icon: "clear" },
		fullmoon: { id: "201746", boon: true, n: 2, icon: "clear" }
	};

	// ---------------------------------------------------------------- Kartendefinitionen
	// Kartentexte enthalten Schlüsselwörter als [[schluessel|Wort]]
	const KW_RE = /\[\[([\w]+)\|(.*?)\]\]/g;
	const plain = t => String(t || "").replace(KW_RE, "$2");
	const kwKeys = t => { const out = []; String(t || "").replace(KW_RE, (m, k) => { if (!out.includes(k)) out.push(k); return m; }); return out; };
	const ART_ALIAS = { "200307": "200053" };
	function buildDefs(lang) {
		LANG = lang === "en" ? "en" : "de";
		const C = root.BETA_CARDS || {}, FX = root.BETA_FX || {};
		const li = LANG === "en" ? 1 : 0;
		// Korrigierte Kartentexte (Original-Übersetzung missverständlich)
		// [deutsch, englisch]; null = Originaltext behalten
		const TEXT_FIX = {
			152103: ["Ziehe 2 Karten und [[discard|verwirf]] dann 2 Karten.", null],
			142303: ["[[swap|Tausche]] eine Karte aus deiner Hand aus und [[boost|verbessere]] diese Einheit um die Basisstärke der ausgetauschten Karte.", "[[swap|Swap]] a card from your hand and [[boost|boost]] self by the swapped card's base power."],
			152209: ["Lass diese Einheit in einer zufällig gewählten Reihe [[resurrect|auferstehen]], wenn sie [[discard|verworfen]] wird, und lass sie in derselben Position [[resurrect|auferstehen]], wenn sie zerstört wird. [[weaken|Schwäche]] dann diese Einheit um die Hälfte.", null],
			200040: ["[[heal|Heile]] diese Einheit alle 2 Züge zu Beginn des Zugs, wenn sie beschädigt ist, und [[strengthen|kräftige]] sie um 2.", null],
			200233: ["Setze eine Einheit [[reset|zurück]].", null],
			201741: ["Setze eine Einheit [[reset|zurück]].", null],
			201697: ["Wähle: [[create|Erschaffe]] einen Bronze-Nekrophagen oder -Vampir und verbessere ihn um 2 oder zerstöre einen Bronze- oder Silber-Nekrophagen oder -Vampir.", null],
			112109: ["Wähle: [[spawn|Generiere]] Duda: Feldmarschall, der je 2 Einheiten auf beiden Seiten um 2 verbessert, oder [[spawn|generiere]] Duda: Aufwiegler, der je 2 Einheiten auf beiden Seiten 2 Schaden zufügt.", null],
			112403: ["Verbessere je 2 Einheiten auf beiden Seiten dieser Einheit um 2.", null],
			112404: ["Füge je 2 Einheiten auf beiden Seiten dieser Einheit 2 Schaden zu.", null]
		};
		// Platzhalter {Boost}/{Damage} in einigen Kartenvarianten durch die Werte der Originalkarte ersetzen
		const PH = { 200179: { Boost: 3 }, 200188: { Boost: 3 }, 200189: { Boost: 2 }, 200191: { Damage: 5 }, 200198: { Damage: 3, Boost: 2 }, 200207: { Damage: 2 }, 201689: { Boost: 1 }, 201690: { Damage: 5 }, 201692: { Boost: 6 }, 201705: { Boost: 5 }, 201708: { Boost: 10 } };
		const fill = (t, id) => String(t || "").replace(/\{(Boost|Damage)\}/g, (m, k) => PH[id] && PH[id][k] !== undefined ? PH[id][k] : m).replace(/\[\[(\w+)\|([^\]]*?)\s+\]\]/g, "[[$1|$2]] ").replace(/ {2,}/g, " ");
		const out = {};
		for (const id of Object.keys(C)) {
			const c = C[id];
			const fx = FX[id] || {};
			const type = c.ty;
			const fx_ = TEXT_FIX[id] || [];
			const tt = [fill(fx_[0] || c.t[0], id), fill(fx_[1] || c.t[1], id)];
			const en = plain(tt[1]);
			const raw = tt[li] || tt[1] || "";
			out["b" + id] = {
				key: "b" + id, id, beta: true,
				name: c.n[li] || c.n[1], nameEn: c.n[1], nameDe: c.n[0],
				text: plain(raw), textEn: en, textRaw: raw, kws: kwKeys(raw).concat(kwKeys(tt[1]).filter(k => !kwKeys(raw).includes(k))),
				quote: (c.fl && (c.fl[li] || c.fl[1])) || "",
				type, color: c.c, faction: c.f,
				factions: type === "special" && c.f !== "neutral" ? [c.f] : [],
				neutral: c.f === "neutral",
				base: c.p, armor: c.a || 0, timer: c.tm || 0,
				cats: c.cat, catsDe: c.catDe,
				spy: c.loy === "D" && type !== "special", loy: c.loy,
				// Jadefigur (Token) nutzt das Artwork von Artefaktkompression
				img: "beta/" + id, artId: ART_ALIAS[id] || id, noArt: c.i === 0 && !ART_ALIAS[id],
				count: !c.col ? 0 : c.c === "bronze" ? 3 : c.c === "leader" ? 0 : 1,
				collectible: !!c.col,
				hero: false, abilities: [], last: "", rows: [0, 1, 2], row: "agile_crs", agile: true,
				isUnit: type !== "special", isCombat: type !== "special",
				tags: [], target: "", fx,
				doomed: c.cat.includes("Doomed"),
				crew: /(^|\s)Crew\.(\s|$)/.test(en),
				crewed: /Crewed:/.test(en),
				resilient: /^Resilience\./.test(en),
				immune: /^Immune\./.test(en),
				rel: c.rel || []
			};
		}
		return out;
	}

	// ---------------------------------------------------------------- Deckbau
	function validateBeta(deck) {
		const errors = [];
		const D = E.defsOf("beta");
		const ld = D[deck.leader];
		if (!ld || ld.type !== "leader") errors.push(T("Ungültiger Anführer", "Invalid leader"));
		else if (ld.faction !== deck.faction) errors.push(T("Anführer passt nicht zur Fraktion", "Leader does not match the faction"));
		let total = 0, gold = 0, silver = 0, bronze = 0, units = 0, specials = 0, strength = 0;
		for (const [key, n] of E.canonicalCards(deck.cards)) {
			const d = D[key];
			if (!d || !d.collectible || d.type === "leader") { errors.push(T("Unbekannte Karte: ", "Unknown card: ") + key); continue; }
			if (!(d.faction === deck.faction || d.faction === "neutral")) { errors.push(d.name + T(" ist in dieser Fraktion nicht erlaubt", " is not allowed in this faction")); continue; }
			if (n > d.count) errors.push(d.name + ": max. " + d.count + "×");
			total += n;
			if (d.color === "gold") gold += n; else if (d.color === "silver") silver += n; else bronze += n;
			if (d.type === "special") specials += n; else { units += n; strength += d.base * n; }
		}
		if (total < 25) errors.push(T("Mindestens 25 Karten nötig (", "At least 25 cards needed (") + total + ")");
		if (total > 40) errors.push(T("Höchstens 40 Karten erlaubt (", "At most 40 cards allowed (") + total + ")");
		if (gold > 4) errors.push(T("Höchstens 4 Gold-Karten (", "At most 4 Gold cards (") + gold + ")");
		if (silver > 6) errors.push(T("Höchstens 6 Silber-Karten (", "At most 6 Silver cards (") + silver + ")");
		return { ok: errors.length === 0, errors, stats: { total, gold, silver, bronze, units, specials, strength, heroes: 0 } };
	}

	// ---------------------------------------------------------------- Spiel
	class BetaGame extends E.Game {
		get bt() { return true; }
		static actionKey(a) { return E.Game.actionKey(a) + "|" + (a && a.pos !== undefined ? a.pos : ""); }

		newCard(key, holder, token = false) {
			const d = this.def(key);
			return { uid: ++this.s.uid, key, holder, owner: holder, locked: false, token, power: d.base, base: d.base, armor: d.armor };
		}
		resetCard(card) {
			const d = this.d(card);
			card.locked = false;
			delete card.amb; delete card.spy; delete card.res; delete card.rev; delete card.tmr; delete card.cd; delete card.st; delete card.wasRev; delete card.knownTop;
			card.power = card.base; card.armor = d.armor;
		}
		recalc() { }
		total(side) { return this.units(side, true).reduce((a, c) => a + c.power, 0); }
		rowTotal(side, r) { return this.row(side, r).cards.filter(c => !c.amb).reduce((a, c) => a + c.power, 0); }
		weatherRows() { return [false, false, false]; }
		weatherGrid() { return [[[], [], []], [[], [], []]]; }
		isShielded() { return false; }
		active() { return false; }
		has() { return false; }
		fxOf(c) { return this.d(c).fx || {}; }
		L(de, en) { return T(de, en); }
		rowName(r) { return ROWN()[r]; }

		// ---------- Auswahlhilfen
		units(side, visible) { const out = []; for (const row of this.s.rows[side]) for (const c of row.cards) if (!visible || !c.amb) out.push(c); return out; }
		all() { return this.units(0, true).concat(this.units(1, true)); }
		ally(p, ex) { return this.units(p, true).filter(c => c !== ex); }
		enemy(p) { return this.units(1 - p, true); }
		pos(c) { const l = this.locate(c.uid); return l && l.zone === "row" ? l : null; }
		onBoard(c) { return !!this.pos(c); }
		cats(c) { return this.d(c).cats; }
		is(c, cat) { return this.d(c).cats.includes(cat); }
		color(c) { return this.d(c).color; }
		bs(c) { const k = this.d(c).color; return k === "bronze" || k === "silver"; }
		highest(pool) { pool = pool.filter(Boolean); if (!pool.length) return []; const m = Math.max(...pool.map(c => c.power)); return pool.filter(c => c.power === m); }
		lowest(pool) { pool = pool.filter(Boolean); if (!pool.length) return []; const m = Math.min(...pool.map(c => c.power)); return pool.filter(c => c.power === m); }
		randOf(pool, n = 1) { pool = pool.slice(); const out = []; while (pool.length && out.length < n) out.push(pool.splice(this.rand(0, pool.length), 1)[0]); return out; }
		rowCards(side, r) { return this.row(side, r).cards.filter(c => !c.amb); }
		neighbors(c, k = 1) {
			const l = this.pos(c); if (!l) return [];
			const cards = this.row(l.side, l.r).cards;
			const out = [];
			for (let d = 1; d <= k; d++) { if (cards[l.i - d] && !cards[l.i - d].amb) out.push(cards[l.i - d]); if (cards[l.i + d] && !cards[l.i + d].amb) out.push(cards[l.i + d]); }
			return out;
		}
		leftOf(c) { const l = this.pos(c); return l ? this.row(l.side, l.r).cards[l.i - 1] || null : null; }
		rightOf(c) { const l = this.pos(c); return l ? this.row(l.side, l.r).cards[l.i + 1] || null : null; }
		full(side, r) { return this.row(side, r).cards.length >= LIMIT; }
		hazard(side, r) { const sp = this.row(side, r).special[0]; return sp && ROWFX[sp.rfx] && ROWFX[sp.rfx].hazard ? sp : null; }
		rowFx(side, r) { const sp = this.row(side, r).special[0]; return sp ? sp.rfx : null; }
		underHazard(c, kind) { const l = this.pos(c); if (!l) return false; const h = this.hazard(l.side, l.r); return !!h && (!kind || h.rfx === kind); }
		targetable(pool) { return pool.filter(c => !this.d(c).immune || c.locked); }
		truce() { return !this.s.players[0].passed && !this.s.players[1].passed; }
		// Besatzung: Anzahl angrenzender, nicht gesperrter Einheiten mit „Besatzung“ (0, 1 oder 2) – jede wiederholt/verstärkt den Effekt
		crewed(c) { return this.neighbors(c, 1).filter(x => this.d(x).crew && !x.locked && !x.amb).length; }
		startingDeck(p) { return this.s.players[p].start || []; }
		ownerOf(c) { return c.owner !== undefined ? c.owner : c.holder; }

		// Spieler wählt Einheiten; score(c) bewertet für die KI (höher = besser)
		async target(p, pool, o = {}) {
			pool = (o.any ? pool : this.targetable(pool)).filter(Boolean);
			if (!pool.length) return [];
			const n = o.n || 1;
			const sc = o.score || (() => 0);
			const ranked = pool.map(c => ({ c, v: sc(c) })).sort((a, b) => b.v - a.v);
			const suggest = ranked.filter(x => x.v > -1e8).slice(0, n).map(x => x.c.uid);
			return this.pick(p, pool, { min: o.min !== undefined ? o.min : Math.min(n, pool.length), max: n, source: o.source || "board", purpose: o.purpose || "pick", title: o.title || T("Ziel wählen", "Choose a target"), extra: { suggest, src: this.actor ? this.actor.uid : undefined } });
		}
		async target1(p, pool, o = {}) { return (await this.target(p, pool, o))[0] || null; }
		dmgScore(n, p) { return c => { const eff = Math.min(c.power + c.armor, n); const kill = c.power + c.armor <= n; return (c.holder === p ? -1 : 1) * (eff + (kill ? 3 + c.power * 0.2 : 0)); }; }
		boostScore(p) { return c => (c.holder === p ? 10 - (c.amb ? 5 : 0) + (this.d(c).fx.thrive ? 1 : 0) : -10); }
		// Reihe wählen (für Einheiten aus Deck/Friedhof/erzeugt)
		// withPos: zusätzlich die Position in der Reihe wählen lassen → { r, pos }
		async chooseRow(p, side, title, card, withPos) {
			const rows = [0, 1, 2].filter(r => !this.full(side, r));
			if (!rows.length) return withPos ? { r: -1 } : -1;
			if (rows.length === 1 && (!withPos || !this.row(side, rows[0]).cards.length)) return withPos ? { r: rows[0] } : rows[0];
			const best = rows.slice().sort((a, b) => ((this.hazard(side, a) ? 1 : 0) - (this.hazard(side, b) ? 1 : 0)) || (this.row(side, a).cards.length - this.row(side, b).cards.length))[0];
			const extra = Object.assign(card ? { show: [card.uid] } : {}, withPos ? { posPick: true } : {});
			const id = String(await this.option(p, (card ? this.d(card).name + ": " : "") + (title || T("In welche Reihe?", "Which row?")), rows.map(r => ({ id: "r" + r, label: this.rowName(r), row: { side, r } })), "r" + best, extra));
			const m = /^r(\d)(?:@(\d+))?$/.exec(id);
			const r = m && rows.includes(Number(m[1])) ? Number(m[1]) : best;
			if (!withPos) return r;
			return { r, pos: m && m[2] !== undefined && Number(m[1]) === r ? Number(m[2]) : undefined };
		}
		randomRow(side) { const rows = [0, 1, 2].filter(r => !this.full(side, r)); return rows.length ? rows[this.rand(0, rows.length)] : -1; }

		// ---------- Ereignisse
		async emit(ev, data = {}) {
			if (this.s.over) return;
			const order = this.s.cur !== null && this.s.cur !== undefined ? [this.s.cur, 1 - this.s.cur] : [0, 1];
			const list = [];
			for (const side of order) {
				for (const c of this.units(side)) { const f = this.fxOf(c); if (f.on && f.on[ev] && !c.locked && (!c.amb || (f.amb && f.amb === ev))) list.push(c); }
			}
			for (const side of order) {
				const pl = this.s.players[side];
				for (const z of ["hand", "deck"]) for (const c of pl[z]) { const f = this.fxOf(c); if (f.anywhere && f.on && f.on[ev]) list.push(c); }
				for (const c of pl.grave) { const f = this.fxOf(c); if (f.grave && f.on && f.on[ev]) list.push(c); }
			}
			for (const c of list) {
				if (this.s.over) return;
				const f = this.fxOf(c);
				const l = this.locate(c.uid);
				if (!l) continue;
				if (l.zone === "row" && c.locked) continue;
				if (l.zone === "row" && c.amb && f.amb !== ev) continue;
				{ const pa = this.actor; this.actor = c; try { await f.on[ev](this, c, data); } finally { this.actor = pa; } }
			}
		}

		// Namen für den Verlauf (verdeckte Karten bleiben verdeckt)
		cardName(c) { return c ? (c.amb ? T("Verdeckte Karte", "Face-down card") : this.d(c).name) : "?"; }
		fxName(src, t) { return src && src.uid !== undefined && src.key && (!t || src.uid !== t.uid) ? this.cardName(src) + " → " : ""; }
		// ---------- Anzeige: jeder Effekt fliegt von der Quelle zum Ziel (Farbe = Art, Größe = Wert).
		// Arten: dmg, boost, str (kräftigen), weak (schwächen), heal, armor, util (Sperre, Zurücksetzen, Bezaubern …)
		// Ohne fremde Quelle (Karte wirkt auf sich selbst, Reiheneffekt) leuchtet nur das Ziel auf.
		async show(src, t, type, n = 0) {
			if (!t || !this.onBoard(t)) return;
			const from = src && src.uid !== undefined && src.uid !== t.uid ? src.uid : undefined;
			await this.fx("shot", { from, to: t.uid, n, type, p: src ? this.ownerOf(src) : this.ownerOf(t) });
		}
		// Eine Welle für alle Ziele (Reihen- und Flächeneffekte ohne Schaden)
		async showAll(src, list, type) {
			const hit = list.filter(u => this.onBoard(u));
			if (hit.length < 2) return this.show(src, hit[0], type);
			const l = this.pos(src) || (this.lastDeath && this.lastDeath.uid === src.uid ? this.lastDeath : null);
			await this.fx("aoe", { from: src.uid, p: this.ownerOf(src), type, at: l ? { side: l.side, r: l.r } : null, hits: hit.map(u => ({ to: u.uid, n: 0 })) });
		}
		// ---------- Stärke
		async damage(t, n, src, o = {}) {
			if (!t || n <= 0 || !this.onBoard(t) || t.amb) return 0;
			if (!o.noShot) await this.show(src, t, "dmg", n);
			let rest = n;
			if (t.armor > 0 && !o.pierce) {
				const a = Math.min(t.armor, rest);
				t.armor -= a; rest -= a;
				if (t.armor === 0) await this.emit("armorBroken", { card: t });
			}
			const before = t.power;
			t.power -= rest;
			if (rest > 0) t.hurt = true;
			await this.log(this.fxName(src, t) + this.cardName(t) + ": " + (rest > 0 ? rest + T(" Schaden", " damage") : "") + (n - rest > 0 ? (rest > 0 ? ", " : "") + (n - rest) + T(" auf Rüstung", " to armor") : "") + " (" + before + " → " + t.power + ").", { kind: "dmg", p: src ? this.ownerOf(src) : undefined });
			await this.fx("anims", { uids: [t.uid], name: "hit" });
			if (rest > 0 || n > 0) await this.emit("damaged", { card: t, n: rest, raw: n, src, before });
			if (t.power !== before) await this.emit("powerChanged", { card: t, delta: t.power - before });
			if (t.power <= 0 && this.onBoard(t)) await this.destroy(t, { src });
			return Math.min(rest, before);
		}
		async boost(t, n, src, o = {}) {
			if (!t || n <= 0) return;
			if (src && !o.noShot && !o.quiet) await this.show(src, t, "boost", n);
			if (this.onBoard(t)) { const b = t.power; t.power += n; if (!o.noShot) await this.log(this.fxName(src, t) + this.cardName(t) + T(" wird um ", " boosted by ") + n + T(" verbessert", "") + " (" + b + " → " + t.power + ").", { kind: "buff", p: src ? this.ownerOf(src) : undefined }); await this.fx("anims", { uids: [t.uid], name: "morale" }); await this.emit("boosted", { card: t, n, src }); await this.emit("powerChanged", { card: t, delta: t.power - b }); }
			else t.power += n;
		}
		// Flächeneffekt mit festen Zielen: eine gemeinsame Welle, danach Schaden/Verbesserung je Ziel ohne Einzelschuss
		async aoe(src, list, n, type) {
			list = (list || []).filter(Boolean);
			const amt = u => (typeof n === "function" ? n(u) : n);
			const hit = list.filter(u => this.onBoard(u) && !u.amb);
			const ids = [...new Set(hit.map(u => u.uid))];
			const wave = src && src.uid !== undefined && ids.length > 1;
			if (wave) {
				const l = this.pos(src) || (this.lastDeath && this.lastDeath.uid === src.uid ? this.lastDeath : null);
				await this.fx("aoe", { from: src.uid, p: this.ownerOf(src), type, at: l ? { side: l.side, r: l.r } : null, hits: hit.map(u => ({ to: u.uid, n: amt(u) })) });
			}
			const o = wave ? { noShot: true } : {};
			for (const u of list) {
				if (type === "dmg") await this.damage(u, amt(u), src, o);
				else await this.boost(u, amt(u), src, o);
			}
		}
		async strengthen(t, n, src) {
			if (!t || n <= 0) return;
			const on = this.onBoard(t);
			if (on && src) await this.show(src, t, "str", n);
			t.base += n; t.power += n;
			if (on) {
				await this.log(this.fxName(src, t) + this.cardName(t) + T(" wird um ", " strengthened by ") + n + T(" gekräftigt", "") + " (" + T("Basis ", "base ") + (t.base - n) + " → " + t.base + ").", { kind: "buff", p: src ? this.ownerOf(src) : undefined });
				await this.fx("anims", { uids: [t.uid], name: "horn" }); await this.emit("powerChanged", { card: t, delta: n });
			}
		}
		async weaken(t, n) {
			if (!t || n <= 0) return;
			t.base -= n; t.power -= n;
			if (this.onBoard(t)) {
				await this.emit("weakened", { card: t, n });
				if (t.base <= 0) return this.banish(t);
				if (t.power <= 0) return this.destroy(t);
				await this.fx("anims", { uids: [t.uid], name: "weak" });
				await this.emit("powerChanged", { card: t, delta: -n });
			} else if (t.base <= 0) this.banish(t);
		}
		async heal(t) { if (!t || t.power >= t.base) { if (t) delete t.hurt; return 0; } const a = t.base - t.power; t.power = t.base; delete t.hurt; await this.fx("anims", { uids: [t.uid], name: "medic" }); await this.emit("powerChanged", { card: t, delta: a, heal: true }); return a; }
		async reset(t) { if (!t) return; t.power = t.base; delete t.hurt; await this.fx("update"); }
		async setPower(t, v) { if (!t) return; const b = t.power; t.power = Math.max(0, v); if (t.power <= 0) return this.destroy(t); if (b !== t.power) await this.emit("powerChanged", { card: t, delta: t.power - b }); }
		async setBase(t, v) { if (!t) return; t.base = v; t.power = v; await this.fx("update"); }
		async armor(t, n) { if (!t || n <= 0) return; t.armor = (t.armor || 0) + n; await this.fx("anims", { uids: [t.uid], name: "shield" }); }
		// Sperre: Fähigkeiten aus und entfernt Zähigkeit, Überfall (Karte wird ohne Effekt aufgedeckt) und Spionage.
		// Entsperren stellt diese Status nicht wieder her.
		async lock(t, on) {
			if (!t) return;
			t.locked = on === undefined ? !t.locked : on;
			if (t.locked) {
				delete t.res;
				t.spy = false;
				if (t.amb) { t.amb = false; await this.log(this.d(t).name + T(" wird durch die Sperre aufgedeckt.", " is revealed by Lock.")); }
			}
			await this.fx("anims", { uids: [t.uid], name: "lock" });
		}
		async drain(src, t, n) {
			if (!t) return 0;
			const before = t.power; const amt = Math.min(n, before);
			if (amt > 0 && src && this.onBoard(t)) await this.fx("drain", { from: t.uid, to: src.uid, n: amt, p: this.ownerOf(src) });
			await this.damage(t, amt, src, { pierce: true, noShot: true });
			if (src && this.onBoard(src)) await this.boost(src, amt, src, { quiet: true });
			return amt;
		}
		async duel(a, b) {
			let guard = 0;
			while (this.onBoard(a) && this.onBoard(b) && guard++ < 40) {
				await this.damage(b, a.power, a);
				if (!this.onBoard(b) || !this.onBoard(a)) break;
				await this.damage(a, b.power, b);
			}
		}

		// ---------- Bewegung
		async place(card, side, r, pos, o = {}) {
			if (r < 0 || this.full(side, r)) { if (o.from === "spawn" || card.token) this.banish(card); else if (!this.locate(card.uid)) this.s.players[this.ownerOf(card)].grave.push(card); return false; }
			if (this.locate(card.uid)) this.detach(card);
			const row = this.row(side, r);
			const i = pos === undefined || pos === null || pos > row.cards.length ? row.cards.length : Math.max(0, pos);
			row.cards.splice(i, 0, card);
			card.holder = side;
			if (card.owner === undefined) card.owner = side;
			if (o.spy) card.spy = true;
			await this.fx("update");
			await this.contact(card, side, r);
			return true;
		}
		async contact(card, side, r) {
			const sp = this.row(side, r).special[0];
			if (!sp) return;
			if (sp.rfx === "pit" || sp.rfx === "bloodmoon") await this.damage(card, ROWFX[sp.rfx].dmg, null);
			if (sp.rfx === "fullmoon" && this.onBoard(card)) await this.emit("fullmoon", { card });
		}
		async move(c, side, r, pos) {
			const l = this.pos(c);
			if (!l || r < 0) return false;
			if (l.side === side && l.r === r) return false;
			if (this.full(side, r)) return false;
			this.row(l.side, l.r).cards.splice(l.i, 1);
			const row = this.row(side, r);
			row.cards.splice(pos === undefined ? row.cards.length : Math.min(pos, row.cards.length), 0, c);
			c.holder = side;
			await this.fx("anims", { uids: [c.uid], name: "knockback" });
			await this.contact(c, side, r);
			if (this.onBoard(c)) await this.emit("moved", { card: c, from: l });
			return true;
		}
		async charm(c) { const l = this.pos(c); if (!l) return false; const ok = await this.move(c, 1 - l.side, l.r); if (ok) await this.fx("anims", { uids: [c.uid], name: "seize" }); return ok; }
		// Spionagestatus umschalten: nur der Status ändert sich, die Einheit bleibt auf ihrer Seite (wie in Gwent)
		// Wird eine Einheit dadurch zum Spion, zählt das als „Spion erscheint“ (Impera-Brigade, Impera-Vollstrecker)
		async toggleSpy(c) {
			const l = this.pos(c);
			if (!l) return;
			c.spy = !c.spy;
			await this.fx("anims", { uids: [c.uid], name: "spy" });
			if (c.spy) await this.emit("spyOn", { card: c, side: l.side });
		}

		// ---------- Zerstören / Verbannen
		async destroy(c, o = {}) {
			const l = this.pos(c);
			if (!l) return;
			const d = this.d(c);
			this.row(l.side, l.r).cards.splice(l.i, 1);
			await this.log(this.cardName(c) + T(" wird zerstört.", " is destroyed."), { kind: "kill", p: o.src ? this.ownerOf(o.src) : undefined });
			if (!o.consumed) await this.fx("scorch", { uids: [c.uid] });
			const locked = c.locked;
			const owner = this.ownerOf(c);
			if (d.doomed || c.token || c.doom) this.toBanish(c);
			else { this.resetCard(c); c.power = c.base; this.s.players[owner].grave.push(c); c.holder = owner; }
			await this.fx("update");
			const f = d.fx;
			this.lastDeath = { uid: c.uid, side: l.side, r: l.r };
			if (f.deathwish && !locked && !o.noDw) { const pa = this.actor; this.actor = c; try { await f.deathwish(this, c, { side: l.side, r: l.r, i: l.i, p: l.side }); } finally { this.actor = pa; } }
			await this.emit("destroyed", { card: c, side: l.side, r: l.r, i: l.i, src: o.src });
		}
		toBanish(c) { if (this.locate(c.uid)) this.detach(c); (this.s.banished = this.s.banished || []).push({ uid: c.uid, key: c.key }); }
		banish(c) { const l = this.locate(c.uid); this.toBanish(c); return this.fx("update").then(() => l); }

		// ---------- Karten erzeugen / spielen
		async spawn(key, side, r, pos, p, o = {}) {
			if (r === undefined || r === null) { const c = await this.chooseRow(p === undefined ? side : p, side, T("Generieren: Reihe", "Spawn: row"), null, !this.def(key).type || this.def(key).type !== "special"); r = c.r; if (pos === undefined || pos === null) pos = c.pos; }
			if (r < 0 || this.full(side, r)) return null;
			const c = this.newCard(key, side, false);
			c.owner = side;
			if (this.def(key).spy && p !== undefined && p !== side) c.spy = true;
			if (o.doomed) c.doom = true;
			const d = this.d(c);
			if (d.type === "special") { await this.playSpecial(p === undefined ? side : p, c, { from: "spawn" }); return c; }
			if (!(await this.place(c, side, r, pos, { from: "spawn" }))) return null;
			await this.fx("anims", { uids: [c.uid], name: "muster" });
			await this.afterPlace(p === undefined ? side : p, c, { from: "spawn", deploy: o.deploy !== false });
			return c;
		}
		async spawnSpecialOrUnit(p, key) {
			const d = this.def(key);
			if (d.type === "special") { const c = this.newCard(key, p, false); await this.playSpecial(p, c, { from: "spawn" }); return c; }
			return this.spawn(key, d.spy ? 1 - p : p, null, null, p);
		}
		// Karte (aus Deck, Friedhof, erschaffen …) ausspielen – mit Einsatz
		async playCard(p, card, o = {}) {
			const d = this.d(card);
			if (d.type === "special") return this.playSpecial(p, card, o);
			const side = d.spy && !o.ownSide ? 1 - p : p;
			let r = o.r, pos = o.pos;
			if (r === undefined) { if (o.random) r = this.randomRow(side); else { const c = await this.chooseRow(p, side, null, card, true); r = c.r; if (pos === undefined) pos = c.pos; } }
			if (r < 0) return false;
			o = Object.assign({}, o, { pos });
			if (this.locate(card.uid)) this.detach(card);
			card.holder = side;
			if (card.rev) { if (o.from === "hand") card.wasRev = true; delete card.rev; }
			if (d.fx.ambush && !o.faceUp) return this.placeAmbush(p, card, side, r, o.pos, o.from);
			if (!(await this.place(card, side, r, o.pos, { from: o.from, spy: d.spy && side !== p }))) return false;
			if (o.boost) card.power += o.boost;
			await this.afterPlace(p, card, Object.assign({ deploy: true }, o));
			return true;
		}
		// Überfallkarten kommen immer verdeckt ins Spiel – egal ob aus Hand, Deck (Isengrim) oder Friedhof
		async placeAmbush(p, card, side, r, pos, from) {
			card.amb = true;
			if (!(await this.place(card, side, r, pos, { from }))) { card.amb = false; return false; }
			await this.log(this.name(p) + T(" spielt eine verdeckte Karte", " plays a face-down card") + " (" + this.rowName(r) + ").", { p, kind: "play", hiddenKey: card.key });
			const d = this.d(card);
			if (d.fx.ambushInit) await d.fx.ambushInit(this, card, { p });
			await this.fx("update");
			return true;
		}
		async afterPlace(p, card, o = {}) {
			const d = this.d(card);
			const side = card.holder;
			if (d.resilient) card.res = true;
			await this.emit("appear", { card, side, p, from: o.from });
			if (!this.onBoard(card)) return;
			if (o.deploy !== false && d.fx.deploy && !card.locked) {
				if (d.fx.single && card.used) { /* Single-Use bereits verbraucht */ }
				else { if (d.fx.single) card.used = true; const pa = this.actor; this.actor = card; try { await d.fx.deploy(this, card, { p, side, from: o.from || "hand", crewed: d.crewed ? this.crewed(card) : 0, o }); } finally { this.actor = pa; } }
			}
			// Merker für spätere Effekte (Beschwörungskreis, Xavier Moran, Olaf)
			if (this.bs(card) && !d.spy) this.s.lastUnit = card.key;
			if (d.cats.includes("Dwarf")) { this.s.lastDwarf = this.s.lastDwarf || [0, 0]; this.s.lastDwarf[p] = d.base; }
			if (d.cats.includes("Beast") && o.from !== "spawn") this.s.players[p].beasts = (this.s.players[p].beasts || 0) + 1;
			// „Auferstehung: Spiele eine Karte aus deinem Friedhof aus“ – zählt also auch als ausgespielt
			if (o.from === "hand" || o.from === "deck" || o.from === "leader" || o.from === "create" || o.from === "grave") await this.emit("played", { card, p, side, from: o.from });
		}
		async explodeDreams() {
			for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) {
				const row = this.row(side, r);
				const sp = row.special.find(o => o.rfx === "dream");
				if (!sp) continue;
				row.special.splice(row.special.indexOf(sp), 1);
				this.toBanish(sp);
				await this.log(T("Drachentraum explodiert!", "Dragon's Dream explodes!"));
				for (const u of this.rowCards(side, r).slice()) await this.damage(u, ROWFX.dream.dmg, null);
				await this.fx("update");
			}
		}
		async playSpecial(p, card, o = {}) {
			const d = this.d(card);
			if (this.locate(card.uid)) this.detach(card);
			card.holder = p;
			const cancel = { on: false };
			if (this.bs(card) && o.from !== "spawn") await this.emit("specialPre", { card, p, cancel });
			const pa = this.actor; this.actor = card;
			// Spezialkarte während ihrer Wirkung sichtbar „schweben“ lassen (auch wenn sie durch einen Effekt gespielt wird)
			if (!cancel.on) await this.fx("specialShow", { p, uid: card.uid, key: card.key, from: o.from || "hand" });
			try {
				if (!cancel.on && d.fx.play) await d.fx.play(this, card, { p, from: o.from || "hand", o });
				else if (!cancel.on && d.fx.deploy) await d.fx.deploy(this, card, { p, from: o.from || "hand", o });
			} finally {
				this.actor = pa;
				if (!cancel.on) await this.fx("specialHide", { uid: card.uid });
			}
			// Drachentraum explodiert, sobald eine andere Spezialkarte gespielt wird: 4 Schaden an alle Einheiten der Reihe
			if (!cancel.on && card.key !== "b" + ROWFX.dream.id) await this.explodeDreams();
			if (!this.locate(card.uid)) {
				if (card.token || card.doom || d.doomed || o.banish) this.toBanish(card);
				else { this.resetCard(card); this.s.players[this.ownerOf(card)].grave.push(card); }
			}
			this.s.lastSpecial = this.s.lastSpecial || [null, null];
			if (this.bs(card)) this.s.lastSpecial[p] = card.key;
			if (this.bs(card) && d.cats.includes("Spell")) { this.s.lastSpell = this.s.lastSpell || [null, null]; this.s.lastSpell[p] = card.key; }
			await this.fx("update");
			await this.emit("special", { card, p });
		}
		// Einheit aus dem Deck rufen (ohne Einsatz)
		async summon(card, side, r, pos) {
			if (r === undefined || r === null) r = this.randomRow(side);
			if (r < 0 || this.full(side, r)) return false;
			if (this.locate(card.uid)) this.detach(card);
			if (!(await this.place(card, side, r, pos, { from: "summon" }))) return false;
			await this.fx("anims", { uids: [card.uid], name: "muster" });
			await this.afterPlace(side, card, { from: "summon", deploy: false });
			return true;
		}
		async resurrect(p, card, o = {}) {
			if (!card) return false;
			const d = this.d(card);
			if (d.type === "special") { await this.playSpecial(p, card, { from: "grave", banish: o.banish }); return true; }
			const side = d.spy ? 1 - p : p;
			let r = o.r, rpos = o.pos;
			if (r === undefined) { if (o.random) r = this.randomRow(side); else { const c = await this.chooseRow(p, side, T("Wiederbeleben: Reihe", "Resurrect: row"), card, true); r = c.r; if (rpos === undefined) rpos = c.pos; } }
			if (r < 0) return false;
			o = Object.assign({}, o, { pos: rpos });
			this.detach(card);
			card.holder = side;
			this.resetCard(card);
			if (o.power !== undefined) card.power = o.power;
			if (d.fx.ambush && !o.faceUp) return this.placeAmbush(p, card, side, r, o.pos, "grave");
			if (!(await this.place(card, side, r, o.pos, { from: "grave", spy: d.spy && side !== p }))) return false;
			await this.fx("anims", { uids: [card.uid], name: "medic" });
			await this.emit("resurrected", { card, p });
			await this.afterPlace(p, card, { from: "grave", deploy: o.deploy !== false, resurrected: true });
			return true;
		}
		async consume(src, t) {
			if (!t) return 0;
			const l = this.locate(t.uid);
			if (!l) return 0;
			const f = this.fxOf(t);
			let v;
			if (l.zone === "row") { v = t.power; await this.fx("devour", { uid: t.uid, by: src ? src.uid : undefined }); await this.destroy(t, { consumed: true, src }); }
			else { v = l.zone === "grave" ? t.base : t.power; this.toBanish(t); await this.fx("update"); }
			if (f.consumed) v += f.consumed;
			if (src && this.onBoard(src)) await this.boost(src, v, src);
			await this.fx("anims", { uids: src ? [src.uid] : [], name: "bond" });
			await this.emit("consumed", { card: t, by: src, p: src ? src.holder : null });
			return v;
		}
		// Erschaffen: 3 zufällige Karten aus dem Pool zeigen, eine wählen und ausspielen
		async create(p, keys, o = {}) {
			keys = [...new Set(keys)].filter(k => this.D[k]);
			if (!keys.length) return null;
			const opts = this.randOf(keys, o.n || 3).map(k => { const c = this.newCard(k, p, true); this.s.limbo.push(c); return c; });
			const pick = (await this.target(p, opts, { any: true, source: "create", purpose: "create", title: o.title || T("Erschaffen: Karte wählen", "Create: choose a card"), score: c => this.cardValue(this.d(c)) }))[0] || opts[0];
			for (const c of opts) { const i = this.s.limbo.indexOf(c); if (i >= 0) this.s.limbo.splice(i, 1); }
			pick.token = false;
			if (o.boost) pick.power += o.boost;
			if (o.strengthen) { pick.base += o.strengthen; pick.power += o.strengthen; }
			if (o.toHand) { this.s.players[p].hand.push(pick); pick.holder = p; await this.fx("update"); return pick; }
			await this.playCard(p, pick, { from: "create" });
			return pick;
		}
		pool(f) { return Object.values(this.D).filter(d => d.collectible && d.type !== "leader" && f(d)).map(d => d.key); }

		// ---------- Hand / Deck
		async draw(p, n = 1, o = {}) {
			const pl = this.s.players[p];
			let k = 0;
			for (let i = 0; i < n; i++) {
				if (!pl.deck.length) break;
				const c = pl.deck.pop();
				c.holder = p;
				pl.hand.push(c);
				k++;
				if (this.s.phase === "play") await this.emit("drawn", { card: c, p });
			}
			if (k) await this.fx("draw", { p, n: k });
			return k;
		}
		async discard(p, card) {
			if (!card) return;
			const l = this.locate(card.uid);
			if (!l || l.zone === "row") return;
			this.detach(card);
			this.resetCard(card);
			card.holder = p;
			this.s.players[p].grave.push(card);
			await this.fx("update");
			await this.log(this.name(p) + T(" wirft ab: ", " discards: ") + this.d(card).name + ".");
			const f = this.fxOf(card);
			if (f.discarded) await f.discarded(this, card, { p });
			await this.emit("discarded", { card, p });
		}
		async swap(p, card) {
			const pl = this.s.players[p];
			if (!card || !pl.deck.length) return null;
			this.detach(card);
			this.insertRandom(p, card);
			let i = pl.deck.length - 1;
			while (i > 0 && pl.deck[i] === card) i--;
			const nc = pl.deck.splice(i, 1)[0];
			nc.holder = p;
			pl.hand.push(nc);
			await this.fx("update");
			const f = this.fxOf(card);
			if (f.swapped) await f.swapped(this, card, { p });
			await this.emit("returned", { card, p });
			await this.emit("drawn", { card: nc, p });
			return nc;
		}
		async toDeck(p, card, where = "random") {
			if (this.locate(card.uid)) this.detach(card);
			this.resetCard(card);
			card.holder = p;
			const deck = this.s.players[p].deck;
			if (where === "top") { deck.push(card); card.knownTop = p; } else if (where === "bottom") deck.unshift(card); else this.insertRandom(p, card);
			await this.fx("update");
			await this.emit("returned", { card, p });
		}
		async returnToHand(p, card) { if (this.locate(card.uid)) this.detach(card); this.resetCard(card); card.holder = p; this.s.players[p].hand.push(card); await this.fx("update"); }
		async reveal(p, card) { if (!card || card.rev) return; card.rev = true; await this.fx("update"); await this.emit("revealed", { card, p, owner: card.holder }); }
		deckCards(p, f) { return this.s.players[p].deck.filter(c => !f || f(this.d(c), c)); }
		topCard(p, f) { const d = this.s.players[p].deck; for (let i = d.length - 1; i >= 0; i--) if (!f || f(this.d(d[i]), d[i])) return d[i]; return null; }
		async transform(c, key) {
			const l = this.locate(c.uid);
			if (!l) return;
			const d = this.def(key);
			const was = this.cardName(c);
			c.key = key; c.base = d.base; c.power = d.base; c.armor = d.armor; c.locked = false;
			await this.log(was + T(" verwandelt sich in ", " transforms into ") + d.name + ".", { kind: "fx" });
			await this.fx("flash", { uids: [c.uid] });
		}

		// ---------- Reiheneffekte
		async applyRow(side, r, kind, p) {
			const row = this.row(side, r);
			for (const o of row.special.splice(0)) this.toBanish(o);
			const fx = ROWFX[kind];
			const c = this.newCard("b" + fx.id, p === undefined ? 1 - side : p, true);
			c.rfx = kind;
			row.special.push(c);
			await this.fx("weather", { name: fx.icon });
			await this.log(T("Reiheneffekt ", "Row effect ") + this.d(c).name + " → " + this.name(side) + " (" + this.rowName(r) + ")");
			if (kind === "pit" || kind === "bloodmoon") for (const u of this.rowCards(side, r)) await this.damage(u, fx.dmg, null);
			if (kind === "fullmoon") for (const u of this.rowCards(side, r)) await this.emit("fullmoon", { card: u });
			await this.emit("rowApplied", { side, r, kind });
		}
		async clearRow(side, r, what = "hazard") {
			const row = this.row(side, r);
			for (const o of row.special.slice()) if (what === "all" || (what === "hazard" ? ROWFX[o.rfx].hazard : ROWFX[o.rfx].boon)) { row.special.splice(row.special.indexOf(o), 1); this.toBanish(o); }
			await this.fx("weather", { name: "clear", side });
		}
		async hazardTick(side) {
			for (let r = 0; r < 3; r++) {
				const sp = this.row(side, r).special[0];
				if (!sp) continue;
				const k = sp.rfx, fx = ROWFX[k];
				const units = this.rowCards(side, r);
				if (!units.length) continue;
				const extra = k === "frost" ? this.rowCards(1 - side, r).filter(c => this.fxOf(c).riderFrost && !c.locked).length : 0;
				if (k === "frost" || k === "heatwave") await this.damage(this.randOf(this.lowest(units))[0], fx.dmg + extra, null);
				else if (k === "fog" || k === "ragh") await this.damage(this.randOf(this.highest(units))[0], fx.dmg, null);
				else if (k === "rain") for (const u of this.randOf(units, 2)) await this.damage(u, 1, null);
				else if (k === "storm") { const L3 = this.rowCards(side, r).slice(0, 3); const dm = [2, 1, 1]; for (let i = 0; i < L3.length; i++) await this.damage(L3[i], dm[i], null); }
				else if (k === "froth") for (const u of this.randOf(units, 2)) await this.boost(u, 1);
				else if (k === "fullmoon") { const bv = units.filter(c => this.is(c, "Beast") || this.is(c, "Vampire")); if (bv.length) await this.boost(this.randOf(bv)[0], 2); }
			}
		}

		// ---------- Aktionen
		posOptions(side, r, ai, d) {
			const n = this.row(side, r).cards.length;
			if (!ai) return Array.from({ length: n + 1 }, (_, i) => i);
			return d && d.fx.pos && n > 0 ? [0, n] : [n];
		}
		cardActions(p, card) {
			const d = this.d(card);
			if (d.type === "special") return [{ type: "play", uid: card.uid }];
			const side = d.spy ? 1 - p : p;
			const out = [];
			const ai = this.controllers[p] && this.controllers[p].isAI;
			for (let r = 0; r < 3; r++) if (!this.full(side, r)) for (const pos of this.posOptions(side, r, ai, d)) out.push({ type: "play", uid: card.uid, row: { side, r }, pos });
			return out;
		}
		leaderActions(p) {
			const pl = this.s.players[p];
			if (!pl.leaderAvailable || !pl.leader) return [];
			const d = this.d(pl.leader);
			const side = d.spy ? 1 - p : p;
			const ai = this.controllers[p] && this.controllers[p].isAI;
			const out = [];
			for (let r = 0; r < 3; r++) if (!this.full(side, r)) for (const pos of this.posOptions(side, r, ai, d)) out.push({ type: "leader", row: { side, r }, pos });
			return out;
		}
		legalActions(p) {
			const out = [{ type: "pass" }];
			for (const c of this.s.players[p].hand) out.push(...this.cardActions(p, c));
			out.push(...this.leaderActions(p));
			return out;
		}
		canPlay(p) { const pl = this.s.players[p]; return pl.hand.length > 0 || pl.leaderAvailable; }
		async execute(p, a) {
			const pl = this.s.players[p];
			this.s.turn++;
			if (a.type === "pass") {
				pl.passed = true;
				await this.log(this.name(p) + T(" passt.", " passes."), { p, kind: "pass" });
				await this.fx("pass", { p });
				await this.emit("pass", { p });
				return;
			}
			if (a.type === "play") {
				const card = pl.hand.find(c => c.uid === a.uid);
				if (!card) return;
				pl.hand.splice(pl.hand.indexOf(card), 1);
				card.holder = p;
				if (card.rev) card.wasRev = true; // Durchschuss-Dörte: war vor dem Ausspielen aufgedeckt
				delete card.rev;
				const d = this.d(card);
				if (d.fx.ambush && d.type !== "special") {
					// Hinterhalt: verdeckt ausspielen – der Gegner erfährt nur die Reihe
					await this.fx("play", { p, uid: card.uid, key: card.key, hidden: true });
					await this.log(this.name(p) + T(" spielt eine verdeckte Karte", " plays a face-down card") + (a.row ? " (" + this.rowName(a.row.r) + ")" : "") + ".", { p, kind: "play", hiddenKey: card.key });
					card.amb = true;
					await this.place(card, a.row.side, a.row.r, a.pos, { from: "hand" });
					if (d.fx.ambushInit) await d.fx.ambushInit(this, card, { p });
					await this.fx("update");
					return;
				}
				await this.fx("play", { p, uid: card.uid, key: card.key });
				await this.log(this.name(p) + T(" spielt ", " plays ") + d.name + (d.type !== "special" ? " [" + card.power + "]" + (a.row ? " (" + (a.row.side !== p ? T("gegnerische ", "enemy ") : "") + this.rowName(a.row.r) + ")" : "") : "") + ".", { p, key: card.key, kind: "play" });
				if (d.type === "special") return this.playSpecial(p, card, { from: "hand" });
				if (d.fx.ambush) {
					await this.place(card, a.row.side, a.row.r, a.pos, { from: "hand" });
					card.amb = true;
					if (d.fx.ambushInit) await d.fx.ambushInit(this, card, { p });
					await this.fx("update");
					return;
				}
				await this.place(card, a.row.side, a.row.r, a.pos, { from: "hand", spy: d.spy });
				await this.afterPlace(p, card, { from: "hand" });
				return;
			}
			if (a.type === "leader") {
				const card = pl.leader;
				pl.leaderAvailable = false;
				const d = this.d(card);
				await this.fx("play", { p, uid: card.uid, key: card.key });
				await this.log(this.name(p) + T(" spielt den Anführer ", " plays the leader ") + d.name + ".", { p, key: card.key, kind: "play" });
				pl.leader = this.newCard(card.key, p, true);
				pl.leader.shadow = true;
				await this.place(card, a.row.side, a.row.r, a.pos, { from: "leader", spy: d.spy });
				await this.afterPlace(p, card, { from: "leader" });
			}
		}
		async flip(c) {
			if (!c || !c.amb) return;
			c.amb = false;
			await this.fx("anims", { uids: [c.uid], name: "spy" });
			await this.log(T("Überfall! ", "Ambush! ") + this.d(c).name + T(" wird aufgedeckt.", " flips over."));
		}

		// ---------- Ablauf
		async setup() {
			const s = this.s;
			s.limbo = s.limbo || [];
			s.banished = [];
			s.lastSpecial = [null, null];
			s.lastUnit = null;
			for (let p = 0; p < 2; p++) {
				const pl = s.players[p];
				const deck = this.deckInput[p];
				pl.leader = this.newCard(deck.leader, p);
				pl.leaderAvailable = true;
				pl.start = [];
				for (const [key, n] of deck.cards) for (let i = 0; i < n; i++) { const c = this.newCard(key, p); pl.deck.push(c); pl.start.push(key); }
				this.shuffleDeck(p);
				pl.beasts = 0;
			}
			await this.fx("setup");
			// Spieleffekte zu Spielbeginn (z. B. Vernon Roche)
			for (let p = 0; p < 2; p++) for (const c of s.players[p].deck.slice()) { const f = this.fxOf(c); if (f.gameStart) await f.gameStart(this, c, { p }); }
			for (let p = 0; p < 2; p++) await this.draw(p, 10);
			s.first = this.rand(0, 2);
			await this.fx("coin", { first: s.first });
			await this.fx("notify", { text: this.name(s.first) + T(" beginnt (Münzwurf)", " goes first (coin toss)"), icon: "coin", first: s.first });
			s.phase = "redraw";
			const sw = await Promise.all([0, 1].map(p => this.mulligan(p, 3)));
			s.phase = "play";
			await this.afterMulligan(sw);
		}
		async mulligan(p, n) {
			const pl = this.s.players[p];
			const black = [], swaps = [];
			for (let i = 0; i < n; i++) {
				if (!pl.deck.length || !pl.hand.length) break;
				const ans = await this.ask(p, { kind: "cards", source: "hand", redraw: true, purpose: "redraw", step: i, left: n - i, title: T("Karten tauschen (", "Mulligan (") + (n - i) + T(" übrig)", " left)"), hint: T("Wähle eine Karte zum Tauschen – oder beende das Tauschen.", "Pick a card to mulligan – or finish."), options: pl.hand.map(c => c.uid), min: 0, max: 1 });
				if (!ans.length) break;
				const card = pl.hand.find(c => c.uid === ans[0]);
				if (!card) break;
				black.push(card.key);
				pl.hand.splice(pl.hand.indexOf(card), 1);
				this.insertRandom(p, card);
				let j = pl.deck.length - 1;
				while (j > 0 && black.includes(pl.deck[j].key)) j--;
				const drawn = pl.deck.splice(j, 1)[0];
				pl.hand.push(drawn);
				swaps.push({ out: card, in: drawn });
				await this.fx("redrawn", { p, out: card.uid, in: drawn.uid });
			}
			await this.fx("redrawDone", { p });
			return swaps;
		}
		// Effekte nach dem Mulligan (Kriegstänzerin, Vorhut, Ele'yas …). Erst wenn beide fertig sind und in fester
		// Reihenfolge, damit online beide Seiten gleich rechnen.
		async afterMulligan(all) {
			const first = this.s.first || 0;
			for (const p of [first, 1 - first]) {
				const sw = all[p] || [], pl = this.s.players[p];
				const outs = [...new Set(sw.map(x => x.out))].filter(c => pl.deck.includes(c));
				const ins = [...new Set(sw.map(x => x.in))].filter(c => pl.hand.includes(c));
				for (const c of outs) {
					const f = this.fxOf(c);
					await this.emit("returned", { card: c, p });
					if (f.swapped) await f.swapped(this, c, { p });
				}
				for (const c of ins) await this.emit("drawn", { card: c, p });
			}
		}
		async playRound(resume) {
			const s = this.s;
			if (!resume) {
				s.round++;
				for (const pl of s.players) pl.passed = false;
				await this.fx("roundStart", { round: s.round });
				if (s.round > 1) {
					for (let p = 0; p < 2; p++) await this.draw(p, s.round === 2 ? 2 : 1);
					s.phase = "redraw";
					const sw = await Promise.all([0, 1].map(p => this.mulligan(p, 1)));
					s.phase = "play";
					await this.afterMulligan(sw);
				}
			}
			const prev = s.history[s.round - 2];
			let cur = s.round === 1 ? s.first : prev && prev.winner !== null ? prev.winner : 1 - s.first;
			if (resume) cur = s.cur;
			else for (let p = 0; p < 2; p++) if (!this.canPlay(p)) s.players[p].passed = true;
			let firstTurn = !resume;
			while (!(s.players[0].passed && s.players[1].passed)) {
				if (s.players[cur].passed) cur = 1 - cur;
				s.cur = cur;
				if (!resume) await this.turnStart(cur); // beim Fortsetzen ist der Zugbeginn schon gelaufen
				resume = false;
				if (s.over) return;
				await this.fx("turn", { p: cur, first: firstTurn, opPassed: s.players[1 - cur].passed });
				firstTurn = false;
				for (;;) {
					const legal = this.legalActions(cur);
					const ctrl = this.controllers[cur];
					let a = await this.race(Promise.resolve(ctrl.chooseAction(this, cur, legal)));
					const key = BetaGame.actionKey(a);
					const match = legal.find(x => BetaGame.actionKey(x) === key);
					if (!match) {
						if (ctrl && ctrl.remote) throw new Error("Ungültige Aktion vom Gegner (Desync): " + key);
						a = { type: "pass" };
					} else a = match;
					s.turnSpies = 0;
					if (await this.execUndoable(cur, a) !== "undo") break;
				}
				if (s.over) return;
				await this.turnEnd(cur);
				if (s.over) return;
				const pl = s.players[cur];
				if (!pl.passed && !this.canPlay(cur)) {
					pl.passed = true;
					await this.log(this.name(cur) + T(" hat keine Karten mehr und passt.", " has no cards left and passes."), { p: cur, kind: "pass" });
					await this.fx("pass", { p: cur, auto: true });
					await this.emit("pass", { p: cur });
				}
				await this.fx("turnEnd", { p: cur });
				cur = 1 - cur;
			}
			s.cur = null;
			await this.endRound();
		}
		async turnStart(p) {
			await this.hazardTick(p);
			for (const c of this.units(p).slice()) {
				if (!this.onBoard(c) || c.locked) continue;
				const f = this.fxOf(c);
				this.actor = c;
				if (c.tmr > 0) { c.tmr--; if (c.tmr === 0 && f.timer) { await f.timer(this, c, { p }); this.actor = null; continue; } }
				if (f.turnStart && !c.amb) await f.turnStart(this, c, { p });
				this.actor = null;
			}
			for (const c of this.s.players[p].grave.slice()) { const f = this.fxOf(c); if (f.graveTurnStart) await f.graveTurnStart(this, c, { p }); }
			for (const c of this.s.players[p].deck.slice()) { const f = this.fxOf(c); if (f.deckTurnStart) await f.deckTurnStart(this, c, { p }); }
			await this.emit("turnStart", { p });
		}
		async turnEnd(p) {
			for (const c of this.units(p).slice()) {
				if (!this.onBoard(c) || c.locked || c.amb) continue;
				const f = this.fxOf(c);
				if (f.turnEnd) { this.actor = c; await f.turnEnd(this, c, { p }); this.actor = null; }
			}
			for (const c of this.s.players[p].grave.slice()) { const f = this.fxOf(c); if (f.graveTurnEnd) await f.graveTurnEnd(this, c, { p }); }
			await this.emit("turnEnd", { p });
		}
		async endRound() {
			const s = this.s;
			const t = [this.total(0), this.total(1)];
			const winner = t[0] > t[1] ? 0 : t[1] > t[0] ? 1 : null;
			s.history.push({ winner, scores: t });
			for (let p = 0; p < 2; p++) if (winner !== p) s.players[p].health = Math.max(0, s.players[p].health - 1);
			if (s.players[0].health === 0 || s.players[1].health === 0) {
				s.over = true;
				const h0 = s.players[0].health, h1 = s.players[1].health;
				s.winner = h0 === 0 && h1 === 0 ? null : h0 === 0 ? 1 : 0;
			}
			await this.fx("roundEnd", { winner, scores: t, round: s.round });
			await this.log(T("Runde ", "Round ") + s.round + ": " + t[0] + " : " + t[1] + " – " + (winner === null ? T("Unentschieden – beide gewinnen die Runde", "Draw – both win the round") : this.name(winner) + T(" gewinnt", " wins")) + ".", { kind: "round" });
			// „Wann immer du eine Runde verlierst“
			for (let p = 0; p < 2; p++) if (winner === 1 - p) for (const c of this.units(p).slice()) { const f = this.fxOf(c); if (f.lostRound && !c.locked) await f.lostRound(this, c, { p }); }
			// Nach der letzten Runde bleibt das Brett liegen (Spielende)
			if (s.over) { await this.fx("update"); return; }
			const toGrave = [], wasLocked = new Set();
			for (let side = 0; side < 2; side++) for (let r = 0; r < 3; r++) {
				const row = this.row(side, r);
				for (const o of row.special.splice(0)) this.toBanish(o);
				for (const c of row.cards.slice()) {
					// Zähigkeit: bleibt einmal liegen (Stärke bleibt), danach ist der Status verbraucht
					if (c.res && !c.amb) { delete c.res; continue; }
					if (c.locked) wasLocked.add(c.uid);
					row.cards.splice(row.cards.indexOf(c), 1);
					const d = this.d(c);
					if (d.doomed || c.token || c.doom) this.toBanish(c);
					else { const o = this.ownerOf(c); this.resetCard(c); c.holder = o; s.players[o].grave.push(c); toGrave.push(c); }
				}
			}
			await this.fx("update");
			// Karten, die reagieren, wenn sie am Rundenende auf den Friedhof kommen (z. B. Morkvarg)
			for (const c of toGrave) { if (wasLocked.has(c.uid)) continue; const f = this.fxOf(c); const z = this.locate(c.uid); if (f.roundGrave && z && z.zone === "grave") await f.roundGrave(this, c, { p: this.ownerOf(c) }); }
		}

		// ---------- KI-Hilfen
		cardValue(d) {
			if (!d) return 0;
			if (d.type === "leader") return 14;
			const base = d.color === "gold" ? 15 : d.color === "silver" ? 11 : 7;
			return base + (d.type === "special" ? 0 : Math.min(d.base, 14) * 0.25) + (d.spy ? 4 : 0);
		}
		pendingValue(p) {
			// laufende Effekte grob bewerten: Hazards auf eigenen Reihen, Boons, Zugende-Einheiten
			let v = 0;
			for (let r = 0; r < 3; r++) {
				const sp = this.row(p, r).special[0];
				if (sp && this.rowCards(p, r).length) { const fx = ROWFX[sp.rfx]; if (fx.hazard && sp.rfx !== "pit" && sp.rfx !== "bloodmoon") v -= fx.dmg * 2; if (fx.boon) v += 2; }
			}
			for (const c of this.units(p)) { const f = this.fxOf(c); if (c.locked) continue; if (f.value) v += f.value(this, c); else if (f.turnEnd || f.turnStart) v += 2; if (c.amb) v += c.power * 0.7; }
			return v;
		}
		aiActions(legal) { return legal; }
		handValue(p) { return this.s.players[p].hand.reduce((a, c) => a + this.cardValue(this.d(c)), 0); }
	}
	BetaGame.ROWFX = ROWFX;

	// ---------------------------------------------------------------- Registrierung
	function install(lang) {
		E.registerEdition("beta", { name: "Gwent Beta", factions: ["realms", "nilfgaard", "monsters", "scoiatael", "skellige"], beta: true }, buildDefs(lang), BetaGame, validateBeta);
	}
	function setLang(lang) { install(lang); }
	const savedLang = () => { try { return JSON.parse(localStorage.getItem("gwent.v4.settings") || "{}").lang; } catch (e) { return null; } };
	if (E) install((root.Store && root.Store.lang) || (typeof localStorage !== "undefined" && savedLang()) || "de");
	const API = { BetaGame, validateBeta, buildDefs, setLang, ROWFX, lang: () => LANG };
	root.GwentBeta = API;
	if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
