"use strict";
// Spielbrett: Darstellung, Animationen und Eingaben des lokalen Spielers
(function (root) {
	const E = root.GwentEngine;
	const CV = root.CardView;
	const ROWNAMES = ["Nahkampf", "Fernkampf", "Belagerung"];
	const ROWCLS = ["close", "ranged", "siege"];
	const SPEED = { normal: 1, fast: 0.55, instant: 0.2 };
	const sleep = ms => new Promise(r => setTimeout(r, ms));

	function h(html) {
		const t = document.createElement("template");
		t.innerHTML = html.trim();
		return t.content.firstElementChild;
	}

	const PANEL = side => `
		<div class="ppanel ${side}">
			<div class="leader-slot" title="Anführer"></div>
			<div class="pinfo">
				<div class="avatar"><img class="shield" alt=""></div>
				<div class="meta">
					<div class="pname"></div>
					<div class="pdeck"></div>
					<div class="pstats">
						<span class="hcount" title="Karten auf der Hand"><img src="images/icons/icon_card_count.png" alt=""><b>0</b><svg class="ldr-ico" viewBox="0 0 24 26" aria-hidden="true"><defs><linearGradient id="ldrg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1c96a"/><stop offset="1" stop-color="#b8862e"/></linearGradient></defs><path d="M6 3.2l2.6 2.4L12 1.6l3.4 4 2.6-2.4.7 5.6H5.3z" fill="url(#ldrg)" stroke="#3a2105" stroke-width="1.1" stroke-linejoin="round"/><circle cx="12" cy="13" r="4.4" fill="url(#ldrg)" stroke="#3a2105" stroke-width="1.1"/><path d="M3.2 25c.4-4.9 4-7.6 8.8-7.6s8.4 2.7 8.8 7.6z" fill="url(#ldrg)" stroke="#3a2105" stroke-width="1.1" stroke-linejoin="round"/></svg></span>
					</div>
				</div>
			</div>
			<div class="passed-badge">Gepasst</div>
		</div>`;
	const BOARD_SKINS = ["nilfgaard", "monsters", "scoiatael", "realms", "skellige"];
	// Fahne mit Gesamtstärke und gewonnenen Runden (in Fraktionsfarbe)
	const BANNER = side => `
		<div class="pbanner ${side}">
			<div class="ptotal" title="Gesamtstärke"><span>0</span></div>
			<span class="gems" title="Rundensiege / Leben"><i></i><i></i></span>
		</div>`;
	const ROW = (side, r) => `
		<div class="row r-${ROWCLS[r]}" data-side="${side}" data-r="${r}">
			<div class="rscore"><span>0</span></div>
			<div class="rspecial" data-side="${side}" data-r="${r}" title="Spezialslot (Horn, Schild, …)"></div>
			<img class="rowicon side l" src="images/icons/card_row_${ROWCLS[r]}.png" alt="">
			<div class="rcards"><img class="rowicon" src="images/icons/card_row_${ROWCLS[r]}.png" alt=""></div>
			<img class="rowicon side r" src="images/icons/card_row_${ROWCLS[r]}.png" alt="">
			<div class="rwx"></div>
		</div>`;

	// Besondere Schadensanimationen (Beta), fest je Karten-ID. Alle anderen Karten nutzen das rote Standardgeschoss.
	const THEMES = new Set(["fire", "poison", "lightning", "claw"]);
	const VFX_THEME = {};
	const theme = (kind, ids) => ids.forEach(id => { VFX_THEME[id] = kind; });
	// Feuer: Drachen, Sprengstoff, Hitze
	theme("fire", ["112102", "112107", "112205", "112206", "132404", "142101", "143301", "162306", "200018", "200135", "200209", "201637", "201693"]);
	// Gift: Gifte, Sporen und giftige Pflanzen
	theme("poison", ["113306", "200009", "200023", "200038", "200224", "200226", "201662", "201713", "201744"]);
	theme("lightning", ["113301"]);
	// Krallen: Raubtiere, Werwesen, Vampire
	theme("claw", ["112104", "132313", "132409", "152209", "152210", "152301", "153301", "200055", "200073", "200088", "200103", "200104", "200139", "201599", "201623"]);
	class BoardUI {
		constructor(host) {
			this.host = host;
			this.el = h(`<section class="game-root">
				<div class="board">
					<aside class="col-left">
						${PANEL("op")}
						${BANNER("op")}
						<div class="weather-zone"><span class="wz-label">Wetter</span><div class="wz-cards"></div><div class="wz-emote op"></div><div class="wz-emote me"></div><div class="spec-float"></div></div>
						${BANNER("me")}
						${PANEL("me")}
					</aside>
					<main class="field">
						<div class="ophand"></div>
						<div class="rows rows-op">${ROW("op", 2)}${ROW("op", 1)}${ROW("op", 0)}</div>
						<div class="midline"><span class="round-label">Runde 1</span><span class="turn-label"></span></div>
						<div class="rows rows-me">${ROW("me", 0)}${ROW("me", 1)}${ROW("me", 2)}</div>
						<div class="handbar"><div class="hand"></div></div>
					</main>
					<aside class="col-right">
						<div class="piles op"><div class="pile grave" title="Friedhof des Gegners"><span class="plabel">Friedhof</span><b>0</b></div><div class="pile deck" title="Deck des Gegners"><span class="plabel">Deck</span><b>0</b></div></div>
						<div class="infobox">
							<div class="log"><div class="log-head">Verlauf</div><div class="log-list"></div></div>
							<div class="inspector hidden"></div>
						</div>
						<div class="piles me"><div class="pile grave" title="Dein Friedhof"><span class="plabel">Friedhof</span><b>0</b></div><div class="pile deck" title="Dein Deck"><span class="plabel">Deck</span><b>0</b></div></div>
						<div class="actions">
							<button class="btn-play hidden" type="button">Ausspielen</button>
							<button class="btn-pass" type="button" disabled>Passen</button>
						</div>
					</aside>
				</div>
				<div class="banner"><div class="banner-inner"><img alt=""><span></span></div></div>
				<div class="turnflash"><span></span></div>
				<div class="played"></div>
				<div class="modal hidden"><button type="button" class="modal-restore" title="Auswahl wieder anzeigen">▲ Auswahl anzeigen</button><div class="modal-box"><button type="button" class="modal-min" title="Fenster ausblenden und das Spielfeld ansehen">▼ Spielfeld ansehen</button><h2></h2><p class="hint"></p><div class="modal-cards"></div><div class="modal-detail"></div><div class="modal-btns"></div></div></div>
				<div class="modal zview hidden"><div class="modal-box"><h2></h2><p class="hint"></p><div class="modal-cards"></div><div class="modal-detail"></div><div class="modal-btns"></div></div></div>
				<div class="endscreen hidden"></div>
				<div class="topbar">
					<button class="tb-emote hidden" type="button" title="Emote senden">💬</button>
					<button class="tb-cup hidden" type="button" title="Turnierbaum, Standings und Decks" aria-label="Turnierstand und Decks">♛</button>
					<button class="tb-menu" type="button" title="Menü (Esc)">☰</button>
				</div>
				<div class="emote-menu hidden"></div>
				<div class="gamemenu hidden"><div class="gm-box"><h2>Pause</h2>
					<button data-act="resume" type="button">Weiterspielen</button>
					<button data-act="rules" type="button">Regeln</button>
					<button data-act="pause" type="button" title="Gespeichert wird der Stand vom Beginn deines Zuges">Speichern &amp; beenden</button>
					<button data-act="forfeit" type="button" class="danger">Aufgeben</button>
				</div></div>
				<div class="toast hidden"></div>
			</section>`);
			host.appendChild(this.el);
			this.$ = sel => this.el.querySelector(sel);
			this.els = new Map();
			this.zones = new Map();
			this.pending = null;
			this.choice = null;
			this.sel = null;
			this.hoverUid = null;
			this.bind();
		}

		// --------------------------------------------------------------- Setup
		mount(game, local, opts = {}) {
			this.game = game;
			if (root.Premium) root.Premium.game = game;
			this.local = local;
			this.opts = opts;
			this.spectate = !!opts.spectate;
			this.els.clear();
			this.zones.clear();
			this.el.querySelectorAll(".card").forEach(c => c.remove());
			this.$(".log-list").innerHTML = "";
			this.$(".endscreen").classList.add("hidden");
			this.$(".modal").classList.add("hidden");
			this.$(".gamemenu").classList.add("hidden");
			this.$(".tb-emote").classList.toggle("hidden", !opts.emotes);
			this.$(".tb-cup").classList.toggle("hidden", !opts.onTournament);
			this.$(".tb-cup").onclick = opts.onTournament || null;
			this.$(".modal.zview").classList.add("hidden");
			this.$(".inspector").classList.add("hidden");
			this.$(".toast").classList.add("hidden");
			this.$('.gamemenu [data-act="pause"]').classList.toggle("hidden", !opts.onPause);
			this.el.classList.toggle("spectate", this.spectate);
			this.lastTurnBanner = null;
			this.redrawWaiting = false;
			this.over = false;
			this.render(true);
		}
		get speed() { return SPEED[root.Store.settings.speed] || 1; }
		wait(ms) { return sleep(ms * this.speed); }
		sideOf(p) { return p === this.local ? "me" : "op"; }

		// --------------------------------------------------------------- Events
		bind() {
			const el = this.el;
			el.addEventListener("click", e => { if (this.dragJustEnded) { this.dragJustEnded = false; return; } this.onClick(e); });
			el.addEventListener("pointerdown", e => this.dragStart(e));
			el.addEventListener("pointermove", e => this.hoverSlot(e));
			el.addEventListener("pointerup", () => { if (this.drag && !this.drag.active) this.drag = null; });
			el.addEventListener("contextmenu", e => {
				const c = e.target.closest(".card, .ophand .cback.revealed, .spec-float .bigcard");
				e.preventDefault();
				if (c) this.showDetailModal(Number(c.dataset.uid));
			});
			el.addEventListener("mouseover", e => {
				const rv = e.target.closest(".ophand .cback.revealed");
				if (rv) return this.inspect(Number(rv.dataset.uid), rv);
				const sf = e.target.closest(".spec-float .bigcard");
				if (sf) return this.inspect(Number(sf.dataset.uid), sf, true);
				const c = e.target.closest(".card");
				if (c && !c.closest(".modal")) this.inspect(Number(c.dataset.uid), c);
			});
			el.addEventListener("mouseout", e => {
				if (e.target.closest(".ophand .cback.revealed")) return this.inspect(null);
				const sf = e.target.closest(".spec-float .bigcard");
				if (sf && (!e.relatedTarget || !sf.contains(e.relatedTarget))) return this.inspect(null);
				const c = e.target.closest(".card");
				if (c && (!e.relatedTarget || !c.contains(e.relatedTarget))) this.inspect(null);
			});
			// Auswahlfenster ausblenden / wieder zeigen
			this.$(".modal-min").addEventListener("click", () => { const m = this.$(".modal"); m.classList.add("min"); this.$(".modal-restore").textContent = "▲ " + (this.$(".modal-box h2").textContent || "Auswahl") + " – wieder anzeigen"; });
			this.$(".modal-restore").addEventListener("click", () => this.$(".modal").classList.remove("min"));
			this.$(".btn-pass").addEventListener("click", () => this.clickPass());
			this.$(".btn-play").addEventListener("click", () => this.playSelectedGlobal());
			this.$(".tb-menu").addEventListener("click", () => this.toggleMenu());
			this.$(".tb-emote").addEventListener("click", () => this.toggleEmotes());
			this.$(".gamemenu").addEventListener("click", e => {
				const b = e.target.closest("button");
				if (e.target === this.$(".gamemenu")) return this.toggleMenu(false);
				if (!b) return;
				const act = b.dataset.act;
				if (act === "resume") this.toggleMenu(false);
				if (act === "rules") window.open("rules.html#" + root.Store.edition, "_blank");
				if (act === "pause") { this.toggleMenu(false); if (this.over) { if (this.opts.onExit) this.opts.onExit(); } else if (this.opts.onPause) this.opts.onPause(); }
				if (act === "forfeit") this.confirmForfeit();
			});
			this.$(".modal").addEventListener("click", e => {
				if (e.target === this.$(".modal") && this.modalCancelable) this.closeModal();
			});
			// Friedhof/Kartenansicht: eigenes Fenster, damit eine offene (oder minimierte) Auswahl erhalten bleibt
			this.$(".modal.zview").addEventListener("click", e => { if (e.target === this.$(".modal.zview")) this.closeView(); });
			document.addEventListener("keydown", e => {
				if (!this.el.isConnected || this.el.offsetParent === null || document.querySelector(".cup-cover, #dialog:not(.hidden)")) return;
				if (e.key === "Escape") {
					if (!this.$(".modal.zview").classList.contains("hidden")) return this.closeView();
					if (!this.$(".modal").classList.contains("hidden") && this.modalCancelable) return this.closeModal();
					if (this.sel) return this.deselect();
					this.toggleMenu();
				} else if (e.key === " " && this.pending && e.target.tagName !== "INPUT") {
					e.preventDefault();
					this.clickPass();
				} else if (e.key.toLowerCase() === "x" && this.pending) {
					this.selectLeader();
				}
			});
			window.addEventListener("resize", () => this.layoutOverlaps());
		}

		onClick(e) {
			if (e.target.closest(".modal, .gamemenu, .endscreen, .topbar, .emote-menu")) {
				const em = e.target.closest(".emote-menu button");
				if (em) { this.opts.onEmote && this.opts.onEmote(em.dataset.id); this.showEmote("me", em.dataset.id); this.toggleEmotes(false); }
				return;
			}
			const cardEl = e.target.closest(".card");
			const pile = e.target.closest(".pile");
			if (pile && !this.sel) {
				const side = pile.parentElement.classList.contains("me") ? this.local : 1 - this.local;
				if (pile.classList.contains("grave")) return this.viewZone(side, "grave");
				return;
			}
			if (cardEl) {
				const uid = Number(cardEl.dataset.uid);
				if (cardEl.classList.contains("target")) return this.pickTarget({ target: uid });
				if (cardEl.closest(".leader-slot")) {
					if (cardEl.closest(".ppanel.me") && this.pending) return this.selectLeader();
					return this.showDetailModal(uid);
				}
				if (cardEl.closest(".hand") && this.pending) return this.selectCard(uid);
				if (cardEl.closest(".hand")) return; // nicht am Zug
				// Karte auf dem Feld angeklickt: ggf. Reihe als Ziel
			}
			const rowEl = e.target.closest(".row");
			if (rowEl && rowEl.classList.contains("target")) return this.pickTarget({ row: this.rowRef(rowEl), x: e.clientX, rowEl });
			const spEl = e.target.closest(".rspecial");
			if (spEl && spEl.closest(".row").classList.contains("target")) return this.pickTarget({ row: this.rowRef(spEl.closest(".row")) });
			const wz = e.target.closest(".weather-zone");
			if (wz && wz.classList.contains("target")) return this.pickTarget({ zone: "weather" });
			if (this.sel && this.selGlobal && e.target.closest(".field")) return this.playSelectedGlobal();
			if (rowEl && !this.sel) return; // nichts gewählt
			if (this.sel && !e.target.closest(".hand")) this.deselect();
		}
		// --------------------------------------------------------------- Drag & Drop / Positionswahl
		slotPos(rowEl, x) {
			const els = [...rowEl.querySelectorAll(".rcards .card:not(.drag-src)")];
			return els.filter(el => { const b = el.getBoundingClientRect(); return b.left + b.width / 2 < x; }).length;
		}
		showSlot(rowEl, x) {
			const rc = rowEl ? rowEl.querySelector(".rcards") : null;
			let ph = this.el.querySelector(".slot-ph");
			if (!rc) { if (ph) ph.remove(); return; }
			if (!ph) { ph = document.createElement("div"); ph.className = "slot-ph"; }
			const cards = [...rc.querySelectorAll(".card:not(.drag-src)")];
			const pos = this.slotPos(rowEl, x);
			const ref = cards[pos] || null;
			if (ph.parentElement !== rc || ph.nextElementSibling !== ref) rc.insertBefore(ph, ref);
		}
		hideSlot() { const ph = this.el.querySelector(".slot-ph"); if (ph) ph.remove(); }
		hoverSlot(e) {
			if (this.drag) return this.dragMove(e);
			if (!this.game || !this.game.bt || !this.selOpts || typeof this.sel !== "number" && this.sel !== "leader") return;
			const rowEl = e.target.closest(".row");
			if (rowEl && rowEl.classList.contains("target") && !e.target.closest(".rspecial")) this.showSlot(rowEl, e.clientX);
			else this.hideSlot();
		}
		dragStart(e) {
			if (!this.pending || e.button > 0) return;
			const cardEl = e.target.closest(".hand .card") || (e.target.closest(".ppanel.me .leader-slot .card"));
			if (!cardEl) return;
			const isLeader = !!cardEl.closest(".leader-slot");
			const uid = Number(cardEl.dataset.uid);
			const opts = this.optionsFor(isLeader ? "leader" : uid);
			if (!opts.length || !opts.some(o => o.row || o.target)) return;
			this.drag = { uid, isLeader, el: cardEl, x0: e.clientX, y0: e.clientY, active: false, pid: e.pointerId };
		}
		dragMove(e) {
			const d = this.drag;
			if (!d.active) {
				if (e.buttons === 0 || !this.pending) { this.drag = null; return; }
				if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return;
				d.active = true;
				if (d.isLeader) { if (this.sel !== "leader") this.selectLeader(); } else if (this.sel !== d.uid) this.selectCard(d.uid);
				const r = d.el.getBoundingClientRect();
				const gh = d.el.cloneNode(true);
				gh.classList.add("drag-ghost");
				gh.classList.remove("selected", "playable");
				gh.style.width = r.width + "px"; gh.style.height = r.height + "px";
				document.body.appendChild(gh);
				d.ghost = gh; d.dx = r.width / 2; d.dy = r.height * 0.6;
				d.el.classList.add("drag-src");
				try { this.el.setPointerCapture(d.pid); } catch (err) { }
				const up = ev => { this.el.removeEventListener("pointerup", up); this.el.removeEventListener("pointercancel", up); this.dragEnd(ev); };
				this.el.addEventListener("pointerup", up);
				this.el.addEventListener("pointercancel", up);
			}
			d.ghost.style.transform = "translate(" + (e.clientX - d.dx) + "px," + (e.clientY - d.dy) + "px) rotate(-3deg)";
			const under = document.elementFromPoint(e.clientX, e.clientY);
			const rowEl = under && under.closest(".row");
			this.el.querySelectorAll(".row.drop-over").forEach(r => r !== rowEl && r.classList.remove("drop-over"));
			if (rowEl && rowEl.classList.contains("target")) { rowEl.classList.add("drop-over"); if (this.game.bt) this.showSlot(rowEl, e.clientX); }
			else this.hideSlot();
		}
		dragEnd(e) {
			const d = this.drag;
			this.drag = null;
			if (!d || !d.active) return;
			this.dragJustEnded = true;
			setTimeout(() => (this.dragJustEnded = false), 50);
			d.ghost.remove();
			d.el.classList.remove("drag-src");
			this.el.querySelectorAll(".row.drop-over").forEach(r => r.classList.remove("drop-over"));
			this.hideSlot();
			const under = document.elementFromPoint(e.clientX, e.clientY);
			if (!under) return;
			const cardT = under.closest(".card.target");
			if (cardT) return this.pickTarget({ target: Number(cardT.dataset.uid) });
			const rowEl = under.closest(".row");
			if (rowEl && rowEl.classList.contains("target")) return this.pickTarget({ row: this.rowRef(rowEl), x: e.clientX, rowEl });
			if (this.selGlobal && under.closest(".field")) return this.playSelectedGlobal();
		}
		rowRef(rowEl) {
			const side = rowEl.dataset.side === "me" ? this.local : 1 - this.local;
			return { side, r: Number(rowEl.dataset.r) };
		}

		// --------------------------------------------------------------- Rendering
		cardEl(card) {
			let el = this.els.get(card.uid);
			if (el && el.dataset.key && el.dataset.key !== card.key) {
				// Karte hat sich verwandelt (z. B. Wütender Berserker → Wütender Bär): neu aufbauen
				const old = el;
				el = CV.small(card);
				if (old.parentNode) old.parentNode.replaceChild(el, old);
				this.els.set(card.uid, el);
			}
			if (!el) {
				el = CV.small(card);
				this.els.set(card.uid, el);
			}
			el.dataset.key = card.key;
			return el;
		}
		zoneAnchor(zone) {
			// Bildschirmposition verborgener Zonen
			const [z, a] = zone.split(":");
			const side = Number(a) === this.local ? "me" : "op";
			if (z === "deck") return this.$(".piles." + side + " .deck");
			if (z === "grave") return this.$(".piles." + side + " .grave");
			if (z === "hand") return side === "me" ? this.$(".hand") : this.$(".ophand");
			return null;
		}
		scanZones() {
			const g = this.game, s = g.s;
			const m = new Map();
			for (let p = 0; p < 2; p++) {
				for (const z of ["hand", "deck", "grave"]) for (const c of s.players[p][z]) m.set(c.uid, z + ":" + p);
				for (let r = 0; r < 3; r++) {
					for (const c of s.rows[p][r].cards) m.set(c.uid, "row:" + p + ":" + r);
					for (const c of s.rows[p][r].special) m.set(c.uid, "special:" + p + ":" + r);
				}
				if (s.players[p].leader) m.set(s.players[p].leader.uid, "leader:" + p);
			}
			for (const c of s.weather) m.set(c.uid, "weather");
			return m;
		}

		render(instant = false) {
			const g = this.game;
			if (!g) return;
			const s = g.s;
			const L = this.local, O = 1 - L;
			// Positionen vorher merken (FLIP)
			const before = new Map();
			for (const [uid, el] of this.els) if (el.isConnected) before.set(uid, el.getBoundingClientRect());
			const prevZones = this.zones;
			const zones = this.scanZones();
			const visible = new Set();
			const place = (container, cards) => {
				let i = 0;
				for (const c of cards) {
					const el = this.cardEl(c);
					CV.setPower(el, c);
					visible.add(c.uid);
					const at = container.children[i];
					if (at !== el) container.insertBefore(el, at || null);
					i++;
				}
				while (container.children.length > i) {
					const extra = container.children[i];
					if (extra.classList.contains("card")) extra.remove(); else i++;
				}
			};
			// Reihen
			for (const [side, p] of [["me", L], ["op", O]]) {
				for (let r = 0; r < 3; r++) {
					const rowEl = this.$(".rows-" + side + ` .row[data-r="${r}"]`);
					const row = s.rows[p][r];
					const sorted = g.bt ? row.cards.slice() : row.cards.slice().sort((a, b) => sortKey(g, a) - sortKey(g, b));
					place(rowEl.querySelector(".rcards"), sorted);
					place(rowEl.querySelector(".rspecial"), row.special);
					rowEl.querySelector(".rscore span").textContent = g.rowTotal(p, r);
					rowEl.classList.toggle("shielded", g.isShielded(p, r));
					rowEl.classList.toggle("horned", row.special.some(c => g.has(c, "horn")) || row.cards.some(c => g.active(c, "horn")));
				}
			}
			// Wetter
			const wr = g.weatherRows();
			const wtype = r => {
				for (const c of s.weather) for (const a of g.d(c).abilities) if ((a === "frost" && r === 0) || (a === "fog" && r === 1) || (a === "rain" && r === 2)) return a;
				return "";
			};
			if (g.bt) {
				const haz = ["frost", "fog", "rain", "storm", "heatwave", "ragh", "dream", "pit", "bloodmoon"];
				for (const [side, p] of [["me", L], ["op", O]]) this.el.querySelectorAll(".rows-" + side + " .row").forEach(rowEl => {
					const sp = s.rows[p][Number(rowEl.dataset.r)].special[0];
					rowEl.dataset.weather = sp && haz.includes(sp.rfx) ? sp.rfx : "";
					rowEl.dataset.boon = sp && (sp.rfx === "froth" || sp.rfx === "fullmoon") ? sp.rfx : "";
				});
				for (const [uid, el] of this.els) { const c = g.findCard(uid); if (c && el.isConnected) el.classList.toggle("facedown", !!c.amb && c.holder !== L && !this.spectate); }
			} else this.el.querySelectorAll(".row").forEach(rowEl => {
				const r = Number(rowEl.dataset.r);
				const w = wr[r] ? wtype(r) : "";
				rowEl.dataset.weather = w;
			});
			place(this.$(".wz-cards"), s.weather);
			// Hand
			const myHand = s.players[L].hand.slice().sort((a, b) => handSort(g, a, b));
			place(this.$(".hand"), myHand);
			// Gegnerhand (Rückseiten)
			const opN = s.players[O].hand.length;
			const oh = this.$(".ophand");
			const revKey = g.bt ? s.players[O].hand.map(c => c.rev ? c.uid : 0).join(",") : "";
			if (oh.childElementCount !== opN || oh.dataset.rev !== revKey) {
				oh.innerHTML = "";
				oh.dataset.rev = revKey;
				const back = CV.back(s.players[O].faction);
				for (let i = 0; i < opN; i++) {
					const oc = s.players[O].hand[i];
					const b = document.createElement("div");
					b.className = "cback";
					if (g.bt && oc && oc.rev) { b.classList.add("revealed"); b.title = g.d(oc).name + " (" + oc.power + ")"; b.style.backgroundImage = "url('" + CV.thumb(g.d(oc)) + "')"; b.dataset.uid = oc.uid; }
					else b.style.backgroundImage = "url('" + back + "')";
					oh.appendChild(b);
				}
			}
			// Friedhof (oberste Karte) & Deck
			for (const [side, p] of [["me", L], ["op", O]]) {
				const pl = s.players[p];
				const gEl = this.$(".piles." + side + " .grave");
				const top = pl.grave.length ? [pl.grave[pl.grave.length - 1]] : [];
				place(gEl, top);
				gEl.querySelector("b").textContent = pl.grave.length;
				const dEl = this.$(".piles." + side + " .deck");
				dEl.style.backgroundImage = pl.deck.length ? "url('" + CV.back(pl.faction) + "')" : "none";
				dEl.querySelector("b").textContent = pl.deck.length;
				this.renderPanel(side, p);
				if (pl.leader) visible.add(pl.leader.uid);
			}
			// Mittellinie
			const t0 = g.total(L), t1 = g.total(O);
			this.$(".round-label").textContent = "Runde " + Math.max(1, s.round);
			this.$(".pbanner.me .ptotal").classList.toggle("lead", t0 > t1);
			this.$(".pbanner.op .ptotal").classList.toggle("lead", t1 > t0);

			// Verschwundene Karten (FLIP-Geister)
			for (const [uid, el] of this.els) {
				if (visible.has(uid)) continue;
				if (el.isConnected) el.remove();
				const rect = before.get(uid);
				if (rect && !instant) {
					const z = zones.get(uid);
					const anchor = z ? this.zoneAnchor(z) : null;
					this.ghost(el, rect, anchor ? anchor.getBoundingClientRect() : null);
				}
				if (!zones.has(uid)) this.els.delete(uid);
			}
			this.layoutOverlaps();
			if (instant) { this.zones = zones; return; }
			// FLIP-Animation
			for (const uid of visible) {
				const el = this.els.get(uid);
				const now = el.getBoundingClientRect();
				let from = before.get(uid);
				let fromHidden = false;
				if (!from) {
					const pz = prevZones.get(uid);
					const anchor = pz ? this.zoneAnchor(pz) : null;
					if (anchor) {
						// Aus verdeckter Zone (Gegnerhand, Deck, Friedhof): kartengroß und dezent einblenden
						const a = anchor.getBoundingClientRect();
						from = { left: a.left + a.width / 2 - now.width / 2, top: a.top + a.height / 2 - now.height / 2, width: now.width, height: now.height };
						fromHidden = true;
					}
				}
				if (!from || !now.width) continue;
				const dx = from.left + from.width / 2 - (now.left + now.width / 2);
				const dy = from.top + from.height / 2 - (now.top + now.height / 2);
				let sc = from.width && now.width ? from.width / now.width : 1;
				sc = Math.max(0.6, Math.min(1.25, sc));
				if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sc - 1) < 0.02) continue;
				const k0 = { transform: `translate(${dx}px, ${dy}px) scale(${fromHidden ? 0.85 : sc})`, zIndex: 50 };
				if (fromHidden) k0.opacity = 0;
				el.animate([k0, { transform: "none", opacity: 1, zIndex: 50 }], { duration: (fromHidden ? 520 : 420) * this.speed, easing: "cubic-bezier(.25,.8,.25,1)" });
			}
			this.zones = zones;
			this.refreshInteractive();
		}
		ghost(el, from, to) {
			const gh = el.cloneNode(true);
			gh.classList.add("ghost");
			Object.assign(gh.style, { position: "fixed", left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px", margin: 0 });
			document.body.appendChild(gh);
			const dx = to ? to.left + to.width / 2 - (from.left + from.width / 2) : 0;
			const dy = to ? to.top + to.height / 2 - (from.top + from.height / 2) : 0;
			const sc = to ? Math.min(1.2, (to.height || from.height) / from.height) : 0.6;
			const an = gh.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: to ? 0.85 : 0 }], { duration: 450 * this.speed, easing: "ease-in" });
			an.onfinish = () => gh.remove();
		}
		layoutOverlaps() {
			const fit = (cont, minGap = 2) => {
				const cards = [...cont.children].filter(c => c.classList.contains("card"));
				if (!cards.length) return;
				const W = cont.clientWidth;
				const cw = cards[0].offsetWidth;
				const n = cards.length;
				let ov = minGap;
				if (n * (cw + minGap) > W && n > 1) ov = (W - n * cw) / (n - 1);
				cont.style.setProperty("--ov", ov + "px");
			};
			this.el.querySelectorAll(".rcards, .hand, .wz-cards").forEach(c => fit(c));
		}
		renderPanel(side, p) {
			const g = this.game, s = g.s, pl = s.players[p];
			const pan = this.$(".ppanel." + side);
			pan.querySelector(".pname").textContent = pl.name;
			pan.querySelector(".pdeck").textContent = (root.FACTIONS[pl.faction] || {}).name + (pl.title ? " · " + pl.title.replace(/^[^-]+ - /, "") : "");
			pan.querySelector(".shield").src = "images/icons/deck_shield_" + pl.faction + ".png";
			const ban = this.$(".pbanner." + side);
			ban.style.setProperty("--fc", (root.FACTIONS[pl.faction] || {}).color || "#999");
			ban.dataset.f = pl.faction;
			// Brett-Seite im Stil der Fraktion
			const rowsEl = this.$(".rows-" + side);
			const skin = BOARD_SKINS.includes(pl.faction) ? pl.faction : "neutral";
			if (rowsEl.dataset.f !== skin) rowsEl.dataset.f = skin;
			const gems = ban.querySelectorAll(".gems i");
			gems[0].classList.toggle("on", pl.health >= 1);
			gems[1].classList.toggle("on", pl.health >= 2);
			// Handkarten (ohne Anführer); darunter das Anführer-Symbol – grau, sobald der Anführer genutzt ist
			const hc = pan.querySelector(".hcount");
			const ldrOn = !!(pl.leader && pl.leaderAvailable);
			hc.querySelector("b").textContent = pl.hand.length;
			hc.classList.toggle("ldr-used", !ldrOn);
			hc.title = "Karten auf der Hand: " + pl.hand.length + (ldrOn ? " · Anführer verfügbar" : " · Anführer genutzt");
			ban.querySelector(".ptotal span").textContent = g.total(p);
			pan.classList.toggle("passed", pl.passed && s.phase === "play");
			this.$(".rows-" + side).classList.toggle("passed", pl.passed && s.phase === "play");
			pan.classList.toggle("turn", s.cur === p);
			pan.style.setProperty("--fc", (root.FACTIONS[pl.faction] || {}).color || "#999");
			// Anführer
			const slot = pan.querySelector(".leader-slot");
			if (pl.leader) {
				const el = this.cardEl(pl.leader);
				if (el.parentElement !== slot) { slot.innerHTML = ""; slot.appendChild(el); }
				el.classList.toggle("used", !pl.leaderAvailable);
				el.classList.toggle("usable", side === "me" && !!this.pending && g.leaderActions(p).length > 0);
			}
		}

		// --------------------------------------------------------------- Inspektor
		inspect(uid, el, open) {
			const box = this.$(".inspector");
			const pinned = this.sel && typeof this.sel === "number" ? this.sel : null;
			const show = uid !== null && uid !== undefined ? uid : pinned;
			if (show === null || show === undefined) { box.classList.add("hidden"); this.$(".log").classList.remove("dim"); return; }
			// Schwebende Karte (Spezialkarte während ihrer Wirkung) liegt kurz in keiner Zone → Daten aus dem Schwebe-Stapel
			const fl = (this.specStack || []).find(x => x.uid === show);
			const card = this.game.findCard(show) || (this.choiceCards && this.choiceCards.get(show)) || (fl && { uid: fl.uid, key: fl.key });
			if (!card) return;
			const d = E.DEFS[card.key];
			if (!d) return;
			// Gegnerische Handkarten nie anzeigen
			const z = fl ? "" : this.zones.get(show) || "";
			if (!open && ((z === "hand:" + (1 - this.local) && !card.rev) || z.startsWith("deck:"))) return;
			box.innerHTML = "";
			if (card.amb && card.holder !== this.local && !this.spectate) {
				// verdeckte Karte des Gegners: keine Details verraten
				box.innerHTML = '<div class="insp-hidden"><b>Verdeckte Karte</b><span>Hinterhalt – wird aufgedeckt, sobald ihre Bedingung eintritt.</span></div>';
				box.classList.remove("hidden");
				this.$(".log").classList.add("dim");
				return;
			}
			box.appendChild(CV.detail(d, { power: z.startsWith("row") || (card.rev && card.power !== d.base) ? card.power : undefined, locked: card.locked, premium: !!(root.Premium && root.Premium.forCard(card, d)) }));
			box.classList.remove("hidden");
			this.$(".log").classList.add("dim");
		}
		showDetailModal(uid) {
			const fl = (this.specStack || []).find(x => x.uid === uid);
			const card = this.game.findCard(uid) || (this.choiceCards && this.choiceCards.get(uid)) || (fl && { uid: fl.uid, key: fl.key });
			if (!card || !E.DEFS[card.key]) return;
			const z = fl ? "" : this.zones.get(uid) || "";
			if (z === "hand:" + (1 - this.local) && !card.rev) return;
			if (card.amb && card.holder !== this.local && !this.spectate) return;
			const d = E.DEFS[card.key];
			const ov = h('<div class="detail-ov"><div class="detail-box"></div></div>');
			const beta = d.beta && card.base !== undefined;
			ov.querySelector(".detail-box").appendChild(CV.detail(d, { power: z.startsWith("row") || beta ? card.power : undefined, base: beta ? card.base : undefined, armor: beta ? card.armor : undefined, locked: card.locked, premium: !!(root.Premium && root.Premium.forCard(card, d)) }));
			ov.addEventListener("click", () => ov.remove());
			this.el.appendChild(ov);
		}

		// --------------------------------------------------------------- Zugeingabe
		awaitAction(legal) {
			return this.flushBatch().then(() => new Promise(resolve => {
				this.pending = { resolve, legal };
				this.$(".btn-pass").disabled = false;
				this.el.classList.add("my-turn");
				this.render();
			}));
		}
		finishAction(a) {
			const p = this.pending;
			if (!p) return;
			// Handposition der gespielten Karte merken (Startpunkt für Zielpfeil und Geschosse)
			const pel = a && a.uid !== undefined ? this.els.get(a.uid) : null;
			if (pel && pel.isConnected && pel.getBoundingClientRect().width) { const c = this.centerOf(pel); this.lastPlay = { uid: a.uid, x: c.x, y: c.y }; }
			else this.lastPlay = null;
			this.pending = null;
			this.deselect(true);
			this.$(".btn-pass").disabled = true;
			this.$(".btn-pass").classList.remove("confirm");
			this.el.classList.remove("my-turn");
			root.Sound.play("card");
			p.resolve(a);
			this.refreshInteractive();
		}
		clickPass() {
			if (!this.pending) return;
			const btn = this.$(".btn-pass");
			const confirmNeeded = root.Store.settings.confirmPass && !this.game.s.players[1 - this.local].passed;
			if (confirmNeeded && !btn.classList.contains("confirm")) {
				btn.classList.add("confirm");
				btn.textContent = "Wirklich passen?";
				clearTimeout(this.passTimer);
				this.passTimer = setTimeout(() => { btn.classList.remove("confirm"); btn.textContent = "Passen"; }, 2500);
				return;
			}
			btn.textContent = "Passen";
			this.finishAction({ type: "pass" });
		}
		optionsFor(sel) {
			if (!this.pending) return [];
			const L = this.pending.legal;
			if (sel === "leader") return L.filter(a => a.type === "leader");
			return L.filter(a => a.type === "play" && a.uid === sel);
		}
		selectCard(uid) {
			if (this.sel === uid) {
				// zweiter Klick: bei genau einer Möglichkeit direkt ausspielen
				const o = this.optionsFor(uid);
				if (o.length === 1) return this.finishAction(o[0]);
				return this.deselect();
			}
			const opts = this.optionsFor(uid);
			if (!opts.length) { this.toast("Diese Karte kann gerade nicht gespielt werden."); return; }
			this.sel = uid;
			root.Sound.play("explaining");
			this.applySelection(opts);
			this.inspect(uid);
		}
		selectLeader() {
			if (!this.pending) return;
			const opts = this.optionsFor("leader");
			const pl = this.game.s.players[this.local];
			if (!opts.length) {
				const meta = CV.leaderMeta(this.game.d(pl.leader));
				this.toast(this.game.s.flags.whiteflame ? "Anführerfähigkeiten sind aufgehoben." : !pl.leaderAvailable ? (meta.passive ? "Passive Fähigkeit – wirkt automatisch." : "Anführerfähigkeit bereits genutzt.") : "Gerade kein gültiges Ziel.");
				return this.showDetailModal(pl.leader.uid);
			}
			if (this.sel === "leader") return this.deselect();
			this.sel = "leader";
			this.applySelection(opts);
			this.inspect(pl.leader.uid);
		}
		applySelection(opts) {
			this.clearTargets();
			this.selOpts = opts;
			this.selGlobal = opts.find(a => !a.row && !a.target && !a.zone) || null;
			for (const a of opts) {
				if (a.row) {
					const side = a.row.side === this.local ? "me" : "op";
					this.$(".rows-" + side + ` .row[data-r="${a.row.r}"]`).classList.add("target");
				}
				if (a.zone === "weather") this.$(".weather-zone").classList.add("target");
				if (a.target) { const el = this.els.get(a.target); if (el) el.classList.add("target"); }
			}
			if (this.sel !== null && typeof this.sel === "number") {
				this.el.querySelectorAll(".hand .card").forEach(c => c.classList.toggle("selected", Number(c.dataset.uid) === this.sel));
			}
			if (this.sel === "leader") { const el = this.els.get(this.game.s.players[this.local].leader.uid); if (el) el.classList.add("selected"); }
			const btn = this.$(".btn-play");
			btn.classList.toggle("hidden", !this.selGlobal);
			btn.textContent = this.sel === "leader" ? "Fähigkeit nutzen" : "Ausspielen";
			this.el.classList.add("selecting");
		}
		clearTargets() {
			this.hideSlot();
			this.el.querySelectorAll(".target").forEach(x => x.classList.remove("target"));
			this.el.querySelectorAll(".card.selected").forEach(x => x.classList.remove("selected"));
			this.$(".btn-play").classList.add("hidden");
			this.el.classList.remove("selecting");
		}
		deselect(silent) {
			if (this.sel !== null && !silent) root.Sound.play("discard");
			this.sel = null;
			this.selOpts = null;
			this.selGlobal = null;
			this.clearTargets();
			this.inspect(null);
		}
		pickTarget(t) {
			if (!this.selOpts) return;
			if (t.row && t.rowEl && this.game && this.game.bt) {
				// Gwent Beta: Position in der Reihe aus der Klick-/Ablageposition bestimmen
				this.hideSlot();
				const pos = this.slotPos(t.rowEl, t.x);
				const opts = this.selOpts.filter(o => o.row && o.row.side === t.row.side && o.row.r === t.row.r);
				const a = opts.find(o => o.pos === pos) || opts.sort((x, y) => Math.abs(x.pos - pos) - Math.abs(y.pos - pos))[0];
				if (a) this.finishAction(a);
				return;
			}
			const a = this.selOpts.find(o =>
				(t.row ? o.row && o.row.side === t.row.side && o.row.r === t.row.r && !o.target : true) &&
				(t.target ? o.target === t.target : true) &&
				(t.zone ? o.zone === t.zone : true));
			if (a) this.finishAction(a);
		}
		playSelectedGlobal() {
			if (this.selGlobal) this.finishAction(this.selGlobal);
		}
		refreshInteractive() {
			const my = !!this.pending;
			this.el.querySelectorAll(".hand .card").forEach(c => {
				const ok = my && this.optionsFor(Number(c.dataset.uid)).length > 0;
				c.classList.toggle("playable", ok);
				c.classList.toggle("unplayable", my && !ok);
			});
			if (this.game) this.renderPanel("me", this.local);
		}

		// --------------------------------------------------------------- Auswahl-Dialoge
		awaitChoice(req) {
			return this.flushBatch().then(() => new Promise(resolve => this.openChoice(req, resolve)));
		}
		openChoice(req, resolve) {
			if (req.kind === "cards" && !req.redraw && !req._list && this.canBoardPick(req)) return this.boardPick(req, resolve);
			if (req.kind === "option" && !req._list && req.options.length && req.options.every(o => o.row) && this.$(".rows-me .row")) return this.boardRowPick(req, resolve);
			const g = this.game;
			const modal = this.$(".modal");
			const box = modal.querySelector(".modal-box");
			const cardsBox = box.querySelector(".modal-cards");
			const btns = box.querySelector(".modal-btns");
			const UNDO = E.UNDO;
			modal.oncontextmenu = null;
			if (req.cancelable) {
				const back = () => { modal.classList.add("hidden"); modal.oncontextmenu = null; resolve(UNDO); };
				setTimeout(() => {
					if (modal.classList.contains("hidden")) return;
					const b = h('<button type="button" class="btn-undo" title="Karte zurück auf die Hand (Rechtsklick)">↶ Zurück</button>');
					b.onclick = back; btns.appendChild(b);
				}, 0);
				modal.oncontextmenu = e => { e.preventDefault(); back(); };
			}
			const h2 = box.querySelector("h2");
			if (req.redraw && req.left !== undefined) {
				h2.textContent = "Mulligan ";
				const sm = document.createElement("small"); sm.className = "h2-sub";
				sm.textContent = "(Tausche noch " + req.left + (req.left === 1 ? " Karte)" : " Karten)");
				h2.appendChild(sm);
			} else h2.textContent = req.title || "Auswahl";
			box.querySelector(".hint").textContent = req.hint || (req.kind === "option" ? "" : req.min === 0 ? "Optional – du kannst auch ohne Auswahl bestätigen." : req.max > 1 ? "Wähle " + (req.min === req.max ? req.max : "bis zu " + req.max) + " Karten." : "Wähle eine Karte.");
			cardsBox.innerHTML = "";
			box.querySelector(".modal-detail").innerHTML = "";
			btns.innerHTML = "";
			this.modalCancelable = false;
			modal.classList.remove("hidden", "min", "anchored");
			box.style.marginTop = ""; box.style.maxHeight = "";
			modal.classList.toggle("redraw", !!req.redraw);
			// Nach dem ersten Layout die Position oben festhalten: wächst die Detailspalte rechts (langer Kartentext),
			// wird das Fenster nur nach unten größer – die Karten springen nicht mehr.
			// Handy/Querformat: die Position steht per CSS fest (oben, siehe „Touch-Fenster“). Messen wäre dort
			// unzuverlässig – das Fenster rutschte nach unten oder sprang bei jeder Mulligan-Karte zurück in die Mitte.
			const compact = window.matchMedia("(pointer: coarse), (max-height: 560px)").matches;
			if (!compact) requestAnimationFrame(() => requestAnimationFrame(() => {
				if (modal.classList.contains("hidden")) return;
				const mr = modal.getBoundingClientRect(), br = box.getBoundingClientRect();
				const top = Math.max(0, br.top - mr.top);
				box.style.marginTop = top + "px";
				box.style.maxHeight = "calc(100% - " + (top + 8) + "px)";
				modal.classList.add("anchored");
			}));
			if (req.kind === "option") {
				const shown = (req.show || []).map(u => g.findCard(u)).filter(Boolean);
				for (const c of shown) { const el = CV.large(g.d(c)); el.classList.add("static"); cardsBox.appendChild(el); }
				if (shown[0]) this.choiceDetail(g.d(shown[0]));
				if (req.options.length > 4) btns.classList.add("many"); else btns.classList.remove("many");
				if (!shown.length && req.options.length && req.options.every(o => o.card && g.d({ key: o.card }))) {
					// Wahl als Karten anzeigen (z. B. Gaunter O'Dim: Gier / Misstrauen / Vorsicht)
					for (const o of req.options) {
						const d = g.d({ key: o.card });
						const el = CV.large(d);
						el.classList.add("choice-card");
						el.title = o.label;
						el.addEventListener("mouseenter", () => this.choiceDetail(d));
						el.addEventListener("click", () => { root.Sound.play("card"); modal.classList.add("hidden"); resolve(o.id); });
						cardsBox.appendChild(el);
					}
					this.choiceDetail(g.d({ key: req.options[0].card }));
					box.querySelector(".hint").textContent = req.hint || "Klicke auf eine Karte.";
					return;
				}
				for (const o of req.options) {
					const b = h('<button type="button" class="primary"></button>');
					b.textContent = o.label;
					b.onclick = () => { modal.classList.add("hidden"); resolve(o.id); };
					btns.appendChild(b);
				}
				return;
			}
			let cards = req.options.map(u => g.findCard(u)).filter(Boolean);
			// Eigene Karten zuerst, dann gegnerische (durch Trennlinie abgesetzt).
			// Verdeckte gegnerische Handkarten erscheinen als Kartenrücken – in Handreihenfolge, damit die Sortierung nichts verrät.
			const zoneOf = c => { const l = g.locate(c.uid); return l ? l.zone : null; };
			const isOpp = c => c.holder !== undefined && c.holder !== this.local;
			const isHidden = c => isOpp(c) && zoneOf(c) === "hand" && !c.rev && !this.spectate;
			const oppHand = (g.s.players[1 - this.local] || {}).hand || [];
			const ownC = cards.filter(c => !isOpp(c)).sort((a, b) => handSort(g, a, b));
			const oppC = cards.filter(isOpp).sort((a, b) => (isHidden(a) || isHidden(b)) ? (isHidden(a) - isHidden(b)) || (oppHand.indexOf(a) - oppHand.indexOf(b)) : handSort(g, a, b));
			cards = ownC.concat(oppC);
			const zoneTxt = { hand: "Hand", deck: "Deck", grave: "Friedhof", row: "Feld" };
			const sep = (txt, cls) => { const e = h('<div class="mc-sep"></div>'); e.classList.add(cls); e.textContent = txt; cardsBox.appendChild(e); };
			const mixed = ownC.length && oppC.length;
			const picked = new Set();
			const confirm = h('<button type="button" class="primary"></button>');
			const update = () => {
				cardsBox.querySelectorAll(".bigcard").forEach(c => c.classList.toggle("picked", picked.has(Number(c.dataset.uid))));
				confirm.disabled = picked.size < req.min || picked.size > req.max;
				confirm.textContent = req.redraw ? "Fertig" : "Bestätigen" + (req.max > 1 ? " (" + picked.size + "/" + req.max + ")" : "");
			};
			const done = ans => { modal.classList.add("hidden"); resolve(ans); };
			if (mixed) sep("Deine Karten", "own");
			for (const c of cards) {
				if (oppC.length && c === oppC[0]) sep("Karten des Gegners", "opp");
				if (isHidden(c)) {
					// Verdeckte gegnerische Handkarte: nur Kartenrücken, auswählbar
					const el = h('<div class="bigcard mc-back"><span class="mc-tag">Hand</span></div>');
					el.style.backgroundImage = "url('" + CV.back(g.s.players[c.holder].faction) + "')";
					el.dataset.uid = c.uid;
					el.classList.add("mc-opp");
					const hid = () => { this.$(".modal-detail").innerHTML = '<div class="md-name">Verdeckte Karte</div><div class="md-type">Handkarte des Gegners</div><p>Welche Karte dahintersteckt, siehst du erst nach dem Aufdecken.</p>'; };
					el.addEventListener("mouseenter", hid);
					el.addEventListener("click", () => {
						root.Sound.play("card");
						if (picked.has(c.uid)) picked.delete(c.uid);
						else { if (req.max === 1) picked.clear(); if (picked.size < req.max) picked.add(c.uid); }
						update(); hid();
					});
					el.addEventListener("dblclick", () => { if (req.max === 1) done([c.uid]); });
					cardsBox.appendChild(el);
					continue;
				}
				const d = g.d(c);
				const lc = g.bt ? g.locate(c.uid) : null;
				const el = CV.large(d, Object.assign(lc && lc.zone === "row" ? { power: c.power, side: c.holder === this.local ? "me" : "op" } : lc && lc.zone !== "row" && d.beta && c.power !== d.base && d.type !== "special" ? { power: c.power } : {}, { premium: !!(root.Premium && root.Premium.forCard(c, d)) }));
				el.dataset.uid = c.uid;
				if (isOpp(c)) { el.classList.add("mc-opp"); const z = zoneTxt[zoneOf(c)]; if (z) el.appendChild(h('<span class="mc-tag">Gegner · ' + z + '</span>')); }
				if (req.redraw && this.lastRedrawIn === c.uid) el.classList.add("fresh");
				el.addEventListener("mouseenter", () => this.choiceDetail(d));
				el.addEventListener("click", () => {
					root.Sound.play("card");
					if (req.redraw) { root.Sound.play("redraw"); return done([c.uid]); }
					if (picked.has(c.uid)) picked.delete(c.uid);
					else {
						if (req.max === 1) picked.clear();
						if (picked.size < req.max) picked.add(c.uid);
					}
					if (req.max === 1 && req.min === 1 && !root.matchMedia("(hover: none)").matches) { /* Bestätigen nötig */ }
					update();
					this.choiceDetail(d);
				});
				el.addEventListener("dblclick", () => { if (!req.redraw && req.max === 1) done([c.uid]); });
				cardsBox.appendChild(el);
			}
			confirm.onclick = () => done(req.redraw ? [] : [...picked]);
			btns.appendChild(confirm);
			const first = cards.find(c => !isHidden(c));
			if (first) this.choiceDetail(g.d(first));
			update();
		}
		choiceDetail(d, box) {
			box = box || this.$(".modal-detail");
			box.innerHTML = '<div class="md-name">' + CV.esc(d.name) + (d.type === "unit" ? ' <span class="md-pw">' + d.base + "</span>" : "") + '</div><div class="md-type">' + CV.esc(CV.typeLine(d)) + "</div>" + CV.effectsHTML(d, { quote: false });
		}
		viewZone(p, zone) {
			const g = this.game;
			const cards = g.s.players[p][zone].slice().reverse();
			this.viewCards((p === this.local ? "Dein " : "Gegnerischer ") + "Friedhof (" + cards.length + ")", cards);
		}
		viewCards(title, cards, hint) {
			const modal = this.$(".modal.zview");
			const box = modal.querySelector(".modal-box");
			const det = box.querySelector(".modal-detail");
			box.querySelector("h2").textContent = title;
			box.querySelector(".hint").textContent = hint || (cards.length ? "Bewege die Maus über eine Karte für Details." : "Keine Karten.");
			const cb = box.querySelector(".modal-cards");
			cb.innerHTML = "";
			det.innerHTML = "";
			for (const c of cards) {
				const d = this.game.d(c);
				const el = CV.large(d);
				el.addEventListener("mouseenter", () => this.choiceDetail(d, det));
				el.addEventListener("click", () => this.choiceDetail(d, det));
				cb.appendChild(el);
			}
			if (cards[0]) this.choiceDetail(this.game.d(cards[0]), det);
			const btns = box.querySelector(".modal-btns");
			btns.innerHTML = "";
			const b = h('<button type="button" class="primary">Schließen</button>');
			b.onclick = () => this.closeView();
			btns.appendChild(b);
			modal.classList.remove("hidden");
		}
		closeView() { this.$(".modal.zview").classList.add("hidden"); }
		closeModal() {
			this.$(".modal").classList.add("hidden");
			this.modalCancelable = false;
			this.choiceCards = null;
		}

		// --------------------------------------------------------------- Ziel direkt auf dem Spielbrett wählen
		canBoardPick(req) {
			const g = this.game;
			if (!g || !req.options || !req.options.length || (req.source && req.source !== "board")) return false;
			return req.options.every(u => {
				const l = g.locate(u);
				const el = this.els.get(u);
				return l && l.zone === "row" && el && el.isConnected;
			});
		}
		boardPick(req, resolve) {
			const g = this.game, root_ = this.el;
			const opts = req.options.slice();
			const own = opts.filter(u => (g.findCard(u) || {}).holder === this.local).length;
			const side = own === opts.length ? "own" : own === 0 ? "enemy" : "both";
			const sideTxt = { own: "Nur eigene Einheiten", enemy: "Nur gegnerische Einheiten", both: "Eigene oder gegnerische Einheiten" }[side];
			const picked = new Set();
			root_.classList.add("board-pick");
			this.$(".rows-op").classList.toggle("pick-zone", side !== "own");
			this.$(".rows-me").classList.toggle("pick-zone", side !== "enemy");
			this.$(".rows-op").classList.toggle("pick-enemy", side !== "own");
			this.$(".rows-me").classList.toggle("pick-own", side !== "enemy");
			opts.forEach(u => this.els.get(u).classList.add("pickable"));
			const bar = h(`<div class="pickbar"><div class="pk-txt"><b></b><span class="pk-side pk-${side}"></span></div><div class="pk-btns"></div></div>`);
			bar.querySelector("b").textContent = req.title || "Ziel wählen";
			bar.querySelector(".pk-side").textContent = sideTxt + (req.max > 1 ? " · bis zu " + req.max : "");
			const btns = bar.querySelector(".pk-btns");
			let confirm = null;
			let done = ans => {
				this.cancelTarget = null;
				root_.removeEventListener("click", onClick, true);
				root_.removeEventListener("contextmenu", onCtx, true);
				root_.classList.remove("board-pick");
				["pick-zone", "pick-enemy", "pick-own"].forEach(c => root_.querySelectorAll(".rows." + c).forEach(r => r.classList.remove(c)));
				root_.querySelectorAll(".card.pickable, .card.picked-t").forEach(c => c.classList.remove("pickable", "picked-t"));
				bar.remove();
				if (ans) resolve(ans);
			};
			const upd = () => {
				opts.forEach(u => this.els.get(u) && this.els.get(u).classList.toggle("picked-t", picked.has(u)));
				if (confirm) { confirm.disabled = picked.size < req.min; confirm.textContent = "Bestätigen (" + picked.size + "/" + req.max + ")"; }
			};
			if (req.max > 1) {
				confirm = h('<button type="button" class="primary"></button>');
				confirm.onclick = () => done([...picked]);
				btns.appendChild(confirm);
			}
			if (req.min === 0) {
				const skip = h('<button type="button">Überspringen</button>');
				skip.onclick = () => done([...picked].slice(0, 0));
				btns.appendChild(skip);
			}
			const list = h('<button type="button" title="Ziele als Kartenliste anzeigen">Liste</button>');
			list.onclick = () => { done(null); this.openChoice(Object.assign({}, req, { _list: true }), resolve); };
			btns.appendChild(list);
			if (req.cancelable) {
				const back = h('<button type="button" class="btn-undo" title="Karte zurück auf die Hand (Rechtsklick)">↶ Zurück</button>');
				back.onclick = () => done(E.UNDO);
				btns.appendChild(back);
			}
			const onClick = e => {
				if (e.target.closest(".pickbar")) return;
				const c = e.target.closest(".card.pickable");
				if (!c) return;
				e.stopPropagation(); e.preventDefault();
				const u = Number(c.dataset.uid);
				root.Sound.play("card");
				if (req.max === 1) return done([u]);
				if (picked.has(u)) picked.delete(u); else if (picked.size < req.max) picked.add(u);
				if (picked.size === req.max && req.min === req.max) return done([...picked]);
				upd();
			};
			const onCtx = e => { if (req.cancelable && !e.target.closest(".card")) { e.preventDefault(); e.stopPropagation(); done(E.UNDO); } };
			this.cancelTarget = () => done(null);
			root_.addEventListener("click", onClick, true);
			root_.addEventListener("contextmenu", onCtx, true);
			// Blauer Zielpfeil von der auslösenden Karte zur Maus
			const arrow = this.aimArrow(req.src);
			const prevDone = done;
			done = ans => { if (arrow) arrow.remove(); prevDone(ans); };
			this.$(".midline").appendChild(bar);
			upd();
		}

		// --------------------------------------------------------------- Geschosse & Treffer (Schaden / Verstärkung)
		// Reihe direkt auf dem Brett wählen (Wetter, Generieren, …)
		boardRowPick(req, resolve) {
			const root_ = this.el;
			const rows = [];
			for (const o of req.options) {
				const el = this.$(".rows-" + (o.row.side === this.local ? "me" : "op") + ' .row[data-r="' + o.row.r + '"]');
				if (!el) return this.openChoice(Object.assign({}, req, { _list: true }), resolve);
				el.classList.add("pickrow");
				el.dataset.opt = o.id;
				el.title = o.label;
				rows.push(el);
			}
			const own = req.options.filter(o => o.row.side === this.local).length;
			const side = own === req.options.length ? "own" : own === 0 ? "enemy" : "both";
			root_.classList.add("row-pick");
			// Karte, die gerade gespielt wird (z. B. aus dem Deck über Dijkstra), links schwebend zeigen
			const shown = (req.show || []).map(u => this.game.findCard(u)).filter(c => c && !(this.zones.get(c.uid) || "").startsWith("row"));
			const floatE = shown[0] ? { uid: shown[0].uid, key: shown[0].key, p: this.local, from: "deck" } : null;
			if (floatE) { (this.specStack = this.specStack || []).push(floatE); this.showSpecFloat(); }
			const bar = h(`<div class="pickbar"><div class="pk-txt"><b></b><span class="pk-side pk-${side}"></span></div><div class="pk-btns"></div></div>`);
			bar.querySelector("b").textContent = req.title || "Reihe wählen";
			bar.querySelector(".pk-side").textContent = { own: "Eigene Reihe wählen", enemy: "Gegnerische Reihe wählen", both: "Eigene oder gegnerische Reihe" }[side];
			const btns = bar.querySelector(".pk-btns");
			let arrow = null;
			const done = ans => {
				this.cancelTarget = null;
				root_.removeEventListener("click", onClick, true);
				root_.removeEventListener("contextmenu", onCtx, true);
				root_.removeEventListener("pointerover", onOver);
				root_.removeEventListener("pointermove", onMove);
				this.hideSlot();
				if (floatE && this.specStack) { const i = this.specStack.indexOf(floatE); if (i >= 0) this.specStack.splice(i, 1); this.showSpecFloat(); }
				root_.classList.remove("row-pick");
				rows.forEach(r => { r.classList.remove("pickrow", "hover"); delete r.dataset.opt; r.removeAttribute("title"); });
				bar.remove();
				if (arrow) arrow.remove();
				if (ans !== null && ans !== undefined) resolve(ans);
			};
			const list = h('<button type="button" title="Reihen als Liste anzeigen">Liste</button>');
			list.onclick = () => { done(null); this.openChoice(Object.assign({}, req, { _list: true }), resolve); };
			btns.appendChild(list);
			if (req.cancelable) {
				const back = h('<button type="button" class="btn-undo" title="Karte zurück auf die Hand (Rechtsklick)">↶ Zurück</button>');
				back.onclick = () => done(E.UNDO);
				btns.appendChild(back);
			}
			const onOver = e => { const r = e.target.closest && e.target.closest(".row.pickrow"); rows.forEach(x => x.classList.toggle("hover", x === r)); };
			// Position in der Reihe mitwählen (Karten aus Deck/Friedhof): Platzhalter folgt der Maus
			const onMove = e => { const r = e.target.closest && e.target.closest(".row.pickrow"); if (r) this.showSlot(r, e.clientX); else this.hideSlot(); };
			if (req.posPick) root_.addEventListener("pointermove", onMove);
			const onClick = e => {
				if (e.target.closest(".pickbar")) return;
				const r = e.target.closest(".row.pickrow");
				if (!r) return;
				e.stopPropagation(); e.preventDefault();
				root.Sound.play("card");
				done(req.posPick ? r.dataset.opt + "@" + this.slotPos(r, e.clientX) : r.dataset.opt);
			};
			const onCtx = e => { if (req.cancelable) { e.preventDefault(); e.stopPropagation(); done(E.UNDO); } };
			this.cancelTarget = () => done(null);
			root_.addEventListener("click", onClick, true);
			root_.addEventListener("contextmenu", onCtx, true);
			root_.addEventListener("pointerover", onOver);
			this.$(".midline").appendChild(bar);
			arrow = this.aimArrow(req.src);
		}
		// Tagesanbruch / Klares Wetter: kurzer Sonnenstrahl über die betroffene Brettseite
		sunbeam(side) {
			if (this.speed < 0.2) return;
			const now = Date.now();
			this._sun = this._sun || {};
			const sides = side === undefined || side === null ? ["me", "op"] : [side === this.local ? "me" : "op"];
			for (const sd of sides) {
				if (this._sun[sd] && now - this._sun[sd] < 900) continue;
				this._sun[sd] = now;
				const rows = this.$(".rows-" + sd);
				if (!rows) continue;
				const r = rows.getBoundingClientRect();
				const el = document.createElement("div");
				el.className = "vfx-sun";
				Object.assign(el.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
				el.innerHTML = '<i class="rays"></i><i class="glare"></i>';
				this.vfxLayer().appendChild(el);
				const rays = el.querySelector(".rays"), glare = el.querySelector(".glare");
				const dur = 1100 * this.speed;
				el.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .65 }, { opacity: 0 }], { duration: dur, fill: "forwards" }).finished.catch(() => {}).then(() => el.remove());
				rays.animate([{ transform: "translateX(-35%) skewX(-18deg)" }, { transform: "translateX(35%) skewX(-18deg)" }], { duration: dur, easing: "ease-out", fill: "forwards" });
				glare.animate([{ transform: "translateX(-60%)" }, { transform: "translateX(60%)" }], { duration: dur, easing: "ease-in-out", fill: "forwards" });
			}
		}
		aimArrow(srcUid) {
			const g = this.game;
			let o = null;
			const sEl = srcUid !== undefined ? this.els.get(srcUid) : null;
			if (sEl && sEl.isConnected && sEl.getBoundingClientRect().width && sEl.closest(".rows, .ppanel, .rspecial")) o = this.centerOf(sEl);
			if (!o && this.lastPlay && this.lastPlay.uid === srcUid) o = { x: this.lastPlay.x, y: this.lastPlay.y };
			if (!o) { const a = this.$(".handbar").getBoundingClientRect(); o = { x: a.left + a.width / 2, y: a.top }; }
			const layer = this.vfxLayer();
			const NS = "http://www.w3.org/2000/svg";
			const svg = document.createElementNS(NS, "svg");
			svg.setAttribute("class", "vfx-aim");
			svg.innerHTML = '<defs><marker id="aimHead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 L10 5 L0 10 L3 5Z" fill="#bfe4ff"/></marker></defs><path class="glow"/><path class="line" marker-end="url(#aimHead)"/><circle class="dot" r="5"/>';
			layer.appendChild(svg);
			const pg = svg.querySelector(".glow"), pl = svg.querySelector(".line"), dot = svg.querySelector(".dot");
			let tx = o.x, ty = o.y - 80;
			const onBoard = sEl && sEl.isConnected && sEl.closest(".rows, .ppanel, .rspecial");
			const draw = () => {
				if (onBoard && sEl.isConnected) o = this.centerOf(sEl);
				dot.setAttribute("cx", o.x); dot.setAttribute("cy", o.y);
				const mx = (o.x + tx) / 2, my = Math.min(o.y, ty) - Math.abs(tx - o.x) * .25 - 40;
				const d = `M${o.x} ${o.y} Q${mx} ${my} ${tx} ${ty}`;
				pg.setAttribute("d", d); pl.setAttribute("d", d);
			};
			const move = e => {
				const c = e.target.closest && (e.target.closest(".card.pickable") || e.target.closest(".row.pickrow"));
				if (c && c.classList.contains("row")) { const r = c.getBoundingClientRect(); tx = Math.min(Math.max(e.clientX, r.left + r.width * .2), r.right - r.width * .1); ty = r.top + r.height / 2; svg.classList.add("lock"); }
				else if (c) { const r = c.getBoundingClientRect(); tx = r.left + r.width / 2; ty = r.top + r.height / 2; svg.classList.add("lock"); }
				else { tx = e.clientX; ty = e.clientY; svg.classList.remove("lock"); }
				draw();
			};
			draw();
			const iv = setInterval(draw, 120);
			this.el.addEventListener("pointermove", move);
			return { remove: () => { clearInterval(iv); this.el.removeEventListener("pointermove", move); svg.remove(); } };
		}
		async wave(d) {
			const layer = this.vfxLayer();
			const g = this.game;
			const src = d.from !== undefined ? g.findCard(d.from) : null;
			const sEl = src ? this.els.get(src.uid) : null;
			let o;
			if (sEl && sEl.isConnected && sEl.getBoundingClientRect().width) o = this.centerOf(sEl);
			else { const a = this.$(d.p === this.local ? ".handbar" : ".ophand").getBoundingClientRect(); o = { x: a.left + a.width / 2, y: a.top + a.height / 2 }; }
			const kind = this.vfxKind(null, d.kind === "str" ? "str" : "boost");
			root.Sound.fx("orb"); setTimeout(() => root.Sound.fx("chime"), 180);
			if (this.speed >= 0.2) {
				const ring = document.createElement("div");
				ring.className = "vfx-wave k-" + kind;
				ring.style.left = o.x + "px"; ring.style.top = o.y + "px";
				layer.appendChild(ring);
				ring.animate([{ transform: "translate(-50%,-50%) scale(.1)", opacity: .95 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 0 }], { duration: 750 * this.speed, easing: "cubic-bezier(.2,.6,.3,1)", fill: "forwards" }).finished.catch(() => {}).then(() => ring.remove());
			}
			await this.wait(160);
			const els = (d.uids || []).map(u => this.els.get(u)).filter(e => e && e.isConnected);
			const pile = this.$(".piles." + (d.p === this.local ? "me" : "op") + " .pile.deck");
			if (d.deck && pile) els.push(pile);
			els.forEach(e => { e.classList.remove("aura-flash", "k-gold"); void e.offsetWidth; e.classList.add("aura-flash"); if (kind === "gold") e.classList.add("k-gold"); });
			if (d.deck && pile && d.n) { const r = pile.getBoundingClientRect(); this.vfxNum(layer, { x: r.left + r.width / 2, y: r.top + r.height * .4 }, "+" + d.n + " ×" + d.deck, "buff"); }
			setTimeout(() => els.forEach(e => e.classList.remove("aura-flash", "k-gold")), 900);
			await this.wait(380);
		}
		// Karte als Kopie über dem Original (für Animationen, die die Karte „vernichten“)
		cardGhost(uid) {
			const el = this.els.get(uid);
			if (!el || !el.isConnected) return null;
			const r = el.getBoundingClientRect();
			if (!r.width) return null;
			const g = el.cloneNode(true);
			g.classList.add("vfx-ghostcard");
			Object.assign(g.style, { position: "absolute", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", margin: 0, transform: "none" });
			this.vfxLayer().appendChild(g);
			el.style.visibility = "hidden";
			setTimeout(() => { el.style.visibility = ""; }, 1600);
			return { g, r };
		}
		// Verbrennen: Karte glüht, Flammen lodern hoch, Karte verkohlt und zerfällt
		async burn(uid) {
			if (this.speed < 0.2) return this.animCard(uid, "scorch", true);
			const gh = this.cardGhost(uid);
			if (!gh) return;
			const { g, r } = gh;
			const fl = document.createElement("div");
			fl.className = "vfx-flames";
			let html = "";
			for (let i = 0; i < 9; i++) html += `<i style="left:${4 + i * 11 + Math.random() * 4}%;animation-delay:${(Math.random() * .35).toFixed(2)}s;--s:${(.7 + Math.random() * .6).toFixed(2)}"></i>`;
			for (let i = 0; i < 10; i++) html += `<b style="left:${Math.random() * 100}%;animation-delay:${(.15 + Math.random() * .5).toFixed(2)}s;--dx:${((Math.random() - .5) * 40).toFixed(0)}px"></b>`;
			fl.innerHTML = html;
			g.appendChild(fl);
			const dur = 1050 * this.speed;
			g.animate([
				{ filter: "brightness(1)", opacity: 1, offset: 0 },
				{ filter: "brightness(1.5) sepia(.6) saturate(1.6)", opacity: 1, offset: .25 },
				{ filter: "brightness(.45) sepia(1) contrast(1.3)", opacity: 1, offset: .65 },
				{ filter: "brightness(.15) sepia(1)", opacity: 0, offset: 1 }
			], { duration: dur, easing: "ease-in", fill: "forwards" });
			await this.wait(860);
			setTimeout(() => g.remove(), 260);
		}
		// Verzehren: ein Gebiss schnappt über der Karte zu, Blutspritzer, die Karte schrumpft weg
		async devour(d) {
			if (this.speed < 0.2) return;
			const gh = this.cardGhost(d.uid);
			if (!gh) return;
			const { g, r } = gh;
			const layer = this.vfxLayer();
			const jaw = document.createElement("div");
			jaw.className = "vfx-jaws";
			Object.assign(jaw.style, { left: (r.left - r.width * .25) + "px", top: (r.top - r.height * .1) + "px", width: (r.width * 1.5) + "px", height: (r.height * 1.2) + "px" });
			const teeth = (up) => { let p = ""; const n = 7; for (let i = 0; i < n; i++) { const x = 6 + i * (88 / n); const w = 88 / n; const h = (i === 1 || i === n - 2) ? 22 : 13; p += up ? `M${x} 40 L${x + w / 2} ${40 + h} L${x + w} 40 ` : `M${x} 60 L${x + w / 2} ${60 - h} L${x + w} 60 `; } return p; };
			jaw.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><g class="up"><path d="M2 40 Q50 -6 98 40 Z" class="gum"/><path d="${teeth(true)}" class="tooth"/></g><g class="lo"><path d="M2 60 Q50 106 98 60 Z" class="gum"/><path d="${teeth(false)}" class="tooth"/></g></svg>`;
			layer.appendChild(jaw);
			const up = jaw.querySelector(".up"), lo = jaw.querySelector(".lo");
			const t1 = 260 * this.speed;
			root.Sound.fx("slash");
			up.animate([{ transform: "translateY(-34px)" }, { transform: "translateY(-30px)", offset: .55 }, { transform: "translateY(9px)" }], { duration: t1, easing: "cubic-bezier(.6,0,.9,.4)", fill: "forwards" });
			lo.animate([{ transform: "translateY(34px)" }, { transform: "translateY(30px)", offset: .55 }, { transform: "translateY(-9px)" }], { duration: t1, easing: "cubic-bezier(.6,0,.9,.4)", fill: "forwards" });
			jaw.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1 }], { duration: t1, fill: "forwards" });
			await this.wait(260);
			root.Sound.fx("hit");
			g.animate([{ transform: "translate(0,0)" }, { transform: "translate(-4px,2px)" }, { transform: "translate(4px,-2px)" }, { transform: "translate(0,0)" }], { duration: 160 * this.speed });
			// Blutspritzer
			for (let i = 0; i < 9; i++) {
				const b = document.createElement("i");
				b.className = "vfx-blood";
				const s = (r.width * (.08 + Math.random() * .16));
				Object.assign(b.style, { left: (r.left + r.width * (.1 + Math.random() * .8)) + "px", top: (r.top + r.height * (.25 + Math.random() * .5)) + "px", width: s + "px", height: s * (.7 + Math.random() * .5) + "px", borderRadius: `${40 + Math.random() * 30}% ${50 + Math.random() * 30}% ${40 + Math.random() * 30}% ${55 + Math.random() * 30}%` });
				layer.appendChild(b);
				b.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.15)", opacity: .95, offset: .15 }, { transform: "translate(-50%,-50%) scale(1)", opacity: .9, offset: .55 }, { transform: "translate(-50%,-40%) scale(1)", opacity: 0 }], { duration: 950 * this.speed, delay: Math.random() * 90, fill: "forwards" }).finished.catch(() => {}).then(() => b.remove());
			}
			jaw.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 * this.speed, delay: 180 * this.speed, fill: "forwards" }).finished.catch(() => {}).then(() => jaw.remove());
			// Karte wird „verschlungen“
			let to = null;
			const by = d.by !== undefined ? this.els.get(d.by) : null;
			if (by && by.isConnected) to = this.centerOf(by);
			const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
			const dx = to ? to.x - cx : 0, dy = to ? to.y - cy : 0;
			g.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${dx * .9}px,${dy * .9}px) scale(.15)`, opacity: 0 }], { duration: 420 * this.speed, delay: 260 * this.speed, easing: "ease-in", fill: "forwards" }).finished.catch(() => {}).then(() => g.remove());
			await this.wait(600);
			if (by && by.isConnected) { by.classList.remove("aura-flash", "k-gold", "k-blood"); void by.offsetWidth; by.classList.add("aura-flash", "k-blood"); setTimeout(() => by.classList.remove("aura-flash", "k-blood"), 900); }
		}
		// Entziehen: rote Lebenskraft fließt vom Ziel zur Quelle
		async drainFx(d) {
			if (this.speed < 0.2) return;
			const tEl = this.els.get(d.from), sEl = this.els.get(d.to);
			if (!tEl || !tEl.isConnected) return;
			const t = this.centerOf(tEl);
			const s = sEl && sEl.isConnected ? this.centerOf(sEl) : null;
			const layer = this.vfxLayer();
			root.Sound.fx("orb");
			tEl.classList.remove("aura-flash", "k-blood"); void tEl.offsetWidth; tEl.classList.add("aura-flash", "k-blood");
			setTimeout(() => tEl.classList.remove("aura-flash", "k-blood"), 900);
			this.vfxNum(layer, t, "-" + d.n, "dmg");
			if (s) {
				const n = 8;
				const ps = [];
				for (let i = 0; i < n; i++) {
					const o = document.createElement("i");
					o.className = "vfx-drop";
					layer.appendChild(o);
					const bend = (Math.random() - .5) * 60, mx = (t.x + s.x) / 2 + bend, my = (t.y + s.y) / 2 - 30 + bend * .3;
					const kf = [];
					for (let k = 0; k <= 10; k++) { const u = k / 10; const x = (1 - u) * (1 - u) * t.x + 2 * (1 - u) * u * mx + u * u * s.x; const y = (1 - u) * (1 - u) * t.y + 2 * (1 - u) * u * my + u * u * s.y; kf.push({ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(${(1 - u * .4).toFixed(2)})`, opacity: k === 0 ? 0 : 1 }); }
					ps.push(o.animate(kf, { duration: 520 * this.speed, delay: i * 45 * this.speed, easing: "ease-in", fill: "forwards" }).finished.catch(() => {}).then(() => o.remove()));
				}
				await Promise.all(ps);
				sEl.classList.remove("aura-flash", "k-blood"); void sEl.offsetWidth; sEl.classList.add("aura-flash", "k-blood");
				setTimeout(() => sEl.classList.remove("aura-flash", "k-blood"), 900);
				root.Sound.fx("chime");
				this.vfxNum(layer, s, "+" + d.n, "blood");
			}
			await this.wait(120);
		}
		vfxLayer() {
			let l = this.el.querySelector(".vfx-layer");
			if (!l) { l = document.createElement("div"); l.className = "vfx-layer"; this.el.appendChild(l); }
			return l;
		}
		// Aussehen eines Effekts: Farbe nach Art; nur Schaden hat für einzelne Karten ein eigenes Thema (VFX_THEME)
		vfxKind(d, type) {
			if (type !== "dmg") return { boost: "orb", str: "gold" }[type] || type || "util";
			return (d && VFX_THEME[d.id]) || "dmg";
		}
		// Größe nach Wert: 1 → 0,8 · 4 → 1,1 · 10 → 1,4 · ab 20 → 1,6
		vfxSize(n) { return n > 0 ? Math.min(1.6, 0.6 + 0.32 * Math.log(1 + n)) : 1; }
		// Zahl über der Karte: Farbe und Vorzeichen passend zur Art
		vfxAmount(layer, t, n, type) {
			if (!n) return;
			const minus = type === "dmg" || type === "weak";
			this.vfxNum(layer, t, (minus ? "-" : "+") + n, { dmg: "dmg", boost: "buff", str: "str", weak: "weak", heal: "heal", armor: "armor" }[type] || "buff", this.vfxSize(n));
		}
		// Mittelpunkt einer Karte an ihrer Zielposition (laufende Einflug-Animationen herausrechnen)
		centerOf(el) {
			const r = el.getBoundingClientRect();
			let dx = 0, dy = 0;
			if (el.getAnimations && el.getAnimations().length) {
				const tf = getComputedStyle(el).transform;
				if (tf && tf !== "none") { try { const m = new DOMMatrixReadOnly(tf); dx = m.e; dy = m.f; } catch (e) {} }
			}
			return { x: r.left + r.width / 2 - dx, y: r.top + r.height / 2 - dy, r };
		}
		// Startpunkt eines Effekts: Mitte der Quellkarte (Brett, schwebende Spezialkarte), sonst Ausspielort bzw. Hand
		shotOrigin(d) {
			const g = this.game;
			const src = d.from !== undefined ? g.findCard(d.from) : null;
			const sEl = src ? this.els.get(src.uid) : null;
			if (sEl && sEl.isConnected && sEl.getBoundingClientRect().width && sEl.closest(".rows, .ppanel, .rspecial")) return this.centerOf(sEl);
			const fl = d.from !== undefined && this.$('.spec-float.show[data-uid="' + d.from + '"] .card');
			if (fl && fl.getBoundingClientRect().width) return this.centerOf(fl);
			if (this.lastPlay && this.lastPlay.uid === d.from) return { x: this.lastPlay.x, y: this.lastPlay.y };
			if (d.at) {
				const row = this.$(".rows-" + (d.at.side === this.local ? "me" : "op") + ' .row[data-r="' + d.at.r + '"] .rcards');
				if (row && row.getBoundingClientRect().width) return this.centerOf(row);
			}
			const anchor = this.$(d.p === this.local ? ".handbar" : ".ophand");
			const a = anchor.getBoundingClientRect();
			return { x: a.left + a.width / 2, y: d.p === this.local ? a.top : a.bottom };
		}
		// ---------- Flächeneffekte: aufeinanderfolgende Treffer derselben Quelle werden gesammelt
		// und als eine Energiewelle gezeigt (Rot = Schaden, Grün = Verbessern, Gold = Kräftigen)
		queueShot(d) {
			const b = this.batch || (this.batch = { from: d.from, type: d.type, p: d.p, shots: [], anims: [], tset: new Set(), render: false });
			b.shots.push(d);
			b.tset.add(d.to);
			clearTimeout(b.timer);
			b.timer = setTimeout(() => this.flushBatch(), 45);
		}
		flushBatch() {
			const b = this.batch;
			if (!b) return Promise.resolve();
			if (b.run) return b.run;
			clearTimeout(b.timer);
			b.run = (async () => {
				const targets = [];
				for (const sh of b.shots) {
					const t = targets.find(x => x.to === sh.to);
					if (t) t.n += sh.n || 0; else targets.push({ to: sh.to, n: sh.n || 0 });
				}
				if (targets.length < 2) { for (const sh of b.shots) await this.shoot(sh); }
				else await this.vfxWave(b, targets);
				this.render();
				if (b.anims.length) await Promise.all(b.anims.flatMap(a => a.uids.map(u => this.animCard(u, a.name))));
			})();
			return b.run.catch(() => {}).then(() => { if (this.batch === b) this.batch = null; });
		}
		async vfxWave(b, targets) {
			if (this.speed < 0.2) return;
			const g = this.game;
			const src = b.from !== undefined ? g.findCard(b.from) : null;
			const k = this.vfxKind(src ? g.d(src) : null, b.type);
			const kind = k === "claw" ? "dmg" : k;
			const pts = targets.map(t => { const el = this.els.get(t.to); return el && el.isConnected && el.getBoundingClientRect().width ? Object.assign(this.centerOf(el), t) : null; }).filter(Boolean);
			if (!pts.length) return;
			const o = this.shotOrigin(b);
			const layer = this.vfxLayer();
			const S = root.Sound;
			S.fx(b.type === "dmg" ? (kind === "fire" ? "fire" : kind === "lightning" ? "zap" : "whoosh") : "orb");
			pts.forEach(t => { t.dist = Math.hypot(t.x - o.x, t.y - o.y); });
			const maxD = Math.max(...pts.map(t => t.dist), 60);
			const dur = Math.max(300, Math.min(560, maxD * 0.55)) * this.speed;
			// alle Ziele in einer Reihe → Welle läuft die Reihe entlang, sonst Ring um die Quelle
			const rowEls = new Set(pts.map(t => { const el = this.els.get(t.to); const r = el && el.closest(".row"); return r; }));
			if (rowEls.size === 1 && pts.length >= 3 && [...rowEls][0]) this.vfxSweep(layer, [...rowEls][0], o, kind, dur);
			else this.vfxRing(layer, o, maxD, kind, dur);
			let lastHit = 0;
			const hits = pts.map(t => {
				const delay = (t.dist / maxD) * dur * 0.85;
				lastHit = Math.max(lastHit, delay);
				return new Promise(res => setTimeout(() => {
					this.vfxBurst(layer, t, kind, this.vfxSize(t.n));
					this.vfxAmount(layer, t, t.n, b.type);
					res();
				}, delay));
			});
			await Promise.all(hits);
			S.fx(b.type === "dmg" ? "hit" : "chime");
			await this.wait(120);
		}
		vfxRing(layer, o, radius, kind, dur) {
			const el = document.createElement("div");
			el.className = "vfx-ring k-" + kind;
			el.style.left = o.x + "px"; el.style.top = o.y + "px";
			const size = radius * 2 + 60;
			el.style.width = el.style.height = size + "px";
			layer.appendChild(el);
			el.animate([
				{ transform: "translate(-50%,-50%) scale(.04)", opacity: .95 },
				{ transform: "translate(-50%,-50%) scale(.8)", opacity: .85, offset: .75 },
				{ transform: "translate(-50%,-50%) scale(1)", opacity: 0 }
			], { duration: dur * 1.15, easing: "cubic-bezier(.2,.7,.35,1)", fill: "forwards" }).finished.catch(() => {}).then(() => el.remove());
			const core = document.createElement("div");
			core.className = "vfx-burst k-" + kind;
			core.style.left = o.x + "px"; core.style.top = o.y + "px";
			layer.appendChild(core);
			core.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(1.8)", opacity: 0 }], { duration: dur * .7, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => core.remove());
		}
		vfxSweep(layer, rowEl, o, kind, dur) {
			const r = rowEl.getBoundingClientRect();
			const fromLeft = o.x <= r.left + r.width / 2;
			const el = document.createElement("div");
			el.className = "vfx-sweep k-" + kind + (fromLeft ? "" : " rev");
			el.style.left = r.left + "px"; el.style.top = r.top + "px";
			el.style.width = r.width + "px"; el.style.height = r.height + "px";
			layer.appendChild(el);
			const a = ["-40%", "140%"];
			el.animate([{ backgroundPosition: a[0] + " 0", opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .8 }, { backgroundPosition: a[1] + " 0", opacity: 0 }], { duration: dur * 1.1, easing: "ease-in-out", fill: "forwards" }).finished.catch(() => {}).then(() => el.remove());
		}
		async shoot(d) {
			if (this.speed < 0.2) return;
			const g = this.game;
			const tEl = this.els.get(d.to);
			if (!tEl || !tEl.isConnected) return;
			const t = this.centerOf(tEl);
			if (!t.r.width) return;
			const src = d.from !== undefined ? g.findCard(d.from) : null;
			const kind = this.vfxKind(src ? g.d(src) : null, d.type);
			const size = this.vfxSize(d.n);
			const layer = this.vfxLayer();
			const S = root.Sound;
			const good = d.type !== "dmg" && d.type !== "weak";
			if (d.from === undefined) S.fx(good ? "chime" : "hit"); // wirkt auf sich selbst / Reiheneffekt: nur Aufleuchten
			else if (kind === "lightning") { S.fx("zap"); await this.vfxLightning(layer, t); }
			else if (kind === "claw") { S.fx("slash"); await this.vfxClaw(layer, t, size); }
			else {
				S.fx(good ? "orb" : kind === "fire" ? "fire" : "whoosh");
				await this.vfxFly(layer, this.shotOrigin(d), t, kind, size);
				S.fx(good ? "chime" : "hit");
			}
			this.vfxBurst(layer, t, kind, size);
			this.vfxAmount(layer, t, d.n, d.type);
			await this.wait(70);
		}
		vfxFly(layer, o, t, kind, size = 1) {
			const dx = t.x - o.x, dy = t.y - o.y;
			const dist = Math.hypot(dx, dy);
			const ang = Math.atan2(dy, dx) * 180 / Math.PI;
			const el = document.createElement("div");
			el.className = "vfx-proj k-" + kind;
			el.innerHTML = '<i class="tail"></i><i class="head"></i>';
			// Schweif nie länger als ein Teil der Flugstrecke – sonst wirkt der Schuss bei Nachbarkarten, als käme er von weiter hinten
			layer.appendChild(el);
			const tailPx = el.querySelector(".tail").offsetWidth || 120;
			el.style.setProperty("--ts", Math.max(0.2, Math.min(1, dist * 0.9 / (tailPx * size))).toFixed(3));
			const dur = Math.max(170, Math.min(340, dist * 0.42)) * this.speed;
			const tf = (x, y, s) => `translate(${x}px, ${y}px) rotate(${ang}deg) scale(${(s * size).toFixed(3)}, ${size.toFixed(3)})`;
			const an = el.animate([
				{ transform: tf(o.x, o.y, .35), opacity: 0 },
				{ transform: tf(o.x + dx * .15, o.y + dy * .15, 1), opacity: 1, offset: .15 },
				{ transform: tf(t.x, t.y, 1), opacity: 1 }
			], { duration: dur, easing: "cubic-bezier(.45,.05,.8,.6)", fill: "forwards" });
			return an.finished.catch(() => {}).then(() => {
				el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: "forwards" }).finished.catch(() => {}).then(() => el.remove());
			});
		}
		vfxBurst(layer, t, kind, size = 1) {
			const good = kind !== "dmg" && kind !== "weak" && !THEMES.has(kind);
			const b = document.createElement("div");
			b.className = "vfx-burst k-" + kind;
			b.style.left = t.x + "px"; b.style.top = t.y + "px";
			layer.appendChild(b);
			b.animate([{ transform: "translate(-50%,-50%) scale(.25)", opacity: 1 }, { transform: `translate(-50%,-50%) scale(${(1.4 * size).toFixed(2)})`, opacity: 0 }], { duration: 320 * this.speed, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => b.remove());
			const n = Math.round(6 * size);
			for (let i = 0; i < n; i++) {
				const sp = document.createElement("i");
				sp.className = "vfx-spark k-" + kind;
				sp.style.left = t.x + "px"; sp.style.top = t.y + "px";
				layer.appendChild(sp);
				const a = Math.random() * Math.PI * 2, r = ((t.r.width * .35) + Math.random() * t.r.width * .3) * size;
				const up = good ? -t.r.height * .25 : 0;
				sp.animate([{ transform: "translate(-50%,-50%) scale(1)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r + up}px)) scale(.3)`, opacity: 0 }], { duration: (260 + Math.random() * 160) * this.speed, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => sp.remove());
			}
		}
		vfxNum(layer, t, text, cls, size = 1) {
			const n = document.createElement("div");
			n.className = "vfx-num " + cls;
			n.textContent = text;
			n.style.left = t.x + "px"; n.style.top = t.y + "px";
			n.style.fontSize = "calc(var(--u) * " + (2.6 * (0.6 + 0.4 * size)).toFixed(2) + ")";
			layer.appendChild(n);
			n.animate([{ transform: "translate(-50%,-30%) scale(.7)", opacity: 0 }, { transform: "translate(-50%,-80%) scale(1.1)", opacity: 1, offset: .2 }, { transform: "translate(-50%,-170%) scale(1)", opacity: 0 }], { duration: 900 * this.speed, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => n.remove());
		}
		vfxLightning(layer, t) {
			const top = Math.max(0, t.r.top - t.r.height * 1.6);
			const W = t.r.width * 1.6, H = t.y - top;
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("class", "vfx-bolt");
			svg.setAttribute("width", W); svg.setAttribute("height", H);
			svg.style.left = (t.x - W / 2) + "px"; svg.style.top = top + "px";
			const pts = [];
			const seg = 9;
			for (let i = 0; i <= seg; i++) pts.push([W / 2 + (i === 0 || i === seg ? 0 : (Math.random() - .5) * W * .55), H * i / seg]);
			const d = "M" + pts.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L");
			const br = pts[4];
			const d2 = `M${br[0].toFixed(1)} ${br[1].toFixed(1)} L${(br[0] + W * .22).toFixed(1)} ${(br[1] + H * .14).toFixed(1)} L${(br[0] + W * .16).toFixed(1)} ${(br[1] + H * .28).toFixed(1)}`;
			svg.innerHTML = `<path d="${d}" class="glow"/><path d="${d}" class="core"/><path d="${d2}" class="glow thin"/><path d="${d2}" class="core thin"/>`;
			layer.appendChild(svg);
			const fl = document.createElement("div");
			fl.className = "vfx-flash";
			layer.appendChild(fl);
			fl.animate([{ opacity: 0 }, { opacity: .35 }, { opacity: 0 }], { duration: 260 * this.speed });
			setTimeout(() => fl.remove(), 300 * this.speed);
			return svg.animate([{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: .25, offset: .3 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: 340 * this.speed, fill: "forwards" }).finished.catch(() => {}).then(() => svg.remove());
		}
		vfxClaw(layer, t, size = 1) {
			const W = t.r.width * 1.2 * size, H = t.r.height * size;
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("class", "vfx-claw");
			svg.setAttribute("width", W); svg.setAttribute("height", H);
			svg.setAttribute("viewBox", "0 0 100 100");
			svg.setAttribute("preserveAspectRatio", "none");
			svg.style.left = (t.x - W / 2) + "px"; svg.style.top = (t.y - H / 2) + "px";
			svg.innerHTML = [0, 1, 2].map(i => `<path d="M${18 + i * 22} 6 Q${34 + i * 22} 50 ${44 + i * 22} 94" pathLength="100" class="cl" style="animation-delay:${i * 45}ms"/>`).join("");
			layer.appendChild(svg);
			return new Promise(res => setTimeout(() => { res(); setTimeout(() => svg.remove(), 260); }, 230 * this.speed));
		}

		// --------------------------------------------------------------- Effekte (vom Spiel)
		async fx(type, d, g) {
			if (!this.game || (g && g !== this.game)) return;
			const S = root.Sound;
			// Treffer derselben Quelle sammeln (Flächeneffekte); alles andere wartet, bis die Welle gezeigt wurde
			if (this.batch && !this.batch.run) {
				const b = this.batch;
				if (type === "shot" && d.from === b.from && d.type === b.type) { this.queueShot(d); return; }
				if (type === "anims" && d.uids.every(u => b.tset.has(u))) { b.anims.push(d); return; }
				if (type === "update") { b.render = true; return; }
				if (type !== "log") await this.flushBatch();
			} else if (this.batch && type !== "log") await this.flushBatch();
			// Einzelschüsse bleiben Einzelschüsse – Wellen kommen nur von Effekten mit festen Zielen (fx „aoe“)
			switch (type) {
				case "setup":
				case "update":
				case "draw":
				case "remove":
					this.render();
					if (type === "draw" && d.p === this.local && this.game.s.phase === "play") S.play("game_buy");
					break;
				case "redrawn":
					if (d.p === this.local) this.lastRedrawIn = d.in;
					this.render();
					break;
				case "redrawDone":
					if (d.p === this.local) {
						this.lastRedrawIn = null;
						if (!this.spectate && g.s.phase === "redraw") this.showWaiting("Warte auf den Gegner …");
					} else if (g.s.phase === "redraw") this.redrawWaiting = true;
					break;
				case "place": {
					this.hideWaiting();
					this.render();
					const c = g.findCard(d.uid);
					if (c) {
						const def = g.d(c);
						if (def.hero) S.play("hero");
						else if (def.key === "spe_decoy") S.play("menu_buy");
						else if (def.type === "unit") S.play(["common1", "common2", "common3"][d.r || 0]);
					}
					// erst fertig hinlegen lassen (Flug von der Hand/Ablage), dann laufen Effekte
					const pel = this.els.get(d.uid);
					const anims = pel && pel.getAnimations ? pel.getAnimations({ subtree: true }).filter(a => { const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null; return t && isFinite(t.endTime) && t.endTime < 2000; }) : [];
					await Promise.race([Promise.all([this.wait(260), ...anims.map(a => a.finished.catch(() => {}))]), this.wait(1000)]);
					break;
				}
				case "play":
					this.hideWaiting();
					if ((d.p !== this.local || this.spectate) && !(d.hidden && !this.spectate)) await this.showPlayed(d.key, d.p);
					break;
				case "leader": {
					const pl = g.s.players[d.p];
					if (d.p !== this.local || this.spectate) await this.showPlayed(pl.leader.key, d.p, "Anführerfähigkeit");
					this.render();
					break;
				}
				case "anim":
					this.render();
					await this.animCard(d.uid, d.name);
					break;
				case "anims":
					this.render();
					await Promise.all(d.uids.map(u => this.animCard(u, d.name)));
					break;
				case "shot":
					await this.shoot(d);
					break;
				case "aoe": {
					// Flächeneffekt mit festen Zielen: genau eine Welle, die Zahlen erscheinen beim Auftreffen
					const hits = [];
					for (const h of d.hits) { const t = hits.find(x => x.to === h.to); if (t) t.n += h.n || 0; else hits.push({ to: h.to, n: h.n || 0 }); }
					if (this.speed >= 0.2) await this.vfxWave({ from: d.from, type: d.type, p: d.p, at: d.at }, hits);
					break;
				}
				case "undo": {
					const list = this.$(".log-list");
					for (let i = 0; i < (d.logs || 0) && list && list.lastElementChild; i++) list.lastElementChild.remove();
					this.render();
					this.toast("Karte zurück auf die Hand genommen.");
					break;
				}
				case "flash": {
					this.render();
					const els = (d.uids || []).map(u => this.els.get(u)).filter(e => e && e.isConnected);
					els.forEach(e => { e.classList.remove("aura-flash", "k-gold"); void e.offsetWidth; e.classList.add("aura-flash", "k-gold"); });
					root.Sound.fx("orb");
					setTimeout(() => els.forEach(e => e.classList.remove("aura-flash", "k-gold")), 900);
					await this.wait(450);
					break;
				}
				case "wave":
					this.render();
					await this.wave(d);
					break;
				case "scorch":
					S.play("scorch");
					await Promise.all(d.uids.map(u => this.burn(u)));
					break;
				case "devour":
					await this.devour(d);
					break;
				case "drain":
					await this.drainFx(d);
					break;
				case "weather":
					S.play({ frost: "cold", fog: "fog", rain: "rain", clear: "clear", storm: "rain" }[d.name] || "card");
					this.render();
					if (d.name === "clear") this.sunbeam(d.side);
					await this.wait(350);
					break;
				case "notify":
					await this.banner(d.text, d.icon ? (d.icon === "coin" ? "images/icons/notif_" + (d.first === this.local ? "me" : "op") + "_coin.png" : "images/icons/notif_" + (d.icon === "realms" ? "north" : d.icon) + ".png") : null);
					break;
				case "coin":
					break;
				case "roundStart":
					this.render();
					this.lastTurnBanner = null;
					S.play(d.round === 1 ? "round1_start" : "game_start");
					await this.banner("Runde " + d.round, "images/icons/notif_round_start.png");
					break;
				case "turn": {
					this.hideWaiting();
					this.render();
					const mine = d.p === this.local && !this.spectate;
					const otherPassed = g.s.players[1 - d.p].passed;
					this.$(".turn-label").textContent = this.spectate ? g.name(d.p) + " ist am Zug" : mine ? (otherPassed ? "Dein Zug – Gegner hat gepasst" : "Dein Zug") : (otherPassed ? "Gegner ist am Zug – du hast gepasst" : "Gegner ist am Zug");
					this.$(".midline").classList.toggle("mine", mine);
					if (this.lastTurnBanner !== d.p) S.play(mine ? "turn_me" : "turn_op");
					if (d.first) await this.banner(this.spectate ? g.name(d.p) + " beginnt" : mine ? "Du beginnst" : "Der Gegner beginnt", "images/icons/notif_" + (mine ? "me" : "op") + "_turn.png", 0.8);
					// Mitte-Hinweis nur, wenn man selbst dran ist (bzw. beim Zuschauen) – nicht nach dem eigenen Zug
					else if (this.lastTurnBanner !== d.p && (mine || this.spectate)) this.turnFlash(this.spectate ? g.name(d.p) + " ist am Zug" : "Du bist am Zug", mine);
					this.lastTurnBanner = d.p;
					break;
				}
				case "specialShow": {
					const st = this.specStack || (this.specStack = []);
					st.push(d);
					this.showSpecFloat();
					await this.wait(380);
					break;
				}
				case "specialHide": {
					const st = this.specStack || [];
					const i = st.findIndex(x => x.uid === d.uid);
					if (i >= 0) st.splice(i, 1);
					await this.wait(320);
					this.showSpecFloat();
					break;
				}
				case "pass":
					this.render();
					S.play("pass");
					root.Sound.fx && root.Sound.fx("stamp");
					await this.banner(d.p === this.local && !this.spectate ? "Du hast gepasst" : g.name(d.p) + " hat gepasst", "images/icons/notif_round_passed.png", 0.8);
					break;
				case "roundEnd": {
					this.render();
					const w = d.winner;
					const me = this.local;
					let text, img, snd;
					if (w === null) { text = "Unentschieden"; img = "notif_draw_round"; snd = "round_lose"; }
					else if (w === me && !this.spectate) { text = "Du gewinnst die Runde!"; img = "notif_win_round"; snd = "round_win"; }
					else if (this.spectate) { text = g.name(w) + " gewinnt die Runde"; img = "notif_win_round"; snd = "round_win"; }
					else { text = "Der Gegner gewinnt die Runde"; img = "notif_lose_round"; snd = "round_lose"; }
					if (d.nilfDraw) text += " (Nilfgaard gewinnt Gleichstand)";
					S.play(snd);
					await this.banner(text + "  ·  " + d.scores[me] + " : " + d.scores[1 - me], "images/icons/" + img + ".png", 1.4);
					break;
				}
				case "reveal":
					if (d.all) {
						const c = g.findCard(d.uids[0]);
						if (c) await this.showPlayed(c.key, d.p, d.title);
					} else if (d.p === this.local && !this.spectate) {
						const cards = d.uids.map(u => g.findCard(u)).filter(Boolean);
						this.viewCards(d.title, cards, "Nur du siehst diese Karten.");
						await new Promise(res => {
							const iv = setInterval(() => { if (this.game !== g || this.$(".modal").classList.contains("hidden")) { clearInterval(iv); res(); } }, 200);
						});
					}
					break;
				case "log":
					this.addLog(d);
					break;
				case "gameEnd":
					this.over = true;
					this.render();
					this.showEnd(d);
					break;
			}
		}
		addLog(d) {
			const list = this.$(".log-list");
			const row = document.createElement("div");
			row.className = "log-row" + (d.p === this.local ? " me" : d.p !== undefined ? " op" : "") + (d.kind ? " k-" + d.kind : "");
			row.textContent = d.text;
			if (d.key) row.dataset.key = d.key;
			list.appendChild(row);
			while (list.children.length > 400) list.firstChild.remove();
			list.scrollTop = list.scrollHeight;
		}
		async animCard(uid, name, scorch) {
			const el = this.els.get(uid);
			if (!el || !el.isConnected) return;
			const snd = { medic: "med", muster: "ally", morale: "moral", bond: "moral", horn: "horn", spy: "spy", shield: "shield", lock: "lock", seize: "seize", knockback: "knockback", resilience: "resilience" }[name];
			if (snd) root.Sound.play(snd);
			const layer = el.querySelector(".fxlayer");
			if (!layer) return;
			// Schaden/Schwächen: die Karte zuckt und leuchtet kurz in der Farbe des Effekts auf
			if (name === "hit" || name === "weak") {
				layer.className = "fxlayer fx-" + name;
				const m = el.offsetWidth * .05;
				const base = getComputedStyle(el).transform, b0 = base && base !== "none" ? base + " " : "";
				el.animate([0, -m, m, -m * .6, m * .4, 0].map(x => ({ transform: `translateX(${x.toFixed(1)}px) ${b0}` })), { duration: 300 * this.speed, easing: "ease-out" });
				await this.wait(420);
				layer.className = "fxlayer";
				return;
			}
			layer.style.backgroundImage = "url('images/icons/anim_" + name + ".png')";
			layer.className = "fxlayer go" + (scorch ? " scorch" : "");
			await this.wait(scorch ? 900 : 750);
			layer.className = "fxlayer";
			layer.style.backgroundImage = "";
		}
		async showPlayed(key, p, label) {
			const box = this.$(".played");
			const d = E.DEFS[key];
			box.innerHTML = "";
			const wrap = h('<div class="played-inner"><div class="played-label"></div></div>');
			wrap.querySelector(".played-label").textContent = (label ? label + " · " : "") + (p === this.local && !this.spectate ? "Du" : this.game.name(p));
			wrap.appendChild(CV.detail(d));
			box.appendChild(wrap);
			box.classList.add("show");
			await this.wait(1150);
			box.classList.remove("show");
			await this.wait(120);
		}
		async banner(text, img, mult = 1) {
			const b = this.$(".banner");
			b.querySelector("span").textContent = text;
			const im = b.querySelector("img");
			if (img) { im.src = img; im.style.display = ""; } else im.style.display = "none";
			b.classList.add("show");
			await this.wait(1100 * mult);
			b.classList.remove("show");
			await this.wait(160);
		}
		toast(text) {
			const t = this.$(".toast");
			t.textContent = text;
			t.classList.remove("hidden");
			clearTimeout(this.toastT);
			this.toastT = setTimeout(() => t.classList.add("hidden"), 2200);
		}
		showWaiting(text) {
			this.toast(text);
			clearTimeout(this.toastT);
		}
		hideWaiting() {
			if (this.over) return;
			this.$(".toast").classList.add("hidden");
		}

		// --------------------------------------------------------------- Ende, Menü, Emotes
		showEnd(d) {
			const g = this.game, s = g.s, me = this.local;
			const end = this.$(".endscreen");
			let title, cls;
			if (d.winner === null || d.winner === undefined) { title = "Unentschieden"; cls = "draw"; }
			else if (this.spectate) { title = g.name(d.winner) + " gewinnt"; cls = "win"; }
			else if (d.winner === me) { title = "Sieg!"; cls = "win"; }
			else { title = "Niederlage"; cls = "lose"; }
			if (!this.spectate) root.Sound.play(cls === "win" ? "game_win" : cls === "lose" ? "game_lose" : "game_buy");
			let sub = "";
			if (d.forfeit !== null && d.forfeit !== undefined) sub = d.forfeit === me ? "Du hast aufgegeben." : g.name(d.forfeit) + " hat aufgegeben.";
			const rows = [me, 1 - me].map(p => "<tr><th>" + CV.esc(g.name(p)) + "</th>" + [0, 1, 2].map(i => {
				const r = s.history[i];
				if (!r) return "<td>–</td>";
				return '<td class="' + (r.winner === p ? "won" : "") + '">' + r.scores[p] + "</td>";
			}).join("") + "</tr>").join("");
			end.className = "endscreen " + cls;
			end.innerHTML = `<div class="end-box"><div class="end-title">${title}</div><div class="end-sub">${CV.esc(sub)}</div>
				<table class="end-table"><tr><th></th><th>Runde 1</th><th>Runde 2</th><th>Runde 3</th></tr>${rows}</table>
				<div class="end-btns">${this.opts.rematch !== false ? '<button type="button" class="primary" data-act="rematch">Revanche</button>' : ""}${this.opts.onRematchDeck ? '<button type="button" data-act="rematchdeck">Revanche mit anderem Deck</button>' : ""}
				<button type="button" data-act="menu">${this.opts.onTournament ? "Zum Turnier" : "Hauptmenü"}</button><button type="button" data-act="mini" title="Fenster verkleinern, um Brett und Verlauf anzusehen">Brett ansehen</button></div><div class="end-note"></div></div>
				<div class="end-mini"><span class="em-title">${title}</span><button type="button" data-act="maxi">Ergebnis anzeigen</button><button type="button" data-act="menu">${this.opts.onTournament ? "Zum Turnier" : "Hauptmenü"}</button></div>`;
			end.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
				const a = b.dataset.act;
				if (a === "rematch" && this.opts.onRematch) this.opts.onRematch(b);
				if (a === "rematchdeck" && this.opts.onRematchDeck) this.opts.onRematchDeck(end.querySelectorAll('[data-act="rematch"], [data-act="rematchdeck"]'));
				if (a === "menu" && this.opts.onExit) this.opts.onExit();
				if (a === "mini") end.classList.add("mini");
				if (a === "maxi") end.classList.remove("mini");
			}));
			end.classList.remove("hidden");
		}
		endNote(text) { const n = this.$(".end-note"); if (n) n.textContent = text; }
		toggleMenu(force) {
			const m = this.$(".gamemenu");
			const show = force !== undefined ? force : m.classList.contains("hidden");
			if (this.over) { if (show && this.opts.onExit) return; }
			m.classList.toggle("hidden", !show);
		}
		confirmForfeit() {
			const m = this.$(".gamemenu .gm-box");
			const b = m.querySelector('[data-act="forfeit"]');
			if (!b.classList.contains("confirm")) {
				b.classList.add("confirm");
				b.textContent = "Wirklich aufgeben?";
				setTimeout(() => { b.classList.remove("confirm"); b.textContent = "Aufgeben"; }, 3000);
				return;
			}
			b.classList.remove("confirm");
			b.textContent = "Aufgeben";
			this.toggleMenu(false);
			if (this.over) { if (this.opts.onExit) this.opts.onExit(); return; }
			if (this.opts.onForfeit) this.opts.onForfeit();
		}
		toggleEmotes(force) {
			const m = this.$(".emote-menu");
			if (!m.childElementCount) {
				m.innerHTML = Object.entries(EMOTES).map(([id, t]) => '<button type="button" data-id="' + id + '">' + t + "</button>").join("");
			}
			m.classList.toggle("hidden", force !== undefined ? !force : !m.classList.contains("hidden"));
		}
		showEmote(side, id) {
			const text = EMOTES[id];
			if (!text) return;
			// Sprechblase groß im Wetterfeld: Gegner oben, eigene unten
			const b = this.$(".wz-emote." + side);
			b.textContent = text;
			b.classList.remove("show");
			void b.offsetWidth;
			b.classList.add("show");
			clearTimeout(b._t);
			b._t = setTimeout(() => b.classList.remove("show"), 3200);
			root.Sound.fx && root.Sound.fx("pop");
		}
		// Spezialkarte, die gerade wirkt, schwebt im freien Feld zwischen den Anführern
		showSpecFloat() {
			const box = this.$(".spec-float");
			const top = (this.specStack || [])[this.specStack.length - 1];
			if (!top) { box.classList.remove("show"); return; }
			if (box.dataset.uid === String(top.uid) && box.classList.contains("show")) return;
			box.dataset.uid = top.uid;
			box.innerHTML = "";
			const d = E.DEFS[top.key];
			if (!d) return;
			const lab = h('<div class="sf-label"></div>');
			lab.textContent = (top.p === this.local && !this.spectate ? "Du" : this.game.name(top.p)) + (top.from && top.from !== "hand" ? " · per Effekt" : "");
			const el = CV.large(d);
			el.classList.add("static");
			el.dataset.uid = top.uid;
			box.appendChild(lab);
			box.appendChild(el);
			box.classList.toggle("op", top.p !== this.local || this.spectate);
			box.classList.remove("show");
			void box.offsetWidth;
			box.classList.add("show");
		}
		// Kurzer Hinweis in der Mitte bei Zugwechsel (blockiert das Spiel nicht)
		turnFlash(text, mine) {
			const f = this.$(".turnflash");
			f.querySelector("span").textContent = text;
			f.classList.toggle("mine", !!mine);
			f.classList.remove("show");
			void f.offsetWidth;
			f.style.setProperty("--tf-dur", Math.max(0.5, 1.25 * this.speed) + "s");
			f.classList.add("show");
			clearTimeout(this.tfT);
			this.tfT = setTimeout(() => f.classList.remove("show"), Math.max(500, 1250 * this.speed));
		}
		destroy() {
			this.cancelTarget?.();
			this.deselect(true);
			this.closeModal();
			this.specStack = [];
			this.showSpecFloat();
			this.game = null;
			this.pending = null;
			this.sel = null;
			this.el.classList.remove("my-turn");
			this.$(".btn-pass").disabled = true;
		}
	}
	const EMOTES = { hi: "Hallo! 👋", gg: "Gut gespielt!", wow: "Wow!", oops: "Ups …", thx: "Danke!", think: "Hmm … 🤔", gl: "Viel Glück!" };

	function sortKey(g, c) {
		const d = g.d(c);
		if (d.type === "special") return -1000;
		return (d.hero ? 500 : 0) + d.base * 2 + (d.target ? (d.target.charCodeAt(0) % 7) * 0.01 : 0);
	}
	function handSort(g, a, b) {
		const da = g.d(a), db = g.d(b);
		// Spezial- & Wetterkarten → normale Einheiten → Helden; jeweils nach Stärke, dann alphabetisch
		const rank = d => (d.type === "special" || d.type === "weather" ? 0 : d.hero ? 2 : 1);
		if (rank(da) !== rank(db)) return rank(da) - rank(db);
		if (da.base !== db.base) return da.base - db.base;
		return da.name.localeCompare(db.name) || a.uid - b.uid;
	}

	class HumanController {
		constructor(ui) { this.ui = ui; this.canUndo = false; /* „Karte zurücknehmen“: auf true setzen, um es wieder einzuschalten */ }
		chooseAction(game, p, legal) { return this.ui.awaitAction(legal); }
		choose(game, p, req) { return this.ui.awaitChoice(req); }
	}

	root.BoardUI = BoardUI;
	root.HumanController = HumanController;
	root.EMOTES = EMOTES;
})(window);
