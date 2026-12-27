"use strict";
// App: Bildschirme, Hauptmenü, Deckauswahl, Online-Lobby, Einstellungen, Spielstart
(function (root) {
	const E = root.GwentEngine;
	const CV = root.CardView;
	const S = root.Store;
	const esc = CV.esc;
	const icon = CV.icon;
	E.initDefs(root.default_cards, root.card_aliases);
	E.useEdition(S.edition);

	const $ = s => document.querySelector(s);

	const App = {
		screen: null,
		init() {
			this.board = new root.BoardUI($("#screen-game"));
			this.builder = new root.DeckBuilder($("#screen-deck"), this);
			this.bindGlobal();
			this.bindTouch();
			this.initPWA();
			if (root.Premium) root.Premium.load();
			this.renderHome();
			if (!this.openInvite()) this.show("home");
			root.addEventListener("hashchange", () => this.openInvite());
			root.addEventListener("beforeunload", e => { if (this.current && this.current.online && !this.current.s.over) { e.preventDefault(); e.returnValue = ""; } });
			document.body.classList.add("ready");
		},

		// Einladungslink (#join=CODE&ed=beta|classic): Spielmodus des Einladenden übernehmen und Online-Lobby öffnen
		openInvite() {
			if (this.cup?.room || this.cup?.playing) return false;
			const join = (location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1];
			if (!join) return false;
			const ed = (location.hash.match(/[&?#]ed=(beta|classic)\b/) || [])[1];
			if (ed && ed !== S.edition) {
				S.setEdition(ed);
				this.renderEdition();
				this.toast("Einladung zu „" + E.EDITIONS[ed].name + "“ – Modus wurde umgestellt.");
			}
			this.show("play");
			this.setMode("online");
			const jc = $("#join-code");
			if (jc) jc.value = join.toUpperCase();
			return true;
		},

		// ------------------------------------------------------------ Navigation
		show(name) {
			document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === "screen-" + name));
			this.screen = name;
			document.body.dataset.screen = name;
			if (name === "home") this.renderHome();
			if (name === "play") this.renderPlay();
			root.scrollTo(0, 0);
		},
		bindGlobal() {
			document.addEventListener("click", e => {
				const nav = e.target.closest("[data-nav]");
				if (nav) {
					root.Sound.play("card");
					const to = nav.dataset.nav;
					if (to === "settings") return this.openSettings();
					if (to === "install") return this.install();
					if (to === "tournament") {
						this.closeSession();
						if (!this.cup) this.cup = new root.Tournament(this);
						return this.cup.open();
					}
					if (to === "resume") return this.resumeSaved();
					if (to === "rules") return root.open("rules.html#" + S.edition, "_blank");
					if (to.startsWith("play:")) { this.show("play"); return this.setMode(to.split(":")[1]); }
					if (to === "deck") { this.show("deck"); return this.builder.open(null, true); }
					this.show(to);
				}
			});
			$("#qt-music").onclick = () => { S.set("music", !S.settings.music); root.Music.sync(); this.syncQuick(); };
			$("#qt-sfx").onclick = () => { S.set("sfx", !S.settings.sfx); this.syncQuick(); root.Sound.play("card"); };
			$("#qt-full").onclick = () => this.toggleFullscreen();
			this.syncQuick();
			document.addEventListener("mouseover", e => {
				if (e.target.closest("button, .deck-tile, .mode-card, .fchip")) {
					const t = e.target.closest("button, .deck-tile, .mode-card, .fchip");
					if (t !== this._lastHover) { this._lastHover = t; root.Sound.play("card", { vol: 0.35 }); }
				}
			});
			$("#dialog").addEventListener("click", e => { if (e.target.id === "dialog") this.closeDialog(); });
			document.addEventListener("click", e => {
				const b = e.target.closest("[data-ed]");
				if (b && b.tagName === "BUTTON") this.setEdition(b.dataset.ed);
			});
		},
		syncQuick() {
			$("#qt-music").classList.toggle("off", !S.settings.music);
			$("#qt-sfx").classList.toggle("off", !S.settings.sfx);
			$("#qt-music").title = S.settings.music ? "Musik ausschalten" : "Musik einschalten";
			$("#qt-sfx").title = S.settings.sfx ? "Soundeffekte ausschalten" : "Soundeffekte einschalten";
		},
		toggleFullscreen() {
			const d = document, el = d.documentElement;
			const fs = d.fullscreenElement || d.webkitFullscreenElement;
			const req = el.requestFullscreen || el.webkitRequestFullscreen;
			const exit = d.exitFullscreen || d.webkitExitFullscreen;
			try {
				const p = fs ? exit && exit.call(d) : req && req.call(el, { navigationUI: "hide" });
				// Im Vollbild auf Handys gleich ins Querformat drehen (wo der Browser es erlaubt)
				if (!fs && p && p.then) p.then(() => this.lockLandscape()).catch(() => {});
				else if (p && p.catch) p.catch(() => {});
			} catch (e) { /* Vollbild nicht verfügbar (z. B. iPhone-Browser) */ }
		},
		lockLandscape() {
			if (!this.isTouch() || !root.screen || !screen.orientation || !screen.orientation.lock) return;
			try { screen.orientation.lock("landscape").catch(() => {}); } catch (e) {}
		},
		isTouch() { return root.matchMedia && root.matchMedia("(pointer: coarse)").matches; },

		// ------------------------------------------------------------ Touch
		// Langes Drücken = Rechtsklick (Kartendetails, Entfernen …). iOS kennt kein „contextmenu“ bei Berührung,
		// Android schon – doppelte Auslösung wird verhindert, der Klick nach langem Drücken unterdrückt.
		bindTouch() {
			let timer = null, fired = 0, x0 = 0, y0 = 0, target = null;
			const clear = () => { if (timer) clearTimeout(timer); timer = null; };
			document.addEventListener("touchstart", e => {
				clear();
				if (e.touches.length !== 1) return;
				const t = e.touches[0];
				x0 = t.clientX; y0 = t.clientY; target = e.target;
				if (target.closest && target.closest("input, textarea, select")) return;
				timer = setTimeout(() => {
					timer = null;
					fired = Date.now();
					if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) {}
					target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x0, clientY: y0 }));
				}, 450);
			}, { passive: true, capture: true });
			document.addEventListener("touchmove", e => {
				const t = e.touches[0];
				if (timer && t && Math.hypot(t.clientX - x0, t.clientY - y0) > 10) clear();
			}, { passive: true, capture: true });
			document.addEventListener("touchend", e => {
				clear();
				if (Date.now() - fired < 900) { fired = 0; if (e.cancelable) e.preventDefault(); }
			}, { passive: false, capture: true });
			document.addEventListener("touchcancel", clear, { passive: true, capture: true });
			document.addEventListener("contextmenu", e => {
				if (!e.isTrusted) return;
				// Echtes Kontextmenü von Android während eines Drucks: eigenes Auslösen überspringen
				if (timer) { clear(); fired = Date.now(); return; }
				if (Date.now() - fired < 900) { e.preventDefault(); e.stopImmediatePropagation(); }
			}, true);
		},

		// ------------------------------------------------------------ Web-App (PWA)
		initPWA() {
			if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
				const reg = () => navigator.serviceWorker.register("sw.js").catch(() => {});
				if (document.readyState === "complete") reg(); else root.addEventListener("load", reg);
			}
			this.installEvt = null;
			root.addEventListener("beforeinstallprompt", e => { e.preventDefault(); this.installEvt = e; this.renderInstall(); });
			root.addEventListener("appinstalled", () => { this.installEvt = null; this.renderInstall(); this.toast("Gwent wurde als App installiert."); });
			const standalone = root.matchMedia && root.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
			document.body.classList.toggle("standalone", !!(standalone || navigator.standalone));
			// Vollbild-Knopf nur zeigen, wo es Vollbild gibt (nicht auf dem iPhone und nicht in der installierten App)
			const el = document.documentElement;
			if (standalone || navigator.standalone || !(el.requestFullscreen || el.webkitRequestFullscreen)) $("#qt-full").classList.add("hidden");
		},
		renderInstall() {
			const b = $("#btn-install");
			if (b) b.classList.toggle("hidden", !this.installEvt);
		},
		async install() {
			const e = this.installEvt;
			if (!e) return this.toast("Im Browsermenü „Zum Startbildschirm hinzufügen“ bzw. „App installieren“ wählen.");
			this.installEvt = null; this.renderInstall();
			try { await e.prompt(); } catch (err) {}
		},

		// ------------------------------------------------------------ Dialoge
		dialog(title, body, buttons = [{ label: "OK" }], cls = "") {
			const d = $("#dialog");
			d.className = "dialog " + cls;
			d.querySelector("h2").textContent = title;
			const b = d.querySelector(".dlg-body");
			b.innerHTML = "";
			if (typeof body === "string") b.innerHTML = body; else b.appendChild(body);
			const bb = d.querySelector(".dlg-btns");
			bb.innerHTML = "";
			for (const btn of buttons) {
				const el = document.createElement("button");
				el.type = "button";
				el.className = "btn" + (btn.primary ? " primary" : "") + (btn.danger ? " danger" : "");
				el.textContent = btn.label;
				el.onclick = () => {
					const r = btn.action ? btn.action() : undefined;
					if (r !== false) this.closeDialog();
				};
				bb.appendChild(el);
			}
			d.classList.remove("hidden");
		},
		closeDialog() { $("#dialog").classList.add("hidden"); },
		confirm(title, text, okLabel, fn) {
			root.Sound.play("warning");
			this.dialog(title, "<p>" + esc(text) + "</p>", [{ label: "Abbrechen" }, { label: okLabel, primary: true, action: fn }]);
		},
		toast(text) {
			const t = $("#toast");
			t.textContent = text;
			t.classList.add("show");
			clearTimeout(this._tt);
			this._tt = setTimeout(() => t.classList.remove("show"), 2600);
		},

		// ------------------------------------------------------------ Start
		renderEdition() {
			const ed = S.edition;
			E.useEdition(ed);
			document.querySelectorAll("[data-ed]").forEach(b => b.classList.toggle("on", b.dataset.ed === ed));
			document.querySelectorAll(".ed-badge").forEach(b => { b.textContent = E.EDITIONS[ed].name; b.dataset.ed = ed; });
			document.body.dataset.edition = ed;
		},
		setEdition(ed) {
			if (ed === S.edition) return;
			S.setEdition(ed);
			root.Sound.play("menu_buy");
			this.renderEdition();
			this.toast(ed === "beta" ? "Modus „Gwent Beta“: das eigenständige Gwent v0.9.24 mit 480 Karten, Gold/Silber/Bronze" : "Modus „Classic“: Originalkarten aus The Witcher 3");
		},
		renderHome() {
			this.renderEdition();
			const st = S.stats;
			const all = (st.ai || [0, 0, 0]).map((v, i) => v + ((st.online || [0, 0, 0])[i] || 0));
			$("#home-stats").innerHTML = all[0] + all[1] + all[2] ?
				`<span><b>${all[0]}</b> Siege</span><span><b>${all[1]}</b> Niederlagen</span><span><b>${all[2]}</b> Unentschieden</span><span>Beste Serie <b>${st.best || 0}</b></span>` : "";
			const sv = S.savedGame(), rb = $("#btn-resume");
			rb.classList.toggle("hidden", !sv);
			if (sv) rb.querySelector("small").textContent = (sv.state.edition === "beta" ? "Gwent Beta" : "Classic") + " · Runde " + sv.state.round + " · " + (sv.decks[0].title || "") + " gegen " + (sv.decks[1].title || "");
			const n = S.settings.name;
			$("#home-hello").textContent = n ? "Willkommen zurück, " + n + "!" : "";
			$("#home-hello").hidden = !n;
		},

		// ------------------------------------------------------------ Deckauswahl
		setMode(mode) {
			this.mode = mode;
			document.querySelectorAll("#play-modes button").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
			$("#screen-play").dataset.mode = mode;
			this.renderPlaySide();
		},
		renderPlay() {
			this.renderEdition();
			if (!this.mode) this.setMode("ai");
			if (!this.pickFilter) this.pickFilter = "all";
			const chips = $("#deck-filter");
			chips.innerHTML = `<button type="button" class="fchip" data-f="all">Alle</button><button type="button" class="fchip" data-f="own">★ Eigene</button>` +
				E.EDITIONS[S.edition].factions.map(f => `<button type="button" class="fchip" data-f="${f}" title="${esc(root.FACTIONS[f].name)}" style="--fc:${root.FACTIONS[f].color}"><img src="${icon("deck_shield_" + f)}" alt=""><span>${esc(root.FACTIONS[f].short)}</span></button>`).join("");
			chips.onclick = e => {
				const b = e.target.closest(".fchip");
				if (!b) return;
				this.pickFilter = b.dataset.f;
				this.renderDeckGrid();
			};
			$("#play-modes").onclick = e => { const b = e.target.closest("button"); if (b) this.setMode(b.dataset.mode); };
			this.renderDeckGrid();
			this.renderPlaySide();
		},
		renderDeckGrid() {
			const grid = $("#deck-grid");
			const f = this.pickFilter;
			document.querySelectorAll("#deck-filter .fchip").forEach(b => b.classList.toggle("on", b.dataset.f === f));
			const decks = S.allDecks().filter(d => f === "all" || (f === "own" ? !d.starter : d.faction === f));
			const sel = S.lastDeck;
			grid.innerHTML = "";
			for (const d of decks) if (!d.tournament) grid.appendChild(this.deckTile(d, d.ref === sel));
			const nb = document.createElement("button");
			nb.type = "button";
			nb.className = "deck-tile new";
			nb.innerHTML = '<span class="plus">+</span><span>Neues Deck bauen</span>';
			nb.onclick = () => { this.show("deck"); this.builder.newDeck(f !== "all" && f !== "own" ? f : "realms"); };
			grid.appendChild(nb);
			const tournaments = decks.filter(d => d.tournament);
			if (tournaments.length) {
				const heading = document.createElement("h3");
				heading.className = "tournament-heading";
				heading.textContent = "Turnierdecks";
				grid.appendChild(heading);
				for (const d of tournaments) grid.appendChild(this.deckTile(d, d.ref === sel));
			}
			grid.onclick = e => {
				const t = e.target.closest(".deck-tile[data-ref]");
				if (!t) return;
				S.setLastDeck(t.dataset.ref);
				grid.querySelectorAll(".deck-tile").forEach(x => x.classList.toggle("on", x === t));
				root.Sound.play("menu_buy");
				this.renderDeckDetail();
			};
			grid.ondblclick = e => { if (e.target.closest(".deck-tile[data-ref]")) this.startFromPlay(); };
			this.renderDeckDetail();
		},
		deckTile(d, on) {
			const L = E.DEFS[d.leader];
			const v = E.validateDeck(d, S.edition);
			const t = document.createElement("button");
			t.type = "button";
			t.className = "deck-tile" + (on ? " on" : "") + (v.ok ? "" : " invalid");
			t.dataset.ref = d.ref;
			t.style.setProperty("--fc", root.FACTIONS[d.faction].color);
			t.innerHTML = `<span class="dt-art" style="background-image:${CV.artBg(L, true)}"></span><span class="dt-shade"></span>
				<img class="dt-shield" src="${icon("deck_shield_" + d.faction)}" alt="">
				${d.tournament ? CV.tournamentTags(d) : d.starter ? '<span class="dt-badge' + (d.flag ? " base" : "") + '">' + esc(d.flag || "Starter") + "</span>" : '<span class="dt-badge own">Eigenes</span>'}
				<span class="dt-text"><b>${esc(d.title)}</b><small>${esc(L.name)}</small>
				<span class="dt-stats"><span title="Einheiten">⚔ ${v.stats.units}</span><span title="Spezialkarten">✦ ${v.stats.specials}</span>${S.edition === "beta" ? `<span title="Goldkarten">★ ${v.stats.gold}</span>` : `<span title="Helden">★ ${v.stats.heroes}</span>`}<span title="Gesamtstärke">Σ ${v.stats.strength}</span></span></span>
				${v.ok ? "" : '<span class="dt-warn" title="' + esc(v.errors.join("\n")) + '">nicht spielbereit</span>'}`;
			return t;
		},
		renderDeckDetail() {
			const d = S.getDeck(S.lastDeck);
			const box = $("#deck-detail");
			if (!d) { box.innerHTML = ""; this.renderPlayList(null); return; }
			const L = E.DEFS[d.leader];
			const meta = CV.leaderMeta(L);
			const f = root.FACTIONS[d.faction];
			const v = E.validateDeck(d, S.edition);
			box.style.setProperty("--fc", f.color);
			box.innerHTML = `
				<div class="dd-head">
					<div class="dd-art" style="background-image:${CV.artBg(L, true)}"></div>
					<div class="dd-title"><img src="${icon("deck_shield_" + d.faction)}" alt=""><div><h3>${esc(d.title)}</h3><span>${esc(f.name)}</span></div></div>
				</div>
				<div class="dd-row"><b>Anführer – ${esc(L.name)}</b><p>${esc(meta.desc || "")}</p></div>
				<div class="dd-row"><b>Fraktion</b><p>${esc(f.passive)}</p></div>
				${d.description && d.description !== "TBD" ? `<div class="dd-row"><b>Spielstil</b><p>${esc(d.description.replace(/^.*Playstyle:\s*/i, ""))}</p></div>` : ""}
				<div class="dd-stats"><span><b>${v.stats.total}</b>Karten</span><span><b>${v.stats.units}</b>Einheiten</span><span><b>${v.stats.specials}</b>Spezial</span>${S.edition === "beta" ? `<span><b>${v.stats.gold}</b>Gold</span>` : `<span><b>${v.stats.heroes}</b>Helden</span>`}<span><b>${v.stats.strength}</b>Stärke</span></div>
				${v.ok ? "" : `<div class="dd-err">⚠ ${esc(v.errors.join(" · "))}</div>`}
				<div class="dd-btns"><button type="button" class="btn small" id="dd-edit">${d.starter ? "Als Kopie bearbeiten" : "Im Deckbuilder öffnen"}</button><button type="button" class="btn small" id="dd-cards">Karten ansehen</button></div>`;
			this.renderPlayList(d);
			$("#dd-edit").onclick = () => { this.show("deck"); this.builder.open(d.ref); };
			$("#dd-cards").onclick = () => this.showDeckCards(d);
		},
		// Deckliste des gewählten Decks zwischen Deckauswahl und Detailspalte (Desktop)
		renderPlayList(d) {
			const box = $("#play-list");
			if (!box) return;
			if (!d || !root.DeckListView) { box.innerHTML = ""; return; }
			const n = (d.cards || []).reduce((a, [, c]) => a + c, 0);
			box.innerHTML = `<div class="pl-head"><b>Deckliste</b><span>${n} Karten</span></div><div class="pl-body db-list">${root.DeckListView.html(d.cards, S.edition)}</div>`;
			box.querySelector(".pl-body").onclick = e => {
				const r = e.target.closest(".lrow[data-key]");
				if (!r) return;
				const def = E.DEFS[r.dataset.key];
				const ov = document.createElement("div"); ov.className = "detail-ov"; const bx = document.createElement("div"); bx.className = "detail-box"; bx.appendChild(CV.detail(def)); ov.appendChild(bx); ov.onclick = () => ov.remove(); document.body.appendChild(ov);
			};
		},
		showDeckCards(d) {
			const wrap = document.createElement("div");
			wrap.className = "deck-preview";
			const entries = d.cards.map(([k, n]) => [E.DEFS[k], n]).sort((a, b) => (a[0].type !== "unit") - (b[0].type !== "unit") || (a[0].type === "unit" ? b[0].base - a[0].base : 0) || a[0].name.localeCompare(b[0].name));
			for (const [def, n] of entries) {
				const el = CV.large(def, { count: n > 1 ? "×" + n : undefined });
				el.title = def.name;
				el.onclick = () => { const ov = document.createElement("div"); ov.className = "detail-ov"; const b = document.createElement("div"); b.className = "detail-box"; b.appendChild(CV.detail(def)); ov.appendChild(b); ov.onclick = () => ov.remove(); document.body.appendChild(ov); };
				wrap.appendChild(el);
			}
			this.dialog(d.title, wrap, [{ label: "Schließen" }], "wide");
		},
		renderPlaySide() {
			const side = $("#play-side");
			const mode = this.mode || "ai";
			if (mode === "ai" || mode === "spectate") {
				const decks = S.allDecks().filter(d => E.validateDeck(d, S.edition).ok);
				const opSel = S.opDeck;
				const group = (name, ds) => {
					if (!ds.length) return "";
					return `<optgroup label="${esc(name)}">` + ds.map(d => `<option value="${esc(d.ref)}" ${d.ref === opSel ? "selected" : ""}>${esc(d.title)}${d.event ? " · " + esc(d.event) : ""}${d.starter ? "" : " ★"}</option>`).join("") + "</optgroup>";
				};
				const randomLabel = S.edition === "beta" ? "Zufall (Basis & Turnier)" : "Zufälliges Base Deck";
				const opts = `<option value="random">🎲 ${esc(randomLabel)}</option>` +
					E.EDITIONS[S.edition].factions.map(f => group(root.FACTIONS[f].name, decks.filter(d => d.faction === f && !d.tournament))).join("") +
					group("Turnierdecks", decks.filter(d => d.tournament));
				side.innerHTML = `
					<h3>${mode === "spectate" ? "KI gegen KI" : "Gegner"}</h3>
					<label class="field-lbl">${mode === "spectate" ? "Deck der zweiten KI" : "Deck der KI"}</label>
					<select id="op-deck">${opts}</select>
					<label class="field-lbl">Schwierigkeit</label>
					<div class="seg" id="ai-level">${Object.entries(root.GwentAI.LEVELS).map(([k, v]) => `<button type="button" data-l="${k}" class="${S.settings.aiLevel === k ? "on" : ""}">${v.label}</button>`).join("")}</div>
					<label class="field-lbl">Dein Name</label>
					<input id="pname" maxlength="20" placeholder="Spieler" value="${esc(S.settings.name)}">
					<button type="button" class="btn big primary" id="btn-start">${mode === "spectate" ? "Zuschauen" : "Spiel starten"}</button>
					<p class="muted small">Tipp: Doppelklick auf ein Deck startet sofort.</p>`;
				$("#op-deck").onchange = e => S.setOpDeck(e.target.value);
				$("#ai-level").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.set("aiLevel", b.dataset.l); $("#ai-level").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); };
				$("#pname").onchange = e => S.set("name", e.target.value.trim());
				$("#btn-start").onclick = () => this.startFromPlay();
			} else {
				this.renderLobby(side);
			}
		},
		startFromPlay() {
			const me = S.getDeck(S.lastDeck);
			const v = E.validateDeck(me, S.edition);
			if (!v.ok) { root.Sound.play("warning"); return this.dialog("Deck nicht spielbereit", "<p>" + v.errors.map(esc).join("<br>") + "</p>", [{ label: "OK" }, { label: "Im Deckbuilder öffnen", primary: true, action: () => { this.show("deck"); this.builder.open(me.ref); } }]); }
			if (this.mode === "online") return;
			const pn = $("#pname");
			if (pn) S.set("name", pn.value.trim());
			let op;
			if (S.opDeck === "random" || !S.allDecks().some(d => d.ref === S.opDeck)) {
				const pool = S.starterList(S.edition);
				op = pool[Math.floor(Math.random() * pool.length)];
			} else op = S.getDeck(S.opDeck);
			this.startAI(me, op, this.mode === "spectate");
		},

		// ------------------------------------------------------------ Spiel gegen KI
		// saved: gespeicherte Partie (Store.savedGame) fortsetzen statt neu zu beginnen
		startAI(myDeck, opDeck, spectate, saved) {
			const level = saved ? saved.level : S.settings.aiLevel;
			const lname = (root.GwentAI.LEVELS[level] || root.GwentAI.LEVELS.normal).label;
			const me = S.settings.name || "Du";
			const ai = new root.GwentAI.AIController(level);
			const human = spectate ? new root.GwentAI.AIController(level) : new root.HumanController(this.board);
			if (spectate) { human.thinkMs = 900; ai.thinkMs = 900; }
			const names = spectate ? ["KI 1", "KI 2"] : [me, "KI (" + lname + ")"];
			const seed = (Math.random() * 2 ** 31) >>> 0;
			const logs = saved ? saved.logs.slice() : [];
			const fx = async (t, d, gg) => {
				if (gg.paused) return;
				if (!spectate) {
					if (t === "log") { logs.push(d); if (logs.length > 80) logs.shift(); }
					// Zu Beginn des eigenen Zuges speichern – so übersteht die Partie ein Neuladen der Seite
					if (t === "turn" && d.p === 0) S.saveGame({ state: gg.s, decks: [myDeck, opDeck], level, logs });
					if (t === "gameEnd") S.clearGame();
				}
				return this.board.fx(t, d, gg);
			};
			const opts = { edition: S.edition, decks: [myDeck, opDeck], names, seed, controllers: [human, ai], hooks: { fx } };
			if (saved) opts.state = saved.state;
			else if (!spectate) S.clearGame();
			const g = E.createGame(opts);
			this.show("game");
			root.Sound.play("game_opening");
			this.board.mount(g, 0, {
				spectate,
				onExit: () => { g.forfeit(0); this.show("play"); },
				onForfeit: () => g.forfeit(0),
				onPause: spectate ? null : () => {
					// Gespeichert ist der Stand vom Beginn des eigenen Zuges
					g.paused = true;
					this.current = null;
					g.forfeit(0);
					this.show("home");
					this.toast("Partie gespeichert – du kannst sie im Hauptmenü fortsetzen.");
				},
				onRematch: () => this.startAI(myDeck, opDeck, spectate),
				onRematchDeck: spectate ? null : () => this.pickRematchDeck(myDeck, d => this.startAI(d, opDeck, false))
			});
			for (const l of logs) if (saved) this.board.addLog(l);
			this.current = g;
			g.run({ resume: !!saved }).then(w => {
				if (spectate || this.current !== g) return;
				S.addResult("ai", w === null || w === undefined ? 2 : w === 0 ? 0 : 1);
			}).catch(e => { console.error(e); if (saved) S.clearGame(); this.toast("Fehler im Spiel: " + e.message); });
		},
		resumeSaved() {
			const sv = S.savedGame();
			if (!sv) return this.renderHome();
			const ed = sv.state.edition === "beta" ? "beta" : "classic";
			if (ed !== S.edition) { S.setEdition(ed); this.renderEdition(); }
			this.startAI(sv.decks[0], sv.decks[1], false, sv);
		},

		// ------------------------------------------------------------ Online
		renderLobby(side) {
			const sess = this.session;
			const myDeck = S.getDeck(S.lastDeck);
			side.innerHTML = `
				<h3>Online gegen Freunde</h3>
				<label class="field-lbl">Dein Name</label>
				<input id="pname" maxlength="20" placeholder="Spieler" value="${esc(S.settings.name)}">
				<div class="lobby-box" id="lobby">
					<button type="button" class="btn big primary" id="btn-host">Raum erstellen</button>
					<div class="or">oder</div>
					<div class="join-row"><input id="join-code" maxlength="8" placeholder="Raumcode" autocomplete="off"><button type="button" class="btn primary" id="btn-join">Beitreten</button></div>
				</div>
				<div class="lobby-status" id="lobby-status"></div>
				<p class="muted small">Verbindung direkt zwischen euren Browsern (WebRTC). Modus: <b>${E.EDITIONS[S.edition].name}</b> – beide Spieler müssen denselben Modus gewählt haben. Dein Deck: <b>${esc(myDeck.title)}</b>.</p>`;
			$("#pname").onchange = e => S.set("name", e.target.value.trim());
			$("#btn-host").onclick = () => this.onlineStart(true);
			$("#btn-join").onclick = () => this.onlineStart(false);
			$("#join-code").addEventListener("keydown", e => { if (e.key === "Enter") this.onlineStart(false); });
			const jc = (location.hash.match(/join=([A-Za-z0-9]+)/) || [])[1];
			if (jc) $("#join-code").value = jc.toUpperCase();
			if (sess && !sess.closed && sess.code) this.lobbyWaiting(sess.code);
		},
		lobbyStatus(text, kind) {
			const el = $("#lobby-status");
			if (!el) return;
			el.textContent = text || "";
			el.className = "lobby-status " + (kind || "");
		},
		lobbyWaiting(code) {
			const url = location.origin + location.pathname + "#join=" + code + "&ed=" + S.edition;
			$("#lobby").innerHTML = `<div class="room-code"><span>Raumcode</span><b>${code}</b></div>
				<button type="button" class="btn" id="btn-copy">Einladungslink kopieren</button>
				<button type="button" class="btn ghost" id="btn-cancel">Abbrechen</button>`;
			$("#btn-copy").onclick = () => { navigator.clipboard && navigator.clipboard.writeText(url).then(() => this.toast("Link kopiert – schick ihn deinem Gegner!")); };
			$("#btn-cancel").onclick = () => { this.closeSession(); this.renderPlaySide(); };
		},
		closeSession() {
			if (this.session) { this.session.close(); this.session = null; }
		},
		async onlineStart(host) {
			const me = S.getDeck(S.lastDeck);
			const v = E.validateDeck(me, S.edition);
			if (!v.ok) return this.startFromPlay();
			const name = ($("#pname").value.trim() || S.settings.name || "Spieler").slice(0, 20);
			S.set("name", name);
			this.closeSession();
			const deck = { faction: me.faction, leader: me.leader, cards: me.cards, title: me.fullTitle || me.title };
			const sess = this.session = new root.GwentNet.OnlineSession({
				name, deck, edition: S.edition,
				onStatus: (t, k) => this.lobbyStatus(t, k),
				onPeer: r => this.lobbyStatus("Gegner: " + r.name + " (" + root.FACTIONS[r.deck.faction].name + ")", "ok"),
				onStart: info => this.startOnline(sess, info),
				onEmote: id => this.board.showEmote("op", id),
				onRematchRequest: () => {
					const d = this.opNewDeck;
					this.opNewDeck = null;
					this.board.endNote(d ? "Dein Gegner möchte eine Revanche – mit einem anderen Deck (" + ((root.FACTIONS[d.faction] || {}).name || d.faction) + ")!" : "Dein Gegner möchte eine Revanche!");
				},
				onOpDeck: d => { this.opNewDeck = d; },
				onReconnecting: left => this.board.showWaiting("Verbindung unterbrochen – verbinde neu … (" + left + " s)"),
				onReconnected: () => this.board.toast("Verbindung wiederhergestellt."),
				onDesync: () => this.board.toast("Warnung: Spielstände weichen voneinander ab (Desync)."),
				onClose: () => {
					if (this.current && this.current.online && !this.current.s.over) {
						this.board.toast("Verbindung zum Gegner verloren.");
						this.current.forfeit(1 - this.current.localIdx);
					} else if (this.screen === "game") this.board.endNote("Der Gegner hat die Verbindung getrennt.");
					else this.lobbyStatus("Verbindung getrennt.", "error");
				}
			});
			try {
				if (host) {
					const code = await sess.host();
					this.lobbyWaiting(code);
				} else {
					const code = ($("#join-code").value || "").trim();
					if (!code) return this.lobbyStatus("Bitte einen Raumcode eingeben.", "error");
					await sess.join(code);
				}
			} catch (e) {
				console.error(e);
				this.lobbyStatus((e && e.message) || "Verbindung fehlgeschlagen.", "error");
			}
		},
		startOnline(sess, info) {
			const human = new root.HumanController(this.board);
			const controllers = [];
			controllers[info.local] = info.wrapLocal(human);
			controllers[1 - info.local] = info.remoteCtrl;
			const g = E.createGame({ edition: S.edition, decks: info.decks, names: info.names, seed: info.seed, controllers, hooks: { fx: async (t, d, gg) => { await this.board.fx(t, d, gg); sess.onFx(t, d, gg); } } });
			g.online = true;
			g.localIdx = info.local;
			info.attach(g);
			this.current = g;
			this.show("game");
			root.Sound.play("game_opening");
			this.board.mount(g, info.local, {
				emotes: true,
				onEmote: id => sess.emote(id),
				onForfeit: () => { sess.forfeit(); g.forfeit(info.local); },
				onExit: () => {
					if (!g.s.over) { sess.forfeit(); g.forfeit(info.local); }
					this.closeSession();
					this.show("play");
				},
				onRematch: btn => {
					if (sess.closed) return this.board.endNote("Der Gegner ist nicht mehr verbunden.");
					btn.disabled = true;
					btn.textContent = "Warte auf Gegner …";
					sess.requestRematch();
				},
				onRematchDeck: btns => {
					if (sess.closed) return this.board.endNote("Der Gegner ist nicht mehr verbunden.");
					this.pickRematchDeck(S.getDeck(S.lastDeck), d => {
						btns.forEach(b => { b.disabled = true; });
						btns[0].textContent = "Warte auf Gegner …";
						sess.requestRematch({ faction: d.faction, leader: d.leader, cards: d.cards, title: d.fullTitle || d.title });
						this.board.endNote("Revanche mit „" + (d.fullTitle || d.title) + "“ angefragt.");
					});
				}
			});
			g.run().then(w => {
				if (this.current !== g) return;
				S.addResult("online", w === null || w === undefined ? 2 : w === info.local ? 0 : 1);
			}).catch(e => { console.error(e); this.board.toast("Fehler: " + e.message); });
		},

		// Deckwahl für die Revanche: alle spielbereiten Decks des aktuellen Modus, nach Fraktion
		pickRematchDeck(current, done) {
			const decks = S.allDecks().filter(d => E.validateDeck(d, S.edition).ok);
			const body = document.createElement("div");
			body.className = "rm-pick";
			body.innerHTML = E.EDITIONS[S.edition].factions.map(f => {
				const ds = decks.filter(d => d.faction === f);
				if (!ds.length) return "";
				return `<h4>${esc(root.FACTIONS[f].name)}</h4><div class="rm-list">` + ds.map(d => `<button type="button" class="rm-deck${current && d.ref === current.ref ? " on" : ""}" data-ref="${esc(d.ref)}"><b>${esc(d.title)}</b>${d.tournament ? CV.tournamentTags(d) : `<small>${d.starter ? esc(d.flag || "Starterdeck") : "Eigenes Deck ★"}</small>`}</button>`).join("") + "</div>";
			}).join("") || '<p class="muted">Keine spielbereiten Decks in diesem Modus.</p>';
			body.addEventListener("click", e => {
				const b = e.target.closest(".rm-deck");
				if (!b) return;
				const d = S.getDeck(b.dataset.ref);
				if (!d) return;
				S.setLastDeck(d.ref);
				this.closeDialog();
				root.Sound.play("menu_buy");
				done(d);
			});
			this.dialog("Deck für die Revanche", body, [{ label: "Abbrechen" }], "wide");
		},

		// ------------------------------------------------------------ Einstellungen
		openSettings() {
			const st = S.settings;
			const body = document.createElement("div");
			body.className = "settings";
			body.innerHTML = `
				<div class="set-row"><label>Name</label><input id="set-name" maxlength="20" value="${esc(st.name)}" placeholder="Spieler"></div>
				<div class="set-row"><label>Musik</label><label class="switch"><input type="checkbox" id="set-music" ${st.music ? "checked" : ""}><span></span></label><input type="range" id="set-mvol" min="0" max="100" value="${st.musicVol}"></div>
				<div class="set-row"><label>Soundeffekte</label><label class="switch"><input type="checkbox" id="set-sfx" ${st.sfx ? "checked" : ""}><span></span></label><input type="range" id="set-svol" min="0" max="100" value="${st.sfxVol}"></div>
				<div class="set-row"><label>Animationen</label><div class="seg" id="set-speed">${[["normal", "Normal"], ["fast", "Schnell"], ["instant", "Sehr schnell"]].map(([k, l]) => `<button type="button" data-v="${k}" class="${st.speed === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
				<div class="set-row"><label>Kartensprache</label><div class="seg" id="set-lang">${[["de", "Deutsch"], ["en", "English"]].map(([k, l]) => `<button type="button" data-v="${k}" class="${S.lang === k ? "on" : ""}">${l}</button>`).join("")}</div><span class="muted small">Gwent Beta</span></div>
				<div class="set-row"><label>Passen bestätigen</label><label class="switch"><input type="checkbox" id="set-cpass" ${st.confirmPass ? "checked" : ""}><span></span></label><span class="muted small">Doppelklick nötig, solange der Gegner noch spielt</span></div>
				<div class="set-row"><label>Premium-Karten</label><label class="switch"><input type="checkbox" id="set-prem" ${root.Premium && root.Premium.enabled ? "checked" : ""}><span></span></label><span class="muted small">Animierte Gwent-Beta-Karten (Deckbuilder &amp; Spiel; auf Handys standardmäßig aus)${root.Premium && root.Premium.ready ? " (" + root.Premium.ids.size + " Videos installiert)" : ""}</span></div>
				<p class="muted small">Musik wird über YouTube gestreamt (erst nach dem ersten Klick). Soundeffekte liegen lokal vor.</p>
				<div class="set-row"><label>Statistik</label><button type="button" class="btn small" id="set-reset">Zurücksetzen</button></div>`;
			this.dialog("Einstellungen", body, [{ label: "Fertig", primary: true }]);
			const q = s => body.querySelector(s);
			q("#set-name").onchange = e => { S.set("name", e.target.value.trim()); this.renderHome(); };
			q("#set-music").onchange = e => { S.set("music", e.target.checked); root.Music.sync(); this.syncQuick(); };
			q("#set-mvol").oninput = e => { S.set("musicVol", Number(e.target.value)); root.Music.sync(); };
			q("#set-sfx").onchange = e => { S.set("sfx", e.target.checked); this.syncQuick(); };
			q("#set-svol").onchange = e => { S.set("sfxVol", Number(e.target.value)); root.Sound.play("card"); };
			q("#set-prem").onchange = e => { S.set("premium", e.target.checked); if (this.builder && this.builder.deck) { this.builder.renderGrid(); this.builder.renderList(); this.builder.renderLeader(); } };
			q("#set-cpass").onchange = e => S.set("confirmPass", e.target.checked);
			q("#set-lang").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.set("lang", b.dataset.v); if (root.GwentBeta) root.GwentBeta.setLang(b.dataset.v); E.useEdition(S.edition); q("#set-lang").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); };
			q("#set-speed").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.set("speed", b.dataset.v); q("#set-speed").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); };
			q("#set-reset").onclick = () => { S.stats = { ai: [0, 0, 0], online: [0, 0, 0], streak: 0, best: 0 }; try { localStorage.removeItem("gwent.v4.stats"); } catch (e) {} this.toast("Statistik zurückgesetzt."); this.renderHome(); };
		}
	};

	root.App = App;
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => App.init());
	else App.init();
})(window);
