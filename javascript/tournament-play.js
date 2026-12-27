"use strict";
(function (root) {
	const C = root.Cup, S = root.Store, E = root.GwentEngine;
	const nameOf = s => String(s || "").replace(/[<>]/g, "").trim().slice(0, 20);
	const ai = fast => {
		const ctrl = new root.GwentAI.AIController(S.settings.aiLevel);
		if (fast) ctrl.thinkMs = 0;
		return ctrl;
	};
	class Tournament {
		constructor(app) {
			this.app = app;
			this.me = 0;
			this.playing = null;
			this.finished = null;
			this.jobs = new Set();
			this.reports = new Map();
			this.tickets = {};
			this.ui = new root.CupUI(this);
		}
		get key() { return "gwent.v4.cup1." + S.edition; }
		get guest() { return !!this.room && !this.room.host; }
		get active() { return !this.t.code || this.room?.opened; }
		get pool() { return S.allDecks().filter(d => E.validateDeck(d, S.edition).ok); }
		draw() { return C.draw(S.starterList(S.edition), S.edition); }
		player(i, bot) {
			return { name: bot ? "KI " + (i + 1) : (!i && nameOf(S.settings.name)) || "Spieler " + (i + 1),
				ai: bot, decks: this.draw(), ready: true, connected: true };
		}
		reset() {
			this.tickets = {};
			this.finished = null;
			this.t = { edition: S.edition, players: [], started: false, goal: 3, losers: false, champion: null, code: "" };
			this.resize(4);
		}
		resize(n) {
			const t = this.t;
			if (t.started || this.guest || !Number.isInteger(n) || n < 2 || n > 16) return;
			if (t.players.slice(n).some((_, i) => this.room?.links.has(n + i))) throw Error("Ein belegter Platz kann nicht entfernt werden.");
			while (t.players.length < n) {
				const id = t.players.length;
				const p = this.player(id, id > 1 && !t.code);
				if (t.code) p.ready = p.connected = false;
				t.players.push(p);
			}
			for (let i = n; i < t.players.length; i++) delete this.tickets[i];
			t.players.length = n;
			t.order = t.players.map((_, i) => i);
		}
		open() {
			if (!this.t || this.t.edition !== S.edition) {
				let saved;
				try { saved = JSON.parse(localStorage.getItem(this.key)); } catch {}
				if (saved?.t && saved.t.edition === S.edition) {
					this.t = saved.t;
					this.tickets = saved.tickets;
					if (this.t.code) this.t.players.forEach((p, i) => { if (i && !p.ai) p.connected = false; });
				} else this.reset();
			}
			this.app.show("tournament");
			this.sync();
		}
		save() {
			if (this.guest || this.t.edition !== S.edition) return;
			try { localStorage.setItem(this.key, JSON.stringify({ t: this.t, tickets: this.tickets })); }
			catch { this.app.toast("Turnier konnte nicht lokal gespeichert werden."); }
		}
		connect(host, code) {
			if (this.room) return;
			if (!host && !/^[A-Z2-9]{6}$/.test(code)) throw Error("Gib den sechsstelligen Raumcode ein.");
			this.room = new root.CupRoom(this, host, code);
			this.ui.render();
			const room = this.room;
			room.open().catch(e => room.fail(e.message));
		}
		hostOpened(code) {
			if (!this.t.code) {
				this.t.code = code;
				this.t.players.forEach((p, i) => {
					if (i && !p.ai) { p.connected = p.ready = false; p.name = "Spieler " + (i + 1); p.decks = []; }
				});
			}
			this.sync();
		}
		seat(msg, links) {
			const t = this.t;
			let id = t.players.findIndex((p, i) => i && !p.ai && this.tickets[i] && this.tickets[i] === msg.ticket && !links.has(i));
			if (id < 0 && !t.started) id = t.players.findIndex((p, i) => i && !p.ai && !links.has(i) && !this.tickets[i]);
			if (id < 0) throw Error("Kein freier Spielerplatz in diesem Raum.");
			const p = t.players[id];
			if (!this.tickets[id]) {
				this.tickets[id] = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
				const name = nameOf(msg.name);
				if (name && !t.players.some(q => q.name.toLowerCase() === name.toLowerCase())) p.name = name;
				p.decks = this.draw();
			}
			p.connected = true;
			return { id, ticket: this.tickets[id] };
		}
		joined(id) { this.me = id; this.app.closeDialog(); }
		disconnected(id) {
			const t = this.t;
			t.players[id].connected = false;
			if (!t.started) t.players[id].ready = false;
			for (const m of t.matches) {
				if (m.stage !== "play" || !m.ids.includes(id)) continue;
				this.reports.delete(m.id);
				m.seed = (m.seed + 1) >>> 0;
			}
			this.sync();
		}
		leave() {
			const guest = this.guest;
			this.room?.close();
			this.room = null;
			this.me = 0;
			this.reports.clear();
			this.finished = null;
			this.app.closeDialog();
			if (guest) this.t = null;
			else if (this.t.code) {
				if (!this.t.started) {
					this.t.code = "";
					this.tickets = {};
					this.t.players = this.t.players.map((p, i) => i && !p.ai ? this.player(i, false) : p);
				} else this.t.players.forEach((p, i) => { if (i && !p.ai) p.connected = false; });
				this.save();
			}
			this.app.show("home");
		}
		roomLost(message) {
			this.stopGame();
			this.leave();
			this.open();
			this.app.toast(message);
		}
		receive(t) {
			C.validateView(t, S.edition);
			if (t.code !== this.room.code || !t.players[this.me]) throw Error("Ungültiges Turnier.");
			const first = this.t.code !== t.code;
			this.t = t;
			if (first || t.started && this.ui.editing?.isConnected) this.app.closeDialog();
			this.refresh();
		}
		sync() {
			const t = this.t;
			if (this.guest) return this.refresh();
			if (!t.started) t.matches = C.bracket(t.order, t.losers);
			else for (const m of t.matches) C.bots(t, m);
			this.save();
			if (this.room?.opened) this.room.sync(t);
			this.refresh();
		}
		refresh() {
			const t = this.t;
			const current = this.playing;
			if (current && !current.game.s.over && t.matches[current.id].seed !== current.seed) {
				this.stopGame();
				this.app.show("tournament");
				this.app.toast("Partie unterbrochen. Bei Rückkehr startet sie mit denselben Decks neu.");
			}
			if (this.app.screen === "tournament") this.ui.render();
			if (this.ui.overview) this.ui.refreshOverview();
			if (!t.started || !this.active || this.room && !this.room.opened) return;
			for (const m of t.matches) {
				if (this.finished?.id === m.id && this.finished.seed === m.seed) continue;
				if (m.stage !== "play" || !m.ids.every(id => t.players[id].connected)) continue;
				if (m.ids.every(id => t.players[id].ai)) {
					if (!this.guest && !this.jobs.has(m) && !m.error) this.simulate(t, m);
				} else if (t.code && m.ids.includes(this.me) && !this.playing && this.app.screen === "tournament") this.play(m);
			}
		}
		send(id, msg) {
			if (this.guest) return this.room.send(msg);
			this.command(id, msg);
		}
		command(id, msg) {
			const t = this.t, p = t.players[id];
			if (!p || p.ai || !p.connected) return;
			if (!t.started) {
				if (msg.type !== "profile") return;
				const name = nameOf(msg.name);
				if (!name || t.players.some((q, i) => i !== id && q.name.toLowerCase() === name.toLowerCase())) throw Error("Bitte einen eindeutigen Namen wählen.");
				const decks = C.lineup(msg.decks, t.edition);
				Object.assign(p, { name, decks, ready: true });
				return this.sync();
			}
			const m = t.matches[msg.match];
			if (!m || !Array.isArray(m.ids)) return;
			const side = m.ids.indexOf(id);
			if (side < 0) return;
			if (msg.type === "choice") {
				if (m.games.length === msg.number && C.choose(t, m, side, msg.phase, msg.index)) this.sync();
				return;
			}
			if (m.stage !== "play" || m.seed !== msg.seed || !m.ids.every(i => t.players[i].connected)) return;
			const opp = m.ids[1 - side];
			if (msg.type === "move" && !t.players[opp].ai) {
				if (opp === 0) this.move(msg);
				else this.room.to(opp, msg);
			} else if (msg.type === "forfeit") {
				if (opp === 0) this.move({ ...msg, type: "move", quit: true });
				else this.room?.to(opp, { ...msg, type: "move", quit: true });
			} else if (msg.type === "restart") {
				this.reports.delete(m.id);
				m.stage = "pick"; m.picks = [null, null]; delete m.seed;
				this.sync();
			} else if (msg.type === "result" && [null, 0, 1].includes(msg.win)) {
				if (t.code && !t.players[opp].ai) {
					const reports = this.reports.get(m.id) || [];
					reports[side] = msg.win;
					this.reports.set(m.id, reports);
					if (reports[1 - side] === undefined) return;
					this.reports.delete(m.id);
					if (reports[0] !== reports[1]) {
						this.app.toast("Abweichende Ergebnisse. Die Partie wird wiederholt.");
						msg.win = null;
					}
				}
				if (C.result(t, m, msg.seed, msg.win)) this.sync();
			}
		}
		move(msg) {
			const r = this.playing;
			if (!r || r.id !== msg.match || r.seed !== msg.seed || !r.remote) return;
			if (msg.quit) r.game.forfeit(1 - r.local);
			else r.remote.push(msg.data);
		}
		async simulate(t, m) {
			this.jobs.add(m);
			const key = m.seed;
			try {
				await new Promise(resolve => setTimeout(resolve, 120));
				if (t !== this.t || t.edition !== S.edition || !["tournament", "game"].includes(this.app.screen) || !this.active) return;
				const g = E.createGame({ ...C.gameOptions(t, m), controllers: [ai(true), ai(true)],
					hooks: { fx: async type => { if (type === "turn") await new Promise(resolve => setTimeout(resolve, 0)); } } });
				const winner = await g.run();
				C.result(t, m, key, winner);
			} catch (e) {
				console.error(e);
				m.error = true;
			} finally {
				this.jobs.delete(m);
				if (t === this.t && t.edition === S.edition) {
					if (this.app.screen !== "tournament" && !this.playing) this.save();
					else this.sync();
				}
			}
		}
		stopGame() {
			const r = this.playing;
			if (!r) return;
			this.playing = this.app.current = null;
			r.game.forfeit(r.local);
			this.ui.uncover();
			this.app.closeDialog();
			this.app.board.destroy();
		}
		play(m) {
			if (this.playing || m.stage !== "play") return;
			this.app.closeDialog();
			const t = this.t, board = this.app.board;
			const hot = !t.code && m.ids.every(i => !t.players[i].ai);
			const local = t.code ? m.ids.indexOf(this.me) : m.ids.findIndex(i => !t.players[i].ai);
			const r = { id: m.id, seed: m.seed, local };
			const send = (type, extra) => this.send(m.ids[local], { type, match: m.id, seed: r.seed, ...extra });
			const human = new root.HumanController(board);
			const controllers = [human, human];
			if (t.players[m.ids[1 - local]].ai) controllers[1 - local] = ai(false);
			else if (!hot) {
				controllers[local] = new root.GwentNet.SendingController(human, data => send("move", { data }));
				controllers[1 - local] = r.remote = new root.GwentNet.RemoteController();
			}
			// Am selben Gerät erfolgt auch der Kartentausch nacheinander.
			const change = async p => {
				if (!hot || this.playing !== r || board.local === p && r.unlocked) return;
				await this.ui.handoff(t.players[m.ids[p]].name);
				if (this.playing !== r) throw E.ABORT;
				r.unlocked = true;
				board.local = p;
				board.inspect(null);
				board.closeView();
				board.el.querySelectorAll(".detail-ov, .ghost-card").forEach(el => el.remove());
				board.$(".ophand").replaceChildren();
				board.hideWaiting();
				board.render(true);
			};
			if (hot) for (const p of [0, 1]) controllers[p] = {
				choose: async (...args) => { await change(p); return human.choose(...args); },
				chooseAction: async (...args) => { await change(p); return human.chooseAction(...args); }
			};
			const fx = async (type, d, g) => {
				if (this.playing !== r) return;
				if (hot && type === "setup") await change(0);
				if (hot && (type === "turn" || type === "reveal" && !d.all)) await change(d.p);
				if (this.playing !== r) return;
				if (type === "gameEnd") {
					this.finished = { id: m.id, seed: r.seed };
					this.app.closeDialog();
					send("result", { win: d.winner });
				}
				await board.fx(type, d, g);
			};
			const game = r.game = E.createGame({ ...C.gameOptions(t, m), controllers, hooks: { fx } });
			game.hotseat = hot;
			game.online = !!t.code;
			this.playing = r;
			this.app.current = game;
			this.app.show("game");
			board.mount(game, local, {
				rematch: false, onTournament: () => this.ui.showOverview(),
				onForfeit: () => { if (r.remote) send("forfeit"); game.forfeit(board.local); },
				onExit: () => {
					if (this.playing !== r) return;
					this.stopGame();
					this.app.show("tournament");
					this.refresh();
				}
			});
			root.Sound.play("game_opening");
			game.run().catch(e => {
				if (this.playing !== r) return;
				console.error(e);
				this.stopGame();
				this.app.show("tournament");
				send("restart");
				this.app.toast("Partie abgebrochen. Bitte Deck erneut wählen.");
			});
		}
	}
	root.Tournament = Tournament;
})(window);
