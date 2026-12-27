"use strict";
// K.-o. (wahlweise mit Loser-Bracket) – die Serie speichert Deckplätze statt veränderlicher Decknamen.
(function (root) {
	const E = root.GwentEngine;
	const slots = [0, 1, 2, 3];
	const random = list => list[Math.floor(Math.random() * list.length)];
	const seed = () => Math.floor(Math.random() * 4294967296);
	function shuffle(list) {
		const a = list.slice();
		for (let i = a.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a;
	}
	function deck(d, ed) {
		if (!d || typeof d.title !== "string" || !d.title.trim() || typeof d.leader !== "string" ||
			!Array.isArray(d.cards) || d.cards.length > 150 || !d.cards.every(c => Array.isArray(c) &&
				typeof c[0] === "string" && Number.isInteger(c[1]) && c[1] > 0 && c[1] <= 40)) throw Error("Ungültige Deckliste.");
		const clean = { title: d.title.slice(0, 60), faction: d.faction, leader: d.leader, cards: E.canonicalCards(d.cards), edition: ed };
		if (!E.validateDeck(clean, ed).ok) throw Error("Deck ist nicht spielbereit.");
		return clean;
	}
	function lineup(decks, ed) {
		if (!Array.isArray(decks) || decks.length !== 4) throw Error("Wähle genau vier Decks.");
		const ds = decks.map(d => deck(d, ed));
		for (const key of ["faction", "leader"]) {
			if (new Set(ds.map(d => d[key])).size !== 4) throw Error("Jede Fraktion und jeder Anführer darf nur einmal vorkommen.");
		}
		return ds;
	}
	function draw(pool, ed) {
		const groups = new Map();
		for (const d of pool) {
			if (!groups.has(d.faction)) groups.set(d.faction, []);
			groups.get(d.faction).push(d);
		}
		return lineup(shuffle([...groups.values()]).slice(0, 4).map(random), ed);
	}
	function bracket(order, losers) {
		const matches = knockout(order);
		return losers ? double(matches) : matches;
	}
	function knockout(order) {
		const size = 2 ** Math.ceil(Math.log2(order.length));
		const matches = [];
		// Freilose gleichmäßig über den Baum verteilen. Kein Paar hat zwei Freilose.
		let cursor = 0;
		for (let width = size / 2, round = 0; width >= 1; width /= 2, round++) {
			for (let i = 0; i < width; i++) {
				const bye = !round && Math.floor((i + 1) * (size - order.length) / width) > Math.floor(i * (size - order.length) / width);
				const ids = round ? [null, null] : [order[cursor++], bye ? null : order[cursor++]];
				matches.push({ id: matches.length, round, ids, next: width > 1 ? size - width + Math.floor(i / 2) : null,
					side: i % 2, stage: "waiting", winner: null, bans: [null, null], picks: [null, null], games: [], score: [0, 0] });
			}
		}
		return matches;
	}
	// Doppel-K.-o.: Winner-Bracket, Loser-Bracket, Grand Final und ein Entscheidungsduell,
	// falls der Spieler aus dem Loser-Bracket das Grand Final gewinnt.
	function double(all) {
		const wb = all.slice();
		const rounds = wb[wb.length - 1].round + 1;
		const column = r => wb.filter(m => m.round === r);
		wb.forEach(m => m.bracket = "w");
		const make = (kind, round) => {
			const m = { id: all.length, round, bracket: kind, ids: [null, null], next: null, side: 0,
				stage: "waiting", winner: null, bans: [null, null], picks: [null, null], games: [], score: [0, 0] };
			all.push(m);
			return m;
		};
		// Eine Quelle ist Sieger oder Verlierer (lose) eines Duells; null = dort kommt niemand (Freilos).
		const link = (src, m, side) => {
			if (src.lose) { src.m.drop = m.id; src.m.dropSide = side; }
			else { src.m.next = m.id; src.m.side = side; }
		};
		let col = 0;
		const pair = (a, b) => {
			if (!a || !b) return a || b;
			const m = make("l", col);
			link(a, m, 0); link(b, m, 1);
			return { m, lose: false };
		};
		const halve = list => Array.from({ length: list.length / 2 }, (_, i) => pair(list[2 * i], list[2 * i + 1]));
		let last = { m: wb[wb.length - 1], lose: true };
		if (rounds > 1) {
			let open = halve(column(0).map(m => m.ids[1] === null ? null : { m, lose: true }));
			for (let r = 1; r < rounds; r++) {
				col++;
				// Umgekehrte Reihenfolge, damit man nicht sofort wieder auf denselben Gegner trifft
				const drops = column(r).map(m => ({ m, lose: true })).reverse();
				open = open.map((x, i) => pair(x, drops[i]));
				if (r < rounds - 1) { col++; open = halve(open); }
			}
			last = open[0];
		}
		const final = make("f", col + 1);
		link({ m: wb[wb.length - 1], lose: false }, final, 0);
		link(last, final, 1);
		make("r", col + 2);
		return all;
	}
	function start(t) {
		if (t.started || t.players.length < 2 || t.players.length > 16 || ![2, 3].includes(t.goal)) throw Error("Ungültiges Turnier.");
		const names = new Set();
		for (const p of t.players) {
			if (!p.name.trim() || names.has(p.name.toLowerCase())) throw Error("Bitte vergib eindeutige Namen.");
			names.add(p.name.toLowerCase());
			lineup(p.decks, t.edition);
			if (!p.ready) throw Error("Noch nicht alle sind bereit.");
		}
		t.matches = bracket(t.order, t.losers);
		t.started = true;
		for (const m of t.matches) {
			if (m.round || m.bracket && m.bracket !== "w") continue;
			if (m.ids[1] === null) advance(t, m, 0, "bye");
			else m.stage = "ban";
		}
	}
	function put(t, id, side, player) {
		const m = t.matches[id];
		m.ids[side] = player;
		if (!m.ids.includes(null)) m.stage = "ban";
	}
	function advance(t, m, side, stage = "done") {
		m.winner = m.ids[side];
		m.stage = stage;
		if (m.bracket === "f" && side === 1) {
			// Beide haben jetzt genau eine Niederlage: noch ein Duell entscheidet.
			const again = t.matches[m.id + 1];
			again.ids = m.ids.slice();
			again.stage = "ban";
			return;
		}
		if (m.next === null) { t.champion = m.winner; return; }
		put(t, m.next, m.side, m.winner);
		if (m.drop !== undefined && stage !== "bye") put(t, m.drop, m.dropSide, m.ids[1 - side]);
	}
	function available(t, m, side) {
		return slots.filter(i => m.bans[side] !== i && (t.goal === 2 ||
			!m.games.some(g => g.win === side && g.decks[side] === i)));
	}
	function choose(t, m, side, stage, index) {
		if (!t.started || !m || m.stage !== stage || ![0, 1].includes(side) || !slots.includes(index)) return false;
		if (stage === "ban") {
			if (m.bans[1 - side] !== null) return false;
			m.bans[1 - side] = index;
			if (!m.bans.includes(null)) m.stage = "pick";
		} else if (stage === "pick") {
			if (m.picks[side] !== null || !available(t, m, side).includes(index)) return false;
			m.picks[side] = index;
			if (!m.picks.includes(null)) { m.stage = "play"; m.seed = seed(); }
		} else return false;
		return true;
	}
	function result(t, m, gameSeed, win) {
		if (!m || m.stage !== "play" || m.seed !== gameSeed || ![0, 1, null].includes(win)) return false;
		m.games.push({ win, decks: m.picks.slice() });
		if (win === null) { m.seed = seed(); return true; } // Gleichstand mit denselben Decks wiederholen
		delete m.seed;
		m.score[win]++;
		if (m.score[win] === t.goal) advance(t, m, win);
		else { m.picks = [null, null]; m.stage = "pick"; }
		return true;
	}
	function bots(t, m) {
		for (const phase of ["ban", "pick"]) {
			for (const side of [0, 1]) {
				if (m.stage === phase && t.players[m.ids[side]].ai)
					choose(t, m, side, phase, random(phase === "ban" ? slots : available(t, m, side)));
			}
		}
	}
	function standings(t) {
		const rows = t.players.map((p, id) => ({ id, wins: 0, losses: 0, won: 0, lost: 0, rank: null, round: 0 }));
		for (const m of t.matches) {
			m.ids.forEach((id, side) => {
				if (id === null) return;
				const r = rows[id];
				r.round = m.round;
				r.won += m.score[side];
				r.lost += m.score[1 - side];
				if (m.stage !== "done") return;
				if (id === m.winner) { r.wins++; if (id === t.champion) r.rank = 1; }
				else {
					r.losses++;
					if (!t.losers) r.rank = 1 + (t.matches.length + 1) / 2 ** (m.round + 1);
					// Raus ist man erst mit der zweiten Niederlage; gleiche Loser-Runde = gleicher Platz
					else if (m.bracket === "l") r.rank = 1 + t.players.length - t.matches.filter(x => x.bracket === "l" && x.round <= m.round).length;
					else if (m.bracket === "r" || m.bracket === "f" && m.winner === m.ids[0]) r.rank = 2;
				}
			});
		}
		return rows.sort((a, b) => t.losers && (a.rank || 0) - (b.rank || 0) || a.losses - b.losses || b.round - a.round || b.wins - a.wins || (b.won - b.lost) - (a.won - a.lost) || a.id - b.id);
	}
	function gameOptions(t, m) {
		return { edition: t.edition, seed: m.seed, names: m.ids.map(i => t.players[i].name),
			decks: m.ids.map((id, i) => t.players[id].decks[m.picks[i]]) };
	}
	function view(t, id) {
		// Die noch verdeckte Entscheidung der Gegenseite wird nicht übertragen.
		return { ...t, matches: t.matches.map(m => {
			const side = m.ids.indexOf(id);
			if (m.stage === "ban") return { ...m, bans: m.bans.map((b, i) => side === 1 - i ? b : null) };
			if (m.stage === "pick") return { ...m, picks: m.picks.map((b, i) => side === i ? b : null) };
			return m;
		}) };
	}
	// Nur wohlgeformte Zustände des Gastgebers zum Rendern und Spielen übernehmen.
	function validateView(t, edition) {
		const valid = v => { if (!v) throw Error("Ungültige Turnierdaten."); };
		valid(t && t.edition === edition && [2,3].includes(t.goal) && Array.isArray(t.players) && t.players.length >= 2 && t.players.length <= 16);
		for (const p of t.players) {
			valid(typeof p.name === "string" && p.name.length <= 20 && Array.isArray(p.decks));
			if (t.started || p.decks.length) p.decks = lineup(p.decks, edition);
		}
		const id = i => Number.isInteger(i) && i >= 0 && i < t.players.length;
		valid(t.champion === null || id(t.champion));
		valid(Array.isArray(t.order) && t.order.length === t.players.length && t.order.every(id) && new Set(t.order).size === t.order.length);
		valid(t.losers === undefined || typeof t.losers === "boolean");
		const shape = bracket(t.order, t.losers);
		valid(Array.isArray(t.matches) && t.matches.length === shape.length);
		const pair = (a, f) => Array.isArray(a) && a.length === 2 && a.every(f);
		const slot = i => i === null || slots.includes(i);
		for (const [i, m] of t.matches.entries()) {
			valid(["id", "round", "next", "side", "bracket", "drop", "dropSide"].every(k => m[k] === shape[i][k]));
			valid(["waiting","ban","pick","play","bye","done"].includes(m.stage));
			valid(pair(m.ids, x => x === null || id(x)) && pair(m.score, Number.isInteger) && pair(m.bans, slot) && pair(m.picks, slot));
			valid(Array.isArray(m.games) && m.games.every(g => pair(g.decks, x => slots.includes(x)) && [null, 0, 1].includes(g.win)));
			if (m.stage === "play") valid(Number.isInteger(m.seed) && !m.ids.includes(null) && !m.picks.includes(null));
		}
	}
	root.Cup = { validateView, shuffle, start, lineup, draw, bracket, available, choose, result, bots, standings, gameOptions, view };
})(globalThis);
