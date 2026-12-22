"use strict";
/*
 * Online-Modus (Mensch gegen Mensch)
 * ----------------------------------
 * Verbindung per WebRTC (PeerJS, kostenloser öffentlicher Vermittlungsserver) – kein eigener Server nötig,
 * funktioniert also auch auf GitHub Pages. Beide Browser rechnen das Spiel mit demselben Seed selbst
 * (Lockstep); übertragen werden nur die Entscheidungen der Spieler.
 */
(function (root) {
	const E = root.GwentEngine;
	const PROTO = 5;
	const PEER_PREFIX = "gwent-classic-v4-";
	const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	const PEERJS_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js";

	function dataVersion() {
		// Fingerabdruck aus Kartendaten und Spielregeln (Quelltext von Engine und Karteneffekten),
		// damit beide Seiten wirklich dieselbe Version spielen
		let h = 0;
		for (const f of root.GWENT_CODE || []) { const s = String(f); for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; }
		for (const k of Object.keys(E.DEFS).sort()) {
			const d = E.DEFS[k];
			const s = k + d.base + d.abilities.join() + d.row + d.count;
			for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
		}
		return (h >>> 0).toString(36);
	}
	function makeCode() {
		let s = "";
		const a = new Uint32Array(5);
		(root.crypto || { getRandomValues: x => x.map(() => Math.random() * 1e9) }).getRandomValues(a);
		for (const v of a) s += CODE_CHARS[v % CODE_CHARS.length];
		return s;
	}
	function stateHash(g) {
		const s = g.s;
		const parts = [s.turn, s.round, s.rng.map(r => r.v).join(","), s.uid];
		for (let p = 0; p < 2; p++) {
			const pl = s.players[p];
			parts.push(g.total(p), pl.hand.length, pl.deck.length, pl.grave.length, pl.health, pl.passed ? 1 : 0);
			parts.push(pl.hand.map(c => c.uid).sort().join("."));
		}
		const str = parts.join("|");
		let h = 2166136261;
		for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
		return (h >>> 0).toString(36);
	}

	// ------------------------------------------------------------------ Transporte
	let peerLoad = null;
	function loadPeerJS() {
		if (root.Peer) return Promise.resolve();
		if (peerLoad) return peerLoad;
		peerLoad = new Promise((res, rej) => {
			const s = document.createElement("script");
			s.src = PEERJS_URL;
			s.onload = () => res();
			s.onerror = () => { peerLoad = null; rej(new Error("PeerJS konnte nicht geladen werden (Internetverbindung?)")); };
			document.head.appendChild(s);
		});
		return peerLoad;
	}

	const RECONNECT_MS = 60000; // so lange wird nach einem Abbruch versucht, die Partie fortzusetzen
	class PeerTransport {
		constructor() { this.handlers = { msg: [], close: [], open: [] }; this.conn = null; this.peer = null; }
		on(ev, fn) { this.handlers[ev].push(fn); }
		emit(ev, x) { for (const f of this.handlers[ev]) f(x); }
		attach(conn) {
			this.conn = conn;
			conn.on("data", d => { try { this.emit("msg", typeof d === "string" ? JSON.parse(d) : d); } catch (e) { console.warn(e); } });
			// Meldungen einer bereits ersetzten Verbindung ignorieren
			const lost = () => { if (this.conn === conn) { this.conn = null; this.emit("close"); } };
			conn.on("close", lost);
			conn.on("error", lost);
			const ok = () => { if (this.conn === conn) this.emit("open"); };
			if (conn.open) ok(); else conn.on("open", ok);
		}
		async host(code) {
			await loadPeerJS();
			return new Promise((res, rej) => {
				const peer = this.peer = new root.Peer(PEER_PREFIX + code.toLowerCase(), { debug: 1 });
				peer.on("open", () => res(code));
				peer.on("error", err => rej(err));
				peer.on("connection", conn => {
					const back = this.sid && conn.metadata && conn.metadata.sid === this.sid; // Mitspieler kommt nach Abbruch zurück
					if (back && this.conn) { const old = this.conn; this.conn = null; try { old.close(); } catch (e) {} }
					if ((this.conn && this.conn.open) || (this.sid && !back)) { conn.on("open", () => { conn.send(JSON.stringify({ t: "full" })); setTimeout(() => conn.close(), 300); }); return; }
					this.attach(conn);
				});
				peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
			});
		}
		async join(code) {
			await loadPeerJS();
			return new Promise((res, rej) => {
				const peer = this.peer = new root.Peer({ debug: 1 });
				let done = false;
				const timer = setTimeout(() => { if (!done) { done = true; rej(new Error("Zeitüberschreitung – Raum nicht gefunden?")); } }, 15000);
				peer.on("error", err => {
					if (done) return;
					done = true;
					clearTimeout(timer);
					rej(err && err.type === "peer-unavailable" ? new Error("Raum „" + code + "“ nicht gefunden.") : err);
				});
				peer.on("open", () => {
					const conn = peer.connect(PEER_PREFIX + code.toLowerCase(), { reliable: true, serialization: "json" });
					this.on("open", () => { if (!done) { done = true; clearTimeout(timer); res(); } });
					this.attach(conn);
				});
			});
		}
		// Nach einem Abbruch: Der Gast baut die Verbindung neu auf, der Gastgeber bleibt unter seinem Raumcode erreichbar
		retry(host, code) {
			if (host) { try { if (this.peer && this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect(); } catch (e) {} return; }
			try { this.peer && this.peer.destroy(); } catch (e) {}
			const peer = this.peer = new root.Peer({ debug: 1 });
			peer.on("error", () => {});
			peer.on("open", () => { if (this.peer === peer) this.attach(peer.connect(PEER_PREFIX + code.toLowerCase(), { reliable: true, serialization: "json", metadata: { sid: this.sid } })); });
		}
		get open() { return !!(this.conn && this.conn.open); }
		send(obj) { if (this.conn && this.conn.open) this.conn.send(JSON.stringify(obj)); }
		close() {
			try { this.conn && this.conn.close(); } catch (e) {}
			try { this.peer && this.peer.destroy(); } catch (e) {}
			this.conn = null;
			this.peer = null;
		}
	}

	// Für Tests im selben Browser (zwei Tabs): ?local=1 in der URL
	class LocalTransport {
		constructor() { this.handlers = { msg: [], close: [], open: [] }; this.id = Math.random().toString(36).slice(2); }
		on(ev, fn) { this.handlers[ev].push(fn); }
		emit(ev, x) { for (const f of this.handlers[ev]) f(x); }
		_open(code) {
			this.ch = new BroadcastChannel("gwent-local-" + code);
			this.ch.onmessage = e => { if (e.data.from !== this.id) { if (e.data.hello && !this.opened) { this.opened = true; this.ch.postMessage({ from: this.id, hello: true }); this.emit("open"); } else if (e.data.m) this.emit("msg", e.data.m); } };
		}
		async host(code) { this._open(code); return code; }
		async join(code) {
			this._open(code);
			return new Promise(res => {
				this.on("open", res);
				this.opened = false;
				const ping = () => { if (!this.opened) { this.ch.postMessage({ from: this.id, hello: true }); setTimeout(ping, 300); } };
				ping();
			});
		}
		// Testhilfe: Verbindung abreißen lassen
		drop() { try { this.ch && this.ch.close(); } catch (e) {} this.ch = null; this.opened = false; this.emit("close"); }
		retry(host, code) {
			if (this.ch) { try { this.ch.close(); } catch (e) {} }
			this.opened = false;
			this._open(code);
			this.ch.postMessage({ from: this.id, hello: true });
		}
		get open() { return !!(this.ch && this.opened); }
		send(obj) { this.ch && this.ch.postMessage({ from: this.id, m: JSON.parse(JSON.stringify(obj)) }); }
		close() { try { this.ch && this.ch.close(); } catch (e) {} }
	}

	// ------------------------------------------------------------------ Controller
	class RemoteController {
		constructor() { this.remote = true; this.queue = []; this.waiters = []; }
		push(v) {
			if (this.waiters.length) this.waiters.shift()(v);
			else this.queue.push(v);
		}
		next() {
			if (this.queue.length) return Promise.resolve(this.queue.shift());
			return new Promise(res => this.waiters.push(res));
		}
		chooseAction() { return this.next(); }
		choose() { return this.next(); }
	}
	class SendingController {
		constructor(inner, send) { this.inner = inner; this.send = send; }
		async chooseAction(g, p, legal) {
			const a = await this.inner.chooseAction(g, p, legal);
			this.send(a);
			return a;
		}
		async choose(g, p, req) {
			const a = await this.inner.choose(g, p, req);
			this.send(a);
			return a;
		}
	}

	// ------------------------------------------------------------------ Sitzung
	class OnlineSession {
		constructor(opts) {
			this.opts = opts; // { name, deck, onStatus, onPeer, onStart, onEmote, onClose, onRematchRequest }
			this.transport = new URLSearchParams(location.search).has("local") ? new LocalTransport() : new PeerTransport();
			this.isHost = false;
			this.code = null;
			this.remote = null;
			this.game = null;
			this.hashes = {};
			this.rematch = { me: false, op: false };
			this.closed = false;
			this.lost = false;   // Verbindung mitten in der Partie abgerissen – Wiederaufbau läuft
			this.out = [];       // alle eigenen Entscheidungen dieser Partie (zum Nachsenden)
			this.got = 0;        // Anzahl empfangener Entscheidungen des Gegners
			this.forfeited = false;
			this.onPageHide = () => { if (!this.closed) this.send({ t: "bye" }); };
			root.addEventListener("pagehide", this.onPageHide);
			this.transport.on("open", () => this.onReopen());
			this.transport.on("msg", m => this.onMsg(m));
			this.transport.on("close", () => this.onClose());
		}
		status(text, kind) { this.opts.onStatus && this.opts.onStatus(text, kind); }
		send(m) { this.transport.send(m); }
		hello() {
			this.send({ t: "hello", proto: PROTO, data: dataVersion(), name: this.opts.name, deck: this.opts.deck, edition: this.opts.edition });
		}
		async host() {
			this.isHost = true;
			for (let tries = 0; tries < 4; tries++) {
				const code = makeCode();
				try {
					this.status("Raum wird erstellt …");
					await this.transport.host(code);
					this.code = code;
					this.status("Warte auf Mitspieler …", "wait");
					this.transport.on("open", () => { if (this.sid) return; this.status("Mitspieler verbunden – Decks werden abgeglichen …"); this.hello(); });
					return code;
				} catch (e) {
					if (e && e.type === "unavailable-id") continue;
					throw e;
				}
			}
			throw new Error("Kein freier Raumcode gefunden.");
		}
		async join(code) {
			this.isHost = false;
			this.code = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
			this.status("Verbinde mit Raum " + this.code + " …");
			await this.transport.join(this.code);
			this.status("Verbunden – Decks werden abgeglichen …");
			this.hello();
		}
		onMsg(m) {
			switch (m.t) {
				case "full":
					this.status("Der Raum ist bereits voll.", "error");
					break;
				case "hello": {
					if ((m.edition || "classic") !== (this.opts.edition || "classic")) {
						const nm = e => (E.EDITIONS[e] || E.EDITIONS.classic).name;
						this.status("Unterschiedlicher Spielmodus: Du spielst „" + nm(this.opts.edition) + "“, dein Gegner „" + nm(m.edition) + "“. Bitte beide denselben Modus wählen.", "error");
						this.send({ t: "error", text: "Unterschiedlicher Spielmodus – bitte beide „" + nm(this.opts.edition) + "“ oder beide „" + nm(m.edition) + "“ wählen." });
						return;
					}
					if (m.proto !== PROTO || m.data !== dataVersion()) {
						this.status("Versionen passen nicht zusammen – bitte beide die Seite neu laden.", "error");
						this.send({ t: "error", text: "Version stimmt nicht überein" });
						return;
					}
					const v = E.validateDeck(m.deck, this.opts.edition);
					if (!v.ok) {
						this.send({ t: "error", text: "Dein Deck ist ungültig: " + v.errors[0] });
						this.status("Deck des Gegners ist ungültig.", "error");
						return;
					}
					this.remote = { name: String(m.name || "Gegner").slice(0, 24), deck: m.deck };
					this.opts.onPeer && this.opts.onPeer(this.remote);
					if (this.isHost) this.startNew();
					break;
				}
				case "error":
					this.status(m.text, "error");
					break;
				case "start":
					if (!this.isHost) this.beginGame(m);
					break;
				case "d":
					// Doppelt gesendete Entscheidungen (nach einem Wiederaufbau) überspringen
					if (this.remoteCtrl && m.i === this.got) { this.got++; this.remoteCtrl.push(m.v); }
					break;
				case "resume":
					if (m.sid !== this.sid) { this.send({ t: "bye" }); return; }
					for (let i = m.got; i < this.out.length; i++) this.send({ t: "d", i, v: this.out[i] });
					if (this.forfeited) this.send({ t: "forfeit" });
					if (this.lost) this.reconnected();
					break;
				case "bye":
					// Gegner hat die Seite verlassen – kein Warten nötig
					this.finalClose();
					break;
				case "h":
					this.checkHash(m.turn, m.h, true);
					break;
				case "forfeit":
					if (this.game && !this.game.s.over) this.game.forfeit(1 - this.local);
					break;
				case "emote":
					this.opts.onEmote && this.opts.onEmote(m.id);
					break;
				case "rematch":
					this.rematch.op = true;
					this.opts.onRematchRequest && this.opts.onRematchRequest();
					if (this.isHost && this.rematch.me) this.startNew();
					break;
				case "deck":
					// Gegner hat für die Revanche das Deck gewechselt
					if (E.validateDeck(m.deck, this.opts.edition).ok && this.remote) {
						this.remote.deck = m.deck;
						this.opts.onOpDeck && this.opts.onOpDeck(m.deck);
					}
					break;
			}
		}
		startNew() {
			const seed = (Math.random() * 2 ** 31) >>> 0;
			const msg = { t: "start", sid: makeCode() + makeCode(), seed, decks: [this.opts.deck, this.remote.deck], names: [this.opts.name, this.remote.name] };
			this.send(msg);
			this.beginGame(msg);
		}
		beginGame(m) {
			this.rematch = { me: false, op: false };
			this.hashes = {};
			this.sid = this.transport.sid = m.sid;
			this.out = [];
			this.got = 0;
			this.forfeited = false;
			this.local = this.isHost ? 0 : 1;
			this.remoteCtrl = new RemoteController();
			this.opts.onStart && this.opts.onStart({
				seed: m.seed,
				decks: m.decks,
				names: m.names,
				local: this.local,
				wrapLocal: inner => new SendingController(inner, v => { this.out.push(v); this.send({ t: "d", i: this.out.length - 1, v }); }),
				remoteCtrl: this.remoteCtrl,
				attach: game => { this.game = game; }
			});
		}
		onFx(type, d, g) {
			if (type === "turnEnd") {
				const h = stateHash(g);
				this.checkHash(g.s.turn, h, false);
				this.send({ t: "h", turn: g.s.turn, h });
			}
		}
		checkHash(turn, h, remote) {
			const e = this.hashes[turn] || (this.hashes[turn] = {});
			if (remote) e.op = h; else e.me = h;
			if (e.me && e.op) {
				if (e.me !== e.op && !this.desyncShown) {
					this.desyncShown = true;
					this.opts.onDesync && this.opts.onDesync();
				}
				delete this.hashes[turn];
			}
		}
		forfeit() { this.forfeited = true; this.send({ t: "forfeit" }); }
		emote(id) { this.send({ t: "emote", id }); }
		requestRematch(deck) {
			if (deck) { this.opts.deck = deck; this.send({ t: "deck", deck }); }
			this.rematch.me = true;
			this.send({ t: "rematch" });
			if (this.isHost && this.rematch.op) this.startNew();
		}
		onClose() {
			if (this.closed || this.lost) return;
			if (this.game && !this.game.s.over) return this.startReconnect();
			this.finalClose();
		}
		// Verbindung mitten in der Partie weg: bis zu einer Minute lang neu verbinden, das Spiel wartet solange
		startReconnect() {
			this.lost = true;
			const until = Date.now() + RECONNECT_MS;
			let next = 0;
			const tick = () => {
				if (this.closed || !this.lost) return clearInterval(this.reTimer);
				const left = Math.ceil((until - Date.now()) / 1000);
				if (left <= 0 || this.game.s.over) { clearInterval(this.reTimer); this.lost = false; return this.finalClose(); }
				this.opts.onReconnecting && this.opts.onReconnecting(left);
				if (Date.now() >= next && !this.transport.open) { next = Date.now() + 8000; this.transport.retry(this.isHost, this.code); }
			};
			this.reTimer = setInterval(tick, 1000);
			tick();
		}
		// Neue Leitung steht: beide sagen, wie viele Entscheidungen sie schon kennen, der Rest wird nachgesendet
		onReopen() {
			if (!this.sid || !this.game || this.closed) return;
			this.send({ t: "resume", sid: this.sid, got: this.got });
		}
		reconnected() {
			this.lost = false;
			clearInterval(this.reTimer);
			this.opts.onReconnected && this.opts.onReconnected();
		}
		finalClose() {
			if (this.closed) return;
			this.closed = true;
			this.lost = false;
			clearInterval(this.reTimer);
			root.removeEventListener("pagehide", this.onPageHide);
			this.opts.onClose && this.opts.onClose();
			this.transport.close();
		}
		close() {
			if (!this.closed) this.send({ t: "bye" });
			clearInterval(this.reTimer);
			root.removeEventListener("pagehide", this.onPageHide);
			this.closed = true;
			this.transport.close();
		}
	}

	root.GwentNet = { OnlineSession, RemoteController, SendingController, stateHash, dataVersion, loadPeerJS };
})(window);
