"use strict";
// Deckbuilder: Sammlung mit Suche/Filtern, kompakte Deckliste, Anführerwahl, Import/Export (JSON)
(function (root) {
	const E = root.GwentEngine;
	const CV = root.CardView;
	const esc = CV.esc;
	const icon = CV.icon;

	const TYPE_FILTERS = [
		["all", "Alle"], ["close", "Nahkampf"], ["ranged", "Fernkampf"], ["siege", "Belagerung"], ["agile", "Beweglich"],
		["hero", "Helden"], ["special", "Spezial"], ["weather", "Wetter"]
	];
	const GROUPS = [
		["close", "Nahkampf"], ["agile", "Beweglich"], ["ranged", "Fernkampf"], ["siege", "Belagerung"], ["special", "Spezial & Wetter"]
	];

	const BETA_TYPE_FILTERS = [["all", "Alle"], ["gold", "Gold"], ["silver", "Silber"], ["bronze", "Bronze"], ["bunit", "Einheiten"], ["special", "Spezial"], ["spy", "Spionage"]];
	const BETA_GROUPS = [["gold", "Gold"], ["silver", "Silber"], ["bronze", "Bronze"]];
	function groupOf(d) {
		if (d.beta) return d.color;
		if (d.type !== "unit") return "special";
		return d.agile ? "agile" : d.row;
	}
	function sortCards(a, b, mode) {
		if (mode === "name") return a.name.localeCompare(b.name);
		// Decklisten: Einheiten nach Stärke (absteigend), dann Name; Spezial-/Wetterkarten ans Ende (nach Name)
		if (mode === "list") {
			const sp = d => (d.type === "unit" ? 0 : 1);
			if (sp(a) !== sp(b)) return sp(a) - sp(b);
			if (sp(a) === 0 && a.base !== b.base) return b.base - a.base;
			return a.name.localeCompare(b.name);
		}
		const rank = d => (d.type === "special" ? 0 : d.type === "weather" ? 1 : 2);
		if (mode === "type" && rank(a) !== rank(b)) return rank(a) - rank(b);
		if (mode === "power" || mode === "type") {
			if (rank(a) !== rank(b)) return rank(a) - rank(b);
			if (a.base !== b.base) return b.base - a.base;
		}
		return a.name.localeCompare(b.name);
	}
	function slug(s) { return (s || "deck").replace(/[^\wäöüÄÖÜß -]+/g, "").trim().replace(/\s+/g, "_") || "deck"; }
	// Dateiname beim Export: NAME_GwentBeta.json bzw. NAME_Classic.json
	function exportName(title, ed) { return slug(title) + "_" + (ed === "beta" ? "GwentBeta" : "Classic") + ".json"; }

	class DeckBuilder {
		constructor(host, app) {
			this.app = app;
			this.el = document.createElement("div");
			this.el.className = "db";
			this.el.innerHTML = `
				<header class="db-head">
					<button class="btn ghost db-back" type="button">← Menü</button>
					<div class="db-namebox">
						<input class="db-name" maxlength="40" placeholder="Deckname" aria-label="Deckname">
						<span class="db-badge"></span>
						<span class="ed-badge" title="Spielmodus – im Hauptmenü umschaltbar"></span>
					</div>
					<div class="db-actions">
						<button class="btn" data-act="new" type="button" title="Neues leeres Deck">Neu</button>
						<button class="btn" data-act="load" type="button" title="Deck laden">Laden</button>
						<button class="btn primary" data-act="save" type="button">Speichern</button>
						<button class="btn" data-act="copy" type="button" title="Als Kopie speichern">Kopie</button>
						<button class="btn" data-act="import" type="button">Import</button>
						<button class="btn" data-act="export" type="button">Export</button>
						<button class="btn danger" data-act="delete" type="button">Löschen</button>
					</div>
				</header>
				<nav class="db-factions"></nav>
				<div class="db-tabs" role="tablist"><button type="button" data-tab="coll" class="on">Sammlung</button><button type="button" data-tab="deck">Dein Deck <b class="db-tabcount">0</b></button></div>
				<div class="db-body">
					<section class="db-collection">
						<div class="db-filters">
							<div class="search"><input type="search" class="db-search" placeholder="Suchen: Name oder Fähigkeit …" title="z. B. Spion, Sanitäter, Horn, Held" aria-label="Karten suchen"></div>
							<div class="seg db-origin" title="Neutrale Karten ein-/ausblenden"><button type="button" data-o="all" class="on">Alle</button><button type="button" data-o="faction">Nur Fraktion</button><button type="button" data-o="neutral">Nur Neutral</button></div>
							<div class="seg db-types"></div>
							<select class="db-ability" aria-label="Nach Fähigkeit filtern"></select>
							<select class="db-sort" aria-label="Sortierung">
								<option value="type">Sortierung: Typ & Stärke</option>
								<option value="power">Sortierung: Stärke</option>
								<option value="name">Sortierung: Name</option>
							</select>
							<label class="chk"><input type="checkbox" class="db-avail"> nur verfügbare</label>
						</div>
						<div class="db-grid"></div>
					</section>
					<aside class="db-deck">
						<div class="db-leader"></div>
						<div class="db-stats"></div>
						<div class="db-list"></div>
					</aside>
					<aside class="db-detail"><div class="db-detail-inner"><p class="muted">Bewege die Maus über eine Karte, um ihre Effekte zu lesen.<br><br><b>Klick</b> in der Sammlung: Karte hinzufügen<br><b>Klick</b> in der Deckliste: Karte entfernen<br><b>Rechtsklick</b> bzw. <b>lange drücken</b>: Details</p></div></aside>
				</div>
				<input type="file" class="db-file" accept=".json,application/json" hidden>`;
			host.appendChild(this.el);
			this.$ = s => this.el.querySelector(s);
			this.filter = { type: "all", origin: "all", q: "", ability: "", sort: "type", avail: false };
			this.buildStatic();
			this.bind();
		}

		buildStatic() {
			const types = this.$(".db-types");
			types.innerHTML = TYPE_FILTERS.map(([k, n]) => `<button type="button" data-t="${k}" class="${k === "all" ? "on" : ""}">${n}</button>`).join("");
			this.buildEditionParts();
		}
		buildEditionParts() {
			const ed = root.Store.edition;
			if (this.builtFor === ed) return;
			this.builtFor = ed;
			const abSel = this.$(".db-ability");
			this.$(".db-types").innerHTML = (ed === "beta" ? BETA_TYPE_FILTERS : TYPE_FILTERS).map(([k, n]) => `<button type="button" data-t="${k}" class="${k === "all" ? "on" : ""}">${n}</button>`).join("");
			this.filter.type = "all";
			if (ed === "beta") {
				const K = root.BETA_KEYWORDS || {}, kw = new Map(), cats = new Map();
				for (const d of Object.values(E.DEFS)) if (d.count > 0) {
					for (const k of d.kws || []) if (K[k] && !["gold", "enemy", "friendly", "counter", "token", "aura", "leadership", "non_decoyable"].includes(k)) { const t = (K[k][0] || K[k][1] || k).split(":")[0]; kw.set("kw:" + k, t); }
					d.cats.forEach((c, i) => cats.set("cat:" + c, (d.catsDe || [])[i] || c));
				}
				const so = m => [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
				abSel.innerHTML = '<option value="">Alle Fähigkeiten</option><optgroup label="Schlüsselwörter">' + so(kw).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("") + '</optgroup><optgroup label="Kategorien">' + so(cats).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("") + "</optgroup>";
				this.$(".db-factions").innerHTML = E.EDITIONS[ed].factions.map(f =>
					`<button type="button" data-f="${f}" style="--fc:${root.FACTIONS[f].color}"><img src="${icon("deck_shield_" + f)}" alt=""><span>${esc(root.FACTIONS[f].short)}</span></button>`).join("");
				return;
			}
			const used = new Set();
			for (const d of Object.values(E.DEFS)) if (E.inEdition(d, ed) && d.count > 0) for (const a of d.abilities) used.add(a);
			const opts = [...used].filter(a => root.ABILITIES[a] && !root.ABILITIES[a].leader && !["frost", "fog", "rain", "clear"].includes(a))
				.map(a => [a, root.ABILITIES[a].name]).sort((a, b) => a[1].localeCompare(b[1]));
			// Classic Plus: Schlüsselwörter und Typen der neuen Karten
			const pxo = new Map();
			for (const d of Object.values(E.DEFS)) if (d.count > 0) {
				for (const e of d.px || []) { if (e.on === "aura") pxo.set("fx:" + e.fx, ({ tagAura: "Aura (Verstärkung)", selfPer: "Wächst mit …", weatherLord: "Wetter-Immunität", armorBonus: "Rüstung als Stärke" })[e.fx] || e.fx); else pxo.set("on:" + e.on, ({ deploy: "Einsatz", death: "Todeswunsch", discard: "Abgeworfen", special: "Zauberkunde", play: "Spezialeffekt" })[e.on] || e.on); if (["consume", "damage", "coins", "pay", "reload", "lock", "revive"].includes(e.fx)) pxo.set("fx:" + e.fx, ({ consume: "Verschlingen", damage: "Schaden", coins: "Kronen erhalten", pay: "Kronen zahlen", reload: "Nachladen", lock: "Sperren", revive: "Wiederbeleben" })[e.fx]); for (const t of [].concat(e.then || [])) if (t.fx) pxo.set("fx:pay", "Kronen zahlen"); }
				if (d.armor) pxo.set("armor", "Rüstung");
				for (const t of d.tags || []) pxo.set("tag:" + t, "Typ: " + ((root.PX_TAGS || {})[t] || t));
			}
			const pxOpts = [...pxo.entries()].sort((a, b) => a[1].localeCompare(b[1]));
			abSel.innerHTML = '<option value="">Alle Fähigkeiten</option>' + opts.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("") + (pxOpts.length ? '<optgroup label="Classic Plus">' + pxOpts.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("") + "</optgroup>" : "");
			this.$(".db-factions").innerHTML = E.EDITIONS[ed].factions.map(f =>
				`<button type="button" data-f="${f}" style="--fc:${root.FACTIONS[f].color}"><img src="${icon("deck_shield_" + f)}" alt=""><span>${esc(root.FACTIONS[f].short)}</span></button>`).join("");
		}

		bind() {
			this.$(".db-back").onclick = () => this.leave(() => this.app.show("home"));
			this.$(".db-factions").addEventListener("click", e => {
				const b = e.target.closest("button");
				if (b) this.changeFaction(b.dataset.f);
			});
			this.$(".db-origin").addEventListener("click", e => {
				const b = e.target.closest("button");
				if (!b) return;
				this.filter.origin = b.dataset.o;
				this.$(".db-origin").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
				this.renderGrid();
			});
			this.$(".db-types").addEventListener("click", e => {
				const b = e.target.closest("button");
				if (!b) return;
				this.filter.type = b.dataset.t;
				this.$(".db-types").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
				this.renderGrid();
			});
			let t;
			this.$(".db-search").addEventListener("input", e => { clearTimeout(t); t = setTimeout(() => { this.filter.q = e.target.value.trim().toLowerCase(); this.renderGrid(); }, 120); });
			this.$(".db-ability").onchange = e => { this.filter.ability = e.target.value; this.renderGrid(); };
			this.$(".db-sort").onchange = e => { this.filter.sort = e.target.value; this.renderGrid(); };
			this.$(".db-avail").onchange = e => { this.filter.avail = e.target.checked; this.renderGrid(); };
			this.$(".db-name").addEventListener("input", e => { this.deck.title = e.target.value; this.dirty = true; this.renderBadge(); });
			this.$(".db-actions").addEventListener("click", e => {
				const b = e.target.closest("button");
				if (!b) return;
				const a = b.dataset.act;
				if (a === "new") this.leave(() => this.newDeck(this.deck.faction));
				if (a === "load") this.openLoad();
				if (a === "save") this.save(false);
				if (a === "copy") this.save(true);
				if (a === "import") this.openImport();
				if (a === "export") this.openExport();
				if (a === "delete") this.remove();
			});
			this.$(".db-tabs").addEventListener("click", e => {
				const b = e.target.closest("button[data-tab]");
				if (!b) return;
				this.el.classList.toggle("show-deck", b.dataset.tab === "deck");
				this.$(".db-tabs").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
			});
			this.$(".db-grid").addEventListener("click", e => {
				const c = e.target.closest(".tile");
				if (!c) return;
				if (e.target.closest(".info")) return this.detailModal(c.dataset.key);
				this.add(c.dataset.key);
			});
			this.$(".db-grid").addEventListener("contextmenu", e => {
				const c = e.target.closest(".tile");
				if (!c) return;
				e.preventDefault();
				this.detailModal(c.dataset.key);
			});
			this.$(".db-list").addEventListener("click", e => {
				const r = e.target.closest(".lrow");
				if (!r) return;
				if (e.target.closest(".prem")) return this.togglePremium(r.dataset.key);
				if (e.target.closest(".plus")) return this.add(r.dataset.key);
				this.removeCard(r.dataset.key);
			});
			this.$(".db-list").addEventListener("contextmenu", e => {
				const r = e.target.closest(".lrow");
				if (!r) return;
				e.preventDefault();
				this.detailModal(r.dataset.key);
			});
			const hover = e => {
				const c = e.target.closest("[data-key]");
				if (c) this.showDetail(c.dataset.key);
			};
			this.$(".db-grid").addEventListener("mouseover", hover);
			this.$(".db-list").addEventListener("mouseover", hover);
			this.$(".db-leader").addEventListener("click", e => {
				if (e.target.closest(".lprem")) return this.togglePremium(this.deck.leader);
				if (e.target.closest("button, .lart")) this.openLeaders();
			});
			// Premium-Liste geladen: Deckliste/Anführer neu zeichnen, damit die ✦-Schalter erscheinen
			root.addEventListener("premium-ready", () => { if (this.deck) { this.renderGrid(); this.renderList(); this.renderLeader(); } });
			this.$(".db-file").addEventListener("change", e => this.importFile(e.target.files[0]));
		}

		// ----------------------------------------------------------- Deckzustand
		// ref = bestimmtes Deck öffnen; ohne ref: leeres Deck zum freien Stöbern (oder angefangenes Deck weiterführen)
		open(ref, keepCurrent) {
			this.buildEditionParts();
			const ed = root.Store.edition;
			if (keepCurrent && this.deck && this.deck.edition === ed && (this.dirty || this.deck.id)) return this.render();
			const src = ref ? root.Store.getDeck(ref) : null;
			if (src) this.loadDeck(src);
			else this.newDeck(this.deck && this.deck.edition === ed ? this.deck.faction : "realms");
			this.render();
		}
		loadDeck(src) {
			this.deck = {
				edition: src.edition || root.Store.edition,
				id: src.starter ? null : src.id,
				title: src.starter ? src.title + " (Kopie)" : src.title,
				faction: src.faction,
				leader: src.leader,
				cards: new Map(src.cards.map(c => [c[0], Number(c[1])])),
				normal: new Set(Array.isArray(src.normal) ? src.normal : [])
			};
			this.fromStarter = !!src.starter;
			this.dirty = false;
			this.render();
		}
		newDeck(faction) {
			const ed = root.Store.edition;
			if (!E.EDITIONS[ed].factions.includes(faction)) faction = "realms";
			const leaders = this.leaders(faction);
			this.deck = { edition: ed, id: null, title: "Neues " + root.FACTIONS[faction].short + "-Deck", faction, leader: leaders[0].key, cards: new Map(), normal: new Set() };
			this.fromStarter = false;
			this.dirty = false;
			this.render();
		}
		// Der Deckbuilder arbeitet immer im aktuell gewählten Modus (nach einem Moduswechsel darf kein altes Deck den Modus bestimmen)
		leaders(f) { const ed = root.Store.edition; return Object.values(E.DEFS).filter(d => d.type === "leader" && d.faction === f && E.inEdition(d, ed) && (!d.beta || d.collectible)); }
		toPlain() {
			const d = this.deck;
			const out = { id: d.id || undefined, edition: d.edition, title: (d.title || "Deck").trim(), faction: d.faction, leader: d.leader, cards: [...d.cards.entries()].filter(([, n]) => n > 0).sort((a, b) => a[0].localeCompare(b[0])) };
			const normal = [...(d.normal || [])].filter(k => k === d.leader || d.cards.get(k) > 0).sort();
			if (normal.length) out.normal = normal;
			return out;
		}
		changeFaction(f) {
			if (f === this.deck.faction) return;
			// Noch nichts verändert (leeres Deck oder nur angesehen): einfach zur Fraktion wechseln, ohne Nachfrage
			if (!this.dirty) { this.newDeck(f); root.Sound.play("card"); return; }
			const keep = [...this.deck.cards.entries()].filter(([k]) => E.deckAllows(f, E.DEFS[k], this.deck.edition));
			const lost = [...this.deck.cards.values()].reduce((a, n) => a + n, 0) - keep.reduce((a, [, n]) => a + n, 0);
			const go = () => {
				this.deck.faction = f;
				this.deck.cards = new Map(keep);
				this.deck.leader = this.leaders(f)[0].key;
				if (/^Neues .*-Deck$/.test(this.deck.title) || this.fromStarter) this.deck.title = "Neues " + root.FACTIONS[f].short + "-Deck";
				this.dirty = true;
				this.render();
			};
			if (lost > 0) this.app.confirm("Fraktion wechseln?", lost + " fraktionsgebundene Karte(n) werden aus dem Deck entfernt. Neutrale Karten bleiben erhalten.", "Wechseln", go);
			else go();
		}
		add(key) {
			const d = E.DEFS[key];
			const n = this.deck.cards.get(key) || 0;
			if (n >= d.count) { root.Sound.play("warning"); return this.app.toast("Keine weiteren Exemplare verfügbar."); }
			const st = this.stats();
			const no = msg => { root.Sound.play("warning"); this.app.toast(msg); };
			if (this.deck.edition === "beta") {
				// Gwent Beta: 25–40 Karten, max. 4 Gold, 6 Silber – keine Grenze für Spezialkarten
				if (st.total >= 40) return no("Höchstens 40 Karten im Deck.");
				if (d.color === "gold" && st.gold >= 4) return no("Höchstens 4 Gold-Karten.");
				if (d.color === "silver" && st.silver >= 6) return no("Höchstens 6 Silber-Karten.");
			} else if (d.type !== "unit" && st.specials >= 10) return no("Maximal 10 Spezial- und Wetterkarten.");
			this.deck.cards.set(key, n + 1);
			this.dirty = true;
			root.Sound.play("menu_buy");
			this.renderAfterChange(key);
			const tc = this.$(".db-tabcount");
			if (tc) { tc.classList.remove("bump"); void tc.offsetWidth; tc.classList.add("bump"); }
		}
		removeCard(key) {
			const n = this.deck.cards.get(key) || 0;
			if (!n) return;
			if (n === 1) { this.deck.cards.delete(key); if (this.deck.normal) this.deck.normal.delete(key); } else this.deck.cards.set(key, n - 1);
			this.dirty = true;
			root.Sound.play("discard");
			this.renderAfterChange(key);
		}
		stats() {
			if (this.deck.edition === "beta") {
				const v = E.validateDeck({ faction: this.deck.faction, leader: this.deck.leader, cards: [...this.deck.cards.entries()] }, "beta");
				return v.stats;
			}
			let units = 0, specials = 0, strength = 0, heroes = 0, total = 0;
			for (const [k, n] of this.deck.cards) {
				const d = E.DEFS[k];
				total += n;
				if (d.type === "unit") { units += n; strength += d.base * n; if (d.hero) heroes += n; } else specials += n;
			}
			return { units, specials, strength, heroes, total };
		}

		// ----------------------------------------------------------- Rendering
		render() {
			if (!this.deck) return;
			this.buildEditionParts();
			this.app.renderEdition();
			this.$(".db-name").value = this.deck.title;
			this.$(".db-factions").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.f === this.deck.faction));
			this.el.style.setProperty("--fc", root.FACTIONS[this.deck.faction].color);
			this.renderBadge();
			this.renderLeader();
			this.renderGrid();
			this.renderList();
			this.renderStats();
		}
		renderAfterChange(key) {
			this.renderList(key);
			this.renderStats();
			const tile = this.$(`.db-grid .tile[data-key="${CSS.escape(key)}"]`);
			if (tile) this.updateTile(tile, E.DEFS[key]);
			if (this.filter.avail) this.renderGrid();
		}
		renderBadge() {
			const b = this.$(".db-badge");
			b.textContent = this.deck.id ? (this.dirty ? "ungespeichert" : "gespeichert") : this.fromStarter ? "Kopie eines Base Decks" : "neu";
			b.className = "db-badge" + (this.dirty || !this.deck.id ? " warn" : "");
		}
		renderLeader() {
			const d = E.DEFS[this.deck.leader];
			const meta = CV.leaderMeta(d);
			const f = root.FACTIONS[this.deck.faction];
			this.$(".db-leader").innerHTML = `
				<div class="lart${this.isPrem(d.key) && this.premiumOk(d) ? " premium" : ""}" style="background-image:${CV.artBg(d, true)}" title="Anführer wechseln">${this.isPrem(d.key) && this.premiumOk(d) ? root.Premium.videoHTML(d) : ""}</div>
				<div class="linfo">
					<div class="ltag">Anführer</div>
					<div class="lname">${esc(d.name)}</div>
					<div class="ldesc">${meta.passive ? "<i>Passiv:</i> " : ""}${esc((meta.desc || "").replace(/^Passiv: /, ""))}</div>
					${this.deck.edition === "beta" ? "" : `<div class="lfac"><img src="${icon("deck_shield_" + this.deck.faction)}" alt=""><span><b>${esc(f.name)}:</b> ${esc(f.passive)}</span></div>`}
					<button type="button" class="btn small">Anführer wechseln (${this.leaders(this.deck.faction).length})</button>
					${this.premiumOk(d) ? `<button type="button" class="btn small lprem${this.isPrem(d.key) ? " on" : ""}" title="Animierte Premium-Version des Anführers">✦ ${this.isPrem(d.key) ? "Premium" : "Normal"}</button>` : ""}
				</div>`;
		}
		renderStats() {
			const tc = this.$(".db-tabcount");
			if (tc) tc.textContent = this.stats().total;
			const s = this.stats();
			if (this.deck.edition === "beta") {
				this.$(".db-stats").innerHTML = `
				<div class="st ${s.total >= 25 && s.total <= 40 ? "ok" : "bad"}"><b>${s.total}<small>/25–40</small></b><span>Karten</span></div>
				<div class="st ${s.gold <= 4 ? "" : "bad"}"><b>${s.gold}<small>/4</small></b><span>Gold</span></div>
				<div class="st ${s.silver <= 6 ? "" : "bad"}"><b>${s.silver}<small>/6</small></b><span>Silber</span></div>
				<div class="st"><b>${s.bronze}</b><span>Bronze</span></div>
				<div class="st"><b>${s.strength}</b><span>Stärke</span></div>`;
				return;
			}
			const okU = s.units >= 22, okS = s.specials <= 10;
			const R = E.EDITIONS[this.deck.edition] || {};
			const okT = !R.maxCards || s.total <= R.maxCards, okH = !R.maxHeroes || s.heroes <= R.maxHeroes;
			this.$(".db-stats").innerHTML = `
				<div class="st ${okT ? "" : "bad"}"><b>${s.total}${R.maxCards ? "<small>/" + R.maxCards + "</small>" : ""}</b><span>Karten</span></div>
				<div class="st ${okU ? "ok" : "bad"}"><b>${s.units}<small>/22</small></b><span>Einheiten</span></div>
				<div class="st ${okS ? "" : "bad"}"><b>${s.specials}<small>/10</small></b><span>Spezial</span></div>
				<div class="st"><b>${s.strength}</b><span>Stärke</span></div>
				<div class="st ${okH ? "" : "bad"}"><b>${s.heroes}${R.maxHeroes ? "<small>/" + R.maxHeroes + "</small>" : ""}</b><span>Helden</span></div>`;
		}
		matches(d) {
			const f = this.filter;
			if (!E.deckAllows(this.deck.faction, d, this.deck.edition)) return false;
			if (f.origin === "neutral" && !d.neutral) return false;
			if (f.origin === "faction" && d.neutral) return false;
			if (f.avail && (this.deck.cards.get(d.key) || 0) >= d.count) return false;
			if (d.beta) {
				if (["gold", "silver", "bronze"].includes(f.type) && d.color !== f.type) return false;
				if (f.type === "bunit" && d.type === "special") return false;
				if (f.type === "special" && d.type !== "special") return false;
				if (f.type === "spy" && !d.spy) return false;
				if (f.ability) {
					const [kind, v] = f.ability.split(":");
					if (kind === "kw" && !(d.kws || []).includes(v)) return false;
					if (kind === "cat" && !d.cats.includes(v)) return false;
				}
				if (f.q) { const hay = (d.name + " " + d.nameEn + " " + d.text + " " + d.textEn + " " + d.cats.join(" ") + " " + (d.catsDe || []).join(" ") + " " + d.color).toLowerCase(); if (!f.q.split(/\s+/).every(w => hay.includes(w))) return false; }
				return true;
			}
			switch (f.type) {
				case "close": case "ranged": case "siege": if (d.type !== "unit" || d.row !== f.type) return false; break;
				case "agile": if (d.type !== "unit" || !d.agile) return false; break;
				case "hero": if (!d.hero) return false; break;
				case "special": if (d.type !== "special") return false; break;
				case "weather": if (d.type !== "weather") return false; break;
			}
			if (f.ability) {
				const [kind, v] = f.ability.includes(":") ? f.ability.split(":") : [null, f.ability];
				const px = d.px || [];
				const ok = kind === "on" ? px.some(e => e.on === v) : kind === "fx" ? px.some(e => e.fx === v || [].concat(e.then || []).some(t => t.fx === v)) : kind === "tag" ? (d.tags || []).includes(v) : v === "armor" ? d.armor > 0 : d.abilities.includes(v);
				if (!ok) return false;
			}
			if (f.q) {
				const hay = (d.name + " " + d.abilities.map(a => (root.ABILITIES[a] ? root.ABILITIES[a].name : "") + " " + a).join(" ") + (d.hero ? " held hero" : "") + " " + (d.px && root.pxEffects ? root.pxEffects(d).map(x => x.name + " " + x.desc).join(" ") : "") + " " + (d.tags || []).map(t => (root.PX_TAGS || {})[t] || t).join(" ") + " " + (CV.ROW_DE[d.row] || "") + " " + d.type).toLowerCase();
				if (!f.q.split(/\s+/).every(w => hay.includes(w))) return false;
			}
			return true;
		}
		renderGrid() {
			const grid = this.$(".db-grid");
			const cards = Object.values(E.DEFS).filter(d => this.matches(d)).sort((a, b) => sortCards(a, b, this.filter.sort));
			grid.innerHTML = "";
			const frag = document.createDocumentFragment();
			for (const d of cards) {
				const t = document.createElement("div");
				t.className = "tile";
				t.dataset.key = d.key;
				const card = CV.large(d, { premium: this.premiumOk(d) });
				t.appendChild(card);
				t.insertAdjacentHTML("beforeend", '<div class="avail"></div><button type="button" class="info" title="Details">i</button>');
				this.updateTile(t, d);
				frag.appendChild(t);
			}
			grid.appendChild(frag);
			if (!cards.length) grid.innerHTML = '<p class="muted empty">Keine Karten gefunden.</p>';
		}
		updateTile(t, d) {
			const inDeck = this.deck.cards.get(d.key) || 0;
			const left = d.count - inDeck;
			t.classList.toggle("none", left <= 0);
			t.classList.toggle("indeck", inDeck > 0);
			t.querySelector(".avail").innerHTML = (inDeck ? '<span class="in">' + inDeck + " im Deck</span>" : "") + '<span class="left">' + left + "/" + d.count + "</span>";
		}
		renderList(flashKey) {
			const list = this.$(".db-list");
			const entries = [...this.deck.cards.entries()].filter(([, n]) => n > 0).map(([k, n]) => [E.DEFS[k], n]);
			if (!entries.length) {
				list.innerHTML = '<p class="muted empty">Das Deck ist leer. Klicke links auf Karten, um sie hinzuzufügen.</p>';
				return;
			}
			let html = "";
			for (const [g, label] of (this.deck.edition === "beta" ? BETA_GROUPS : GROUPS)) {
				const items = entries.filter(([d]) => groupOf(d) === g).sort((a, b) => sortCards(a[0], b[0], "list"));
				if (!items.length) continue;
				const cnt = items.reduce((a, [, n]) => a + n, 0);
				html += `<div class="lgroup"><div class="lgh"><span>${label}</span><b>${cnt}</b></div>`;
				for (const [d, n] of items) {
					const ab = d.type === "unit" && !d.beta ? CV.abilityIconName(CV.mainAbility(d)) : null;
					const rar = d.beta ? d.color : d.hero ? "gold" : "";
					const pwr = d.type === "unit" ? `<span class="lp ${d.hero ? "hero" : ""}">${d.base}</span>` : `<span class="lp sp">✦</span>`;
					html += `<div class="lrow${d.hero ? " hero" : ""}${rar ? " r-" + rar : ""}${this.premiumOk(d) ? " pr" + (this.isPrem(d.key) ? " pon" : "") : ""}" data-key="${d.key}" title="Klick: entfernen · Rechtsklick: Details">
						<span class="lthumb" style="background-image:url('${CV.thumb(d)}')"></span>
						${pwr}
						<span class="lname">${esc(d.name)}</span>
						${ab ? `<img class="lab" src="${icon("card_ability_" + ab)}" alt="">` : '<span class="lab"></span>'}
						<span class="lcount">${n > 1 ? "×" + n : ""}</span>
						${this.premiumOk(d) ? `<button type="button" class="prem${this.isPrem(d.key) ? " on" : ""}" title="${this.isPrem(d.key) ? "Premium (animiert) – klicken für normale Version" : "Normale Version – klicken für Premium (animiert)"}">✦</button>` : ""}
						<button type="button" class="plus" title="Noch eins hinzufügen">+</button>
					</div>`;
				}
				html += "</div>";
			}
			const scroll = list.scrollTop;
			list.innerHTML = html;
			list.scrollTop = scroll;
			if (flashKey) {
				const r = list.querySelector(`.lrow[data-key="${CSS.escape(flashKey)}"]`);
				if (r) { r.classList.add("flash"); r.scrollIntoView({ block: "nearest" }); }
			}
		}
		// ----------------------------------------------------------- Premium (Gwent Beta, animierte Karten)
		premiumOk(d) { return this.deck.edition === "beta" && !!root.Premium && root.Premium.enabled && root.Premium.has(d); }
		// Standard ist Premium; deck.normal enthält die bewusst normal gespielten Karten
		isPrem(key) { return !(this.deck.normal && this.deck.normal.has(key)); }
		togglePremium(key) {
			if (!this.deck.normal) this.deck.normal = new Set();
			if (this.deck.normal.has(key)) this.deck.normal.delete(key); else this.deck.normal.add(key);
			this.dirty = true;
			root.Sound.play("card");
			this.lastDetail = null;
			this.showDetail(key);
			this.renderList();
			if (key === this.deck.leader) this.renderLeader();
		}
		showDetail(key) {
			if (this.lastDetail === key) return;
			this.lastDetail = key;
			const box = this.$(".db-detail-inner");
			box.innerHTML = "";
			box.appendChild(this.detailWithPremium(key));
		}
		// Detailansicht: verfügbare Premium-Version wird als Vorschau abgespielt
		detailWithPremium(key) {
			const d = E.DEFS[key];
			const ok = this.premiumOk(d);
			const el = CV.detail(d, { premium: ok });
			if (ok) {
				const inDeck = (this.deck.cards.get(key) || 0) > 0 || key === this.deck.leader;
				const note = document.createElement("div");
				note.className = "fx-line kw prem-note";
				note.innerHTML = '<span class="fx-icon fx-dot">✦</span><div><b>Premium-Version</b><span>' + (inDeck ? (this.isPrem(key) ? "Wird in diesem Deck animiert gespielt." : "In diesem Deck normal – in der Deckliste mit ✦ umschalten.") : "Wird animiert gespielt – im Deck lässt sie sich mit ✦ auf normal stellen.") + "</span></div>";
				const info = el.querySelector(".card-info");
				(info || el).appendChild(note);
			}
			return el;
		}
		detailModal(key) {
			const ov = document.createElement("div");
			ov.className = "detail-ov";
			const b = document.createElement("div");
			b.className = "detail-box";
			b.appendChild(this.detailWithPremium(key));
			ov.appendChild(b);
			ov.onclick = () => ov.remove();
			document.body.appendChild(ov);
		}

		// ----------------------------------------------------------- Dialoge
		openLeaders() {
			const leaders = this.leaders(this.deck.faction);
			const body = document.createElement("div");
			body.className = "leader-pick";
			for (const d of leaders) {
				const meta = CV.leaderMeta(d);
				const it = document.createElement("button");
				it.type = "button";
				it.className = "lp-item" + (d.key === this.deck.leader ? " on" : "");
				it.innerHTML = `<span class="lp-art" style="background-image:${CV.artBg(d, true)}"></span><span class="lp-txt"><b>${esc(d.name)}</b><span>${meta.passive ? "<i>Passiv:</i> " : ""}${esc((meta.desc || "").replace(/^Passiv: /, ""))}</span></span>`;
				it.onclick = () => { this.deck.leader = d.key; this.dirty = true; this.renderLeader(); this.renderBadge(); this.app.closeDialog(); root.Sound.play("card"); };
				body.appendChild(it);
			}
			this.app.dialog("Anführer wählen", body, [{ label: "Abbrechen" }], "wide");
		}
		openLoad() {
			const decks = root.Store.allDecks();
			const body = document.createElement("div");
			body.className = "load-list";
			const own = decks.filter(d => !d.starter), st = decks.filter(d => d.starter);
			const section = (title, arr) => {
				if (!arr.length) return;
				const h = document.createElement("h4");
				h.textContent = title;
				body.appendChild(h);
				for (const d of arr) {
					const b = document.createElement("button");
					b.type = "button";
					b.className = "load-item";
					const L = E.DEFS[d.leader];
					b.innerHTML = `<img src="${icon("deck_shield_" + d.faction)}" alt=""><span><b>${esc(d.title)}</b><small>${esc(root.FACTIONS[d.faction].short)} · ${esc(L ? L.name : "")}</small></span>`;
					b.onclick = () => this.leave(() => { this.loadDeck(d); this.app.closeDialog(); });
					body.appendChild(b);
				}
			};
			section("Eigene Decks", own);
			section("Base Decks (werden als Kopie geöffnet)", st);
			const btns = [{ label: "Schließen" }];
			if (own.length) btns.unshift({ label: "Alle eigenen löschen", danger: true, action: () => { this.removeAllOwn(own); return false; } });
			if (own.length) btns.unshift({ label: "Alle eigenen exportieren", action: () => this.download(exportName("Gwent-Decks", root.Store.edition), JSON.stringify(own.map(d => Object.assign({ title: d.title, edition: d.edition, faction: d.faction, leader: d.leader, cards: d.cards }, d.normal && d.normal.length ? { normal: d.normal } : {})), null, 1)) });
			this.app.dialog("Deck laden", body, btns, "wide");
		}
		save(asCopy) {
			const plain = this.toPlain();
			const v = E.validateDeck(plain, plain.edition);
			if (asCopy || !this.deck.id) { plain.id = undefined; if (asCopy && this.deck.id) plain.title += " (Kopie)"; }
			const saved = root.Store.upsertDeck(plain);
			this.deck.id = saved.id;
			this.deck.title = saved.title;
			this.fromStarter = false;
			this.dirty = false;
			root.Store.setLastDeck("own:" + saved.id);
			this.render();
			this.app.toast(v.ok ? "Deck gespeichert." : "Gespeichert – aber noch nicht spielbereit: " + v.errors[0]);
			root.Sound.play("game_buy");
		}
		remove() {
			if (!this.deck.id) return this.app.toast("Dieses Deck ist noch nicht gespeichert.");
			this.app.confirm("Deck löschen?", "„" + this.deck.title + "“ wird endgültig gelöscht.", "Löschen", () => {
				root.Store.deleteDeck(this.deck.id);
				if (root.Store.lastDeck === "own:" + this.deck.id) root.Store.setLastDeck("starter:" + root.Store.edition + ":0");
				this.newDeck(this.deck.faction);
				this.app.toast("Deck gelöscht.");
			});
		}
		// Alle eigenen Decks des aktuellen Modus löschen (mit Bestätigung)
		removeAllOwn(own) {
			const ed = root.Store.edition, name = E.EDITIONS[ed].name;
			this.app.confirm("Alle eigenen Decks löschen?", own.length + " eigene" + (own.length === 1 ? "s Deck" : " Decks") + " im Modus „" + name + "“ werden endgültig gelöscht. Tipp: Vorher „Alle eigenen exportieren“ als Sicherung.", "Alle löschen", () => {
				const ids = new Set(own.map(d => d.id));
				for (const id of ids) root.Store.deleteDeck(id);
				if (/^own:/.test(root.Store.lastDeck) && ids.has(root.Store.lastDeck.slice(4))) root.Store.setLastDeck("starter:" + ed + ":0");
				if (this.deck && ids.has(this.deck.id)) { this.dirty = false; this.newDeck(this.deck.faction); }
				this.app.toast(ids.size + (ids.size === 1 ? " Deck" : " Decks") + " gelöscht.");
			});
		}
		leave(fn) {
			if (this.dirty && this.deck && this.stats().total > 0) this.app.confirm("Ungespeicherte Änderungen", "Änderungen an „" + this.deck.title + "“ gehen verloren.", "Verwerfen", () => { this.dirty = false; fn(); });
			else fn();
		}
		openExport() {
			const plain = this.toPlain();
			delete plain.id;
			const json = JSON.stringify(plain, null, 1);
			const body = document.createElement("div");
			body.innerHTML = `<p class="muted">Diesen Text kannst du speichern oder an Freunde schicken. Über <b>Import</b> wird er wieder geladen.</p><textarea class="json-box" readonly spellcheck="false"></textarea>`;
			body.querySelector("textarea").value = json;
			this.app.dialog("Deck exportieren", body, [
				{ label: "In Zwischenablage", action: () => { navigator.clipboard && navigator.clipboard.writeText(json).then(() => this.app.toast("Kopiert!"), () => this.app.toast("Kopieren nicht möglich – bitte manuell markieren.")); return false; } },
				{ label: "Als Datei herunterladen", primary: true, action: () => this.download(exportName(plain.title, plain.edition), json) }
			]);
		}
		download(name, text) {
			const a = document.createElement("a");
			a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
			a.download = name;
			document.body.appendChild(a);
			a.click();
			setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
		}
		openImport() {
			const body = document.createElement("div");
			body.innerHTML = `<p class="muted">JSON-Datei wählen oder den JSON-Text hier einfügen. Unterstützt werden eigene Exporte, das alte Gwent-Classic-Format und Listen mehrerer Decks.</p><textarea class="json-box" spellcheck="false" placeholder='{"faction":"realms","leader":"nr_foltest_king","cards":[["spe_horn",1], …]}'></textarea>`;
			this.app.dialog("Deck importieren", body, [
				{ label: "Datei wählen …", action: () => { this.$(".db-file").value = ""; this.$(".db-file").click(); } },
				{ label: "Importieren", primary: true, action: () => { this.importText(body.querySelector("textarea").value); return false; } }
			]);
		}
		importFile(file) {
			if (!file) return;
			const fr = new FileReader();
			fr.onload = () => this.importText(String(fr.result), file.name.replace(/\.json$/i, ""));
			fr.readAsText(file);
		}
		importText(text, fallbackTitle) {
			let data;
			try { data = JSON.parse(text); } catch (e) { return this.app.toast("Kein gültiges JSON."); }
			const list = Array.isArray(data) ? data : [data];
			const ed = root.Store.edition;
			const all = list.map(x => DeckBuilder.normalizeImport(x, fallbackTitle, ed));
			const results = all.filter(r => r && !r.error);
			if (!results.length) return this.app.toast((all.find(r => r && r.error) || {}).error || "Keine Decks im JSON gefunden.");
			if (results.length > 1) {
				let n = 0;
				for (const r of results) { root.Store.upsertDeck(Object.assign({ edition: ed }, r.deck)); n++; }
				this.app.closeDialog();
				this.app.toast(n + " Decks importiert und gespeichert.");
				return this.openLoad();
			}
			const r = results[0];
			this.app.closeDialog();
			this.deck = { edition: ed, id: null, title: r.deck.title, faction: r.deck.faction, leader: r.deck.leader, cards: new Map(r.deck.cards), normal: new Set(r.deck.normal || []) };
			this.fromStarter = false;
			this.dirty = true;
			this.render();
			this.app.toast(r.warnings.length ? "Importiert mit Hinweisen: " + r.warnings.slice(0, 2).join(" · ") : "Deck importiert – vergiss nicht zu speichern.");
		}
		static normalizeImport(x, fallbackTitle, ed) {
			if (!x || typeof x !== "object" || !x.faction) return null;
			const warnings = [];
			const faction = x.faction;
			if (!root.FACTIONS[faction]) return null;
			if (!E.EDITIONS[ed].factions.includes(faction)) return { error: "Die Fraktion „" + root.FACTIONS[faction].name + "“ gibt es nur im Modus „Novigrad Tavern Version“." };
			let leader = typeof x.leader === "object" && x.leader ? (x.leader.index || x.leader.key) : x.leader;
			const ld = E.DEFS[leader];
			if (!ld || ld.type !== "leader" || ld.faction !== faction || !E.inEdition(ld, ed)) {
				warnings.push("Anführer ersetzt");
				leader = Object.values(E.DEFS).find(d => d.type === "leader" && d.faction === faction && E.inEdition(d, ed)).key;
			}
			const cards = new Map();
			for (const c of (x.cards || [])) {
				const rawKey = Array.isArray(c) ? c[0] : (c.index || c.key);
				const key = (root.card_aliases || {})[rawKey] || rawKey;
				const n = Number(Array.isArray(c) ? c[1] : c.count) || 1;
				const d = E.DEFS[key];
				if (!d) { warnings.push("unbekannte Karte " + key); continue; }
				if (!E.deckAllows(faction, d, ed)) { warnings.push(d.name + (E.inEdition(d, ed) ? " nicht erlaubt" : " gibt es nur in der Novigrad Tavern Version")); continue; }
				cards.set(key, Math.min(d.count, (cards.get(key) || 0) + n));
			}
			const normal = Array.isArray(x.normal) ? x.normal.filter(k => typeof k === "string" && (cards.has(k) || k === leader)) : [];
			return { deck: Object.assign({ title: String(x.title || fallbackTitle || "Importiertes Deck").slice(0, 40), faction, leader, cards: [...cards.entries()] }, normal.length ? { normal } : {}), warnings };
		}
	}

	// Kompakte, nur lesbare Deckliste (z. B. in der Deckwahl vor dem Spiel)
	root.DeckListView = {
		html(cards, edition) {
			const merged = new Map();
			for (const [k, n] of cards || []) {
				const d = E.DEFS[k];
				if (!d || !n) continue;
				const id = d.name + "|" + d.base + "|" + d.type; // Classic: gleiche Karte mit mehreren Schlüsseln zusammenfassen
				const m = merged.get(id);
				if (m) m[1] += n; else merged.set(id, [d, n]);
			}
			const entries = [...merged.values()];
			let html = "";
			for (const [g, label] of (edition === "beta" ? BETA_GROUPS : GROUPS)) {
				const items = entries.filter(([d]) => groupOf(d) === g).sort((a, b) => sortCards(a[0], b[0], "list"));
				if (!items.length) continue;
				const cnt = items.reduce((a, [, n]) => a + n, 0);
				html += `<div class="lgroup"><div class="lgh"><span>${label}</span><b>${cnt}</b></div>`;
				for (const [d, n] of items) {
					const ab = d.type === "unit" && !d.beta ? CV.abilityIconName(CV.mainAbility(d)) : null;
					const rar = d.beta ? d.color : d.hero ? "gold" : "";
					const pwr = d.type === "unit" ? `<span class="lp ${d.hero ? "hero" : ""}">${d.base}</span>` : `<span class="lp sp">✦</span>`;
					html += `<div class="lrow ro${d.hero ? " hero" : ""}${rar ? " r-" + rar : ""}" data-key="${d.key}" title="${esc(d.name)} – Klick: Details">
						<span class="lthumb" style="background-image:url('${CV.thumb(d)}')"></span>${pwr}
						<span class="lname">${esc(d.name)}</span>
						${ab ? `<img class="lab" src="${icon("card_ability_" + ab)}" alt="">` : '<span class="lab"></span>'}
						<span class="lcount">${n > 1 ? "×" + n : ""}</span></div>`;
				}
				html += "</div>";
			}
			return html || '<p class="muted empty">Keine Karten.</p>';
		}
	};
	root.DeckBuilder = DeckBuilder;
})(window);
