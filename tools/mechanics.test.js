"use strict";
// Ausführen mit node --test tools/mechanics.test.js (keine externen Pakete).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
for (const name of ["cards", "cards_beta", "beta_fx", "gwent", "beta"]) {
	const file = path.join(__dirname, "../javascript", name + ".js");
	vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
GwentEngine.initDefs(default_cards);

function fixture(edition = "beta") {
	const decks = [0, 1].map(() => ({ faction: "realms", cards: [], leader: edition === "beta" ? "b200168" : "nr_foltest_king" }));
	const g = GwentEngine.createGame({ seed: 1, sim: true, decks, edition });
	Object.assign(g.s, { round: 1, cur: 0, phase: "play" });
	function add(id, p = 0, zone = "hand") {
		const card = g.newCard(edition === "beta" ? "b" + id : id, p);
		g.s.players[p][zone].push(card);
		return card;
	}
	async function play(id, p = 0, r = 0, pos) {
		const c = add(id, p);
		const options = g.cardActions(p, c).filter(a => !a.row || a.row.r === r);
		const a = pos == null ? options.at(-1) : options.find(a => a.pos === pos);
		assert.ok(a, "Kein gültiger Zug für " + id);
		await g.execute(p, a);
		return c;
	}
	return { g, add, play };
}

test("Drachentraum explodiert genau einmal auf der betroffenen Reihe", async () => {
	const { g, play } = fixture();
	const a = await play(112103, 1), b = await play(112103, 1, 1);
	await play(201637);
	assert.equal(a.power, 15);
	await play(113204);
	assert.deepEqual([a.power, b.power, g.rowFx(1, 0)], [10, 14, null]);
	await play(113204);
	assert.equal(a.power, 9);
});

test("Resilienz entfällt nach einer Runde, entfernt Verbesserungen und heilt nicht", async () => {
	const { g, play } = fixture();
	const a = await play(142306);
	await play(113310);
	const b = await play(142306);
	await g.damage(b, 2);
	await g.endRound();
	assert.deepEqual([a.power, b.power, !!a.res], [6, 4, false]);
	g.s.round++;
	await play(112103, 1);
	await g.endRound();
	assert.equal(g.units(0).length, 0);
});

test("Sperre entfernt Spionage und Resilienz", async () => {
	const { g, play } = fixture();
	const a = await play(142306);
	await g.toggleSpy(a);
	await play(113319);
	assert.ok(a.locked && !a.res && !a.spy);
	await g.endRound();
	assert.equal(g.locate(a.uid).zone, "grave");
});

test("Fesseln decken Toruviel auf und deaktivieren sie", async () => {
	const { g, play } = fixture();
	const a = await play(142204, 1);
	await play(113319);
	assert.ok(!a.amb && a.locked);
	assert.equal(g.total(1), a.base - 4);
});

test("Isengrim spielt die Sappeure verdeckt mit zwei Zügen Wartezeit", async () => {
	const { g, add, play } = fixture();
	const a = add(142307, 0, "deck");
	const leader = await play(142102);
	assert.ok(a.amb && a.tmr === 2);
	assert.equal(g.total(0), leader.base);
	await g.turnStart(0);
	assert.ok(a.amb);
	await g.turnStart(0);
	assert.equal(g.total(0), leader.base + a.base);
});

test("Wiederbelebter Überfall startet verdeckt", async () => {
	const { add, play } = fixture();
	const a = add(142307, 0, "grave");
	await play(122106);
	assert.ok(a.amb && a.tmr === 2);
});

test("Morenn trifft Geralts Ausspielen über Dijkstra", async () => {
	const { add, play } = fixture();
	const a = await play(142208, 1);
	const b = add(112103, 0, "deck");
	await play(122105);
	assert.ok(!a.amb);
	assert.equal(b.power, 8);
});

test("Vabjorn prüft aktuelle Stärke statt Schadenshistorie", async () => {
	const { g, play } = fixture();
	const a = await play(112103, 1);
	await play(113204);
	await play(113310, 1);
	await play(200028);
	assert.ok(g.onBoard(a));
	assert.equal(a.power, 22);
});

test("Morkvarg behält seine Reihe, Sperre verhindert seine Rückkehr", async () => {
	for (const locked of [false, true]) {
		const { g, play } = fixture();
		const a = await play(152209, 0, 2);
		if (locked) await play(113319);
		await g.endRound();
		if (locked) assert.equal(g.locate(a.uid).zone, "grave");
		else assert.deepEqual([g.pos(a).r, a.power], [2, 4]);
	}
});

test("Olgierd kehrt erst am Ende des gegnerischen Zuges an dieselbe Stelle zurück", async () => {
	const { g, play } = fixture();
	await play(112103, 0, 2);
	const a = await play(112207, 0, 2);
	await play(112103, 0, 2);
	g.s.cur = 1;
	await g.damage(a, 10);
	assert.equal(g.locate(a.uid).zone, "grave");
	await g.turnEnd(1);
	assert.deepEqual([g.pos(a).r, g.pos(a).i, a.power], [2, 1, 5]);
});

test("Haudegen-Jäger verbessern alle Kopien je aktiver Fähigkeit", async () => {
	const { g, add } = fixture();
	const cards = [add(122306), add(122306), add(122306)];
	for (const [i, expected] of [7, 9, 12].entries()) {
		await g.execute(0, g.cardActions(0, cards[i])[0]);
		assert.ok(cards.every(c => c.power === expected));
	}
});

test("Jeder Wiedergänger erzeugt nur einmal eine spielbereite Kopie", async () => {
	const { g, play } = fixture();
	await play(201624);
	await play(113310);
	await play(113310);
	assert.equal(g.units(0).length, 3);
	await g.endRound();
	assert.equal(g.s.players[0].grave.filter(c => c.key === "b201624").length, 1);
});

test("Standartenträger reagiert auf einen wiederbelebten Soldaten", async () => {
	const { g, add, play } = fixture();
	await play(200294);
	add(162312, 1, "grave");
	await play(162304);
	assert.equal(g.units(0).reduce((n,c) => n + c.power - c.base, 0), 2);
});

test("Positionswahl aus dem Deck zwischen zwei Besatzungen", async () => {
	const { g, add, play } = fixture();
	await play(122214);
	await play(122214);
	const tower = add(122304, 0, "deck");
	g.controllers[0] = { choose: (_, p, req) => req.options.find(o => o.row.r === 0 && o.pos === 1).id };
	await g.playCard(0, tower, { from: "deck" });
	assert.equal(g.pos(tower).i, 1);
	assert.equal(tower.power - tower.base, 6);
});

test("Manuelles Abwerfen löst Morkvarg nicht aus", async () => {
	const { g, add } = fixture();
	const a = add(152209);
	await g.execute(0, g.legalActions(0).find(a => a.type === "discard"));
	assert.equal(g.locate(a.uid).zone, "grave");
	const b = add(152209);
	await g.discard(0, b);
	assert.ok(g.onBoard(b));
});

test("Bezaubern setzt Spionage nur beim Seitenwechsel", async () => {
	const { g, play } = fixture();
	const a = await play(142306, 1);
	await play(200225);
	assert.ok(a.holder === 0 && a.spy);
	await g.charm(a);
	assert.ok(a.holder === 1 && !a.spy);
});

test("Beschwörungskreis überspringt Agenten, aber keine gewöhnlichen Spione", async () => {
	const { g, play } = fixture();
	await play(162314);
	await play(162210);
	assert.equal(g.s.lastUnit, "b162314");
	await play(200022);
	assert.equal(g.units(1).filter(c => c.key === "b162314").length, 2);
});

test("Erschaffene reguläre Karte landet im Friedhof", async () => {
	const { g } = fixture();
	const c = await g.create(0, ["b112103"]);
	await g.destroy(c);
	assert.equal(g.locate(c.uid).zone, "grave");
});

test("Classic – Sammeln funktioniert in der vorgesehenen Richtung", async () => {
	for (const [small, big, r] of [["ntr_gaunter_odimm_darkness", "ntr_gaunter_odimm", 1], ["mo_arachas", "mo_arachas_behemoth", 0]]) {
		for (const reverse of [false, true]) {
			const { g, add, play } = fixture("classic");
			const other = add(reverse ? small : big, 0, "deck");
			await play(reverse ? big : small, 0, reverse ? 2 : r);
			assert.equal(g.locate(other.uid).zone, reverse ? "row" : "deck");
		}
	}
});

test("Classic – Eredin verlangt zwei Handkarten und ein Ziehziel", async () => {
	const { g, add } = fixture("classic");
	const pl = g.s.players[0];
	pl.leader = g.newCard("mo_eredin_destroyer", 0);
	pl.leaderAvailable = true;
	const a = add("ntr_geralt", 0, "deck");
	assert.equal(g.leaderActions(0).length, 0);
	add("nr_stennis");
	assert.equal(g.leaderActions(0).length, 0);
	add("nr_dijkstra");
	await g.execute(0, g.leaderActions(0)[0]);
	assert.deepEqual(pl.hand, [a]);
	assert.equal(pl.grave.length, 2);
});
