"use strict";
/*
 * Gwent Beta – Karteneffekte (nach Kartentexten v0.9.24)
 * Jede Karte: { deploy, play (Spezialkarten), deathwish, turnStart, turnEnd, timer, on: { ereignis }, … }
 * Signatur: async (g, card, ctx) – g ist die BetaGame-Instanz, ctx.p der ausspielende Spieler.
 */
(function betaFx(root) {
	(root.GWENT_CODE = root.GWENT_CODE || []).push(betaFx); // für den Versionsabgleich online
	const K = id => "b" + id;
	const X = {};
	const T = g => (de, en) => g.L(de, en);

	// ---------------------------------------------------------------- Bausteine
	const isBS = d => d.color === "bronze" || d.color === "silver";
	const unitDef = d => d.type === "unit";
	const cat = (d, c) => d.cats.includes(c);
	const nm = (g, c) => g.d(c).name;
	const titleOf = (g, c, de, en) => nm(g, c) + ": " + g.L(de, en);

	async function dealTo(g, c, p, pool, n, de, en, o = {}) {
		const t = await g.target1(p, pool, { title: titleOf(g, c, de || ("Wem " + n + " Schaden zufügen?"), en || ("Deal " + n + " damage to?")), score: g.dmgScore(n, p) });
		if (t) await g.damage(t, n, c);
		return t;
	}
	const dmgEnemy = n => async (g, c, x) => { await dealTo(g, c, x.p, g.enemy(x.p), n); };
	const dmgAny = n => async (g, c, x) => { await dealTo(g, c, x.p, g.all(), n); };
	async function boostTo(g, c, p, pool, n, de, en) {
		const t = await g.target1(p, pool, { title: titleOf(g, c, de || ("Wen um " + n + " verbessern?"), en || ("Boost by " + n + "?")), score: g.boostScore(p) });
		if (t) await g.boost(t, n, c);
		return t;
	}
	const boostAlly = n => async (g, c, x) => { await boostTo(g, c, x.p, g.ally(x.p, c), n); };
	const boostAny = n => async (g, c, x) => { await boostTo(g, c, x.p, g.all().filter(u => u !== c), n); };
	const boostSelf = n => async (g, c) => { await g.boost(c, n, c); };
	const selfDmg = n => async (g, c) => { await g.damage(c, n, c); };
	// Alle Kopien aus dem Deck in diese Reihe rufen
	const summonCopies = (keys, sameRow = true) => async (g, c, x) => {
		const l = g.pos(c);
		const ks = keys ? keys.map(K) : [c.key];
		for (const d of g.deckCards(c.holder === x.p || !g.d(c).spy ? x.p : x.p, dd => ks.includes(dd.key)).slice()) await g.summon(d, l ? l.side : x.p, sameRow && l ? l.r : undefined);
	};
	// Eine von mehreren Karten generieren (Wahl)
	const spawnOne = ids => async (g, c, x) => {
		const opts = ids.map(id => { const t = g.newCard(K(id), x.p, true); g.s.limbo.push(t); return t; });
		const pick = (await g.target(x.p, opts, { any: true, source: "create", purpose: "create", title: titleOf(g, c, "Was generieren?", "Spawn what?"), score: t => g.cardValue(g.d(t)) }))[0] || opts[0];
		for (const t of opts) g.s.limbo.splice(g.s.limbo.indexOf(t), 1);
		await g.spawnSpecialOrUnit(x.p, pick.key);
	};
	// Karte aus dem Deck spielen (Wahl oder zufällig)
	async function fromDeck(g, c, p, f, o = {}) {
		let pool = g.deckCards(p, f);
		if (o.exclude) pool = pool.filter(d => d !== o.exclude);
		if (!pool.length) return null;
		let pick;
		if (o.random) pick = g.randOf(pool)[0];
		else pick = await g.target1(p, uniq(g, pool), { any: true, source: "deck", purpose: "playUnit", title: titleOf(g, c, o.de || "Karte aus dem Deck spielen", o.en || "Play a card from your deck"), score: d => g.cardValue(g.d(d)) + (d.power || 0) * 0.3 });
		if (!pick) return null;
		if (o.boost) pick.power += o.boost;
		if (o.strengthen) { pick.base += o.strengthen; pick.power += o.strengthen; }
		await g.playCard(p, pick, { from: "deck", random: o.randomRow });
		return pick;
	}
	// Pro Kartenname nur eine Option anzeigen
	function uniq(g, pool) { const seen = new Set(); return pool.filter(c => (seen.has(c.key) ? false : (seen.add(c.key), true))); }
	const playDeck = (f, o) => async (g, c, x) => { await fromDeck(g, c, x.p, f, o); };
	// Zufällige Karten ansehen, eine spielen
	const lookPlay = (n, f, o = {}) => async (g, c, x) => {
		const pool = g.randOf(uniq(g, g.deckCards(x.p, f)), n);
		if (!pool.length) return;
		const pick = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "playUnit", title: titleOf(g, c, "Eine Karte spielen", "Play one"), score: d => g.cardValue(g.d(d)) + d.power * 0.3 });
		if (pick) await g.playCard(x.p, pick, { from: "deck" });
	};
	// Wiederbeleben
	async function revive(g, c, p, f, o = {}) {
		const src = o.opp ? 1 - p : p;
		const pool = g.s.players[src].grave.filter(d => f(g.d(d), d));
		if (!pool.length) return null;
		const pick = await g.target1(p, pool, { any: true, source: "grave", purpose: "revive", title: titleOf(g, c, o.de || "Wiederbeleben", o.en || "Resurrect"), score: d => g.cardValue(g.d(d)) + d.base * 0.4 });
		if (!pick) return null;
		await g.resurrect(p, pick, { banish: o.banish, random: o.random });
		if (o.armor && g.onBoard(pick)) await g.armor(pick, o.armor);
		return pick;
	}
	const res = (f, o) => async (g, c, x) => { await revive(g, c, x.p, f, o); };
	// Erschaffen
	const createOf = (f, o = {}) => async (g, c, x) => { await g.create(x.p, g.pool(f), Object.assign({ title: titleOf(g, c, "Erschaffen", "Create") }, o)); };
	// Hand/Deck/Feld: alle (anderen) Karten mit Kategorie kräftigen
	// Energiewelle für Effekte auf Feld, Hand und Deck (Anzeige + Verlauf)
	async function waveFx(g, c, p, board, hand, deck, n, kind) {
		if (!board.length && !hand.length && !deck.length) return;
		await g.fx("wave", { from: c && c.uid, p, uids: board.concat(hand).map(u => u.uid), deck: deck.length, n, kind });
		const parts = [];
		if (board.length) parts.push(board.length + g.L(" auf dem Feld", " on the board"));
		if (hand.length) parts.push(hand.length + g.L(" auf der Hand", " in hand"));
		if (deck.length) parts.push(deck.length + g.L(" im Deck", " in the deck"));
		await g.log((c ? g.d(c).name + ": " : "") + (kind === "str" ? g.L("kräftigt ", "strengthens ") : g.L("verbessert ", "boosts ")) + parts.join(", ") + g.L(" um ", " by ") + n + ".", { p, kind: "fx" });
	}
	async function strengthenAll(g, c, p, f, n) {
		const pl = g.s.players[p];
		const board = g.units(p, true).filter(u => u !== c && f(g.d(u)));
		const hand = pl.hand.filter(u => u !== c && g.d(u).type !== "special" && f(g.d(u)));
		const deck = pl.deck.filter(u => u !== c && g.d(u).type !== "special" && f(g.d(u)));
		await waveFx(g, c, p, board, hand, deck, n, "str");
		for (const u of board) await g.strengthen(u, n);
		for (const u of hand.concat(deck)) { u.base += n; u.power += n; }
		await g.fx("update");
	}
	async function boostEverywhere(g, c, p, f, n) {
		const pl = g.s.players[p];
		const board = g.units(p, true).filter(u => u !== c && f(g.d(u), u));
		const hand = pl.hand.filter(u => u !== c && g.d(u).type !== "special" && f(g.d(u), u));
		const deck = pl.deck.filter(u => u !== c && g.d(u).type !== "special" && f(g.d(u), u));
		await waveFx(g, c, p, board, hand, deck, n, "boost");
		for (const u of board) await g.boost(u, n, c, { noShot: true });
		for (const u of hand.concat(deck)) u.power += n;
		for (const u of hand) await g.emit("boosted", { card: u, n, src: c, hand: true });
		await g.fx("update");
	}
	// Reihenwahl (gegnerisch)
	async function enemyRow(g, c, p, de, en, score) {
		const op = 1 - p;
		const sc = score || (r => g.rowCards(op, r).length * 3 + g.rowTotal(op, r) * 0.1 - (g.hazard(op, r) ? 4 : 0));
		const best = [0, 1, 2].sort((a, b) => sc(b) - sc(a))[0];
		const id = await g.option(p, titleOf(g, c, de || "Welche gegnerische Reihe?", en || "Which enemy row?"), [0, 1, 2].map(r => ({ id: "r" + r, label: g.rowName(r) + " (" + g.rowTotal(op, r) + ")", row: { side: op, r } })), "r" + best);
		const r = Number(String(id).slice(1));
		return [0, 1, 2].includes(r) ? r : best;
	}
	async function anyRow(g, c, p, de, en, score) {
		const opts = [];
		for (const side of [1 - p, p]) for (let r = 0; r < 3; r++) opts.push({ id: side + ":" + r, label: (side === p ? g.L("Eigene ", "Own ") : g.L("Gegner ", "Enemy ")) + g.rowName(r) + " (" + g.rowTotal(side, r) + ")", side, r });
		const best = opts.slice().sort((a, b) => score(b.side, b.r) - score(a.side, a.r))[0];
		const id = await g.option(p, titleOf(g, c, de, en), opts.map(o => ({ id: o.id, label: o.label, row: { side: o.side, r: o.r } })), best.id);
		return opts.find(o => o.id === id) || best;
	}
	async function ownRow(g, c, p, de, en, score) {
		const best = [0, 1, 2].sort((a, b) => score(b) - score(a))[0];
		const id = await g.option(p, titleOf(g, c, de, en), [0, 1, 2].map(r => ({ id: "r" + r, label: g.rowName(r), row: { side: p, r } })), "r" + best);
		const r = Number(String(id).slice(1));
		return [0, 1, 2].includes(r) ? r : best;
	}
	const hazardCard = kind => async (g, c, x) => { const r = await enemyRow(g, c, x.p, "Auf welche gegnerische Reihe?", "Which enemy row?"); await g.applyRow(1 - x.p, r, kind, x.p); };
	// Wahl-Optionen, die im Original eigene Karten sind (werden im Auswahlfenster als Karten gezeigt)
	const CHOICE_CARDS = {
		132215: [200175, 200176, 201770], 200062: [201668, 201670, 201669, null], 200222: [201666, 201667], 201603: [201694, 201695],
		201615: [201715, 201716], 200102: [201717, 201718], 201621: [201719, 201720], 113320: [113403, 113404], 200223: [201562, 201563],
		201697: [201721, 201722], 201662: [201713, 201714], 201713: [201713, 201714], 201648: [201711, 201712], 201653: [201672, 201673],
		201598: [201702, 201703], 200067: [201746, 201747]
	};
	async function choose(g, c, p, opts, def) {
		const src = c && CHOICE_CARDS[String(c.key || "").replace(/^b/, "")];
		if (src && src.length === opts.length) opts.forEach((o, i) => { if (o.card === undefined) o.card = src[i]; });
		const id = await g.option(p, titleOf(g, c, "Wähle", "Choose"), opts.map((o, i) => Object.assign({ id: "o" + i, label: g.L(o.de, o.en) }, o.card && g.d({ key: "b" + o.card }) ? { card: "b" + o.card } : {})), "o" + (def || 0));
		const i = Number(String(id).slice(1));
		return opts[i] || opts[def || 0];
	}
	async function extraPlay(g, c, p) {
		const pl = g.s.players[p];
		if (!pl.hand.length) return;
		const pick = await g.target1(p, pl.hand.slice(), { any: true, source: "hand", purpose: "playNow", title: titleOf(g, c, "Eine Karte ausspielen", "Play a card"), score: h => g.cardValue(g.d(h)) });
		if (!pick) return;
		await g.playCard(p, pick, { from: "hand" });
	}
	const oppRow = c => g => { const l = g.pos(c); return l ? l.r : 0; };
	const revealedOf = (g, side, f) => g.s.players[side].hand.filter(h => h.rev && (!f || f(g.d(h))));
	async function revealCards(g, c, p, n, own = true) {
		const pool = g.s.players[p].hand.filter(h => !h.rev);
		const picks = own ? await g.target(p, pool, { any: true, n, min: 0, source: "hand", purpose: "reveal", title: titleOf(g, c, "Eigene Karten aufdecken", "Reveal your cards"), score: h => (g.fxOf(h).on && g.fxOf(h).on.revealed ? 10 : 0) + (g.fxOf(h).revealed ? 10 : 0) - g.cardValue(g.d(h)) * 0.1 }) : [];
		for (const h of picks) await g.reveal(p, h);
		return picks.length;
	}
	// Aufdecken mit freier Wahl (Beta): eigene und gegnerische (verdeckte) Handkarten in einem Fenster, bis zu n.
	// Alle gewählten Karten werden erst nach Abschluss der Auswahl gemeinsam aufgedeckt.
	async function revealAny(g, c, p, n) {
		const own = g.s.players[p].hand.filter(h => !h.rev), opp = g.s.players[1 - p].hand.filter(h => !h.rev);
		if (!own.length && !opp.length) return 0;
		// KI kennt gegnerische Karten nicht: Wert nur aus eigenen Synergien (Kaisergolem, Mangonel …)
		const golems = g.deckCards(p, d => d.key === "b132407").length;
		const score = h => h.holder === p ? (g.fxOf(h).on && g.fxOf(h).on.revealed ? 10 : 0) + (g.fxOf(h).revealed ? 10 : 0) + 1 - g.cardValue(g.d(h)) * 0.1 : 4 + golems * 3;
		const picks = await g.target(p, own.concat(opp), { any: true, n, min: 0, source: "hand", purpose: "reveal", title: titleOf(g, c, "Karten aufdecken (eigene oder gegnerische)", "Reveal cards (yours or your opponent's)"), score });
		for (const h of picks) await g.reveal(p, h);
		return picks.length;
	}
	async function revealOpp(g, p, n) {
		const pool = g.s.players[1 - p].hand.filter(h => !h.rev);
		for (const h of g.randOf(pool, n)) await g.reveal(p, h);
	}

	// ================================================================ MONSTER
	X[131101] = { deploy: async (g, c, x) => { await g.create(x.p, g.pool(d => d.color === "bronze" && cat(d, "Wild Hunt") && unitDef(d)), { n: 12, title: titleOf(g, c, "Einheit der Wilden Jagd generieren", "Spawn a Wild Hunt unit") }); } };
	X[200055] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Um die Hälfte entziehen", "Drain by half"), score: u => (u.holder === x.p ? -1 : 1) * u.power }); if (t) await g.drain(c, t, Math.floor(t.power / 2)); } };
	X[200158] = { deploy: spawnOne([113305, 113312]) };
	X[201587] = { deploy: createOf(d => isBS(d) && cat(d, "Organic")) };
	X[201743] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.ally(x.p, c), { n: 3, purpose: "consume", title: titleOf(g, c, "3 Verbündete verzehren", "Consume 3 allies"), score: u => (g.fxOf(u).deathwish ? 6 : 0) + (g.fxOf(u).consumed || 0) - u.power * 0.5 }); for (const t of ts) if (g.onBoard(t)) await g.consume(c, t); } };
	X[131102] = { deploy: async (g, c, x) => {
		const gold = g.randOf(g.deckCards(x.p, d => d.color === "gold"))[0], silver = g.randOf(g.deckCards(x.p, d => d.color === "silver"))[0];
		const pool = [gold, silver].filter(Boolean); if (!pool.length) return;
		const pick = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "playUnit", title: titleOf(g, c, "Eine spielen, die andere nach oben", "Play one, other to the top"), score: d => g.cardValue(g.d(d)) });
		const other = pool.find(d => d !== pick);
		if (other) await g.toDeck(x.p, other, "top");
		if (pick) await g.playCard(x.p, pick, { from: "deck" });
	} };
	X[132101] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; const pl = g.s.players[x.p]; for (const u of pl.grave.filter(d => g.d(d).type !== "special").slice()) { if (g.full(l.side, l.r)) break; g.toBanish(u); await g.spawn(K(200457), l.side, l.r, undefined, x.p); } } };
	X[132102] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "4 Schaden (8 unter Frost)", "4 damage (8 under Frost)"), score: u => g.dmgScore(g.underHazard(u, "frost") ? 8 : 4, x.p)(u) }); if (t) await g.damage(t, g.underHazard(t, "frost") ? 8 : 4, c); } };
	X[132103] = { deploy: async (g, c, x) => { for (let i = 0; i < 3; i++) await g.spawn(K(132403), x.p, 0, undefined, x.p); await g.applyRow(1 - x.p, 0, "fog", x.p); } };
	X[132104] = { deploy: async (g, c, x) => { const l = g.pos(c); const r = l ? l.r : 0; const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Gegner in die gegenüberliegende Reihe ziehen", "Move an enemy opposite"), score: u => u.power }); if (t) await g.move(t, 1 - x.p, r); await g.applyRow(1 - x.p, r, "frost", x.p); } };
	X[132106] = { deploy: res(d => isBS(d) && unitDef(d), { opp: true }) };
	X[132107] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c && u.power <= 7), { purpose: "consume", title: titleOf(g, c, "Einheit (≤7) verzehren", "Consume a unit (≤7)"), score: u => (u.holder === x.p ? -5 : 5) + u.power }); if (t) await g.consume(c, t); } };
	X[132108] = { deploy: async (g, c) => { c.tmr = 2; }, timer: async (g, c, x) => { const l = g.pos(c); if (!l) return; const t = g.randOf(g.highest(g.targetable(g.rowCards(1 - l.side, l.r))))[0]; if (t) { await g.show(c, t, "util"); await g.charm(t); } } };
	X[132218] = { deploy: async (g, c, x) => { await strengthenAll(g, c, x.p, d => cat(d, "Ogroid"), 1); } };
	X[132408] = { deploy: async (g, c, x) => { const l = g.pos(c); for (const u of g.randOf(g.rowCards(1 - x.p, l ? l.r : 0), 5)) await g.damage(u, 2, c); } };
	X[200220] = { deploy: playDeck(d => isBS(d) && cat(d, "Organic")) };
	X[200221] = { deploy: async (g, c, x) => { const pool = g.s.players[x.p].grave.filter(d => g.color(d) === "bronze" && !!g.fxOf(d).deathwish && g.d(d).type !== "special"); const ts = await g.target(x.p, pool, { any: true, n: 2, min: 0, source: "grave", purpose: "revive", title: titleOf(g, c, "Bis zu 2 Einheiten wiederbeleben", "Resurrect up to 2 units"), score: d => g.cardValue(g.d(d)) + d.base * 0.4 }); for (const t of ts) if (g.s.players[x.p].grave.includes(t)) await g.resurrect(x.p, t); } };
	X[200222] = { deploy: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Andere Reliquien überall um 2 kräftigen", en: "Strengthen other Relicts by 2" }, { de: "Reliquie aus dem Deck spielen (+2)", en: "Play a Relict from your deck (+2)" }], g.deckCards(x.p, d => isBS(d) && cat(d, "Relict")).length ? 1 : 0); if (o.en.startsWith("Strengthen")) await strengthenAll(g, c, x.p, d => cat(d, "Relict"), 2); else await fromDeck(g, c, x.p, d => isBS(d) && cat(d, "Relict"), { strengthen: 2 }); } };
	X[201781] = { value: () => 4, turnEnd: async (g, c, x) => { const t = g.randOf(g.highest(g.enemy(c.holder)))[0]; if (!t) return; await g.duel(c, t); if (g.onBoard(c)) { await g.heal(c); await g.armor(c, 2); } } };
	X[132202] = { deploy: async (g, c, x) => { const pool = g.s.players[x.p].grave.filter(d => isBS(g.d(d)) && g.d(d).type !== "special"); for (const u of pool) { g.toBanish(u); await g.emit("consumed", { card: u, by: c, p: x.p }); } await g.boost(c, pool.length, c); } };
	X[132203] = { deploy: spawnOne([113312, 113401, 200023]) };
	X[132204] = { single: true, deploy: async (g, c, x) => { const l = g.pos(c); if (l) { const t = await g.target1(x.p, g.units(l.side, true).filter(u => u !== c && g.pos(u).r !== l.r), { title: titleOf(g, c, "Gegner in diese Reihe ziehen", "Move an enemy to this row"), score: u => u.power }); if (t) await g.move(t, l.side, l.r); } await g.draw(x.p, 1); } };
	X[132205] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Sperre umschalten", "Toggle Lock"), score: u => (u.holder === x.p ? -5 : u.power) }); if (!t) return; await g.show(c, t, "util"); await g.lock(t); if (t.holder !== x.p) await g.setPower(t, Math.ceil(t.power / 2)); } };
	X[132206] = { deploy: summonCopies([132207, 132208]) };
	X[132207] = { deploy: summonCopies([132206, 132208]) };
	X[132208] = { deploy: summonCopies([132206, 132207]) };
	X[132210] = { deploy: async (g, c, x) => { for (let i = 0; i < 3; i++) { const l = g.pos(c); if (!l) return; await g.spawn(K(132404), l.side, l.r, l.i + 1 + i, x.p); } } };
	X[132214] = { deploy: async (g, c, x) => { const n = 6 + g.s.players[x.p].hand.filter(h => g.is(h, "Wild Hunt")).length; await dealTo(g, c, x.p, g.enemy(x.p), n); } };
	X[132216] = { deploy: async (g, c, x) => { const u = g.topCard(x.p, d => d.type !== "special"); if (u) { g.detach(u); g.s.players[x.p].hand.push(u); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: u, p: x.p }); } const pool = g.s.players[x.p].hand.filter(h => g.d(h).type !== "special"); const t = await g.target1(x.p, pool, { any: true, source: "hand", purpose: "consume", title: titleOf(g, c, "Handkarte verzehren", "Consume a card in hand"), score: h => h.power - g.cardValue(g.d(h)) }); if (t) await g.consume(c, t); } };
	X[132220] = { deploy: async (g, c, x) => { await g.spawnSpecialOrUnit(x.p, K(200067)); } };
	X[132406] = { deploy: playDeck(d => d.color === "bronze" && !!d.fx.deathwish && unitDef(d)) };
	X[133302] = { play: async (g, c, x) => { await g.create(x.p, g.pool(d => d.color === "bronze" && unitDef(d) && (cat(d, "Necrophage") || cat(d, "Insectoid"))), { boost: 1 }); } };
	X[200052] = { deploy: boostSelf(7), on: { damaged: async (g, c, x) => { if (x.card === c && x.src !== c && x.n > 0) await g.damage(c, 2, c); } } };
	X[200073] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.all().filter(u => g.d(u).faction !== "monsters"), 8); } };
	X[200218] = { deploy: async (g, c, x) => { const l = g.pos(c); const r = l ? l.r : 0; const ts = await g.target(x.p, g.enemy(x.p), { n: 3, min: 0, title: titleOf(g, c, "3 Gegner heranziehen", "Move 3 enemies"), score: u => u.power }); for (const t of ts) await g.move(t, 1 - x.p, r); const frost = !!g.hazard(1 - x.p, r) && g.hazard(1 - x.p, r).rfx === "frost"; for (const t of ts) await g.damage(t, frost ? 3 : 2, c); } };
	X[200534] = { deploy: async (g, c, x) => { const t = await fromDeck(g, c, x.p, d => d.color === "bronze" && !!d.fx.deathwish && unitDef(d)); if (t && g.onBoard(t)) { const v = t.base; await g.destroy(t); await g.boost(c, v, c); await g.emit("consumed", { card: t, by: c, p: x.p }); } } };
	X[201584] = { play: createOf(d => isBS(d) && d.faction === "monsters") };
	X[201657] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Gegner: 12 Schaden · Verbündeter: +12", "Enemy: 12 damage · Ally: +12"), score: u => (u.holder === x.p ? 9 : Math.min(12, u.power + u.armor) + (u.power + u.armor <= 12 ? 4 : 0)) }); if (!t) return; if (t.holder === x.p) await g.boost(t, 12, c); else await g.damage(t, 12, c); } };
	X[201660] = { deploy: async (g, c, x) => { await strengthenAll(g, c, x.p, d => cat(d, "Insectoid") || cat(d, "Cursed"), 1); } };
	X[201698] = { deploy: async (g, c, x) => { const pool = g.s.players[0].grave.concat(g.s.players[1].grave).filter(d => isBS(g.d(d)) && g.d(d).type !== "special"); const t = await g.target1(x.p, pool, { any: true, source: "grave", purpose: "consume", title: titleOf(g, c, "Aus einem Friedhof verzehren", "Consume from a graveyard"), score: d => d.base }); if (t) await g.consume(c, t); } };
	X[132201] = { deploy: async (g, c) => { c.st = 4; }, on: { consumed: async (g, c, x) => { if (x.p === c.holder && c.st > 0) { c.st--; await g.spawn(K(200174), c.holder, g.randomRow(c.holder), undefined, c.holder); } } } };
	X[132211] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze"), { title: titleOf(g, c, "2 Kopien unter das Deck", "Add 2 copies to the deck"), score: u => g.cardValue(g.d(u)) + (u.key === c.key ? -5 : 0) }); if (!t) return; for (let i = 0; i < 2; i++) g.s.players[x.p].deck.unshift(g.newCard(t.key, x.p)); await g.fx("update"); } };
	X[132212] = { deploy: async (g, c) => { const any = [0, 1].some(s => [0, 1, 2].some(r => g.rowFx(s, r) === "frost")); if (any) await g.boost(c, 6, c); } };
	X[132213] = { deathwish: async (g, c, x) => { for (let i = 0; i < 2; i++) await g.spawn(K(132405), x.side, x.r, x.i + i, x.side); } };
	X[132217] = { pos: true, deploy: async (g, c, x) => { for (let i = 0; i < 2; i++) { const l = g.pos(c); if (!l) return; await g.spawn(K(132316), l.side, l.r, l.i, x.p); } } };
	X[132301] = { anywhere: true, on: { rowApplied: async (g, c, x) => { if (x.kind !== "fog" || x.side === c.holder || g.locate(c.uid).zone !== "deck") return; await g.summon(c, c.holder, x.r); } } };
	X[132302] = { value: () => 1, turnEnd: async (g, c) => { const any = [0, 1].some(s => [0, 1, 2].some(r => g.rowFx(s, r) === "fog")); if (any) await g.boost(c, 1, c); } };
	X[132303] = { deploy: dmgEnemy(5) };
	X[132304] = { deploy: summonCopies(null) };
	X[132305] = { anywhere: true, on: { consumed: async (g, c, x) => { if (x.p === c.holder && x.card !== c) { if (g.onBoard(c)) await g.boost(c, 1, c); else c.power++; } } }, deathwish: async (g, c, x) => { const t = g.deckCards(g.ownerOf(c), d => d.key === c.key)[0]; if (t) await g.summon(t, x.side, x.r, x.i); } };
	X[132306] = { deploy: async (g, c, x) => { const pool = g.s.players[x.p].grave.filter(d => isBS(g.d(d)) && g.d(d).type !== "special"); const t = await g.target1(x.p, pool, { any: true, source: "grave", purpose: "consume", title: titleOf(g, c, "Aus dem Friedhof verzehren", "Consume from your graveyard"), score: d => d.base }); if (t) await g.consume(c, t); } };
	X[132307] = { deploy: async (g, c) => { const l = g.pos(c); if (l) await g.clearRow(l.side, l.r); } };
	const vran = async (g, c) => { const r = g.rightOf(c); if (r && !r.amb) await g.consume(c, r); };
	X[132308] = { pos: true, deploy: async (g, c) => { c.cd = 2; await vran(g, c); }, turnStart: async (g, c) => { c.cd = (c.cd || 2) - 1; if (c.cd <= 0) { c.cd = 2; await vran(g, c); } } };
	X[132309] = { deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.enemy(x.p), 3); if (t && (!g.onBoard(t) || g.underHazard(t, "frost"))) await g.boost(c, 2, c); } };
	X[132310] = { riderFrost: true };
	X[132312] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze" && g.fxOf(u).deathwish), { title: titleOf(g, c, "Todeswunsch auslösen", "Trigger Deathwish"), score: u => g.cardValue(g.d(u)) }); if (t) { const l = g.pos(t); await g.fxOf(t).deathwish(g, t, { side: l.side, r: l.r, i: l.i + 1, p: l.side }); } } };
	X[132313] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Um 3 entziehen", "Drain by 3"), score: u => (u.holder === x.p ? -10 : Math.min(3, u.power)) }); if (t) await g.drain(c, t, 3); } };
	X[132314] = { deploy: async (g, c, x) => { const l = g.pos(c); const r = l ? l.r : 0; const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Gegner heranziehen", "Move an enemy"), score: g.dmgScore(g.hazard(1 - x.p, r) ? 4 : 2, x.p) }); if (!t) return; await g.move(t, 1 - x.p, r); await g.damage(t, g.hazard(1 - x.p, r) ? 4 : 2, c); } };
	X[132315] = { anywhere: true, on: { destroyed: async (g, c, x) => { if (g.locate(c.uid).zone !== "deck" || x.side !== c.holder || g.s.cur !== c.holder || !g.d(x.card).cats.includes("Beast")) return; await g.summon(c, x.side, x.r, x.i); } } };
	X[132316] = { consumed: 4, deathwish: async (g, c, x) => { await g.spawn(K(200308), x.side, g.randomRow(x.side), undefined, x.side); } };
	X[132402] = { deploy: playDeck(d => d.id === "113302", { random: true }) };
	X[132404] = { deploy: async (g, c, x) => { const t = g.randOf(g.enemy(x.p))[0]; if (t) await g.damage(t, 1, c); } };
	X[132409] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "4 Schaden (7 unter Blutmond)", "4 damage (7 under Blood Moon)"), score: u => g.dmgScore(g.underHazard(u, "bloodmoon") ? 7 : 4, x.p)(u) }); if (t) await g.damage(t, g.underHazard(t, "bloodmoon") ? 7 : 4, c); } };
	X[200026] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze" && g.is(u, "Wild Hunt") && !g.is(u, "Mage") && g.deckCards(x.p, d => d.key === u.key).length), { title: titleOf(g, c, "Kopie aus dem Deck spielen", "Play a copy from your deck"), score: u => g.cardValue(g.d(u)) }); if (!t) return; const d = g.deckCards(x.p, dd => dd.key === t.key)[0]; if (d) await g.playCard(x.p, d, { from: "deck" }); } };
	X[200037] = { deploy: async (g, c, x) => { const a = await g.target1(x.p, g.ally(x.p, c), { purpose: "destroyOwn", title: titleOf(g, c, "Verbündeten zerstören", "Destroy an ally"), score: u => (g.fxOf(u).deathwish ? 8 : 0) + u.power - g.cardValue(g.d(u)) * 0.3 }); if (!a) return; const v = a.power; await g.destroy(a); await dealTo(g, c, x.p, g.enemy(x.p), v); } };
	X[200038] = { value: () => 3, turnStart: async (g, c) => { const l = g.pos(c); const rows = [0, 1, 2].filter(r => r !== l.r && !g.full(l.side, r)); if (rows.length) await g.move(c, l.side, rows[g.rand(0, rows.length)]); const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 1, c); }, deathwish: async (g, c, x) => { const t = g.randOf(g.enemy(x.side))[0]; if (t) await g.damage(t, 4, c); } };
	X[200067] = { play: async (g, c, x) => { const beasts = g.ally(x.p).filter(u => g.is(u, "Beast") || g.is(u, "Vampire")).length; const o = await choose(g, c, x.p, [{ de: "Vollmond (Segen) auf eigene Reihe", en: "Full Moon Boon on an allied row" }, { de: "Blutmond (Gefahr) auf gegnerische Reihe", en: "Blood Moon Hazard on an enemy row" }], beasts >= 2 ? 0 : 1); if (o.en.startsWith("Full")) { const r = await ownRow(g, c, x.p, "Vollmond auf welche Reihe?", "Full Moon on which row?", r => g.rowCards(x.p, r).filter(u => g.is(u, "Beast") || g.is(u, "Vampire")).length); await g.applyRow(x.p, r, "fullmoon", x.p); } else { const r = await enemyRow(g, c, x.p); await g.applyRow(1 - x.p, r, "bloodmoon", x.p); } } };
	X[200112] = { deploy: playDeck(d => d.id === "200067", { random: true }) };
	X[200114] = { on: { fullmoon: async (g, c, x) => { if (x.card !== c) return; const l = g.pos(c); if (!l) return; await g.spawn(K(132403), l.side, l.r, l.i, l.side); const l2 = g.pos(c); if (l2) await g.spawn(K(132403), l2.side, l2.r, l2.i + 1, l2.side); } } };
	X[200174] = { deploy: async (g, c, x) => { for (const d of g.deckCards(c.holder, dd => dd.id === "132304").slice()) await g.summon(d, c.holder); } };
	X[200233] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c && u.power !== u.base), { title: titleOf(g, c, "Einheit zurücksetzen", "Reset a unit"), score: u => (u.holder === x.p ? u.base - u.power : u.power - u.base) }); if (t) { await g.show(c, t, "util"); await g.reset(t); } } };
	X[200295] = { deathwish: async (g, c, x) => { await g.aoe(c, g.rowCards(1 - x.side, x.r).slice(), u => (2), "dmg"); } };
	X[200301] = { deploy: async (g, c, x) => { await g.aoe(c, g.ally(x.p, c).filter(u => g.is(u, "Wild Hunt")), u => (1), "boost"); }, on: { appear: async (g, c, x) => { if (x.card !== c && x.side === c.holder && g.is(x.card, "Wild Hunt")) await g.boost(x.card, 1, c); } } };
	X[200502] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Duell", "Duel"), score: u => (g.underHazard(u, "frost") ? c.power * 2 : c.power) >= u.power + u.armor ? 10 + u.power : u.power < c.power ? 2 : -5 }); if (!t) return; const dbl = g.underHazard(t, "frost"); let guard = 0; while (g.onBoard(c) && g.onBoard(t) && guard++ < 40) { await g.damage(t, dbl ? c.power * 2 : c.power, c); if (!g.onBoard(t) || !g.onBoard(c)) break; await g.damage(c, t.power, t); } } };
	X[200539] = { deploy: async (g, c, x) => { const pool = g.s.players[x.p].grave.filter(d => g.color(d) === "bronze" && g.d(d).type !== "special" && d.key !== c.key); const t = await g.target1(x.p, pool, { any: true, source: "grave", purpose: "consume", title: titleOf(g, c, "Aus dem Friedhof verzehren", "Consume from your graveyard"), score: d => (g.deckCards(x.p, dd => dd.key === d.key).length ? 10 : 0) + d.base }); if (!t) return; const key = t.key; await g.consume(c, t); const cp = g.deckCards(x.p, d => d.key === key)[0]; if (cp) await g.playCard(x.p, cp, { from: "deck" }); } };
	X[201599] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.enemy(x.p), 5); await g.aoe(c, g.enemy(x.p).filter(u => g.underHazard(u, "bloodmoon")), u => (1), "dmg"); } };
	X[201600] = { on: { fullmoon: async (g, c, x) => { if (x.card !== c || c.st) return; c.st = 1; await g.boost(c, 7, c); } } };
	X[201606] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.ally(x.p, c), { n: 2, purpose: "consume", title: titleOf(g, c, "2 Verbündete verzehren", "Consume 2 allies"), score: u => (g.fxOf(u).deathwish ? 6 : 0) + (g.fxOf(u).consumed || 0) - u.power * 0.5 }); for (const t of ts) if (g.onBoard(t)) await g.consume(c, t); } };
	X[201700] = { deploy: async (g, c, x) => { const op = 1 - x.p; const from = [0, 1, 2].filter(r => g.hazard(op, r)); if (!from.length) return; const src = from.length === 1 ? from[0] : await enemyRow(g, c, x.p, "Hazard von welcher Reihe?", "Hazard from which row?", r => (g.hazard(op, r) ? 10 : -99) - g.rowCards(op, r).length); const kind = g.rowFx(op, src); if (!kind) return; const dst = await enemyRow(g, c, x.p, "Auf welche Reihe verschieben?", "Move to which row?", r => r === src ? -99 : g.rowCards(op, r).length * 3); if (dst === src) return; await g.clearRow(op, src); await g.applyRow(op, dst, kind, x.p); } };
	X[201701] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c), { purpose: "consume", title: titleOf(g, c, "Verbündeten verzehren", "Consume an ally"), score: u => (g.fxOf(u).deathwish ? 6 : 0) + (g.fxOf(u).consumed || 0) - u.power * 0.5 }); if (t) await g.consume(c, t); } };
	X[201746] = { play: async (g, c, x) => { const r = await ownRow(g, c, x.p, "Vollmond auf welche Reihe?", "Full Moon on which row?", r => g.rowCards(x.p, r).filter(u => g.is(u, "Beast") || g.is(u, "Vampire")).length); await g.applyRow(x.p, r, "fullmoon", x.p); } };

	// ================================================================ NEUTRAL
	X[112101] = { lostRound: async (g, c, x) => { if (g.onBoard(c)) await g.returnToHand(g.ownerOf(c), c); } };
	X[112102] = { deploy: async (g, c, x) => { const op = 1 - x.p; const rows = [0, 1, 2].filter(r => g.rowTotal(op, r) >= 25); if (!rows.length) return; const r = rows.length === 1 ? rows[0] : await enemyRow(g, c, x.p, "Welche Reihe versengen?", "Scorch which row?", r => rows.includes(r) ? g.highest(g.rowCards(op, r)).reduce((a, u) => a + u.power, 0) : -99); for (const u of g.highest(g.rowCards(op, r))) await g.destroy(u); } };
	X[112104] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c && u.power > u.base), { title: titleOf(g, c, "Alle Verbesserungen entziehen", "Drain all boosts"), score: u => (u.holder === x.p ? -1 : 1) * (u.power - u.base) }); if (t) await g.drain(c, t, t.power - t.base); } };
	X[112105] = { deploy: async (g, c, x) => { const pool = g.randOf(g.deckCards(1 - x.p, d => d.color === "bronze" && unitDef(d)), 3); if (!pool.length) return; const t = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "consume", title: titleOf(g, c, "Eine verzehren", "Consume one"), score: d => d.base }); if (t) { const v = t.base; g.toBanish(t); await g.boost(c, v, c); await g.emit("consumed", { card: t, by: c, p: x.p }); } } };
	X[112106] = { deploy: dmgAny(5) };
	X[112107] = { value: () => 3, deploy: async (g, c) => { c.tmr = 3; }, timer: async (g, c) => { for (const u of g.highest(g.all().filter(u => u !== c))) await g.destroy(u); } };
	X[112108] = { deploy: spawnOne([112401, 112402]) };
	X[112401] = { deploy: async (g, c) => { await g.aoe(c, g.all().filter(u => u !== c), u => (2), "boost"); } };
	X[112402] = { deploy: async (g, c) => { await g.aoe(c, g.all().filter(u => u !== c), u => (2), "dmg"); } };
	X[112109] = { deploy: spawnOne([112403, 112404]) };
	X[112403] = { pos: true, deploy: async (g, c) => { await g.aoe(c, g.neighbors(c, 2), u => (2), "boost"); } };
	X[112404] = { pos: true, deploy: async (g, c) => { await g.aoe(c, g.neighbors(c, 2), u => (2), "dmg"); } };
	const ciriDash = async (g, c) => { const o = g.ownerOf(c); c.base += 3; await g.toDeck(o, c, "random"); c.power = c.base; };
	X[112110] = { discarded: async (g, c) => { await ciriDash(g, c); }, deathwish: async (g, c) => { const l = g.locate(c.uid); if (l && l.zone === "grave") await ciriDash(g, c); } };
	X[112111] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.enemy(x.p), { n: 3, min: 0, title: titleOf(g, c, "3 Gegnern 3 Schaden", "3 damage to 3 enemies"), score: g.dmgScore(3, x.p) }); for (const t of ts) { await g.damage(t, 3, c); const l = g.pos(t); if (l && l.r < 2) await g.move(t, l.side, l.r + 1); } } };
	X[112112] = { deploy: async (g, c, x) => { const keys = g.startingDeck(1 - x.p).filter(k => { const d = g.d({ key: k }); return (d.color === "gold" || d.color === "silver") && d.type !== "special"; }); if (!keys.length) return; await g.spawnSpecialOrUnit(x.p, keys[g.rand(0, keys.length)]); } };
	X[112113] = { value: () => 3, turnEnd: async (g, c) => { await g.aoe(c, g.highest(g.enemy(c.holder)), u => (1), "dmg"); } };
	X[113101] = { play: async (g, c, x) => { for (let r = 0; r < 3; r++) await g.applyRow(1 - x.p, r, "ragh", x.p); } };
	X[113316] = { play: res(d => d.color === "gold" && unitDef(d)) };
	X[122107] = { value: () => 3, turnEnd: async (g, c) => { await g.aoe(c, g.lowest(g.ally(c.holder)), u => (1), "boost"); } };
	X[132105] = { deploy: async (g, c, x) => { if (!g.truce()) return; await g.draw(x.p, 2); await g.draw(1 - x.p, 2); } };
	X[132215] = { deploy: async (g, c, x) => { const pool = g.deckCards(x.p, d => d.type !== "special"); if (!pool.length) return; const card = g.randOf(pool)[0]; const hi = pool.filter(u => u.power > 6).length, lo = pool.filter(u => u.power < 6).length, eq = pool.length - hi - lo; const best = hi >= lo && hi >= eq ? 0 : lo >= eq ? 1 : 2; const o = await choose(g, c, x.p, [{ de: "Gier: höher als 6", en: "Greed: higher than 6" }, { de: "Misstrauen: niedriger als 6", en: "Mistrust: lower than 6" }, { de: "Vorsicht: genau 6", en: "Caution: equal to 6" }], best); const v = card.power; const ok = o.en.startsWith("Greed") ? v > 6 : o.en.startsWith("Mistrust") ? v < 6 : v === 6; await g.log(nm(g, c) + ": " + nm(g, card) + " [" + v + "] – " + (ok ? g.L("richtig geraten!", "correct!") : g.L("falsch geraten.", "wrong guess."))); if (ok) await g.playCard(x.p, card, { from: "deck" }); } };
	X[200018] = { play: async (g, c, x) => { for (let r = 0; r < 3; r++) await g.applyRow(1 - x.p, r, "heatwave", x.p); } };
	X[200056] = { deploy: createOf(d => isBS(d) && cat(d, "Spell") && d.type === "special", { n: 3 }) };
	X[200058] = { play: createOf(d => d.color === "gold" && unitDef(d)) };
	X[200062] = { deploy: async (g, c, x) => {
		const opts = [{ de: "Schwächsten Verbündeten um 5 verbessern", en: "Boost the Lowest ally by 5", f: async () => { const t = g.randOf(g.lowest(g.ally(x.p, c)))[0]; if (t) await g.boost(t, 5, c); } },
			{ de: "Zufällige Handeinheit um 5 verbessern", en: "Boost a random unit in hand by 5", f: async () => { const t = g.randOf(g.s.players[x.p].hand.filter(h => g.d(h).type !== "special"))[0]; if (t) { t.power += 5; await g.emit("boosted", { card: t, n: 5, hand: true }); } } },
			{ de: "Stärkstem Gegner 5 Schaden", en: "Deal 5 damage to the Highest enemy", f: async () => { const t = g.randOf(g.highest(g.enemy(x.p)))[0]; if (t) await g.damage(t, 5, c); } },
			{ de: "Gegnerischen Elf (≤5) bezaubern", en: "Charm an enemy Elf (≤5)", f: async () => { const t = g.randOf(g.enemy(x.p).filter(u => g.is(u, "Elf") && u.power <= 5))[0]; if (t) { await g.show(c, t, "util"); await g.charm(t); } } }];
		const first = await choose(g, c, x.p, opts, 2);
		const rest = opts.filter(o => o !== first);
		const second = await choose(g, c, x.p, rest, 0);
		await first.f(); await second.f();
	} };
	X[200078] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Hexer auf 25 · sonst 10 Schaden", "Witcher to 25 · else 10 damage"), score: u => g.is(u, "Witcher") ? (u.holder === x.p ? 25 - u.power : -99) : (u.holder === x.p ? -99 : (u.power + u.armor <= 10 ? 10 + u.power : -10)) }); if (!t) return; if (g.is(t, "Witcher")) { if (t.power < 25) await g.boost(t, 25 - t.power, c); return; } await g.damage(t, 10, c); if (g.onBoard(t) && t.power < 25) await g.boost(t, 25 - t.power, c); } };
	X[200079] = { play: async (g, c, x) => { const pool = g.s.players[1 - x.p].grave.filter(d => g.color(d) === "gold" && g.d(d).type !== "special"); const t = await g.target1(x.p, pool, { any: true, source: "grave", purpose: "revive", title: titleOf(g, c, "Kopie generieren", "Spawn a copy"), score: d => d.base }); if (!t) return; const s = await g.spawn(t.key, g.d(t).spy ? 1 - x.p : x.p, null, null, x.p); if (s) await g.boost(s, 2, c); } };
	X[200154] = { play: playDeck(d => d.color === "gold" && unitDef(d), { boost: 2 }) };
	X[200225] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p).filter(u => g.bs(u) && u.power <= 8), { title: titleOf(g, c, "Bezaubern (≤8)", "Charm (≤8)"), score: u => u.power }); if (t) { await g.show(c, t, "util"); await g.charm(t); } } };
	X[200226] = { grave: true, play: async (g, c) => { c.gt = 3; }, graveTurnEnd: async (g, c, x) => { if (!c.gt) return; c.gt--; if (c.gt > 0) return; const p = g.ownerOf(c); const t = g.randOf(g.highest(g.enemy(p)))[0]; if (t) await g.damage(t, 6, c); const a = g.randOf(g.lowest(g.ally(p)))[0]; if (a) await g.boost(a, 6, c); } };
	X[200235] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Allen Kopien 4 Schaden", "4 damage to all copies"), score: u => g.enemy(x.p).filter(v => v.key === u.key).length * 4 }); if (!t) return; await g.aoe(c, g.enemy(x.p).filter(v => v.key === t.key), u => (4), "dmg"); } };
	X[200236] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p).filter(u => g.bs(u) && u.power <= u.base), { purpose: "destroyOp", title: titleOf(g, c, "Unverbesserten Gegner zerstören", "Destroy an unboosted enemy"), score: u => u.power }); if (t) await g.destroy(t); } };
	X[200237] = { deploy: playDeck(d => isBS(d) && cat(d, "Alchemy")) };
	X[200532] = { deploy: async (g, c) => { const l = g.pos(c); if (l) await g.applyRow(l.side, l.r, "froth", l.side); } };
	X[201523] = { deploy: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welche Reihe zurücksetzen?", "Reset which row?", (s, r) => g.rowCards(s, r).reduce((a, u) => a + (s === x.p ? u.base - u.power : u.power - u.base), 0)); await g.showAll(c, g.rowCards(o.side, o.r), "util"); for (const u of g.rowCards(o.side, o.r)) { u.locked = false; u.res = false; u.spy = false; await g.reset(u); } } };
	X[201579] = { deploy: res(d => isBS(d) && cat(d, "Draconid") && unitDef(d)) };
	X[201613] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const n = pl.hand.length; for (const h of pl.hand.slice()) g.toBanish(h); await g.draw(x.p, n); } };
	X[201626] = { deploy: async (g, c, x) => { const cnt = {}; for (const k of g.startingDeck(x.p)) if (g.d({ key: k }).color === "bronze") cnt[k] = (cnt[k] || 0) + 1; const vals = Object.values(cnt); if (vals.length && vals.every(v => v === 2)) await g.setBase(c, 22); } };
	X[201627] = { play: async (g, c, x) => {
		const st = g.startingDeck(x.p); if (new Set(st).size !== st.length) { await g.log(g.L("Shupe bleibt zu Hause – dein Deck enthält Duplikate.", "Shupe stays home – your deck has duplicates.")); return; }
		const o = await choose(g, c, x.p, [{ de: "Shupe: Ritter", en: "Shupe: Knight", id: 201737, sub: [201738, 201739, 201740, 201741] }, { de: "Shupe: Jäger", en: "Shupe: Hunter", id: 201731, sub: [201732, 201733, 201734, 201735] }, { de: "Shupe: Magier", en: "Shupe: Mage", id: 201725, sub: [201726, 201727, 201728, 201729] }], 1);
		const shupe = await g.spawn(K(o.id), x.p, null, null, x.p);
		if (!shupe) return;
		const subs = o.sub.map(id => { const t = g.newCard(K(id), x.p, true); g.s.limbo.push(t); return t; });
		const pick = (await g.target(x.p, subs, { any: true, source: "create", purpose: "create", title: g.L("Shupes Abenteuer wählen", "Choose Shupe's adventure"), score: () => 1 }))[0] || subs[0];
		for (const t of subs) g.s.limbo.splice(g.s.limbo.indexOf(t), 1);
		const f = g.fxOf(pick).shupe; if (f) await f(g, shupe, { p: x.p });
	} };
	X[201726] = { shupe: async (g, c, x) => { await g.draw(x.p, 1); } };
	X[201727] = { shupe: async (g, c, x) => { const t = g.randOf(g.enemy(x.p))[0]; if (t) { await g.show(c, t, "util"); await g.charm(t); } } };
	X[201728] = { shupe: async (g, c, x) => { const ks = ["frost", "fog", "rain"]; for (let r = 0; r < 3; r++) await g.applyRow(1 - x.p, r, ks[g.rand(0, 3)], x.p); } };
	X[201729] = { shupe: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: g.L("10 Schaden (5 an Nachbarn)", "10 damage (5 to adjacent)"), score: u => u.power + g.neighbors(u, 1).length * 4 }); if (!t) return; const nb = g.neighbors(t, 1); await g.damage(t, 10, c); await g.aoe(c, nb, u => (5), "dmg"); } };
	X[201732] = { shupe: async (g, c, x) => { await dealTo(g, c, x.p, g.all(), 15); } };
	X[201733] = { shupe: async (g, c, x) => { for (let i = 0; i < 9; i++) { const t = g.randOf(g.enemy(x.p))[0]; if (t) await g.damage(t, 2, c); } } };
	X[201734] = { shupe: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.bs(u)), { title: g.L("Verbündeten erneut spielen (+5)", "Replay an ally (+5)"), score: u => g.cardValue(g.d(u)) }); if (!t) return; await g.returnToHand(x.p, t); g.s.players[x.p].hand.splice(g.s.players[x.p].hand.indexOf(t), 1); await g.playCard(x.p, t, { from: "replay", boost: 5 }); } };
	X[201735] = { shupe: async (g, c, x) => { for (let r = 0; r < 3; r++) await g.clearRow(x.p, r); await g.aoe(c, g.ally(x.p), u => (1), "boost"); } };
	X[201738] = { shupe: async (g, c) => { await g.setBase(c, 25); } };
	X[201739] = { shupe: async (g, c) => { c.res = "granted"; await g.fx("anims", { uids: [c.uid], name: "resilience" }); } };
	X[201740] = { shupe: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: g.L("Duell", "Duel"), score: u => u.power < c.power ? u.power : -1 }); if (t) await g.duel(c, t); } };
	X[201741] = { shupe: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: g.L("Einheit zurücksetzen", "Reset a unit"), score: u => (u.holder === x.p ? u.base - u.power : u.power - u.base) }); if (t) { await g.show(c, t, "util"); await g.reset(t); } } };
	X[201772] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "4 Schaden (Monster: zerstören)", "4 damage (Monster: destroy)"), score: u => g.d(u).faction === "monsters" ? u.power + 5 : g.dmgScore(4, x.p)(u) }); if (!t) return; if (g.d(t).faction === "monsters") await g.destroy(t); else await g.damage(t, 4, c); } };
	X[201773] = { deploy: async (g, c, x) => { const keys = g.startingDeck(0).concat(g.startingDeck(1)).filter(k => { const d = g.d({ key: k }); return d.color === "bronze" && d.type === "special"; }); await g.create(x.p, keys); } };
	X[201774] = { deploy: async (g, c, x) => { const n = g.startingDeck(x.p).filter(k => /^(Geralt|Yennefer|Triss|Zoltan)/.test(g.d({ key: k }).nameEn)).length; await g.boost(c, n * 3, c); } };
	// Sihil: Wähle eins – 3 Schaden an alle Gegner mit ungerader Stärke / mit gerader Stärke / zufällige Bronze- oder Silbereinheit aus dem Deck spielen
	X[201632] = { play: async (g, c, x) => {
		const odd = u => u.power % 2 === 1, even = u => u.power % 2 === 0;
		const en = () => g.enemy(x.p).filter(u => !u.amb);
		const val = f => en().filter(f).reduce((a, u) => a + Math.min(3, u.power + (u.armor || 0)) + (u.power + (u.armor || 0) <= 3 ? 3 : 0), 0);
		const pool = () => g.s.players[x.p].deck.filter(d => isBS(g.d(d)) && unitDef(g.d(d)));
		const vals = [val(odd), val(even), pool().length ? 9 : -1];
		const opts = [{ k: "odd", de: "3 Schaden an alle Gegner mit ungerader Stärke", en: "Deal 3 damage to all enemies with odd power" },
			{ k: "even", de: "3 Schaden an alle Gegner mit gerader Stärke", en: "Deal 3 damage to all enemies with even power" },
			{ k: "unit", de: "Zufällige Bronze- oder Silbereinheit aus dem Deck spielen", en: "Play a random Bronze or Silver unit from your deck" }];
		const o = await choose(g, c, x.p, opts, vals.indexOf(Math.max(...vals)));
		if (o.k === "unit") { const t = g.randOf(pool())[0]; if (t) await g.playCard(x.p, t, { from: "deck" }); return; }
		await g.aoe(c, en().filter(o.k === "odd" ? odd : even), 3, "dmg");
	} };
	X[201776] = { deploy: async (g, c, x) => { await g.draw(x.p, 1); await extraPlay(g, c, x.p); } };
	X[201817] = { deploy: async (g, c) => { await g.damage(c, 5, c); c.st = 1; }, turnEnd: async (g, c) => { if (c.st === 1 && c.power >= c.base) { c.st = 2; for (const u of g.randOf(g.enemy(c.holder), 3)) await g.damage(u, 7, c); } } };
	X[112201] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Stärke kopieren", "Copy power"), score: u => u.power }); if (t && t.power > c.power) await g.boost(c, t.power - c.power, c); else if (t) await g.setPower(c, t.power); } };
	X[112202] = { deploy: summonCopies([112203, 112204]) };
	X[112203] = { deploy: summonCopies([112202, 112204]) };
	X[112204] = { deploy: summonCopies([112202, 112203]) };
	X[112205] = { deploy: async (g, c, x) => { for (let i = 0; i < 3; i++) await dealTo(g, c, x.p, g.all().filter(u => u !== c), 2); } };
	X[112206] = { single: true, value: () => 3, deploy: async (g, c) => { c.tmr = 4; }, timer: async (g, c) => { await g.aoe(c, g.enemy(c.holder).slice(), u => (1), "dmg"); if (g.onBoard(c)) await g.returnToHand(g.ownerOf(c), c); } };
	X[112207] = { deathwish: async (g, c, x) => { const l = g.locate(c.uid); if (l && l.zone === "grave") await g.resurrect(g.ownerOf(c), c, { random: true }); } };
	X[112208] = { single: true, deploy: async (g, c, x) => { if (!g.truce()) return; const t = await g.target1(x.p, g.s.players[x.p].hand.filter(h => g.color(h) === "bronze" && g.d(h).type !== "special"), { any: true, source: "hand", purpose: "pick", title: titleOf(g, c, "Bronze-Einheit kopieren", "Copy a Bronze unit"), score: h => g.cardValue(g.d(h)) }); if (!t) return; for (const p of [0, 1]) { const n = g.newCard(t.key, p); n.owner = p; g.s.players[p].hand.push(n); } await g.fx("update"); } };
	X[112209] = { deathwish: async (g, c, x) => { await g.spawn(K(200320), x.side, g.randomRow(x.side), undefined, x.side); } };
	X[112210] = { anywhere: true, on: { played: async (g, c, x) => { const z = g.locate(c.uid).zone; if ((z !== "deck" && z !== "hand") || x.p !== c.holder || x.from !== "hand" || g.color(x.card) !== "gold" || x.card === c) return; if (z === "hand") return; await g.summon(c, c.holder); } } };
	X[112211] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const t = await g.target1(x.p, pl.hand.slice(), { any: true, source: "hand", purpose: "discard", title: titleOf(g, c, "Karte abwerfen", "Discard a card"), score: h => -g.cardValue(g.d(h)) }); if (!t) return; const col = g.color(t); await g.discard(x.p, t); const keys = g.startingDeck(1 - x.p).filter(k => g.d({ key: k }).color === col); if (keys.length) { const n = g.newCard(keys[g.rand(0, keys.length)], x.p); pl.hand.push(n); await g.fx("update"); } } };
	X[112212] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const t = await g.target1(x.p, pl.hand.slice(), { any: true, source: "hand", purpose: "discard", title: titleOf(g, c, "Karte tauschen (gleiche Farbe)", "Swap a card (same color)"), score: h => -g.cardValue(g.d(h)) }); if (!t) return; const col = g.color(t); const nc = g.randOf(pl.deck.filter(d => g.color(d) === col && d.key !== t.key))[0]; if (!nc) return; g.detach(t); g.insertRandom(x.p, t); g.detach(nc); pl.hand.push(nc); await g.fx("update"); const f = g.fxOf(t); if (f.swapped) await f.swapped(g, t, { p: x.p }); await g.emit("returned", { card: t, p: x.p }); await g.emit("drawn", { card: nc, p: x.p }); } };
	X[112213] = { deploy: async (g, c, x) => { const diff = g.total(1 - x.p) - g.total(x.p); if (diff > 0) await g.strengthen(c, Math.min(diff, 15 - c.base > 0 ? 15 - c.base : 0, diff), c); } };
	X[112214] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Um 4 schwächen", "Weaken by 4"), score: u => (u.holder === x.p ? -10 : Math.min(4, u.power) + (u.base <= 4 ? 5 : 0)) }); if (t) { await g.show(c, t, "weak", 4); await g.weaken(t, 4); } } };
	X[112215] = { deathwish: async (g, c, x) => { for (const u of g.randOf(g.units(1 - x.side, true), 5)) await g.boost(u, 5, c); } };
	X[113102] = { play: lookPlay(2, () => true) };
	X[113201] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p).filter(u => g.bs(u)), { title: titleOf(g, c, "Verbündeten erneut spielen (+3)", "Replay an ally (+3)"), score: u => g.cardValue(g.d(u)) + (g.fxOf(u).deploy ? 6 : 0) + (u.base - u.power) }); if (!t) return; g.detach(t); g.resetCard(t); t.holder = x.p; await g.playCard(x.p, t, { from: "replay", boost: 3 }); } };
	X[113202] = { play: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welche Reihe halbieren?", "Halve which row?", (s, r) => g.rowCards(s, r).filter(u => g.bs(u)).reduce((a, u) => a + Math.floor(u.power / 2), 0) * (s === x.p ? -1 : 1)); await g.showAll(c, g.rowCards(o.side, o.r).filter(u => g.bs(u)), "util"); for (const u of g.rowCards(o.side, o.r).filter(u => g.bs(u))) await g.setPower(u, Math.ceil(u.power / 2)); } };
	X[113203] = { play: hazardCard("storm") };
	X[113205] = { play: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welche Reihe?", "Which row?", (s, r) => g.rowCards(s, r).filter(u => u.power > u.base).reduce((a, u) => a + u.power - u.base, 0) * (s === x.p ? -1 : 1)); await g.showAll(c, g.rowCards(o.side, o.r).filter(u => u.power > u.base), "util"); for (const u of g.rowCards(o.side, o.r).filter(u => u.power > u.base)) await g.reset(u); } };
	X[113206] = { play: async (g, c, x) => { const op = 1 - x.p; const s01 = g.rowCards(op, 0).length + g.rowCards(op, 1).length, s12 = g.rowCards(op, 1).length + g.rowCards(op, 2).length; const id = await g.option(x.p, titleOf(g, c, "Welche zwei Reihen?", "Which two rows?"), [{ id: "a", label: g.rowName(0) + " + " + g.rowName(1) }, { id: "b", label: g.rowName(1) + " + " + g.rowName(2) }], s01 >= s12 ? "a" : "b"); const rows = id === "b" ? [1, 2] : [0, 1]; for (const r of rows) await g.applyRow(op, r, "frost", x.p); } };
	X[113207] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Mittelpunkt (5 benachbarte +3)", "Center (5 adjacent +3)"), score: u => (u.holder === x.p ? 1 + g.neighbors(u, 2).length : -10) }); if (!t) return; await g.aoe(c, [t].concat(g.neighbors(t, 2)), u => (3), "boost"); } };
	X[113208] = { deploy: spawnOne([113302, 113305, 113301]) };
	X[113209] = { play: async (g, c, x) => { const pool = g.highest(g.deckCards(x.p, d => isBS(d) && unitDef(d))); const t = g.randOf(pool)[0]; if (t) await g.playCard(x.p, t, { from: "deck", boost: 2 }); } };
	X[113306] = { play: dmgAny(13) };
	X[113309] = { play: async (g, c) => { for (const u of g.highest(g.all())) await g.destroy(u); } };
	X[113315] = { play: async (g, c) => { const hi = g.randOf(g.highest(g.all()))[0], lo = g.randOf(g.lowest(g.all()))[0]; if (!hi || !lo || hi === lo) return; const n = Math.min(10, hi.power); await g.damage(hi, n, c, { pierce: true }); await g.boost(lo, n, c); } };
	X[122216] = { deploy: async (g, c, x) => { const n = g.s.players[x.p].hand.length; if (n) await dealTo(g, c, x.p, g.all().filter(u => u !== c), n); } };
	X[200019] = { play: async (g, c, x) => { const t = g.randOf(g.lowest(g.deckCards(x.p, d => isBS(d) && unitDef(d))))[0]; if (t) await g.playCard(x.p, t, { from: "deck", boost: 2 }); } };
	X[200020] = { play: async (g, c, x) => { const pool = g.s.players[0].grave.concat(g.s.players[1].grave).filter(d => isBS(g.d(d)) && g.d(d).type !== "special"); const t = await g.target1(x.p, pool, { any: true, source: "grave", purpose: "consume", title: titleOf(g, c, "Einheit verbannen", "Banish a unit"), score: d => d.base }); if (!t) return; const v = t.base; g.toBanish(t); await boostTo(g, c, x.p, g.ally(x.p), v); } };
	X[200022] = { play: async (g, c, x) => { const k = g.s.lastUnit; if (k) await g.spawnSpecialOrUnit(x.p, k); } };
	X[200053] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => g.bs(u)), { title: titleOf(g, c, "In Jadefigur verwandeln", "Transform into a Jade Figurine"), score: u => (u.holder === x.p ? -10 : u.power - 2) }); if (t) { t.jade = [x.p, c.key]; await g.transform(t, K(200307)); } } };
	X[200083] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const t = await g.target1(x.p, uniq(g, pl.deck.slice()), { any: true, source: "deck", purpose: "toHand", title: titleOf(g, c, "Karte auf die Hand nehmen", "Move a card to your hand"), score: d => g.cardValue(g.d(d)) }); if (t) { g.detach(t); pl.hand.push(t); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: t, p: x.p }); } const r = g.randOf(pl.hand)[0]; if (r) await g.discard(x.p, r); } };
	X[200087] = { deploy: createOf(d => isBS(d) && unitDef(d) && (cat(d, "Beast") || cat(d, "Draconid"))) };
	X[200089] = { deploy: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welche Reihe durcheinanderbringen?", "Scatter which row?", (s, r) => (s === x.p ? -1 : 1) * (g.hazard(s, r) ? 0 : g.rowCards(s, r).length)); for (const u of g.rowCards(o.side, o.r).filter(u => u !== c).slice()) { const free = [0, 1, 2].filter(r => r !== o.r && !g.full(o.side, r)); if (!free.length) continue; await g.move(u, o.side, free[g.rand(0, free.length)]); } } };
	X[200091] = { deploy: async (g, c, x) => { if (!g.truce()) return; for (const p of [x.p, 1 - x.p]) { const u = g.topCard(p, d => d.type !== "special"); if (!u) continue; g.detach(u); u.power = 1; g.s.players[p].hand.push(u); await g.fx("draw", { p, n: 1 }); await g.emit("drawn", { card: u, p }); } } };
	X[200223] = { play: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Heilen und um 6 kräftigen", en: "Heal and Strengthen by 6" }, { de: "Zurücksetzen und um 6 schwächen", en: "Reset and Weaken by 6" }], g.enemy(x.p).length ? 1 : 0); if (o.en.startsWith("Heal")) { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Heilen und kräftigen", "Heal and strengthen"), score: g.boostScore(x.p) }); if (t) { await g.show(c, t, "str", 6); await g.heal(t); await g.strengthen(t, 6); } } else { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Zurücksetzen und schwächen", "Reset and weaken"), score: u => (u.holder === x.p ? -10 : u.power - u.base + 6) }); if (t) { await g.show(c, t, "weak", 6); await g.reset(t); await g.weaken(t, 6); } } } };
	X[200523] = { pos: true, deploy: async (g, c, x) => { for (let i = 0; i < 2; i++) { const l = g.pos(c); if (!l) return; await g.spawn(K(201576), l.side, l.r, l.i, x.p); const l2 = g.pos(c); if (!l2) return; await g.spawn(K(201576), l2.side, l2.r, l2.i + 1, x.p); } } };
	X[200530] = { play: async (g, c, x) => { for (let r = 0; r < 3; r++) { const t = g.randOf(g.highest(g.rowCards(1 - x.p, r)))[0]; if (t) await g.damage(t, 6, c); } } };
	X[201634] = { play: async (g, c, x) => { for (const u of g.randOf(g.enemy(x.p), 10)) await g.damage(u, 2, c); } };
	X[201635] = { play: async (g, c, x) => { if (g.total(x.p) < g.total(1 - x.p)) await g.spawn(K(132209), x.p, null, null, x.p); else await g.spawnSpecialOrUnit(x.p, K(113306)); } };
	X[201637] = { play: hazardCard("dream") };
	X[201639] = { play: async (g, c, x) => { const keys = g.startingDeck(1 - x.p).filter(k => { const d = g.d({ key: k }); return isBS(d) && unitDef(d); }); await g.create(x.p, keys, { boost: 2 }); } };
	X[201697] = { play: async (g, c, x) => { const targets = g.all().filter(u => g.bs(u) && (g.is(u, "Necrophage") || g.is(u, "Vampire")) && u.holder !== x.p); const o = await choose(g, c, x.p, [{ de: "Bronze-Nekrophage/Vampir erschaffen (+2)", en: "Create a Bronze Necrophage/Vampire (+2)" }, { de: "Nekrophage/Vampir zerstören", en: "Destroy a Necrophage/Vampire" }], targets.length ? 1 : 0); if (o.en.startsWith("Create")) await g.create(x.p, g.pool(d => d.color === "bronze" && unitDef(d) && (cat(d, "Necrophage") || cat(d, "Vampire"))), { boost: 2 }); else { const t = await g.target1(x.p, g.all().filter(u => g.bs(u) && (g.is(u, "Necrophage") || g.is(u, "Vampire"))), { purpose: "destroyOp", title: titleOf(g, c, "Zerstören", "Destroy"), score: u => (u.holder === x.p ? -10 : u.power) }); if (t) await g.destroy(t); } } };
	X[113204] = { play: async (g, c, x) => { await g.aoe(c, g.enemy(x.p).slice(), u => (1), "dmg"); } };
	X[113301] = { play: dmgAny(9) };
	X[113302] = { play: hazardCard("frost") };
	X[113305] = { play: hazardCard("fog") };
	X[113312] = { play: hazardCard("rain") };
	const clearSkies = async (g, c, x) => { await g.fx("weather", { name: "clear", side: x.p }); for (let r = 0; r < 3; r++) if (g.hazard(x.p, r)) { await g.aoe(c, g.rowCards(x.p, r).filter(u => u.power < u.base), u => (2), "boost"); await g.clearRow(x.p, r); } };
	X[113401] = { play: clearSkies };
	X[113303] = { play: async (g, c, x) => { const haz = [0, 1, 2].some(r => g.hazard(x.p, r)); const o = await choose(g, c, x.p, [{ de: "Klarer Himmel (eigene Hazards entfernen, beschädigte +2)", en: "Clear Skies" }, { de: "Zufällige Bronze-Einheit aus dem Deck spielen", en: "Play a random Bronze unit from your deck" }], haz ? 0 : 1); if (o.en.startsWith("Clear")) await clearSkies(g, c, x); else await fromDeck(g, c, x.p, d => d.color === "bronze" && unitDef(d), { random: true }); } };
	X[113307] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Resilienz umschalten", "Toggle Resilience"), score: u => (u.holder === x.p ? (u.res ? -5 : u.power) : (u.res ? u.power : -5)) }); if (t) { t.res = t.res ? false : "granted"; await g.fx("anims", { uids: [t.uid], name: "resilience" }); } } };
	X[113308] = { play: async (g, c) => { for (const u of g.lowest(g.all())) await g.destroy(u); } };
	X[113310] = { play: boostAny(10) };
	X[113311] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Mittelpunkt (3 benachbarte +3, 2 Rüstung)", "Center (3 adjacent +3, 2 Armor)"), score: u => (u.holder === x.p ? 1 + g.neighbors(u, 1).length : -10) }); if (!t) return; for (const u of [t].concat(g.neighbors(t, 1))) { await g.boost(u, 3, c); await g.armor(u, 2); } } };
	X[113319] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.units(0).concat(g.units(1)), { title: titleOf(g, c, "Sperre umschalten (Gegner: 4 Schaden)", "Toggle Lock (enemy: 4 damage)"), score: u => (u.holder === x.p ? (u.locked ? 5 : -10) : u.amb ? 9 : 4 + (g.fxOf(u).turnEnd || g.fxOf(u).on ? 4 : 0)) }); if (!t) return; await g.show(c, t, "util"); await g.lock(t); if (t.holder !== x.p) await g.damage(t, 4, c); } };
	X[113320] = { play: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Zurücksetzen und um 3 kräftigen", en: "Reset and Strengthen by 3" }, { de: "Zurücksetzen und um 3 schwächen", en: "Reset and Weaken by 3" }], 1); const str = o.en.includes("Strengthen"); const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, o.de, o.en), score: u => str ? (u.holder === x.p ? 3 + u.base - u.power : -10) : (u.holder === x.p ? -10 : 3 + u.power - u.base) }); if (!t) return; await g.show(c, t, str ? "str" : "weak", 3); await g.reset(t); if (str) await g.strengthen(t, 3); else await g.weaken(t, 3); } };
	X[113403] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Zurücksetzen und um 3 kräftigen", "Reset and Strengthen by 3"), score: g.boostScore(x.p) }); if (t) { await g.show(c, t, "str", 3); await g.reset(t); await g.strengthen(t, 3); } } };
	X[133301] = { play: async (g, c, x) => { const h = await g.target1(x.p, g.s.players[x.p].hand.filter(h => g.bs(h) && g.d(h).type !== "special"), { any: true, source: "hand", purpose: "pick", title: titleOf(g, c, "Handeinheit wählen (Grundstärke)", "Choose a unit in hand (base power)"), score: h => h.base }); if (h) await boostTo(g, c, x.p, g.all(), h.base); } };
	X[153301] = { play: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welcher Reihe 3 Schaden?", "3 damage to which row?", (s, r) => g.rowCards(s, r).reduce((a, u) => a + Math.min(3, u.power), 0) * (s === x.p ? -1 : 1)); await g.aoe(c, g.rowCards(o.side, o.r).slice(), u => (3), "dmg"); } };
	X[200008] = { play: async (g, c, x) => { for (const u of g.randOf(g.ally(x.p), 6)) await g.boost(u, 2, c); } };
	X[200009] = { play: async (g, c, x) => { for (const u of g.randOf(g.enemy(x.p), 6)) await g.damage(u, 2, c); } };
	X[200021] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p), { purpose: "destroyOwn", title: titleOf(g, c, "Verbündeten zerstören", "Destroy an ally"), score: u => (g.fxOf(u).deathwish ? 6 : 0) - u.power }); if (t) await g.destroy(t); await g.spawn(K(152406), x.p, null, null, x.p); } };
	X[200023] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Mittelpunkt (3 benachbarte: 4 Schaden)", "Center (4 damage to 3 adjacent)"), score: u => (u.holder === x.p ? -10 : Math.min(4, u.power) + g.neighbors(u, 1).length * 3) }); if (!t) return; const list = [t].concat(g.neighbors(t, 1)); await g.aoe(c, list, u => (4), "dmg"); } };
	X[200224] = { play: async (g, c, x) => { const n = 4 + g.s.players[x.p].grave.filter(d => d.key === c.key && d !== c).length; for (let r = 0; r < 3; r++) { const t = g.randOf(g.highest(g.rowCards(1 - x.p, r)))[0]; if (t) await g.damage(t, n, c); } } };
	X[200519] = { play: async (g, c, x) => { for (let r = 0; r < 3; r++) { const t = g.randOf(g.rowCards(x.p, r))[0]; if (t) await g.boost(t, 4, c); } } };
	X[201631] = { play: async (g, c, x) => { const f = g.s.players[x.p].faction; const keys = g.pool(d => d.color === "bronze" && unitDef(d) && d.faction === f && !d.spy); if (keys.length) await g.spawn(keys[g.rand(0, keys.length)], x.p, null, null, x.p); } };
	X[201647] = { play: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.enemy(x.p), 7); const l = t && g.pos(t); if (!l || l.r >= 2) return; if (g.full(l.side, l.r + 1)) await g.destroy(t); else await g.move(t, l.side, l.r + 1); } };
	X[201656] = { play: async (g, c, x) => { const h = await g.target1(x.p, g.s.players[x.p].hand.filter(h => g.bs(h) && g.d(h).type !== "special"), { any: true, source: "hand", purpose: "pick", title: titleOf(g, c, "Handeinheit wählen (Grundstärke)", "Choose a unit in hand (base power)"), score: h => h.base }); if (h) await dealTo(g, c, x.p, g.all(), h.base); } };
	X[201704] = { play: lookPlay(2, d => d.color === "bronze" && unitDef(d)) };
	X[201744] = { play: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Welcher Reihe 2 Schaden?", "2 damage to which row?", (s, r) => (g.rowCards(s, r).length * 2 + (g.rowFx(s, r) === "froth" || g.rowFx(s, r) === "fullmoon" ? 3 : 0)) * (s === x.p ? -1 : 1)); await g.aoe(c, g.rowCards(o.side, o.r).slice(), u => (2), "dmg"); const sp = g.rowFx(o.side, o.r); if (sp === "froth" || sp === "fullmoon") await g.clearRow(o.side, o.r, "boon"); } };
	X[201749] = { play: async (g, c, x) => { const r = await ownRow(g, c, x.p, "Goldener Schaum auf welche Reihe?", "Golden Froth on which row?", r => g.rowCards(x.p, r).length - (g.hazard(x.p, r) ? 5 : 0)); await g.applyRow(x.p, r, "froth", x.p); } };
	X[201753] = { play: async (g, c, x) => { const r = await g.chooseRow(x.p, x.p, g.L("Bauernmiliz: Reihe", "Peasant Militia: row")); for (let i = 0; i < 3; i++) await g.spawn(K(201677), x.p, r, undefined, x.p); } };
	X[201562] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.all(), { title: titleOf(g, c, "Heilen und um 6 kräftigen", "Heal and Strengthen by 6"), score: g.boostScore(x.p) }); if (t) { await g.show(c, t, "str", 6); await g.heal(t); await g.strengthen(t, 6); } } };

	// ================================================================ NILFGAARD
	X[200162] = { deploy: async (g, c, x) => { await extraPlay(g, c, x.p); const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.bs(u)), { title: titleOf(g, c, "Verbündeten auf die Hand zurück", "Return an ally to your hand"), score: u => (g.fxOf(u).deploy ? 6 : 0) + g.cardValue(g.d(u)) - u.power * 0.3 }); if (t) await g.returnToHand(x.p, t); } };
	X[200163] = { deploy: async (g, c, x) => { await revealAny(g, c, x.p, 4); } };
	X[200164] = { deploy: async (g, c, x) => { const pool = g.topCards(x.p, 3); if (!pool.length) return; const t = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "playUnit", title: titleOf(g, c, "Eine der obersten 3 spielen", "Play one of the top 3"), score: d => g.cardValue(g.d(d)) }); if (t) await g.playCard(x.p, t, { from: "deck" }); } };
	X[201580] = { deploy: async (g, c, x) => { const keys = Object.values(g.D).filter(d => d.type === "leader" && d.collectible).map(d => d.key); const opts = keys.map(k => { const t = g.newCard(k, x.p, true); g.s.limbo.push(t); return t; }); const pick = (await g.target(x.p, opts, { any: true, source: "create", purpose: "create", title: titleOf(g, c, "Anführer erschaffen (+2)", "Create a leader (+2)"), score: t => t.power }))[0] || opts[0]; for (const t of opts) g.s.limbo.splice(g.s.limbo.indexOf(t), 1); await g.playCard(x.p, pick, { from: "create", boost: 2 }); } };
	X[162101] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; const ts = await g.target(x.p, g.rowCards(l.side, l.r).filter(u => u !== c), { n: 2, min: 0, title: titleOf(g, c, "2 Einheiten sperren und aussaugen", "Lock and drain 2 units"), score: u => (u.holder === x.p ? -10 : u.power) }); for (const t of ts) { await g.show(c, t, "util"); await g.lock(t, true); } for (const t of ts) await g.drain(c, t, t.power); } };
	X[162102] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "4 Schaden (Spion: zerstören)", "4 damage (spy: destroy)"), score: u => u.spy ? u.power + 5 : g.dmgScore(4, x.p)(u) }); if (!t) return; if (t.spy) await g.destroy(t); else await g.damage(t, 4, c); } };
	X[162103] = { deploy: async (g, c, x) => { const n = await revealCards(g, c, x.p, 2); await revealOpp(g, x.p, n); } };
	X[162104] = { deploy: res(d => d.type === "leader") };
	X[162105] = { deploy: async (g, c, x) => { const opts = [{ de: "Verbündeten zerstören, oberste Deckkarte spielen", en: "Destroy an ally, play the top card" }]; if (g.truce()) opts.push({ de: "Waffenstillstand: Gegner zerstören", en: "Truce: destroy an enemy" }); const o = await choose(g, c, x.p, opts, opts.length - 1); if (o.en.startsWith("Destroy")) { const t = await g.target1(x.p, g.ally(x.p, c), { purpose: "destroyOwn", title: titleOf(g, c, "Verbündeten zerstören", "Destroy an ally"), score: u => -u.power }); if (t) await g.destroy(t); const top = g.topCard(x.p); if (top) await g.playCard(x.p, top, { from: "deck" }); } else { const t = await g.target1(x.p, g.enemy(x.p), { purpose: "destroyOp", title: titleOf(g, c, "Gegner zerstören", "Destroy an enemy"), score: u => u.power }); if (t) await g.destroy(t); const b = g.topCard(1 - x.p, d => d.color === "bronze"); if (b) { g.detach(b); b.rev = true; b.holder = 1 - x.p; g.s.players[1 - x.p].hand.push(b); await g.fx("draw", { p: 1 - x.p, n: 1 }); await g.log(g.name(1 - x.p) + g.L(" zieht eine aufgedeckte Bronzekarte: ", " draws a revealed Bronze card: ") + g.d(b).name); await g.emit("drawn", { card: b, p: 1 - x.p }); await g.emit("revealed", { card: b, p: x.p, owner: 1 - x.p }); } else await g.log(g.L("Vilgefortz: Keine Bronzekarte mehr im Deck von ", "Vilgefortz: no Bronze card left in the deck of ") + g.name(1 - x.p)); } } };
	X[162106] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const t = await g.target1(x.p, uniq(g, pl.deck.slice()), { any: true, source: "deck", purpose: "toHand", title: titleOf(g, c, "Karte nach oben legen", "Move a card to the top"), score: d => g.cardValue(g.d(d)) }); if (!t) return; g.detach(t); pl.deck.push(t); t.knownTop = x.p; if (g.d(t).type !== "special" && !g.d(t).spy) t.power += 5; await g.fx("update"); } };
	X[162107] = { deploy: async (g, c, x) => { if (!g.truce()) return; await g.boost(c, 15, c); const b = g.topCard(1 - x.p, d => d.color === "bronze"); if (b) { g.detach(b); b.rev = true; g.s.players[1 - x.p].hand.push(b); await g.fx("draw", { p: 1 - x.p, n: 1 }); await g.log(g.name(1 - x.p) + g.L(" zieht eine aufgedeckte Bronzekarte: ", " draws a revealed Bronze card: ") + g.d(b).name); await g.emit("drawn", { card: b, p: 1 - x.p }); } } };
	X[162108] = { deploy: async (g, c, x) => { const pl = g.s.players[1 - x.p]; const t = await g.target1(x.p, pl.deck.slice(), { any: true, source: "deck", purpose: "bottom", title: titleOf(g, c, "Gegnerische Deckkarte nach unten", "Move an enemy deck card to the bottom"), score: d => g.cardValue(g.d(d)) + (pl.deck.indexOf(d) > pl.deck.length - 4 ? 5 : 0) }); if (!t) return; g.detach(t); pl.deck.unshift(t); await g.fx("update"); } };
	X[163101] = { play: async (g, c, x) => { for (let i = 0; i < 2; i++) await dealTo(g, c, x.p, g.enemy(x.p), 8); } };
	X[200031] = { deploy: async (g, c, x) => { const h = await g.target1(x.p, g.s.players[x.p].hand.filter(h => !h.rev && g.d(h).type !== "special"), { any: true, source: "hand", purpose: "reveal", title: titleOf(g, c, "Eigene Einheit aufdecken", "Reveal one of your units"), score: h => h.base }); if (!h) return; await g.reveal(x.p, h); await dealTo(g, c, x.p, g.enemy(x.p), h.base); } };
	X[200032] = { deploy: playDeck(d => isBS(d) && d.spy && unitDef(d)) };
	X[200071] = { deploy: async (g, c, x) => { if (!g.truce()) return; const a = g.topCard(x.p), b = g.topCard(1 - x.p); const pool = [a, b].filter(Boolean); if (!pool.length) return; for (const d of pool) g.detach(d); for (const d of pool) g.s.limbo.push(d); const keep = await g.target1(x.p, pool, { any: true, source: "create", purpose: "toHand", title: titleOf(g, c, "Eine behalten, die andere dem Gegner geben", "Keep one, give the other"), score: d => g.cardValue(g.d(d)) }); for (const d of pool) g.s.limbo.splice(g.s.limbo.indexOf(d), 1); const other = pool.find(d => d !== keep); keep.holder = x.p; g.s.players[x.p].hand.push(keep); if (other) { other.holder = 1 - x.p; other.owner = 1 - x.p; g.s.players[1 - x.p].hand.push(other); } await g.fx("update"); await g.emit("drawn", { card: keep, p: x.p }); if (other) await g.emit("drawn", { card: other, p: 1 - x.p }); } };
	X[201601] = { deploy: async (g, c, x) => { const k = (g.s.lastSpell || [])[x.p]; if (k) await g.spawnSpecialOrUnit(x.p, k); } };
	X[201603] = { deploy: async (g, c, x) => { const leaders = g.enemy(x.p).filter(u => g.color(u) === "leader"); const o = await choose(g, c, x.p, [{ de: "Gegnerischen Anführer zerstören, +5", en: "Destroy an enemy Leader, +5" }, { de: "Taktik aus dem Deck spielen", en: "Play a Tactic from your deck" }], leaders.length ? 0 : 1); if (o.en.startsWith("Destroy")) { const t = await g.target1(x.p, leaders, { purpose: "destroyOp", title: o.de, score: u => u.power }); if (t) { await g.destroy(t); await g.boost(c, 5, c); } } else await fromDeck(g, c, x.p, d => isBS(d) && cat(d, "Tactic")); } };
	X[201780] = { deploy: res(d => isBS(d) && cat(d, "Soldier") && unitDef(d), { opp: true }) };
	X[162201] = { deploy: async (g, c, x) => { if (!g.truce()) return; await g.draw(x.p, 1); const b = g.topCard(1 - x.p); if (b) { await g.draw(1 - x.p, 1); await g.reveal(x.p, b); } } };
	X[162202] = { deploy: async (g, c, x) => { const pool = g.s.players[0].grave.concat(g.s.players[1].grave).filter(d => isBS(g.d(d))); const ts = await g.target(x.p, pool, { any: true, n: 2, min: 0, source: "grave", purpose: "toDeck", title: titleOf(g, c, "Bis zu 2 Karten ins Deck zurück", "Return up to 2 cards to their decks"), score: d => (g.ownerOf(d) === x.p ? g.cardValue(g.d(d)) : 5) }); for (const t of ts) if (g.locate(t.uid)) await g.toDeck(g.ownerOf(t), t); } };
	X[162203] = { deploy: async (g, c, x) => { const t = g.randOf(g.highest(g.s.players[1 - x.p].hand.filter(h => g.d(h).type !== "special")))[0]; if (!t) return; await g.reveal(x.p, t); await g.boost(c, t.power, c); } };
	X[162204] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Verbündeter: zurücksetzen +3 · Gegner: zurücksetzen −3", "Ally: reset +3 · Enemy: reset −3"), score: u => (u.holder === x.p ? 3 + u.base - u.power : 3 + u.power - u.base) }); if (!t) return; await g.show(c, t, t.holder === x.p ? "str" : "weak", 3); await g.reset(t); if (t.holder === x.p) await g.strengthen(t, 3); else await g.weaken(t, 3); } };
	X[162205] = { pos: true, deploy: async (g, c) => { const a = g.leftOf(c), b = g.rightOf(c); if (a && b) { await g.show(c, b, "util"); await g.setPower(b, a.power); } } };
	X[162206] = { deploy: async (g, c, x) => { const pool = g.enemy(x.p).concat(revealedOf(g, 1 - x.p)); const t = await g.target1(x.p, pool, { any: true, title: titleOf(g, c, "Alle Kopien aus dem Deck in den Friedhof", "Move all copies from the deck to the graveyard"), score: u => g.deckCards(1 - x.p, d => d.key === u.key).length * 5 + u.power * 0.1 }); if (!t) return; for (const d of g.deckCards(1 - x.p, dd => dd.key === t.key).slice()) { g.detach(d); g.s.players[1 - x.p].grave.push(d); } await g.fx("update"); } };
	X[162207] = { deploy: spawnOne([113302, 113401, 200009]) };
	X[162208] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.all().filter(u => u !== c), { n: 2, min: 0, title: titleOf(g, c, "Sperre umschalten (2)", "Toggle Lock (2)"), score: u => (u.holder === x.p ? (u.locked ? 5 : -10) : (g.fxOf(u).turnEnd || g.fxOf(u).on ? 6 : 1) + u.power * 0.1) }); for (const t of ts) { await g.show(c, t, "util"); await g.lock(t); } } };
	X[162209] = { deploy: async (g, c, x) => { const rv = revealedOf(g, 1 - x.p, d => d.type !== "special"); const o = rv.length ? await choose(g, c, x.p, [{ de: "7 Schaden an einen Gegner", en: "Deal 7 damage to an enemy" }, { de: "Aufgedeckte Einheit auf 1 setzen", en: "Set a revealed unit to 1" }], Math.max(...rv.map(h => h.power)) > 9 ? 1 : 0) : { en: "Deal" }; if (o.en.startsWith("Deal")) await dealTo(g, c, x.p, g.enemy(x.p), 7); else { const t = await g.target1(x.p, rv, { any: true, source: "hand", title: o.de, score: h => h.power }); if (t) t.power = 1; await g.fx("update"); } } };
	X[162210] = { single: true, deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const pool = g.topCards(x.p, 2); if (!pool.length) return; for (const d of pool) g.detach(d); for (const d of pool) g.s.limbo.push(d); const keep = await g.target1(x.p, pool, { any: true, source: "create", purpose: "toHand", title: titleOf(g, c, "Eine behalten, die andere unter das Deck", "Keep one, the other to the bottom"), score: d => g.cardValue(g.d(d)) }); for (const d of pool) g.s.limbo.splice(g.s.limbo.indexOf(d), 1); pl.hand.push(keep); keep.holder = x.p; const other = pool.find(d => d !== keep); if (other) pl.deck.unshift(other); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: keep, p: x.p }); } };
	X[162211] = { deploy: async (g, c, x) => { const t = g.topCard(x.p, d => isBS(d) && unitDef(d) && !d.spy); if (t) await g.playCard(x.p, t, { from: "deck", boost: 10 }); } };
	X[162212] = { deploy: async (g, c) => { }, turnStart: async (g, c) => { if (c.spy) await g.boost(c, 1, c); }, on: { pass: async (g, c, x) => { if (c.spy && x.p === c.holder) { const l = g.pos(c); if (l) await g.move(c, 1 - l.side, l.r); } } }, deathwish: async (g, c, x) => { const t = g.randOf(g.lowest(g.rowCards(x.side, x.r)))[0]; if (t) await g.destroy(t); } };
	X[162213] = { deploy: spawnOne([162315, 200115, 162314]) };
	X[162401] = { deploy: async (g, c, x) => { g.s.players[1 - x.p].deck.push(g.newCard(K(200219), 1 - x.p)); await g.fx("update"); } };
	X[163201] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p).filter(u => g.neighbors(u, 1).length), { title: titleOf(g, c, "Gegner wählen (duelliert seinen Nachbarn)", "Choose an enemy (duels a neighbor)"), score: u => u.power }); if (!t) return; const n = g.neighbors(t, 1).sort((a, b) => b.power - a.power)[0]; if (n) await g.duel(t, n); } };
	X[200041] = { deploy: async (g, c, x) => { const l = g.pos(c); for (const u of g.enemy(x.p).slice()) if (c.wasRev || !l || g.pos(u).r !== l.r) await g.damage(u, 1, c); } };
	X[200050] = { deploy: createOf(d => d.color === "bronze" && d.faction === "nilfgaard" && cat(d, "Soldier") && unitDef(d)) };
	X[200227] = { deploy: async (g, c, x) => { for (const side of [0, 1]) for (const h of g.s.players[side].hand.filter(h => h.rev)) { h.rev = false; if (g.d(h).type === "special") continue; if (side === x.p) h.power += 2; else h.power = Math.max(1, h.power - 2); } await g.fx("update"); } };
	X[201583] = { play: createOf(d => isBS(d) && d.faction === "nilfgaard") };
	X[201662] = { play: async (g, c, x) => { const neut = g.all().filter(u => g.bs(u) && g.d(u).faction === "neutral"); const o = await choose(g, c, x.p, [{ de: "2 Schaden an Gegner + alle mit gleicher Kategorie", en: "2 damage to an enemy and all sharing categories" }, { de: "Neutrale B/S-Einheit zerstören", en: "Destroy a B/S Neutral unit" }], neut.some(u => u.holder !== x.p && u.power > 6) ? 1 : 0); if (o.en.startsWith("Destroy")) { const t = await g.target1(x.p, neut, { purpose: "destroyOp", title: o.de, score: u => (u.holder === x.p ? -10 : u.power) }); if (t) await g.destroy(t); return; } const t = await g.target1(x.p, g.enemy(x.p), { title: o.de, score: u => g.all().filter(v => v !== u && g.cats(v).some(k => g.cats(u).includes(k))).reduce((a, v) => a + (v.holder === x.p ? -2 : 2), 2) }); if (!t) return; const list = [t].concat(g.all().filter(v => v !== t && g.cats(v).some(k => g.cats(t).includes(k)))); await g.aoe(c, list, u => (2), "dmg"); } };
	X[201713] = { play: X[201662].play };
	X[201664] = { deploy: playDeck(d => d.color === "bronze" && cat(d, "Machine") && unitDef(d)) };
	X[201699] = { play: playDeck(d => isBS(d) && cat(d, "Officer") && unitDef(d), { boost: 1 }) };
	X[122403] = { deploy: lookPlay(2, d => d.color === "bronze" && cat(d, "Alchemy")) };
	X[132407] = { anywhere: true, on: { revealed: async (g, c, x) => { if (g.locate(c.uid).zone !== "deck" || x.p !== c.holder || x.owner === c.holder) return; await g.summon(c, c.holder); } } };
	X[162301] = { anywhere: true, on: { revealed: async (g, c, x) => { if (x.card !== c || g.locate(c.uid).zone !== "hand") return; const p = c.holder; g.s.players[p].hand.splice(g.s.players[p].hand.indexOf(c), 1); delete c.rev; await g.playCard(p, c, { from: "hand", random: true }); await g.draw(p, 1); } } };
	X[162302] = { deploy: async (g, c, x) => { const r = await enemyRow(g, c, x.p, "Kadaver auf welche Reihe?", "Carcass on which row?", r => g.rowCards(1 - x.p, r).length); await g.spawn(K(162402), 1 - x.p, r, undefined, x.p); } };
	X[162402] = { deploy: async (g, c) => { c.tmr = 2; c.spy = true; }, timer: async (g, c) => { const l = g.pos(c); if (!l) return; for (const u of g.lowest(g.rowCards(l.side, l.r).filter(u => u !== c))) await g.destroy(u); c.st = 1; }, turnEnd: async (g, c) => { if (c.st) await g.banish(c); } };
	X[162303] = { deploy: async (g, c, x) => { const pool = revealedOf(g, 0, d => isBS(d) && d.type !== "special").concat(revealedOf(g, 1, d => isBS(d) && d.type !== "special")); const t = g.randOf(g.highest(pool.map(h => Object.assign({}, h, { power: h.base }))))[0]; if (t) await g.boost(c, t.base, c); } };
	X[162304] = { deploy: res(d => d.color === "bronze" && unitDef(d), { opp: true }) };
	X[162305] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "3 Schaden (Spion: 6)", "3 damage (spy: 6)"), score: u => g.dmgScore(u.spy ? 6 : 3, x.p)(u) }); if (t) await g.damage(t, t.spy ? 6 : 3, c); } };
	X[162306] = { deploy: dmgEnemy(5), revealed: true, anywhere: true, on: { revealed: async (g, c, x) => { if (x.card !== c) return; const t = g.randOf(g.highest(g.enemy(c.holder)))[0]; if (t) await g.damage(t, 5, c); } } };
	X[162307] = { deploy: async (g, c, x) => { await g.boost(c, 2 * g.enemy(x.p).filter(u => u.spy).length, c); }, on: { appear: async (g, c, x) => { if (x.side !== c.holder && x.card.spy) await g.boost(c, 2, c); }, spyOn: async (g, c, x) => { if (x.side !== c.holder) await g.boost(c, 2, c); } } };
	X[162308] = { deploy: dmgEnemy(2), on: { appear: async (g, c, x) => { if (x.side !== c.holder && x.card.spy && g.s.cur === c.holder) c.st = (c.st || 0) + 1; }, spyOn: async (g, c, x) => { if (x.side !== c.holder && g.s.cur === c.holder) c.st = (c.st || 0) + 1; } }, turnEnd: async (g, c) => { const n = c.st || 0; c.st = 0; for (let i = 0; i < n; i++) { const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 2, c); } } };
	X[162309] = { deploy: async (g, c, x) => { const l = g.pos(c); if (l) await g.clearRow(l.side, l.r); const pool = g.ally(x.p, c).concat(revealedOf(g, x.p, d => d.type !== "special")); const t = await g.target1(x.p, pool, { any: true, title: titleOf(g, c, "Um 3 verbessern", "Boost by 3"), score: () => 1 }); if (t) await g.boost(t, 3, c); } };
	X[162310] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u.spy), { title: titleOf(g, c, "7 Schaden an einen Spion", "7 damage to a spy"), score: u => (u.holder === x.p ? 2 : 8) + (u.power + u.armor <= 7 ? 5 : 0) }); if (!t) return; await g.damage(t, 7, c); if (!g.onBoard(t)) await g.strengthen(c, 4, c); } };
	X[162311] = { deploy: summonCopies(null) };
	X[162312] = { on: { drawn: async (g, c) => { await g.boost(c, 1, c); } } };
	X[162313] = { deploy: boostAlly(5) };
	X[162314] = { deploy: lookPlay(2, d => d.color === "bronze" && unitDef(d)) };
	X[162315] = { deploy: async (g, c, x) => { await boostTo(g, c, x.p, g.ally(x.p), 12); } };
	X[162316] = { deploy: async (g, c, x) => { await revealAny(g, c, x.p, 2); } };
	X[162317] = { deploy: async (g, c, x) => { const t = g.randOf(g.enemy(x.p))[0]; if (t) await g.damage(t, 2, c); }, on: { revealed: async (g, c, x) => { if (x.p !== c.holder) return; const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 2, c); } } };
	X[162318] = { deploy: async (g, c, x) => { const h = g.s.players[x.p].hand.filter(h => !h.rev); const pr = ["bronze", "silver", "gold"].map(k => h.filter(z => g.color(z) === k)).find(a => a.length); if (pr) await g.reveal(x.p, g.randOf(pr)[0]); } };
	X[200044] = { deploy: playDeck(d => d.color === "bronze" && cat(d, "Item"), { random: true }) };
	X[200115] = { pos: true, deploy: async (g, c) => { const t = g.leftOf(c); if (t && !t.amb) await g.damage(t, 10, c); } };
	X[200118] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Spionagestatus umschalten", "Toggle Spying"), score: u => (u.holder === x.p ? (u.spy ? 2 : -2) : (u.spy ? -1 : 1 + u.power * 0.01)) }); if (t) { await g.show(c, t, "util"); await g.toggleSpy(t); } } };
	X[200124] = { deploy: async (g, c, x) => { const n = g.startingDeck(x.p).filter(k => g.d({ key: k }).cats.includes("Alchemy")).length; if (n) await dealTo(g, c, x.p, g.all().filter(u => u !== c), n); } };
	X[200294] = { on: { played: async (g, c, x) => { if (x.p !== c.holder || x.card === c || !g.is(x.card, "Soldier")) return; const t = g.randOf(g.ally(c.holder, c))[0] && await g.target1(c.holder, g.ally(c.holder, c), { title: titleOf(g, c, "Verbündeten um 2 verbessern", "Boost an ally by 2"), score: g.boostScore(c.holder) }); if (t) await g.boost(t, 2, c); } } };
	X[200296] = { on: { appear: async (g, c, x) => { if (x.card !== c && x.side === c.holder) await g.boost(c, 1, c); } } };
	X[200518] = { deploy: async (g, c, x) => { const pool = revealedOf(g, 0, d => d.type !== "special").concat(revealedOf(g, 1, d => d.type !== "special")); const t = await g.target1(x.p, pool, { any: true, source: "hand", title: titleOf(g, c, "Stärke tauschen", "Switch power"), score: h => h.power }); if (!t) return; const a = c.power; await g.setPower(c, t.power); t.power = a; await g.fx("update"); } };
	X[201609] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p).filter(u => g.color(u) === "bronze" && u.power <= 3), { title: titleOf(g, c, "Bezaubern (≤3)", "Charm (≤3)"), score: u => u.power }); if (t) { await g.show(c, t, "util"); await g.charm(t); } } };
	X[201610] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; for (let r = 0; r < 3; r++) if (r !== l.r) await g.spawn(c.key, l.side, r, undefined, x.p, { deploy: false, doomed: true }); } };
	X[201612] = { deploy: async (g, c, x) => { const a = await g.target1(x.p, g.ally(x.p, c).filter(u => u.power > 1), { title: titleOf(g, c, "Verbündeten auf 1 setzen", "Set an ally to 1"), score: u => u.power - g.cardValue(g.d(u)) * 0.3 }); if (!a) return; const lost = a.power - 1; await g.show(c, a, "util"); await g.setPower(a, 1); await dealTo(g, c, x.p, g.enemy(x.p), lost); } };
	X[201616] = { deploy: async (g, c, x) => { const pool = revealedOf(g, 0).concat(revealedOf(g, 1)); const ts = await g.target(x.p, pool, { any: true, n: 2, min: 0, source: "hand", title: titleOf(g, c, "2 Karten verdecken", "Conceal 2 cards"), score: h => (h.holder === x.p ? 2 : -1) }); for (const h of ts) h.rev = false; await g.fx("update"); } };
	X[201617] = { deploy: async (g, c, x) => { await fromDeck(g, c, x.p, d => d.color === "bronze" && cat(d, "Soldier") && unitDef(d) && d.key !== c.key, { random: true }); } };
	X[201619] = { play: res((d, u) => d.color === "bronze" && unitDef(d) && u.power <= 5) };
	X[201661] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.is(u, "Soldier")), { title: titleOf(g, c, "Alle Kopien um 2 verbessern", "Boost all copies by 2"), score: u => g.ally(x.p).filter(v => v.key === u.key).length }); if (!t) return; await g.aoe(c, g.ally(x.p).filter(v => v.key === t.key), u => (2), "boost"); } };

	// ================================================================ NÖRDLICHE KÖNIGREICHE
	X[200168] = { deploy: async (g, c, x) => { await boostEverywhere(g, c, x.p, (d, u) => !d.spy, 1); } };
	X[200169] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.all().filter(u => u !== c), { n: 2, min: 0, title: titleOf(g, c, "Sperre umschalten (Gegner: 4 Schaden)", "Toggle Lock (enemies: 4 damage)"), score: u => (u.holder === x.p ? (u.locked ? 4 : -10) : 4 + (g.fxOf(u).turnEnd || g.fxOf(u).on ? 4 : 0)) }); for (const t of ts) { await g.show(c, t, "util"); await g.lock(t); if (t.holder !== x.p) await g.damage(t, 4, c); } } };
	X[200170] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze" && (g.is(u, "Machine") || g.is(u, "Kaedwen"))), { title: titleOf(g, c, "Alle Kopien aus dem Deck spielen", "Play all copies from your deck"), score: u => g.deckCards(x.p, d => d.key === u.key).length * 10 + g.cardValue(g.d(u)) }); if (!t) return; for (const d of g.deckCards(x.p, dd => dd.key === t.key).slice()) await g.playCard(x.p, d, { from: "deck" }); } };
	X[201595] = { deploy: createOf(d => isBS(d) && cat(d, "Cursed") && unitDef(d)) };
	X[122101] = { anywhere: true, on: { destroyed: async (g, c, x) => { if (x.side === c.holder) return; const z = g.locate(c.uid); if (!z || z.zone === "grave") return; if (z.zone === "row") await g.boost(c, 1, c); else c.power++; } } };
	X[122102] = { deploy: dmgEnemy(7), gameStart: async (g, c, x) => { g.insertRandom(x.p, g.newCard(K(122311), x.p)); } };
	X[122103] = { deploy: playDeck(d => isBS(d) && cat(d, "Tactic")) };
	X[122104] = { deploy: async (g, c, x) => { let last = await dealTo(g, c, x.p, g.enemy(x.p), 5); for (const n of [4, 3, 2, 1]) { const pool = g.enemy(x.p).filter(u => u !== last); const t = g.randOf(pool)[0]; if (!t) break; await g.damage(t, n, c); last = t; } } };
	X[122105] = { deploy: async (g, c, x) => { for (let i = 0; i < 2; i++) { const t = g.topCard(x.p); if (t) await g.playCard(x.p, t, { from: "deck" }); } } };
	X[122106] = { deploy: res(d => isBS(d) && unitDef(d) && !cat(d, "Cursed"), { armor: 2 }) };
	X[122108] = { deploy: spawnOne([113301, 113311, 200023]) };
	X[122201] = { deploy: async (g, c, x) => { const pool = g.deckCards(x.p, d => d.type !== "special"); const ts = await g.target(x.p, uniq(g, pool), { any: true, n: 3, min: 0, source: "deck", title: titleOf(g, c, "3 Einheiten im Deck um 2 verbessern", "Boost 3 units in your deck by 2"), score: d => g.cardValue(g.d(d)) }); for (const t of ts) t.power += 2; await g.fx("update"); } };
	X[122202] = { deploy: async (g, c, x) => { for (const u of g.randOf(g.ally(x.p, c), 5)) await g.boost(u, 3, c); } };
	X[201618] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Duell", "Duel"), score: u => u.power < c.power + c.armor ? u.power + 5 : -5 }); if (t) await g.duel(c, t); } };
	X[201620] = { deploy: async (g, c, x) => { for (const u of g.enemy(x.p).slice()) { const l = g.pos(u); await g.damage(u, 1, c); if (l && !g.onBoard(u)) await g.applyRow(l.side, l.r, "ragh", x.p); } } };
	X[201621] = { deploy: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Alchemie-Karte erschaffen", en: "Create an Alchemy card" }, { de: "Gegenstand aus dem Deck spielen", en: "Play an Item from your deck" }], g.deckCards(x.p, d => isBS(d) && cat(d, "Item")).length ? 1 : 0); if (o.en.startsWith("Create")) await g.create(x.p, g.pool(d => isBS(d) && cat(d, "Alchemy"))); else await fromDeck(g, c, x.p, d => isBS(d) && cat(d, "Item")); } };
	X[201777] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.units(1 - x.p).filter(u => u.amb), { any: true, purpose: "destroyOp", title: titleOf(g, c, "Verdeckten Überfall zerstören", "Destroy a face-down Ambush"), score: u => u.power }); if (t) { t.amb = false; await g.destroy(t, { noDw: false }); } } };
	X[122203] = { single: true, deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const pool = g.topCards(x.p, 2); if (!pool.length) return; for (const d of pool) g.detach(d); for (const d of pool) g.s.limbo.push(d); const keep = await g.target1(x.p, pool, { any: true, source: "create", purpose: "toHand", title: titleOf(g, c, "Eine behalten, die andere zurück ins Deck", "Keep one, return the other"), score: d => g.cardValue(g.d(d)) }); for (const d of pool) g.s.limbo.splice(g.s.limbo.indexOf(d), 1); pl.hand.push(keep); keep.holder = x.p; const other = pool.find(d => d !== keep); if (other) g.insertRandom(x.p, other); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: keep, p: x.p }); } };
	X[122204] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.s.players[x.p].hand.slice(), { any: true, n: 2, min: 0, source: "hand", purpose: "redraw", title: titleOf(g, c, "Bis zu 2 Karten tauschen", "Swap up to 2 cards"), score: h => 9 - g.cardValue(g.d(h)) }); for (const h of ts) await g.swap(x.p, h); } };
	X[122205] = { deploy: async (g, c, x) => {
		const pool = g.s.players[x.p].hand.filter(h => g.bs(h) && g.d(h).type === "special");
		const t = await g.target1(x.p, pool, { any: true, source: "hand", purpose: "playNow", title: titleOf(g, c, "Spezialkarte aus der Hand spielen", "Play a special card from your hand"), score: h => g.cardValue(g.d(h)) });
		if (t) await g.playCard(x.p, t, { from: "hand" });
		await g.draw(x.p, 1);
	} };
	X[122206] = { deathwish: async (g, c, x) => { const units = g.rowCards(x.side, x.r); const lo = g.lowest(units)[0]; if (!lo) return; await g.showAll(c, units.filter(u => u.power !== lo.power), "util"); for (const u of units.slice()) if (u.power !== lo.power) await g.setPower(u, lo.power); } };
	X[122207] = { deploy: spawnOne([113312, 113401, 113301]) };
	X[122208] = { deploy: async (g, c, x) => { const t = g.topCard(x.p, d => isBS(d) && unitDef(d) && !d.spy); if (!t) return; await g.playCard(x.p, t, { from: "deck" }); if (g.onBoard(t)) { await g.show(c, t, "armor", 5); await g.armor(t, 5); } } };
	X[122210] = { deploy: async (g, c, x) => { for (const p of [x.p, 1 - x.p]) { const t = g.randOf(g.lowest(g.units(p, true).filter(u => g.bs(u) && u !== c)))[0]; if (t) await g.toDeck(g.ownerOf(t), t); } } };
	X[122211] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Zurücksetzen und Sperre umschalten", "Reset and toggle Lock"), score: u => (u.holder === x.p ? -10 : u.power - u.base + (g.fxOf(u).turnEnd || g.fxOf(u).on ? 5 : 0)) }); if (!t) return; await g.show(c, t, "util"); await g.reset(t); await g.lock(t); } };
	X[122212] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.s.players[x.p].grave.filter(d => isBS(g.d(d)) && g.d(d).type !== "special"), { any: true, n: 3, min: 0, source: "grave", purpose: "toDeck", title: titleOf(g, c, "Bis zu 3 Einheiten zurück ins Deck", "Return up to 3 units to your deck"), score: d => g.cardValue(g.d(d)) }); for (const t of ts) if (g.locate(t.uid)) await g.toDeck(x.p, t); } };
	X[122213] = { value: () => 2, turnStart: async (g, c) => { const l = g.pos(c); const rows = [0, 1, 2].filter(r => r !== l.r && !g.full(l.side, r)); if (rows.length) await g.move(c, l.side, rows[g.rand(0, rows.length)]); const l2 = g.pos(c); if (!l2) return; await g.aoe(c, g.rowCards(l2.side, l2.r).filter(u => u !== c), u => (1), "boost"); } };
	X[122401] = { deploy: summonCopies([122402]) };
	X[122402] = { deploy: summonCopies([122401]) };
	X[123201] = { play: playDeck(d => isBS(d) && unitDef(d) && (cat(d, "Soldier") || cat(d, "Machine") || cat(d, "Officer") || cat(d, "Support"))) };
	X[200088] = { deploy: async (g, c, x) => { let n = 0; for (const d of g.s.players[x.p].deck) if (d.power > d.base) { n += d.power - d.base; d.power = d.base; } if (n) await g.boost(c, n, c); } };
	X[200098] = { deploy: async (g, c) => {
		const hit = g.all().filter(u => u !== c && u.armor > 0);
		const n = hit.reduce((a, u) => a + u.armor, 0);
		for (const u of hit) u.armor = 0;
		await g.fx("update");
		for (const u of hit) if (g.onBoard(u)) await g.emit("armorBroken", { card: u });
		if (n) await g.boost(c, Math.ceil(n / 2), c);
	} };
	X[200529] = { grave: true, graveTurnEnd: async (g, c, x) => { if (g.ownerOf(c) !== x.p) return; await g.resurrect(x.p, c, { random: true, power: 1, deploy: false }); if (g.onBoard(c)) c.power = 1; } };
	X[201582] = { play: createOf(d => isBS(d) && d.faction === "realms") };
	X[201648] = { play: async (g, c, x) => { const cursed = g.enemy(x.p).filter(u => g.bs(u) && g.is(u, "Cursed")); const o = await choose(g, c, x.p, [{ de: "Verfluchten Gegner zerstören", en: "Destroy a Cursed enemy" }, { de: "9 Schaden (zerstört: verbannen)", en: "9 damage (destroyed: banish)" }], cursed.length ? 0 : 1); if (o.en.startsWith("Destroy")) { const t = await g.target1(x.p, cursed, { purpose: "destroyOp", title: o.de, score: u => u.power }); if (t) await g.destroy(t); } else { const t = await dealTo(g, c, x.p, g.all(), 9); if (t && !g.onBoard(t) && g.locate(t.uid)) g.toBanish(t); } } };
	X[201650] = { deploy: res(d => d.color === "bronze" && cat(d, "Cursed") && unitDef(d)) };
	X[201711] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p).filter(u => g.bs(u) && g.is(u, "Cursed")), { purpose: "destroyOp", title: titleOf(g, c, "Verfluchten Gegner zerstören", "Destroy a Cursed enemy"), score: u => u.power }); if (t) await g.destroy(t); } };
	const pride = async (g, c, p) => { const t = await dealTo(g, c, p, g.enemy(p), 2); const l = t && g.pos(t); if (l && l.r < 2) await g.move(t, l.side, l.r + 1); };
	X[201748] = { pos: true, deploy: async (g, c, x) => { await pride(g, c, x.p); for (let i = 0; i < x.crewed; i++) await pride(g, c, x.p); } };
	X[122214] = { deploy: async (g, c) => { const l = g.pos(c); if (l) await g.clearRow(l.side, l.r); } };
	const ballista = async (g, c, p) => { const t = await dealTo(g, c, p, g.enemy(p), 1); if (!t) return; const v = t.power + 1; for (const u of g.randOf(g.enemy(p).filter(u => u !== t && u.power === v), 4)) await g.damage(u, 1, c); };
	X[122301] = { pos: true, deploy: async (g, c, x) => { await ballista(g, c, x.p); for (let i = 0; i < x.crewed; i++) await ballista(g, c, x.p); } };
	X[122302] = { pos: true, deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.enemy(x.p), 2); for (let i = 0; i < x.crewed; i++) await dealTo(g, c, x.p, g.enemy(x.p), 2); } };
	X[122303] = { pos: true, deploy: async (g, c, x) => { const n = 1 + (x.crewed || 0); const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Mittelpunkt (3 benachbarte Gegner)", "Center (3 adjacent enemies)"), score: u => 1 + g.neighbors(u, 1).length }); if (!t) return; await g.aoe(c, [t].concat(g.neighbors(t, 1)), u => (n), "dmg"); } };
	X[122304] = { pos: true, deploy: async (g, c, x) => { await g.boost(c, 2 * (1 + (x.crewed || 0)), c); } };
	// Haudegen-Jäger: Einsatz verbessert alle Kopien (auch sich selbst) um 1. Jeder Jäger auf dem Feld wiederholt das, wenn eine weitere Kopie erscheint.
	X[122306] = { deploy: async (g, c, x) => { await boostEverywhere(g, c, x.p, d => d.key === c.key, 1); await g.boost(c, 1, c); }, on: { appear: async (g, c, x) => { if (x.card === c || x.card.key !== c.key || x.side !== c.holder || x.card.amb) return; await boostEverywhere(g, c, c.holder, d => d.key === c.key, 1); await g.boost(c, 1, c); } } };
	X[122307] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze" && u.key !== c.key && g.deckCards(x.p, d => d.key === u.key).length), { title: titleOf(g, c, "Kopie aus dem Deck spielen", "Play a copy from your deck"), score: u => g.cardValue(g.d(u)) }); if (!t) return; const d = g.deckCards(x.p, dd => dd.key === t.key)[0]; if (d) await g.playCard(x.p, d, { from: "deck" }); } };
	X[122308] = { value: () => 2, turnEnd: async (g, c) => { if (!c.armor) { await g.boost(c, 2, c); await g.armor(c, 2); } } };
	X[122309] = { on: { appear: async (g, c, x) => { if (x.card === c || x.side !== c.holder) return; await g.boost(x.card, 1, c); if (g.is(x.card, "Machine")) await g.armor(x.card, 1); } } };
	X[122310] = { deploy: async (g, c, x) => { const v = c.power; await boostEverywhere(g, c, x.p, (d, u) => d.cats.includes("Temeria") && !d.spy && u.power === v, 1); } };
	X[122311] = { anywhere: true, on: { played: async (g, c, x) => { if (g.locate(c.uid).zone !== "deck" || x.p !== c.holder || x.card.key === c.key || !g.is(x.card, "Temeria") || x.card.power !== c.power) return; await g.summon(c, c.holder); } } };
	X[122312] = { deploy: async (g, c, x) => { await g.aoe(c, g.ally(x.p, c).filter(u => g.is(u, "Soldier")), u => (1), "boost"); } };
	X[122313] = { deckTurnStart: async (g, c, x) => { if (g.total(1 - x.p) - g.total(x.p) > 25 && g.locate(c.uid).zone === "deck") await g.summon(c, x.p); } };
	X[122314] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u.armor > 0 && u !== c), { title: titleOf(g, c, "Rüstung zerstören", "Destroy Armor"), score: u => (u.holder === x.p ? 0 : 3) + u.armor }); if (!t) return; const a = t.armor; t.armor = 0; await g.emit("armorBroken", { card: t }); await g.boost(c, a, c); } };
	X[122315] = { value: () => 2, turnEnd: async (g, c) => { const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 1, c); } };
	X[122316] = { deploy: summonCopies(null) };
	X[122317] = { on: { armorBroken: async (g, c, x) => { if (x.card === c) await g.boost(c, 5, c); } } };
	X[122318] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.bs(u) && g.is(u, "Machine")), { title: titleOf(g, c, "Maschine heilen und Fähigkeit wiederholen", "Heal a Machine and repeat its ability"), score: u => (g.fxOf(u).deploy ? 5 : 0) + u.base - u.power }); if (!t) return; await g.show(c, t, "heal", Math.max(0, t.base - t.power)); await g.heal(t); const f = g.fxOf(t); if (f.deploy && !t.locked) await f.deploy(g, t, { p: x.p, side: t.holder, from: "repeat", crewed: g.d(t).crewed ? g.crewed(t) : 0 }); } };
	X[123301] = { value: () => 2, turnEnd: async (g, c) => { if (c.armor > 0) await g.aoe(c, g.neighbors(c, 1), u => (1), "boost"); } };
	X[200033] = { deploy: playDeck(d => d.color === "bronze" && cat(d, "Hazard"), { random: true }) };
	X[200048] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const h = await g.target1(x.p, pl.hand.slice(), { any: true, source: "hand", purpose: "redraw", title: titleOf(g, c, "Handkarte tauschen", "Swap a card in hand"), score: h => 9 - g.cardValue(g.d(h)) }); if (!h) return; const d = await g.target1(x.p, uniq(g, g.deckCards(x.p, dd => dd.color === "bronze" && dd.type === "special")), { any: true, source: "deck", purpose: "toHand", title: titleOf(g, c, "Bronze-Spezialkarte nehmen", "Take a Bronze special card"), score: z => g.cardValue(g.d(z)) }); if (!d) return; g.detach(h); g.insertRandom(x.p, h); g.detach(d); pl.hand.push(d); await g.fx("update"); await g.emit("returned", { card: h, p: x.p }); await g.emit("drawn", { card: d, p: x.p }); } };
	X[200049] = { pos: true, deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.enemy(x.p), 3 + (x.crewed || 0)); if (t && !g.onBoard(t)) await dealTo(g, c, x.p, g.enemy(x.p), 3); } };
	X[200132] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Einheit zurücksetzen", "Reset a unit"), score: u => (g.is(u, "Mage") ? 5 : 0) + (u.holder === x.p ? u.base - u.power : u.power - u.base) }); if (!t) return; const mage = g.is(t, "Mage"); await g.show(c, t, "util"); await g.reset(t); if (mage) { const d = g.deckCards(x.p, dd => dd.key === c.key)[0]; if (d) await g.playCard(x.p, d, { from: "deck" }); } } };
	X[200234] = { pos: true, deploy: async (g, c, x) => { let l = g.pos(c); if (!l) return; await g.spawn(K(200302), l.side, l.r, l.i, x.p); l = g.pos(c); if (l) await g.spawn(K(200303), l.side, l.r, l.i + 1, x.p); } };
	X[200299] = { deploy: boostAlly(6) };
	X[200540] = { deploy: dmgEnemy(4) };
	X[201622] = { deploy: async (g, c, x) => { if (x.from === "deck") await g.boost(c, 5, c); } };
	X[201624] = { deploy: async (g, c) => { c.st = 1; }, on: { special: async (g, c, x) => { if (!c.st || x.p !== c.holder || !(g.is(x.card, "Spell") || g.is(x.card, "Item"))) return; c.st = 0; const l = g.pos(c); if (l) await g.spawn(c.key, l.side, l.r, l.i + 1, c.holder, { deploy: false, doomed: true }); } } };
	X[201625] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.is(u, "Cursed")), { title: titleOf(g, c, "Verfluchten Verbündeten verwandeln", "Transform a Cursed ally"), score: u => g.d(c).base + 2 - u.power }); if (t) await g.transform(t, c.key); } };
	X[201628] = { deploy: lookPlay(2, d => d.color === "bronze" && (cat(d, "Spell") || cat(d, "Item"))) };
	X[201630] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; if (g.rowCards(l.side, l.r).some(u => u !== c && g.is(u, "Cursed"))) await dealTo(g, c, x.p, g.all().filter(u => u !== c), 7); } };
	X[201633] = { play: async (g, c, x) => { await dealTo(g, c, x.p, g.all(), 5); await g.spawn(K(201758), x.p, g.randomRow(x.p), undefined, x.p); } };
	X[201659] = { play: async (g, c, x) => { await g.aoe(c, g.ally(x.p).filter(u => g.is(u, "Machine")), u => (3), "boost"); } };

	// ================================================================ SCOIA'TAEL
	X[200165] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const h = await g.target1(x.p, pl.hand.slice(), { any: true, source: "hand", purpose: "redraw", title: titleOf(g, c, "Handkarte tauschen", "Swap a card"), score: h => 9 - g.cardValue(g.d(h)) }); if (!h) return; const d = await g.target1(x.p, uniq(g, pl.deck.filter(z => z.key !== h.key)), { any: true, source: "deck", purpose: "toHand", title: titleOf(g, c, "Karte wählen (+3)", "Choose a card (+3)"), score: z => g.cardValue(g.d(z)) }); g.detach(h); g.insertRandom(x.p, h); if (d) { g.detach(d); if (g.d(d).type !== "special") d.power += 3; pl.hand.push(d); } await g.fx("update"); const f = g.fxOf(h); if (f.swapped) await f.swapped(g, h, { p: x.p }); await g.emit("returned", { card: h, p: x.p }); if (d) await g.emit("drawn", { card: d, p: x.p }); } };
	X[200166] = { deploy: res(d => isBS(d) && d.type === "special") };
	X[200167] = { deploy: playDeck(d => unitDef(d) && !d.spy && (d.color === "silver" || (d.color === "bronze" && cat(d, "Dwarf")))) };
	X[201589] = { deploy: createOf(d => d.color === "silver" && d.type === "special") };
	X[142101] = { deploy: async (g, c, x) => { const dw = g.ally(x.p, c).filter(u => g.is(u, "Dwarf")).length, el = g.ally(x.p, c).filter(u => g.is(u, "Elf")).length; if (dw) await g.boost(c, dw, c); for (let i = 0; i < el; i++) { const t = g.randOf(g.enemy(x.p))[0]; if (t) await g.damage(t, 1, c); } } };
	X[142102] = { deploy: playDeck(d => isBS(d) && !!d.fx.ambush) };
	X[142103] = { deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.enemy(x.p), 8); if (t && !g.onBoard(t)) { for (const h of g.s.players[x.p].hand) if (g.is(h, "Elf") && g.d(h).type !== "special") { h.power++; await g.emit("boosted", { card: h, n: 1, hand: true }); } await g.fx("update"); } } };
	X[142104] = { deploy: async (g, c, x) => { for (const p of [x.p, 1 - x.p]) { const t = g.randOf(g.highest(g.units(p, true).filter(u => g.bs(u) && u !== c)))[0]; if (t) await g.toDeck(g.ownerOf(t), t); } } };
	X[142105] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; const ts = await g.target(x.p, g.all().filter(u => u !== c), { n: 3, min: 0, title: titleOf(g, c, "3 Einheiten wählen", "Choose 3 units"), score: u => (u.holder === x.p ? 3 : Math.min(2, u.power) + 1) }); for (const t of ts) { if (t.holder === x.p) { await g.strengthen(t, 2, c); await g.move(t, x.p, l.r); } else { await g.damage(t, 2, c); if (g.onBoard(t)) await g.move(t, 1 - x.p, l.r); } } } };
	X[142106] = { deploy: res(d => isBS(d) && d.type === "special", { opp: true, banish: true }) };
	X[142107] = { deploy: async (g, c, x) => { const pool = uniq(g, g.deckCards(x.p, d => d.color === "bronze" && d.type === "special" && (cat(d, "Spell") || cat(d, "Boon") || cat(d, "Hazard")))); const t = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "playUnit", title: titleOf(g, c, "Zweimal spielen", "Play twice"), score: d => g.cardValue(g.d(d)) }); if (!t) return; await g.playSpecial(x.p, t, { from: "deck" }); const copy = g.newCard(t.key, x.p, true); await g.playSpecial(x.p, copy, { from: "spawn" }); } };
	X[142108] = { deploy: spawnOne([113309, 113308]) };
	X[200080] = { deploy: async (g, c, x) => { const v = (g.s.lastDwarf || [])[x.p]; if (v) await g.boost(c, v, c); } };
	X[200209] = { deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const ts = await g.target(x.p, pl.hand.slice(), { any: true, n: 2, min: 0, source: "hand", purpose: "redraw", title: titleOf(g, c, "Bis zu 2 Karten gegen Bronze tauschen", "Swap up to 2 cards for Bronze cards"), score: h => 9 - g.cardValue(g.d(h)) }); for (const h of ts) { const nc = g.randOf(pl.deck.filter(d => g.color(d) === "bronze"))[0]; if (!nc) break; g.detach(h); g.insertRandom(x.p, h); g.detach(nc); pl.hand.push(nc); await g.fx("update"); const f = g.fxOf(h); if (f.swapped) await f.swapped(g, h, { p: x.p }); await g.emit("returned", { card: h, p: x.p }); await g.emit("drawn", { card: nc, p: x.p }); } await g.fx("update"); } };
	const duelPair = async (g, c, p, sameRow) => { const a = await g.target1(p, g.enemy(p).filter(u => g.rowCards(u.holder, g.pos(u).r).length > 1), { title: titleOf(g, c, "Ersten Gegner wählen", "First enemy"), score: u => u.power }); if (!a) return; const la = g.pos(a); const pool = sameRow ? g.rowCards(la.side, la.r).filter(u => u !== a) : g.neighbors(a, 1); const b = await g.target1(p, pool, { title: titleOf(g, c, "Zweiten Gegner wählen", "Second enemy"), score: u => u.power }); if (b) await g.duel(a, b); };
	X[201611] = { deploy: async (g, c, x) => { await duelPair(g, c, x.p, true); } };
	X[201615] = { deploy: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Spezialkarte aus dem Deck spielen", en: "Play a special card from your deck" }, { de: "Silber-Elf erschaffen", en: "Create a Silver Elf" }], g.deckCards(x.p, d => isBS(d) && d.type === "special").length ? 0 : 1); if (o.en.startsWith("Play")) await fromDeck(g, c, x.p, d => isBS(d) && d.type === "special"); else await g.create(x.p, g.pool(d => d.color === "silver" && cat(d, "Elf") && unitDef(d))); } };
	X[201715] = { play: playDeck(d => isBS(d) && d.type === "special") };
	X[201779] = { ambush: true, on: { specialPre: async (g, c, x) => { if (!c.amb || x.p === c.holder) return; x.cancel.on = true; await g.flip(c); await g.log(g.L("Die Fähigkeit von ", "The ability of ") + nm(g, x.card) + g.L(" wird aufgehoben.", " is cancelled.")); } }, amb: "specialPre" };
	X[142201] = { deploy: async (g, c, x) => { await strengthenAll(g, c, x.p, d => cat(d, "Dwarf"), 1); } };
	X[142202] = { deploy: spawnOne([113305, 113401, 113301]) };
	X[142203] = { single: true, deploy: async (g, c, x) => { const pl = g.s.players[x.p]; const a = g.topCard(x.p, d => d.type === "special"), b = g.topCard(x.p, d => d.type !== "special"); const pool = [a, b].filter(Boolean); if (!pool.length) return; for (const d of pool) g.detach(d); for (const d of pool) g.s.limbo.push(d); const keep = await g.target1(x.p, pool, { any: true, source: "create", purpose: "toHand", title: titleOf(g, c, "Eine behalten, die andere zurück", "Keep one, return the other"), score: d => g.cardValue(g.d(d)) }); for (const d of pool) g.s.limbo.splice(g.s.limbo.indexOf(d), 1); pl.hand.push(keep); keep.holder = x.p; const other = pool.find(d => d !== keep); if (other) g.insertRandom(x.p, other); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: keep, p: x.p }); } };
	X[142204] = { ambush: true, amb: "pass", on: { pass: async (g, c, x) => { if (!c.amb || x.p === c.holder) return; await g.flip(c); await g.aoe(c, g.neighbors(c, 2), u => (2), "boost"); } } };
	X[142206] = { deploy: async (g, c, x) => { const l = g.pos(c); const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Sperre umschalten und heranziehen", "Toggle Lock and move here"), score: u => (u.holder === x.p ? (u.locked ? 5 : -5) : 3 + (g.fxOf(u).turnEnd || g.fxOf(u).on ? 4 : 0)) }); if (!t) return; await g.show(c, t, "util"); await g.lock(t); if (l) await g.move(t, t.holder, l.r); } };
	X[142207] = { deploy: playDeck(d => isBS(d) && cat(d, "Dwarf") && unitDef(d), { random: true, strengthen: 3 }) };
	X[142208] = { ambush: true, amb: "appear", on: { appear: async (g, c, x) => { if (!c.amb || x.side === c.holder || !["hand", "deck", "leader", "grave", "create"].includes(x.from)) return; await g.flip(c); await g.damage(x.card, 7, c); } } };
	X[142209] = { deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.all().filter(u => u !== c), c.power); if (t && !g.onBoard(t)) await boostEverywhere(g, c, x.p, d => cat(d, "Dryad") || !!d.fx.ambush, 1); } };
	X[142210] = { ambush: true, ambushInit: async (g, c) => { c.tmr = 2; }, timer: async (g, c) => { await g.flip(c); const t = g.randOf(g.highest(g.enemy(c.holder).filter(u => g.bs(u) && u.power <= 5)))[0]; if (t) { await g.show(c, t, "util"); await g.charm(t); } } };
	X[142211] = { anywhere: true, on: { turnEnd: async (g, c, x) => { const z = g.locate(c.uid).zone; if (z !== "deck" && z !== "hand") return; if (z === "hand") return; if (g.ally(c.holder).filter(u => g.is(u, "Elf")).length >= 5) await g.summon(c, c.holder); } } };
	X[142212] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; let n = 0; for (const u of g.rowCards(l.side, l.r).filter(u => u !== c).slice()) { const rows = [0, 1, 2].filter(r => r !== l.r && !g.full(l.side, r)); if (!rows.length) break; await g.move(u, l.side, rows[g.rand(0, rows.length)]); n++; } if (n) await g.boost(c, n, c); } };
	X[142213] = { on: { appear: async (g, c, x) => { if (x.card !== c && x.side === c.holder && g.is(x.card, "Dwarf")) await g.boost(c, 1, c); } } };
	X[142214] = { anywhere: true, on: { drawn: async (g, c, x) => { if (x.card === c) c.power += 2; }, returned: async (g, c, x) => { if (x.card === c) c.power += 2; } } };
	X[143201] = { play: playDeck(d => isBS(d) && d.type === "special") };
	X[200030] = { deploy: async (g, c, x) => { const o = await anyRow(g, c, x.p, "Enden welcher Reihe?", "Ends of which row?", (s, r) => { const u = g.rowCards(s, r); if (!u.length) return -99; const ends = u.length > 1 ? [u[0], u[u.length - 1]] : [u[0]]; return ends.reduce((a, v) => a + Math.min(6, v.power), 0) * (s === x.p ? -1 : 1); }); const u = g.rowCards(o.side, o.r).filter(z => z !== c); const ends = u.length > 1 ? [u[0], u[u.length - 1]] : u; for (const t of ends) await g.damage(t, 6, c); } };
	X[200228] = { play: hazardCard("pit") };
	X[200520] = { deploy: async (g, c, x) => { await revive(g, c, x.p, (d, u) => isBS(d) && d.faction === "scoiatael" && unitDef(d) && u.power <= c.power); } };
	X[201585] = { play: createOf(d => isBS(d) && d.faction === "scoiatael") };
	X[201653] = { play: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Silber/Bronze-Zwerg erschaffen", en: "Create a Bronze or Silver Dwarf" }, { de: "Einheit um 7 kräftigen", en: "Strengthen a unit by 7" }], g.ally(x.p).length ? 1 : 0); if (o.en.startsWith("Create")) await g.create(x.p, g.pool(d => isBS(d) && cat(d, "Dwarf") && unitDef(d))); else { const t = await g.target1(x.p, g.all(), { title: o.de, score: g.boostScore(x.p) }); if (t) await g.strengthen(t, 7, c); } } };
	X[201676] = { deploy: playDeck(d => isBS(d) && cat(d, "Item")) };
	X[201696] = { deploy: res(d => d.color === "bronze" && cat(d, "Dwarf") && !cat(d, "Support") && unitDef(d)) };
	X[142205] = { value: () => 1, turnEnd: async (g, c) => { const t = g.randOf(g.s.players[c.holder].hand.filter(h => g.d(h).type !== "special" && !g.d(h).spy))[0]; if (t) { t.power++; await g.fx("update"); await g.emit("boosted", { card: t, n: 1, hand: true }); } } };
	X[142301] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.ally(x.p, c), { n: 2, title: titleOf(g, c, "2 Verbündete um 3 verbessern", "Boost 2 allies by 3"), score: g.boostScore(x.p) }); for (const t of ts) await g.boost(t, 3, c); } };
	X[142302] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; await g.clearRow(l.side, l.r); const t = await g.target1(x.p, g.all().filter(u => u !== c && g.pos(u).r !== l.r), { title: titleOf(g, c, "Einheit in diese Reihe ziehen", "Move a unit to this row"), score: u => (g.fxOf(u).on && g.fxOf(u).on.moved ? 5 : 0) + (u.holder === x.p ? (g.hazard(x.p, g.pos(u).r) ? 3 : 0) : 1) }); if (t) await g.move(t, t.holder, l.r); } };
	X[142303] = { deploy: async (g, c, x) => { const h = await g.target1(x.p, g.s.players[x.p].hand.slice(), { any: true, source: "hand", purpose: "redraw", title: titleOf(g, c, "Karte tauschen", "Swap a card"), score: h => (g.fxOf(h).swapped ? 20 : 0) + h.base }); if (!h) return; const v = h.base; await g.swap(x.p, h); await g.boost(c, v, c); } };
	X[142304] = { deploy: async (g, c, x) => { const r = await enemyRow(g, c, x.p, "Falle auf welche Reihe?", "Trap on which row?", r => g.rowCards(1 - x.p, r).length * 2); await g.spawn(K(143301), 1 - x.p, r, undefined, x.p); } };
	X[142305] = { deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.enemy(x.p), 3); if (t && g.onBoard(t)) await g.boost(c, 3, c); } };
	X[142307] = { ambush: true, ambushInit: async (g, c) => { c.tmr = 2; }, timer: async (g, c) => { await g.flip(c); } };
	X[142308] = { deploy: lookPlay(2, d => d.color === "bronze" && d.type === "special") };
	const vanguard = async (g, c, p) => { await g.aoe(c, g.ally(p).filter(u => g.is(u, "Elf") && u !== c), u => (1), "boost"); };
	X[142309] = { deploy: async (g, c, x) => { await vanguard(g, c, x.p); }, swapped: async (g, c, x) => { await vanguard(g, c, x.p); } };
	X[142310] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.all().filter(u => u !== c), 3); await dealTo(g, c, x.p, g.all().filter(u => u !== c), 1); } };
	X[142311] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; const t = await g.target1(x.p, g.all().filter(u => u !== c && g.pos(u).r !== l.r), { title: titleOf(g, c, "Einheit in diese Reihe ziehen (Verbündeter +3)", "Move a unit here (ally +3)"), score: u => (u.holder === x.p ? 4 : 1) }); if (!t) return; await g.move(t, t.holder, l.r); if (t.holder === x.p) await g.boost(t, 3, c); } };
	X[142312] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.s.players[x.p].hand.filter(h => g.d(h).type !== "special"), { any: true, source: "hand", title: titleOf(g, c, "Handeinheit um 3 verbessern", "Boost a unit in hand by 3"), score: h => g.cardValue(g.d(h)) }); if (t) { t.power += 3; await g.fx("update"); await g.emit("boosted", { card: t, n: 3, hand: true }); } } };
	X[142313] = { swapped: async (g, c, x) => { const pl = g.s.players[x.p]; const z = g.locate(c.uid); if (!z) return; g.detach(c); await g.playCard(x.p, c, { from: "deck", random: true }); } };
	X[142314] = { deploy: dmgEnemy(2), on: { moved: async (g, c, x) => { if (x.card === c) { const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 2, c); } else if (x.card.holder !== c.holder && g.onBoard(x.card)) await g.damage(x.card, 2, c); } } };
	X[142315] = { on: { appear: async (g, c, x) => { if (x.side !== c.holder) await g.boost(c, 1, c); } } };
	X[142316] = { deploy: summonCopies(null), on: { moved: async (g, c, x) => { if (x.card === c) await g.boost(c, 2, c); } } };
	X[142317] = { deploy: boostAlly(7) };
	X[142401] = { deploy: async (g, c, x) => { for (const h of g.randOf(g.s.players[x.p].hand.filter(h => g.d(h).type !== "special"), 2)) { h.power++; await g.emit("boosted", { card: h, n: 1, hand: true }); } await g.fx("update"); } };
	X[143301] = { deploy: async (g, c) => { c.spy = true; }, turnEnd: async (g, c) => { const l = g.pos(c); if (!l) return; await g.aoe(c, g.rowCards(l.side, l.r).filter(u => u !== c).slice(), u => (2), "dmg"); await g.banish(c); } };
	X[200039] = { anywhere: true, on: { special: async (g, c, x) => { if (x.p !== c.holder) return; const z = g.locate(c.uid).zone; if (z === "grave") return; if (z === "row") await g.boost(c, 1, c); else c.power++; } } };
	X[200042] = { on: { powerChanged: async (g, c, x) => { if (x.card === c && !x.marauder && x.delta !== 0 && !x.heal) { const b = c.power; c.power += 2; await g.fx("update"); } } } };
	X[200135] = { deploy: async (g, c, x) => { for (let r = 0; r < 3; r++) { const t = g.randOf(g.rowCards(1 - x.p, r))[0]; if (t) await g.damage(t, 3, c); } } };
	X[200136] = { on: { boosted: async (g, c, x) => { if (g.s.cur === c.holder && x.card !== c && (x.card.holder === c.holder)) c.st = 1; } }, turnEnd: async (g, c) => { if (c.st) { c.st = 0; await g.boost(c, 2, c); } } };
	X[200138] = { deploy: res(d => d.color === "bronze" && (cat(d, "Alchemy") || cat(d, "Spell")) && d.type === "special", { banish: true }) };
	X[200139] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.enemy(x.p).filter(u => g.rowCards(u.holder, g.pos(u).r).length < 4), 7); } };
	X[200293] = { deploy: async (g, c, x) => { const t = g.randOf(g.deckCards(x.p, d => d.color === "bronze" && cat(d, "Dwarf") && d.key !== c.key && unitDef(d)))[0]; if (t) await g.spawn(t.key, x.p, null, null, x.p); } };
	X[200535] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.enemy(x.p), c.power); } };
	X[201559] = { deploy: async (g, c, x) => { for (const d of g.deckCards(x.p, dd => dd.key === c.key).slice()) await g.summon(d, x.p); } };
	X[201636] = { pos: true, deploy: async (g, c, x) => { const l = g.pos(c); if (l) await g.spawn(c.key, l.side, l.r, l.i + 1, x.p, { deploy: false, doomed: true }); } };
	X[201638] = { deploy: async (g, c, x) => { const h = await g.target1(x.p, g.s.players[x.p].hand.slice(), { any: true, source: "hand", purpose: "redraw", title: titleOf(g, c, "Karte tauschen", "Swap a card"), score: h => (g.fxOf(h).swapped ? 20 : 0) + 9 - g.cardValue(g.d(h)) }); if (h) await g.swap(x.p, h); } };
	X[201643] = { play: async (g, c, x) => { await dealTo(g, c, x.p, g.all().filter(u => !g.is(u, "Elf")), 10); } };
	X[201645] = { play: async (g, c, x) => { const r = await enemyRow(g, c, x.p, "Enden welcher Reihe?", "Ends of which row?", r => { const u = g.rowCards(1 - x.p, r); return u.length ? Math.min(6, u[0].power) + (u.length > 1 ? Math.min(6, u[u.length - 1].power) : 0) : -99; }); const u = g.rowCards(1 - x.p, r); const ends = u.length > 1 ? [u[0], u[u.length - 1]] : u; for (const t of ends) await g.damage(t, 6, c); } };
	X[201672] = { play: createOf(d => isBS(d) && cat(d, "Dwarf") && unitDef(d)) };

	// ================================================================ SKELLIGE
	X[200159] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, uniq(g, g.deckCards(x.p)), { any: true, n: 3, min: 0, source: "deck", purpose: "discard", title: titleOf(g, c, "Bis zu 3 Deckkarten abwerfen (+1)", "Discard up to 3 cards (+1)"), score: d => (g.fxOf(d).discarded || (g.fxOf(d).on && g.fxOf(d).on.discarded) ? 10 : 0) + (g.d(d).type !== "special" ? 2 : 0) }); for (const t of ts) { t.base += 1; t.power += 1; await g.discard(x.p, t); } } };
	X[200160] = { deploy: async (g, c, x) => { const t = g.randOf(g.highest(g.deckCards(x.p, d => isBS(d) && unitDef(d) && !d.spy)))[0]; if (!t) return; t.base += 2; t.power += 2; await g.playCard(x.p, t, { from: "deck" }); } };
	X[200161] = { deploy: async (g, c, x) => { const l = g.pos(c); for (let i = 0; i < 10; i++) { const t = g.randOf(g.rowCards(1 - x.p, l ? l.r : 0))[0]; if (t) await g.damage(t, 1, c); } } };
	X[201597] = { deploy: async (g, c, x) => { await g.create(x.p, g.pool(d => d.color === "bronze" && cat(d, "Clan Tuirseach") && cat(d, "Soldier") && unitDef(d)), { n: 6, title: titleOf(g, c, "Soldat generieren", "Spawn a Soldier") }); } };
	X[152101] = { deploy: async (g, c, x) => { const l = g.pos(c); await g.spawn(K(152401), 1 - x.p, l ? l.r : 0, undefined, x.p); } };
	X[152103] = { deploy: async (g, c, x) => { await g.draw(x.p, 2); const ts = await g.target(x.p, g.s.players[x.p].hand.slice(), { any: true, n: 2, source: "hand", purpose: "discard", title: titleOf(g, c, "2 Karten abwerfen", "Discard 2 cards"), score: h => (g.fxOf(h).discarded || (g.fxOf(h).on && g.fxOf(h).on.discarded) ? 10 : 0) - g.cardValue(g.d(h)) }); for (const t of ts) if (g.s.players[x.p].hand.includes(t)) await g.discard(x.p, t); } };
	X[152104] = { deathwish: async (g, c, x) => { await g.spawn(K(152402), x.side, g.randomRow(x.side), undefined, x.side); } };
	X[152105] = { deploy: hazardCard("storm") };
	X[152106] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, uniq(g, g.deckCards(x.p, d => d.color === "bronze" && unitDef(d))), { any: true, source: "deck", purpose: "discard", title: titleOf(g, c, "Bronze-Einheit abwerfen", "Discard a Bronze unit"), score: d => d.base + (g.fxOf(d).discarded ? 10 : 0) }); if (!t) return; const v = t.base; await g.discard(x.p, t); await dealTo(g, c, x.p, g.enemy(x.p), v); } };
	X[152107] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => g.bs(u) && u !== c), { title: titleOf(g, c, "In Jadefigur verwandeln", "Transform into a Jade Figurine"), score: u => (u.holder === x.p ? -10 : u.power - 2) }); if (t) { t.jade = [x.p, c.key]; await g.transform(t, K(200307)); } } };
	X[152109] = { pos: true, value: () => 2, turnEnd: async (g, c) => { const a = g.leftOf(c); if (a && !a.amb) await g.strengthen(a, 1, c); const b = g.rightOf(c); if (b && !b.amb) await g.damage(b, 1, c); } };
	X[152402] = { deploy: async (g, c) => { for (const u of g.all().filter(u => u !== c)) await g.destroy(u); for (const s of [0, 1]) for (let r = 0; r < 3; r++) await g.clearRow(s, r, "all"); } };
	X[200028] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "2 Schaden (beschädigt: zerstören)", "2 damage (damaged: destroy)"), score: u => u.power < u.base ? 10 + u.power : g.dmgScore(2, x.p)(u) }); if (!t) return; if (t.power < t.base) await g.destroy(t); else await g.damage(t, 2, c); } };
	X[200102] = { deploy: async (g, c, x) => { const o = await choose(g, c, x.p, [{ de: "Verfluchte Einheit aus dem Deck spielen", en: "Play a Cursed unit from your deck" }, { de: "Silber-Einheit aus dem gegnerischen Startdeck erschaffen", en: "Create a Silver unit from the opponent's deck" }], g.deckCards(x.p, d => isBS(d) && cat(d, "Cursed") && unitDef(d)).length ? 0 : 1); if (o.en.startsWith("Play")) await fromDeck(g, c, x.p, d => isBS(d) && cat(d, "Cursed") && unitDef(d)); else await g.create(x.p, g.startingDeck(1 - x.p).filter(k => { const d = g.d({ key: k }); return d.color === "silver" && unitDef(d); })); } };
	X[200103] = { deploy: async (g, c, x) => { const n = Math.max(0, 10 - 2 * (g.s.players[x.p].beasts || 0)); if (n) await g.damage(c, n, c); } };
	X[200104] = { deploy: async (g, c, x) => { await g.aoe(c, g.enemy(x.p).slice(), u => (u.power < u.base ? 2 : 1), "dmg"); } };
	X[200177] = { grave: true, on: { resurrected: async (g, c, x) => { if (g.locate(c.uid).zone !== "grave" || x.p !== g.ownerOf(c) || x.card === c) return; c.st = (c.st || 0) + 1; if (c.st >= 4) { c.st = 0; await g.resurrect(g.ownerOf(c), c, { random: true }); } } } };
	X[201778] = { deploy: async (g, c, x) => { g.s.players[x.p].fearless = (g.s.players[x.p].fearless || 0) + 1; }, on: { discarded: async (g, c, x) => { const pl = g.s.players[x.p]; if (x.p !== c.holder || !pl.fearless || g.d(x.card).type === "special") return; pl.fearless--; await g.resurrect(x.p, x.card, { random: true }); } } };
	X[152201] = { deploy: async (g, c, x) => { const r = await enemyRow(g, c, x.p, "Geisterwal auf welche Reihe?", "Spectral Whale on which row?", r => g.rowCards(1 - x.p, r).length); await g.spawn(K(152403), 1 - x.p, r, undefined, x.p); } };
	X[152202] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Duell", "Duel"), score: u => u.power < c.power ? u.power + 5 : -5 }); if (t) await g.duel(c, t); } };
	X[152203] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.ally(x.p, c), { n: 2, min: 0, title: titleOf(g, c, "2 Verbündeten 1 Schaden", "1 damage to 2 allies"), score: u => (g.fxOf(u).on && (g.fxOf(u).on.damaged || g.fxOf(u).on.powerChanged) ? 5 : 0) + u.power * 0.1 + (g.is(u, "Cursed") ? 2 : 0) }); for (const t of ts) await g.damage(t, 1, c); await g.strengthen(c, 2 * ts.length, c); } };
	X[152204] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "Sperre umschalten", "Toggle Lock"), score: u => (u.holder === x.p ? (u.locked ? 5 : -10) : 2 + (g.fxOf(u).turnEnd || g.fxOf(u).on ? 4 : 0)) }); if (t) { await g.show(c, t, "util"); await g.lock(t); } const b = await g.target1(x.p, g.s.players[1 - x.p].grave.filter(d => g.color(d) === "bronze" && g.d(d).type !== "special"), { any: true, source: "grave", purpose: "reviveOp", title: titleOf(g, c, "Bronze-Einheit in deinen Friedhof", "Move a Bronze unit to your graveyard"), score: d => d.base }); if (b) { g.detach(b); b.owner = x.p; b.holder = x.p; g.s.players[x.p].grave.push(b); await g.fx("update"); } } };
	X[152205] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.s.players[x.p].grave.filter(d => g.d(d).type !== "special" && g.color(d) !== "leader"), { any: true, n: 2, min: 0, source: "grave", title: titleOf(g, c, "2 Friedhofseinheiten um 3 kräftigen", "Strengthen 2 units in your graveyard by 3"), score: d => g.cardValue(g.d(d)) }); for (const t of ts) { t.base += 3; t.power += 3; } await g.fx("update"); } };
	X[152206] = { deploy: spawnOne([113312, 113401, 200021]) };
	X[152207] = { deploy: async (g, c, x) => { const t = await dealTo(g, c, x.p, g.all().filter(u => u !== c), 6); if (t && !g.onBoard(t)) { const h = g.randOf(g.highest(g.s.players[x.p].grave.filter(d => g.d(d).type !== "special").map(d => d)))[0]; if (h) { h.base += 3; h.power += 3; } } } };
	X[152208] = { deploy: selfDmg(1) };
	// Morkvarg: kommt nach Verwerfen, Zerstören und auch nach dem Abräumen am Rundenende zurück; Stärke danach halbiert (abgerundet)
	X[152209] = { discarded: async (g, c, x) => { await g.resurrect(g.ownerOf(c), c, { random: true }); if (g.onBoard(c)) { await g.show(c, c, "weak", Math.ceil(c.base / 2)); await g.weaken(c, Math.ceil(c.base / 2)); } }, deathwish: async (g, c, x) => { const z = g.locate(c.uid); if (!z || z.zone !== "grave") return; await g.resurrect(g.ownerOf(c), c, { r: x.r, pos: x.i }); if (g.onBoard(c)) { await g.show(c, c, "weak", Math.ceil(c.base / 2)); await g.weaken(c, Math.ceil(c.base / 2)); } }, roundGrave: async (g, c, x) => { await g.resurrect(g.ownerOf(c), c, { random: true }); if (g.onBoard(c)) { await g.show(c, c, "weak", Math.ceil(c.base / 2)); await g.weaken(c, Math.ceil(c.base / 2)); } } };
	X[152211] = { deploy: res(d => isBS(d) && unitDef(d) && d.cats.some(k => k.startsWith("Clan"))) };
	X[152213] = { deploy: async (g, c, x) => { await g.draw(x.p, 1); const t = await g.target1(x.p, g.s.players[x.p].hand.slice(), { any: true, source: "hand", purpose: "discard", title: titleOf(g, c, "Karte abwerfen", "Discard a card"), score: h => (g.fxOf(h).discarded || (g.fxOf(h).on && g.fxOf(h).on.discarded) ? 10 : 0) - g.cardValue(g.d(h)) }); if (t) await g.discard(x.p, t); } };
	X[152214] = { single: true, deploy: async (g, c, x) => { const pool = g.topCards(x.p, 2); if (!pool.length) return; const keep = await g.target1(x.p, pool, { any: true, source: "deck", purpose: "toHand", title: titleOf(g, c, "Eine ziehen, die andere abwerfen", "Draw one, discard the other"), score: d => g.cardValue(g.d(d)) - (g.fxOf(d).discarded ? 10 : 0) }); if (keep) { g.detach(keep); g.s.players[x.p].hand.push(keep); await g.fx("draw", { p: x.p, n: 1 }); await g.emit("drawn", { card: keep, p: x.p }); } const other = pool.find(d => d !== keep); if (other) await g.discard(x.p, other); } };
	X[152401] = { deathwish: async (g, c, x) => { await g.aoe(c, g.units(1 - x.side, true).filter(u => g.d(u).nameEn.startsWith("Hjalmar")), u => (10), "boost"); } };
	X[152403] = { turnEnd: async (g, c) => { const l = g.pos(c); const rows = [0, 1, 2].filter(r => !g.full(l.side, r) || r === l.r); const r = rows[g.rand(0, rows.length)]; if (r !== l.r) await g.move(c, l.side, r); const l2 = g.pos(c); if (!l2) return; await g.aoe(c, g.rowCards(l2.side, l2.r).filter(u => u !== c).slice(), u => (1), "dmg"); } };
	X[153201] = { play: async (g, c, x) => { const t = await g.target1(x.p, g.s.players[x.p].grave.filter(d => isBS(g.d(d)) && g.d(d).faction === "skellige" && g.d(d).type !== "special"), { any: true, source: "grave", purpose: "toHand", title: titleOf(g, c, "Einheit auf die Hand (Grundstärke 8)", "Return a unit to your hand (base 8)"), score: d => g.cardValue(g.d(d)) + (g.fxOf(d).deploy ? 5 : 0) }); if (t) { g.detach(t); t.doom = true; t.base = 8; t.power = 8; t.holder = x.p; g.s.players[x.p].hand.push(t); await g.fx("update"); } await extraPlay(g, c, x.p); } };
	X[200043] = { pos: true, deploy: async (g, c, x) => { let l = g.pos(c); if (!l) return; await g.spawn(K(201573), l.side, l.r, l.i, x.p); l = g.pos(c); if (l) await g.spawn(K(201574), l.side, l.r, l.i + 1, x.p); l = g.pos(c); await g.spawn(K(201572), 1 - x.p, l ? l.r : 0, undefined, x.p); } };
	X[200212] = { deploy: playDeck(d => isBS(d) && cat(d, "Cursed") && unitDef(d), { random: true }) };
	X[201572] = { deathwish: async (g, c, x) => { if (g.s.cur === 1 - x.side) await g.spawn(K(152406), 1 - x.side, g.randomRow(1 - x.side), undefined, 1 - x.side); } };
	X[201573] = { deathwish: async (g, c, x) => { const t = g.randOf(g.units(x.side, true))[0]; if (t) await g.strengthen(t, 3, c); } };
	X[201574] = { deathwish: async (g, c, x) => { await g.aoe(c, g.rowCards(1 - x.side, x.r).slice(), u => (1), "dmg"); } };
	X[201581] = { play: createOf(d => isBS(d) && d.faction === "skellige") };
	X[201623] = { deploy: async (g, c, x) => { const t = g.randOf(g.ally(x.p, c))[0]; if (t) await g.destroy(t); await g.boost(c, 10, c); } };
	X[201642] = { play: createOf(d => isBS(d) && d.faction === "skellige" && cat(d, "Soldier") && unitDef(d), { strengthen: 3 }) };
	X[201644] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => u.power < u.base), { title: titleOf(g, c, "Heilen und um den Betrag verbessern", "Heal and boost by the amount"), score: u => u.base - u.power }); if (!t) return; const a = (await g.show(c, t, "heal", Math.max(0, t.base - t.power)), await g.heal(t)); if (a) await g.boost(t, a, c); } };
	X[201646] = { on: { damaged: async (g, c, x) => { if (x.card.holder !== c.holder && x.n > 0) await g.boost(c, 1, c); } } };
	X[113313] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c), { title: titleOf(g, c, "Um die Hälfte verbessern", "Boost by half"), score: u => u.power }); if (t) await g.boost(t, Math.floor(t.power / 2), c); } };
	X[152210] = { on: { appear: async (g, c, x) => { if (x.side !== c.holder && x.from === "hand" && g.onBoard(x.card)) await g.damage(x.card, 1, c); } } };
	X[152301] = { on: { damaged: async (g, c, x) => { if (x.card === c && x.n > 0 && g.onBoard(c)) await g.transform(c, K(152405)); }, weakened: async (g, c, x) => { if (x.card === c && g.onBoard(c)) await g.transform(c, K(152405)); } } };
	X[152302] = { deploy: async (g, c, x) => { const n = g.ally(x.p, c).filter(u => u.power < u.base || g.is(u, "Cursed")).length; if (n) await g.boost(c, n, c); } };
	X[152303] = { deploy: selfDmg(1) };
	X[152304] = { deploy: dmgAny(5) };
	X[152305] = { deploy: async (g, c, x) => { for (const d of g.deckCards(x.p, dd => dd.key === c.key).slice()) await g.discard(x.p, d); } };
	X[152306] = { deploy: playDeck(d => d.color === "bronze" && cat(d, "Clan Dimun") && d.id !== "152306") };
	X[152307] = { deploy: async (g, c, x) => { const l = g.pos(c); for (const d of g.s.players[x.p].grave.filter(dd => dd.key === c.key).slice()) await g.resurrect(x.p, d, { r: l ? l.r : undefined, deploy: false }); } };
	X[152308] = { deploy: async (g, c, x) => { const clans = [...new Set(g.ally(x.p, c).flatMap(u => g.cats(u).filter(k => k.startsWith("Clan"))))]; if (!clans.length) return; const best = clans.map(k => [k, g.ally(x.p, c).filter(u => g.is(u, k)).length]).sort((a, b) => b[1] - a[1])[0][0]; const id = await g.option(x.p, titleOf(g, c, "Welcher Clan?", "Which clan?"), clans.map(k => ({ id: k, label: k })), best); await g.aoe(c, g.ally(x.p, c).filter(u => g.is(u, id)), u => (1), "boost"); } };
	X[152309] = { pos: true, value: () => 2, turnEnd: async (g, c) => { const r = g.rightOf(c); if (r && !r.amb) await g.damage(r, 1, c); await g.boost(c, 2, c); } };
	X[152310] = { deploy: res(d => d.color === "bronze" && cat(d, "Soldier") && unitDef(d)) };
	X[152311] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c), { title: titleOf(g, c, "Um 2 kräftigen, 2 Rüstung", "Strengthen by 2, 2 Armor"), score: g.boostScore(x.p) }); if (t) { await g.strengthen(t, 2, c); await g.armor(t, 2); } } };
	X[152312] = { on: { damaged: async (g, c, x) => { const l = g.pos(c), m = g.pos(x.card); if (!l || x.n <= 0 || !m || m.side === l.side || m.r !== l.r) return; await g.boost(c, 1, c); } } };
	X[152313] = { on: { resurrected: async (g, c, x) => { if (x.card === c) await g.strengthen(c, 3, c); } } };
	const longship = async (g, c) => { const t = g.randOf(g.enemy(c.holder))[0]; if (t) await g.damage(t, 2, c); };
	X[152314] = { deploy: async (g, c) => { await longship(g, c); }, on: { discarded: async (g, c, x) => { if (x.p === c.holder) await longship(g, c); } } };
	X[152315] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.all().filter(u => u !== c), { n: 3, min: 0, title: titleOf(g, c, "3 Einheiten 1 Schaden", "1 damage to 3 units"), score: u => (u.holder === x.p ? -5 : 1 + (u.power <= 1 ? 5 : 0)) }); for (const t of ts) await g.damage(t, 1, c); } };
	X[152316] = { discarded: async (g, c) => { await g.resurrect(g.ownerOf(c), c, { random: true }); } };
	X[152317] = { deploy: async (g, c, x) => { const ts = await g.target(x.p, g.ally(x.p, c), { n: 2, min: 0, title: titleOf(g, c, "2 Verbündete heilen, 3 Rüstung", "Heal 2 allies, 3 Armor"), score: u => u.base - u.power + 1 }); for (const t of ts) { await g.show(c, t, "heal", Math.max(0, t.base - t.power)); await g.heal(t); await g.armor(t, 3); } } };
	X[152318] = { deploy: summonCopies(null) };
	X[200036] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, uniq(g, g.deckCards(x.p, d => d.color === "bronze")), { any: true, source: "deck", purpose: "discard", title: titleOf(g, c, "Bronze-Karte aus dem Deck abwerfen", "Discard a Bronze card from your deck"), score: d => (g.fxOf(d).discarded ? 10 : 0) - g.cardValue(g.d(d)) * 0.1 }); if (t) await g.discard(x.p, t); } };
	X[200040] = { value: () => 2, deploy: async (g, c) => { c.cd = 2; }, turnStart: async (g, c) => { c.cd = (c.cd || 2) - 1; if (c.cd > 0) return; c.cd = 2; if (c.power < c.base) { await g.heal(c); await g.strengthen(c, 2, c); } } };
	X[200046] = { deploy: async (g, c, x) => { await strengthenAll(g, c, x.p, d => cat(d, "Clan Tuirseach"), 1); } };
	X[200081] = { deploy: playDeck(d => d.color === "bronze" && (cat(d, "Organic") || cat(d, "Hazard")), { random: true }) };
	X[200105] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.all().filter(u => u !== c), { title: titleOf(g, c, "4× 1 Schaden", "1 damage 4 times"), score: u => (u.holder === x.p ? -5 : Math.min(4, u.power + u.armor) + (u.power + u.armor <= 4 ? 4 : 0)) }); for (let i = 0; i < 4 && t && g.onBoard(t); i++) await g.damage(t, 1, c); } };
	X[200144] = { deploy: async (g, c, x) => { await g.spawn(K(152406), x.p, null, null, x.p); } };
	X[200145] = { deploy: res(d => d.color === "bronze" && cat(d, "Machine") && unitDef(d)) };
	X[200146] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.s.players[x.p].grave.filter(d => g.color(d) === "bronze" && g.d(d).type !== "special"), { any: true, source: "grave", purpose: "toDeck", title: titleOf(g, c, "Einheit ins Deck", "Return a unit to your deck"), score: d => g.cardValue(g.d(d)) }); if (t) await g.toDeck(x.p, t); } };
	X[200147] = { deploy: async (g, c, x) => { const l = g.pos(c); if (!l) return; await g.clearRow(l.side, l.r); const ts = await g.target(x.p, g.ally(x.p, c).filter(u => g.pos(u).r !== l.r), { n: 2, min: 0, title: titleOf(g, c, "2 Verbündete in diese Reihe", "Move 2 allies to this row"), score: u => (g.hazard(x.p, g.pos(u).r) ? 5 : 0) + (g.fxOf(u).on && g.fxOf(u).on.moved ? 3 : 0) }); for (const t of ts) await g.move(t, x.p, l.r); } };
	X[200149] = { deploy: playDeck(d => d.color === "bronze" && cat(d, "Item")) };
	X[200300] = { deploy: async (g, c, x) => { const l = g.pos(c); const r = l ? l.r : 0; const t = await g.target1(x.p, g.enemy(x.p), { title: titleOf(g, c, "Gegner gegenüber ziehen", "Move an enemy opposite"), score: u => g.rowCards(1 - x.p, r).length + 1 }); if (!t) return; await g.move(t, 1 - x.p, r); if (g.onBoard(t)) await g.damage(t, g.rowCards(1 - x.p, r).length, c); } };
	X[200528] = { deploy: async (g, c, x) => { const t = await g.target1(x.p, g.ally(x.p, c).filter(u => g.color(u) === "bronze" && (g.is(u, "Machine") || g.is(u, "Soldier"))), { title: titleOf(g, c, "1 Schaden, dann Kopie spielen", "1 damage, then play a copy"), score: u => (g.deckCards(x.p, d => d.key === u.key).length ? 10 : 0) + g.cardValue(g.d(u)) }); if (!t) return; await g.damage(t, 1, c); const d = g.deckCards(x.p, dd => dd.key === t.key)[0]; if (d) await g.playCard(x.p, d, { from: "deck" }); } };
	X[201578] = { deploy: async (g, c, x) => { await dealTo(g, c, x.p, g.all().filter(u => u !== c), x.from === "grave" ? 6 : 4); } };
	X[201598] = { play: async (g, c, x) => { const pool = g.s.players[x.p].grave.filter(d => g.color(d) === "bronze" && (g.is(d, "Beast") || g.is(d, "Cultist")) && g.d(d).type !== "special"); const o = await choose(g, c, x.p, [{ de: "Bestie/Kultist wiederbeleben", en: "Resurrect a Beast or Cultist" }, { de: "Verbündeten heilen und um 3 kräftigen", en: "Heal an ally and Strengthen by 3" }], pool.length ? 0 : 1); if (o.en.startsWith("Resurrect")) await revive(g, c, x.p, d => d.color === "bronze" && (cat(d, "Beast") || cat(d, "Cultist")) && unitDef(d)); else { const t = await g.target1(x.p, g.ally(x.p), { title: o.de, score: g.boostScore(x.p) }); if (t) { await g.show(c, t, "str", 3); await g.heal(t); await g.strengthen(t, 3); } } } };
	X[201702] = { play: res(d => d.color === "bronze" && (cat(d, "Beast") || cat(d, "Cultist")) && unitDef(d)) };

	// Ambush-Karten: verdeckt ausspielen
	for (const id of [201779, 142204, 142208, 142210, 142307]) X[id].ambush = true;

	root.BETA_FX = X;
})(typeof globalThis !== "undefined" ? globalThis : this);
