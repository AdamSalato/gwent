"use strict";
/*
 * KI-Gegner
 * Jede mögliche Aktion wird auf einer Kopie des Spielzustands simuliert und bewertet
 * (Punktedifferenz + Kartenwert). Dazu kommt eine rundenabhängige Pass-Strategie.
 */
(function (root) {
	const E = root.GwentEngine || (typeof require !== "undefined" ? require("./gwent.js") : null);

	const LEVELS = {
		easy: { noise: 8, passSlack: 0.5, leaderCost: 3, worlds: 1, label: "Leicht" },
		normal: { noise: 2.5, passSlack: 1, leaderCost: 6, worlds: 2, label: "Normal" },
		hard: { noise: 0, passSlack: 1, leaderCost: 7, worlds: 3, label: "Schwer" }
	};

	function cardValue(d) {
		if (!d) return 0;
		if (d.type === "weather") return d.abilities.includes("clear") ? 6 : 5;
		if (d.type === "special") {
			if (d.abilities.includes("decoy")) return 11;
			if (d.abilities.includes("scorch")) return 12;
			if (d.abilities.includes("horn")) return 10;
			return 8;
		}
		if (d.type !== "unit") return 0;
		let v = 5 + Math.min(d.base, 15) * 0.45;
		if (d.abilities.includes("spy")) v = 17;
		if (d.abilities.includes("emissary") || d.abilities.includes("ofiri_envoy")) v = 14;
		for (const a of ["zirael", "goetia", "trade", "naglfar", "bait", "invoke", "summon_one_of", "comrade", "immortal", "aerondight", "wish1", "wish2", "wish3"]) if (d.abilities.includes(a)) v += 3;
		if (d.abilities.includes("medic")) v += 6;
		if (d.abilities.includes("muster")) v += 2;
		if (d.hero) v += 3;
		return v;
	}
	function reviveValue(d) {
		if (d.abilities.includes("spy")) return 40;
		let v = d.base;
		if (d.abilities.includes("medic")) v += 14;
		if (d.abilities.includes("scorch_c") || d.abilities.includes("scorch_r") || d.abilities.includes("scorch_s") || d.abilities.includes("scorch")) v += 6;
		if (d.abilities.includes("muster")) v += 4;
		if (d.abilities.includes("bond")) v += 3;
		return v;
	}


	const clone = s => (typeof structuredClone === "function" ? structuredClone(s) : JSON.parse(JSON.stringify(s)));
	function shuffle(a) {
		for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
		return a;
	}

	class AIController {
		constructor(level = "normal") {
			this.level = LEVELS[level] ? level : "normal";
			this.cfg = LEVELS[this.level];
			this.thinkMs = 700;
			this.isAI = true;
		}

		handValue(g, p) {
			if (g.bt) return g.handValue(p);
			return g.s.players[p].hand.reduce((a, c) => a + cardValue(g.d(c)), 0);
		}

		// Kopie des Spielzustands, in der nur steht, was die KI wissen darf: Alles Verdeckte wird neu gemischt
		// (Deckreihenfolgen, gegnerische Hand, verdeckte Überfallkarten) und der Zufall neu ausgewürfelt.
		// Ohne das würde die KI künftige Würfe und die nächste Karte im Voraus kennen.
		imagine(game, p) {
			const st = clone(game.s);
			const op = 1 - p;
			for (const r of st.rng) r.v = Math.floor(Math.random() * 4294967296);
			const me = st.players[p], opp = st.players[op];
			// eigenes Deck: Reihenfolge unbekannt – außer die KI hat die oberste Karte selbst dorthin gelegt
			const top = me.deck.length && me.deck[me.deck.length - 1].knownTop === p ? me.deck.pop() : null;
			shuffle(me.deck);
			if (top) me.deck.push(top);
			// Gegner: unbekannte Handkarten und Deck zusammenwerfen und neu verteilen
			const hidden = opp.hand.map((c, i) => (c.rev ? -1 : i)).filter(i => i >= 0);
			const pool = shuffle(opp.deck.concat(hidden.map(i => opp.hand[i])));
			for (const i of hidden) opp.hand[i] = pool.pop();
			opp.deck = pool;
			if (game.bt) for (const row of st.rows[op]) for (const c of row.cards) if (c.amb) {
				const keys = Object.values(game.D).filter(d => d.collectible && d.fx.ambush).map(d => d.key);
				if (keys.length) { const d = game.D[keys[Math.floor(Math.random() * keys.length)]]; c.key = d.key; c.base = c.power = d.base; }
			}
			return st;
		}
		async simulate(game, p, action, world) {
			const st = clone(world || this.imagine(game, p));
			const self = this;
			const ctrl = { choose: (g, pp, req) => self.chooseHeuristic(g, pp, req), chooseAction: () => ({ type: "pass" }) };
			const g = E.makeGame({ state: st, sim: true, controllers: [ctrl, ctrl] });
			await g.execute(p, action);
			// Zugende-Effekte mitbewerten
			if (g.bt && action.type !== "pass" && !g.s.over) await g.turnEnd(p);
			g.recalc();
			return g;
		}

		// Aktion in mehreren gedachten Welten ausprobieren und den Durchschnitt bilden
		async evaluate(real, p, action, worlds) {
			const list = [];
			for (const w of worlds || [this.imagine(real, p)]) list.push(await this.evaluateIn(real, p, action, w));
			if (list.length === 1) return list[0];
			const avg = k => list.reduce((a, e) => a + e[k], 0) / list.length;
			return Object.assign({}, list[0], { value: avg("value"), swing: avg("swing"), diffAfter: avg("diffAfter"), diffs: list.map(e => e.diffAfter) });
		}
		async evaluateIn(real, p, action, world) {
			const op = 1 - p;
			const game = E.makeGame({ state: world, sim: true, controllers: [null, null] });
			const before = { diff: game.total(p) - game.total(op), hv: this.handValue(game, p), ohv: this.handValue(game, op), oh: game.s.players[op].hand.length, h: game.s.players[p].hand.length };
			const g = await this.simulate(game, p, action, world);
			const after = { diff: g.total(p) - g.total(op), hv: this.handValue(g, p), ohv: this.handValue(g, op), h: g.s.players[p].hand.length };
			if (g.bt) after.diff += Math.round(g.pendingValue(p) - g.pendingValue(op)) - Math.round(game.pendingValue(p) - game.pendingValue(op));
			let playedValue = 0;
			let playedCard = null;
			if (action.type === "play") {
				playedCard = game.findCard(action.uid);
				playedValue = game.bt ? game.cardValue(game.d(playedCard)) : cardValue(game.d(playedCard));
			}
			if (action.type === "leader" && game.bt) playedValue = 0;
			const swing = after.diff - before.diff;
			let value = swing + (after.hv - before.hv + playedValue) - (after.ohv - before.ohv);
			if (action.type === "leader") {
				const s = game.s;
				const final = s.players[p].health === 1 || s.players[op].health === 1;
				value -= final ? 0 : this.cfg.leaderCost * (s.round === 1 ? 1.4 : 1);
			}
			return { action, value, swing, diffAfter: after.diff, diffs: [after.diff], card: playedCard, cost: playedValue, wins: null };
		}

		wins(game, p, diff) {
			if (diff > 0) return true;
			if (diff < 0) return false;
			if (game.bt) return false; // Beta: Gleichstand zählt für beide als gewonnen – kein Vorteil für Nilfgaard
			const me = game.s.players[p].faction === "nilfgaard", op = game.s.players[1 - p].faction === "nilfgaard";
			return me && !op;
		}

		async chooseAction(game, p, legal) {
			const t0 = Date.now();
			const a = await this.decide(game, p, legal);
			const wait = this.thinkMs - (Date.now() - t0);
			if (wait > 0 && !game.sim && this.thinkMs) await new Promise(r => setTimeout(r, wait));
			return a;
		}

		async decide(game, p, legal) {
			const s = game.s;
			const op = 1 - p;
			const me = s.players[p], opp = s.players[op];
			const diff = game.total(p) - game.total(op);
			const pass = { type: "pass" };
			const opts = (game.bt ? game.aiActions(legal) : legal).filter(a => a.type !== "pass");
			if (!opts.length) return pass;
			const evals = [];
			// Dieselben gedachten Welten für alle Aktionen, damit der Vergleich fair bleibt
			const worlds = Array.from({ length: this.cfg.worlds }, () => this.imagine(game, p));
			for (const a of opts) evals.push(await this.evaluate(game, p, a, worlds));
			for (const e of evals) e.wins = e.diffs.filter(d => this.wins(game, p, d)).length * 3 >= e.diffs.length * 2;
			const noise = () => (Math.random() - 0.5) * 2 * this.cfg.noise;
			evals.forEach(e => (e.score = e.value + noise()));
			evals.sort((a, b) => b.score - a.score);
			const best = evals[0];
			const handN = me.hand.length, opHandN = opp.hand.length;

			// --- Gegner hat gepasst
			if (opp.passed) {
				if (this.wins(game, p, diff)) return pass;
				const winning = evals.filter(e => e.wins && e.swing > 0);
				if (winning.length) {
					winning.sort((a, b) => (a.cost - b.cost) || (a.diffAfter - b.diffAfter));
					// Anführer bevorzugen, wenn sie allein reichen
					const free = winning.find(e => e.action.type !== "play");
					return (free && this.level !== "easy" ? free : winning[0]).action;
				}
				const need = -diff;
				const swings = evals.filter(e => e.swing > 0).map(e => e.swing).sort((a, b) => b - a);
				let sum = 0, k = 0;
				while (k < swings.length && sum < need + (this.wins(game, p, 0) ? 0 : 1)) sum += swings[k++];
				const reachable = sum > need || (sum === need && this.wins(game, p, 0));
				if (me.health === 1) return (reachable || best.swing > 0) ? (evals.find(e => e.swing > 0) || best).action : pass;
				// Lohnt es sich, Karten in diese Runde zu stecken?
				if (reachable && k <= Math.max(1, 1 + handN - opHandN)) return evals.filter(e => e.swing > 0).sort((a, b) => b.swing - a.swing)[0].action;
				return pass;
			}

			// --- Gegner spielt noch
			if (this.level === "easy") {
				if (diff > 0 && opHandN === 0) return pass;
				if (Math.random() < 0.35) return evals[Math.floor(Math.random() * evals.length)].action;
				return best.action;
			}
			const avg = game.bt ? 12 : 9;
			// Gwent Beta: Kartenvorteil zählt mehr als Punkte – Runde 1 nicht ausbluten
			if (game.bt && me.health === 2 && opp.health === 2) {
				if (diff > 0 && handN < opHandN) return pass;
				if (diff > avg * 0.8 && handN <= opHandN && Math.random() < this.cfg.passSlack) return pass;
				if (diff < -avg * 2 && handN <= opHandN + 1) return pass;
				if (handN <= 4 && diff > 0) return pass;
			}
			if (game.bt && me.health === 2 && opp.health === 1 && diff < -avg && handN <= opHandN) return pass;
			if (best.value < -4 && diff > 0) return pass;
			if (best.value < -8 && me.health === 2) return pass;
			if (me.health === 2 && opp.health === 2) {
				// Runde 1
				if (diff > avg * 1.3 && handN <= opHandN && Math.random() < this.cfg.passSlack) return pass;
				if (diff < -avg * 2.6 && handN <= opHandN + 1 && s.round === 1) return pass;
				if (diff > 0 && opHandN === 0) return pass;
			} else if (me.health === 2 && opp.health === 1) {
				if (diff < -avg * 1.2) return pass;
				if (diff > avg * 1.6 && handN <= opHandN + 1) return pass;
			} else {
				// eigenes letztes Leben
				if (diff > 0 && opHandN === 0 && !game.leaderActions(op).length) return pass;
			}
			return best.action;
		}

		// ------------------------------------------------ Auswahl-Heuristiken
		discardOrder(g, p, uids) {
			const cards = uids.map(u => g.findCard(u)).filter(Boolean);
			const pl = g.s.players[p];
			const score = c => {
				const d = g.d(c);
				let v = cardValue(d);
				if (d.abilities.includes("muster")) {
					const same = pl.hand.filter(x => x.uid !== c.uid && g.d(x).target === d.target).length;
					if (same > 0) v -= 8;
				}
				if (d.type === "weather") {
					const sameW = pl.hand.filter(x => x.uid !== c.uid && g.d(x).type === "weather").length;
					if (sameW > 0) v -= 3;
				}
				return v;
			};
			return cards.map(c => ({ c, v: score(c) })).sort((a, b) => a.v - b.v);
		}
		weatherScore(g, p, card) {
			const d = g.d(card);
			const rows = [];
			for (const a of d.abilities) if (a === "frost") rows.push(0); else if (a === "fog") rows.push(1); else if (a === "rain") rows.push(2);
			const already = g.weatherRows();
			let v = 0;
			for (const r of rows) {
				if (already[r]) continue;
				const loss = side => g.row(side, r).cards.filter(c => g.d(c).isUnit).reduce((a, c) => a + Math.max(0, c.power - 1), 0);
				v += loss(1 - p) - loss(p);
			}
			return v;
		}
		chooseHeuristic(g, p, req) {
			if (req.kind === "option") {
				if (req.def !== undefined && req.options.some(o => o.id === req.def)) return req.def;
				// Scoia'tael: als Zweiter beginnen ist im Classic-Gwent fast immer besser
				if (req.purpose === "first") return "op";
				return Math.random() < 0.6 ? "op" : "me";
			}
			const opts = req.options;
			if (Array.isArray(req.suggest)) return req.suggest.filter(u => opts.includes(u)).slice(0, req.max);
			const pw = c => c.power || g.d(c).base;
			const cards = opts.map(u => g.findCard(u)).filter(Boolean);
			const take = n => list => list.slice(0, n).map(c => c.uid);
			switch (req.purpose) {
				case "redraw": {
					const order = this.discardOrder(g, p, opts);
					const first = order[0];
					if (first && first.v < 8.2) return [first.c.uid];
					return [];
				}
				case "discard":
					return this.discardOrder(g, p, opts).slice(0, req.max).map(x => x.c.uid);
				case "revive":
					return take(req.max)(cards.slice().sort((a, b) => reviveValue(g.d(b)) - reviveValue(g.d(a))));
				case "toHand":
				case "playUnit":
					return take(req.max)(cards.slice().sort((a, b) => (cardValue(g.d(b)) + g.d(b).base * 0.2) - (cardValue(g.d(a)) + g.d(a).base * 0.2)));
				case "weather":
					return take(1)(cards.slice().sort((a, b) => this.weatherScore(g, p, b) - this.weatherScore(g, p, a)));
				case "toDeckOp":
				case "reviveOp":
					return take(req.max)(cards.slice().sort((a, b) => reviveValue(g.d(b)) - reviveValue(g.d(a))));
				case "destroyOp": {
					// eigene Karten nie bevorzugen
					const opSide = cards.filter(c => { const l = g.locate(c.uid); return !l || l.side !== p; });
					const list = (opSide.length ? opSide : cards).slice().sort((a, b) => pw(b) - pw(a));
					return take(Math.max(req.min, 1))(list);
				}
				case "destroyOwn":
					return take(1)(cards.slice().sort((a, b) => pw(a) - pw(b)));
				case "buffOwn":
				case "protect":
					return take(1)(cards.slice().sort((a, b) => pw(b) - pw(a)));
				case "holger": {
					const own = cards.filter(c => g.locate(c.uid).side === p).sort((a, b) => pw(a) - pw(b));
					const op = cards.filter(c => g.locate(c.uid).side !== p).sort((a, b) => pw(b) - pw(a));
					if (op[0] && pw(op[0]) >= 8) return [op[0].uid];
					return own[0] ? [own[0].uid] : take(1)(op);
				}
				case "force":
					return take(1)(cards.slice().sort((a, b) => cardValue(g.d(a)) - cardValue(g.d(b))));
				case "retake": {
					if (req.min === 0) {
						const best = cards.slice().sort((a, b) => g.d(b).base - g.d(a).base)[0];
						return best && (g.d(best).base >= 7 || g.d(best).abilities.includes("spy") || g.d(best).abilities.includes("medic")) ? [best.uid] : [];
					}
					return take(req.max)(cards.slice().sort((a, b) => g.d(b).base - g.d(a).base));
				}
				case "bottom":
					return cards.filter(c => cardValue(g.d(c)) < 7).map(c => c.uid).slice(0, req.max);
				case "toDeck":
					return take(req.max)(cards.slice().sort((a, b) => reviveValue(g.d(b)) - reviveValue(g.d(a))));
				case "keepGrave":
					return take(req.min)(cards.slice().sort((a, b) => reviveValue(g.d(b)) - reviveValue(g.d(a))));
				case "navigators":
					return opts.slice(0, req.max);
				case "playNow":
				case "leaderPick":
					return take(1)(cards.slice().sort((a, b) => cardValue(g.d(b)) - cardValue(g.d(a))));
				case "move":
					return [];
				case "damageOp": {
					const n = req.n || 1;
					const opSide = cards.filter(c => { const l = g.locate(c.uid); return !l || l.side !== p; });
					const list = opSide.length ? opSide : cards;
					const kill = list.filter(c => g.baseOf(c) + 0 - (c.armor || 0) <= n).sort((a, b) => b.power - a.power);
					if (kill.length) return [kill[0].uid];
					return take(1)(list.slice().sort((a, b) => b.power - a.power));
				}
			}
			return opts.slice(0, req.max);
		}
		async choose(game, p, req) {
			if (!game.sim && this.thinkMs) await new Promise(r => setTimeout(r, Math.min(500, this.thinkMs)));
			return this.chooseHeuristic(game, p, req);
		}
	}

	root.GwentAI = { AIController, LEVELS, cardValue };
	if (typeof module !== "undefined") module.exports = root.GwentAI;
})(typeof window !== "undefined" ? window : globalThis);
