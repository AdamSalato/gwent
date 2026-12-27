"use strict";
// Ein Raum für den gesamten Baum. Der Gastgeber verwaltet die Plätze und
// vermittelt die Entscheidungen zwischen den beiden Browsern eines Duells.
(function (root) {
	const prefix = "gwent-cup-v1-";
	function code() {
		const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
		return Array.from(crypto.getRandomValues(new Uint8Array(6)), x => chars[x % 32]).join("");
	}
	function send(conn, msg) { if (conn?.open) conn.send(msg); }
	class Room {
		constructor(cup, host, key) {
			this.cup = cup;
			this.host = host;
			this.code = key || code();
			this.links = new Map();
			this.closed = false;
		}
		async open() {
			await root.GwentNet.loadPeerJS();
			if (this.closed) return;
			const peer = this.peer = this.host ? new root.Peer(prefix + this.code, { debug: 1 }) : new root.Peer({ debug: 1 });
			this.timer = setTimeout(() => this.fail("Keine Verbindung zum Turnierraum."), 20000);
			peer.on("error", err => {
				if (err.type === "peer-unavailable") this.fail("Raum nicht gefunden. Prüfe den Code.");
				else if (!this.opened) this.fail("Turnierraum nicht erreichbar. " + err.message);
				else this.cup.app.toast("Verbindungsfehler im Turnierraum.");
			});
			peer.on("disconnected", () => { if (!this.closed && !peer.destroyed) peer.reconnect(); });
			if (this.host) peer.on("connection", conn => this.listen(conn));
			peer.on("open", () => {
				if (this.closed || this.opened) return;
				if (this.host) { this.connected(); this.cup.hostOpened(this.code); }
				else this.listen(peer.connect(prefix + this.code, { reliable: true, serialization: "json" }));
			});
		}
		connected() { clearTimeout(this.timer); this.opened = true; }
		listen(conn) {
			const key = "gwent.cup.ticket." + this.code;
			let id = null;
			if (!this.host) {
				this.link = conn;
				conn.on("open", () => {
					let ticket;
					try { ticket = sessionStorage.getItem(key); } catch {}
					send(conn, { type: "hello", version: root.GwentNet.dataVersion(), edition: root.Store.edition, ticket, name: root.Store.settings.name });
				});
			}
			const lost = () => {
				if (this.closed) return;
				if (!this.host) return this.fail("Verbindung unterbrochen. Mit demselben Code wieder beitreten.");
				if (this.links.get(id) !== conn) return;
				this.links.delete(id);
				this.cup.disconnected(id);
			};
			conn.on("close", lost);
			conn.on("error", lost);
			conn.on("data", msg => {
				if (this.closed || !msg || typeof msg !== "object") return;
				try {
					if (!this.host) {
						if (msg.type === "error") return this.fail(msg.text);
						if (msg.type === "ticket" && !this.opened && Number.isInteger(msg.id) && msg.id > 0 && msg.id < 16) {
							this.connected();
							try { sessionStorage.setItem(key, msg.ticket); } catch {}
							this.cup.joined(msg.id);
						} else if (this.opened && msg.type === "state") this.cup.receive(msg.state);
						else if (this.opened && msg.type === "move") this.cup.move(msg);
						else if (msg.type === "notice") this.cup.app.toast(msg.text);
					} else if (id === null && msg.type === "hello") {
						if (msg.edition !== this.cup.t.edition) throw Error("Bitte im Hauptmenü " + root.GwentEngine.EDITIONS[this.cup.t.edition].name + " wählen.");
						if (msg.version !== root.GwentNet.dataVersion()) throw Error("Unterschiedliche Spielversionen. Bitte neu laden.");
						const ticket = this.cup.seat(msg, this.links);
						id = ticket.id;
						this.links.set(id, conn);
						send(conn, { type: "ticket", ...ticket });
						this.cup.sync();
					} else if (this.links.get(id) === conn) this.cup.command(id, msg);
				} catch (e) {
					if (!this.host) return this.fail("Fehler im Turnierraum. " + e.message);
					send(conn, { type: id === null ? "error" : "notice", text: e.message });
					if (id === null) setTimeout(() => conn.close(), 300);
				}
			});
		}
		send(msg) { send(this.link, msg); }
		to(id, msg) { send(this.links.get(id), msg); }
		sync(t) {
			for (const [id, conn] of this.links) send(conn, { type: "state", state: root.Cup.view(t, id) });
		}
		fail(message) {
			if (this.closed) return;
			this.close();
			this.cup.roomLost(message);
		}
		close() {
			this.closed = true;
			clearTimeout(this.timer);
			this.peer?.destroy();
			this.links.clear();
		}
	}
	root.CupRoom = Room;
})(window);
