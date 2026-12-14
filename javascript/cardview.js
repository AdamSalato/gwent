"use strict";
// Darstellung von Karten: kleine Spielfeldkarten, große Ansicht, Listenzeilen, Effekttexte
(function (root) {
	const E = root.GwentEngine;
	const POWER_ICONS = ["bank", "cintra_slaughter", "clear", "decoy", "fog", "frost", "horn", "knockback", "lock", "mardroeme", "rain", "scorch", "seize", "shield", "storm", "toussaint_wine", "witch_hunt", "chernobog", "cull", "curse", "decoration", "devana", "morana", "perun", "royal_decree", "skellige_fleet", "stribog", "svarog", "triglav", "veles", "zoria", "omen", "trade"];
	const ROW_DE = { close: "Nahkampf", ranged: "Fernkampf", siege: "Belagerung", agile: "Beweglich", agile_cr: "Nah-/Fernkampf", agile_cs: "Nahkampf/Belagerung", agile_rs: "Fernkampf/Belagerung", agile_crs: "Alle Reihen", weather: "Wetter", leader: "Anführer" };

	function esc(s) {
		return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
	}
	function icon(name) { return "images/icons/" + name + ".png"; }
	const THUMBS = () => !!root.GWENT_THUMBS;
	function thumb(d) { if (d.beta) return d.noArt ? "images/icons/deck_back_" + (d.faction === "neutral" ? "random" : d.faction) + ".jpg" : "images/beta/" + (d.artId || d.id) + ".jpg"; return THUMBS() ? "images/cards/" + d.img + ".webp" : "images/sm/" + d.img + ".jpg"; }
	function full(d) { if (d.beta) return thumb(d); return "images/sm/" + d.img + ".jpg"; }
	const isUnitLike = d => d.type === "unit" || (d.beta && d.type === "leader");
	const L = (de, en) => (root.GwentBeta && root.GwentBeta.lang() === "en" ? en : de);
	const COLOR_DE = { gold: ["Gold", "Gold"], silver: ["Silber", "Silver"], bronze: ["Bronze", "Bronze"], leader: ["Anführer", "Leader"] };
	// Gwent Beta: Kartentext + Kategorien + Schlüsselwort-Erklärungen
	function betaEffects(d) {
		const out = [];
		const html = esc(d.textRaw || d.text || "").replace(/\[\[([\w]+)\|(.*?)\]\]/g, '<em class="kwh">$2</em>');
		out.push({ icon: null, name: L("Fähigkeit", "Ability"), desc: d.text || L("Keine Fähigkeit.", "No ability."), html: d.text ? html : null });
		const K = root.BETA_KEYWORDS || {};
		const seen = new Set();
		for (const k of d.kws || []) {
			const word = k.replace(/_/g, " ");
			if (!K[k] || ["gold", "enemy", "friendly", "counter", "token", "aura", "leadership", "non_decoyable"].includes(k)) continue;
			if (seen.size >= 6) continue;
			const txt = K[k][L(0, 1)] || K[k][1];
			if (!txt || seen.has(txt)) continue;
			seen.add(txt);
			const i = txt.indexOf(":");
			out.push({ icon: null, name: i > 0 ? txt.slice(0, i) : word, desc: i > 0 ? txt.slice(i + 1).trim() : txt, tag: true });
		}
		const cats = (L(d.catsDe, d.cats) || d.cats || []).filter(Boolean);
		if (cats.length) out.push({ icon: null, name: L("Kategorien", "Categories"), desc: cats.join(", "), tag: true });
		return out;
	}
	function back(faction) { return THUMBS() ? "images/cards/back_" + faction + ".webp" : "images/icons/deck_back_" + faction + ".jpg"; }
	function artBg(d, big) {
		// Ein einziges Bild pro Karte (kein Doppel-Download): Vorschau für kleine Karten, Original für große Ansichten
		return "url('" + thumb(d) + "')";
	}
	function abilityIconName(ab) {
		if (!ab) return null;
		if (ab === "cerys") return "muster";
		if (ab.startsWith("avenger")) return "avenger";
		if (/^scorch_[crs]$/.test(ab)) return "scorch_combat";
		if (/^shield/.test(ab)) return "shield";
		const meta = root.ABILITIES[ab];
		if (meta && meta.leader) return null;
		return ab;
	}
	function mainAbility(d) {
		if (d.abilities.length) return d.abilities[d.abilities.length - 1];
		if (d.agile) return "agile";
		return null;
	}
	function badgeIcon(d) {
		if (d.type === "weather") return d.key === "spe_storm" ? "storm" : d.abilities[d.abilities.length - 1];
		if (d.type === "special") {
			let a = d.abilities[0] || "";
			if (/^shield/.test(a)) a = "shield";
			return POWER_ICONS.includes(a) ? a : null;
		}
		return null;
	}
	function typeLine(d) {
		if (d.beta) {
			const f = root.FACTIONS[d.faction];
			return [COLOR_DE[d.color] ? L(COLOR_DE[d.color][0], COLOR_DE[d.color][1]) : "", d.type === "special" ? L("Spezialkarte", "Special") : L("Einheit", "Unit"), d.spy ? L("Spionage", "Spying") : "", f ? f.short : L("Neutral", "Neutral")].filter(Boolean).join(" · ");
		}
		if (d.type === "leader") return "Anführer · " + (root.FACTIONS[d.faction] ? root.FACTIONS[d.faction].short : "");
		if (d.type === "weather") return "Wetterkarte";
		if (d.type === "special") return "Spezialkarte";
		const parts = [ROW_DE[d.row] || ""];
		if (d.hero) parts.push("Held");
		return parts.join(" · ");
	}

	// Liste der Effekte als Objekte {icon, name, desc}
	function effects(d) {
		if (d.beta) return betaEffects(d);
		const out = [];
		const A = root.ABILITIES;
		if (d.type === "leader") {
			const ab = d.abilities[0];
			const meta = A[ab] || {};
			if (d.px && root.pxText) { out.push({ icon: null, name: "Anführerfähigkeit", desc: d.px.map(e => root.pxText(e)).join(" ") }); return out; }
			out.push({ icon: null, name: meta.passive ? "Anführer (passiv)" : "Anführerfähigkeit", desc: meta.desc || "" });
			return out;
		}
		if (d.agile) { const m = A[d.row] || A.agile; out.push({ icon: "agile", name: m.name, desc: m.desc }); }
		for (const ab of d.abilities.slice().reverse()) {
			const meta = A[ab];
			if (!meta) continue;
			let desc = meta.desc;
			if (ab === "avenger" && d.target && E.DEFS[d.target]) {
				const t = E.DEFS[d.target];
				desc += " Ruft: " + t.name + " (" + t.base + (t.abilities.length ? ", " + t.abilities.map(a => (A[a] && A[a].name) || a).join(" / ") : "") + ").";
			}
			if (ab === "berserker" && d.target && E.DEFS[d.target]) desc += " Wird zu: " + E.DEFS[d.target].name + " (" + E.DEFS[d.target].base + ").";
			out.push({ icon: abilityIconName(ab), name: meta.name, desc });
		}
		if (d.key === "spe_storm" && !d.px) return [{ icon: "storm", name: A.storm.name, desc: A.storm.desc }];
		if ((d.px || d.armor) && root.pxEffects) out.push(...root.pxEffects(d));
		if (d.tags && d.tags.length && root.PX_TAGS) out.push({ icon: null, name: "Typ", desc: d.tags.map(t => root.PX_TAGS[t] || t).join(", "), tag: true });
		if (d.hero) out.push({ icon: null, name: A.hero.name, desc: A.hero.desc, hero: true });
		return out;
	}
	function effectsHTML(d, opts = {}) {
		const list = effects(d);
		let html = list.map(e =>
			'<div class="fx-line' + (e.hero ? " hero" : "") + (e.tag ? " kw" : "") + '">' +
			(e.icon ? '<img class="fx-icon" src="' + icon("card_ability_" + e.icon) + '" alt="">' : '<span class="fx-icon fx-dot">' + (e.hero ? "★" : "◆") + "</span>") +
			'<div><b>' + esc(e.name) + "</b><span>" + (e.html || esc(e.desc)) + "</span></div></div>"
		).join("");
		if (!list.length && d.type === "unit" && !d.beta) html = '<div class="fx-line muted"><span class="fx-icon fx-dot">·</span><div><span>Keine besondere Fähigkeit.</span></div></div>';
		if (opts.quote !== false && d.quote) html += '<p class="quote">„' + esc(d.quote) + "“</p>";
		return html;
	}

	// Kleine Karte (Spielfeld, Hand)
	function small(card, opts = {}) {
		const d = E.DEFS[card.key];
		const el = document.createElement("div");
		el.className = "card";
		el.dataset.uid = card.uid;
		el.dataset.key = card.key;
		if (d.hero) el.classList.add("hero");
		el.classList.add("f-" + d.faction);
		if (d.type === "special") el.classList.add("special");
		if (d.type === "weather") el.classList.add("weather");
		if (d.type === "leader") el.classList.add("leader");
		if (d.beta) el.classList.add("beta", "c-" + d.color);
		const prem = root.Premium && root.Premium.forCard(card, d);
		if (prem) el.classList.add("premium");
		let html = '<div class="art" style="background-image:' + artBg(d) + '">' + (prem ? root.Premium.videoHTML(d) : "") + '</div>';
		if (isUnitLike(d)) html += '<div class="pw"><span>' + (card.power !== undefined && d.beta ? card.power : d.base) + "</span></div>";
		else {
			const b = badgeIcon(d);
			if (b) html += '<div class="pw icon" style="background-image:url(' + icon("power_" + b) + ')"></div>';
		}
		let ab = d.type === "unit" && !d.beta ? abilityIconName(mainAbility(d)) : null;
		if (!ab && d.type === "unit" && d.px && root.PX_ICON) ab = root.PX_ICON[d.px[0].fx] || null;
		if (!ab && d.type === "unit" && d.armor && !d.beta) ab = "shield";
		if (ab) html += '<div class="ab" style="background-image:url(' + icon("card_ability_" + ab) + ')"></div>';
		if (d.type === "unit" && d.abilities.length > 1) {
			const ab2 = abilityIconName(d.abilities[d.abilities.length - 2]);
			if (ab2) html += '<div class="ab ab2" style="background-image:url(' + icon("card_ability_" + ab2) + ')"></div>';
		}
		if (opts.name || d.noArt) html += '<div class="nm">' + esc(d.name) + "</div>";
		html += '<div class="fxlayer"></div>';
		el.innerHTML = html;
		return el;
	}
	function setPower(el, card) {
		const d = E.DEFS[card.key];
		if (!d || !isUnitLike(d)) return;
		const pw = el.querySelector(".pw span");
		if (!pw) return;
		if (pw.textContent !== String(card.power)) pw.textContent = card.power;
		const base = d.beta && card.base !== undefined ? card.base : d.base;
		el.classList.toggle("buff", card.power > base);
		el.classList.toggle("debuff", card.power < base);
		if (d.beta) {
			el.classList.toggle("amb", !!card.amb); el.classList.toggle("res", !!card.res); el.classList.toggle("strong", card.base > d.base);
			el.classList.toggle("spying", !!card.spy);
			el.classList.toggle("revealed", !!card.rev);
			let eye = el.querySelector(".spyeye");
			if (card.spy && !eye) { eye = document.createElement("div"); eye.className = "spyeye"; eye.title = L("Spionage", "Spying"); el.appendChild(eye); }
			else if (!card.spy && eye) eye.remove();
			// Countdown (Sanduhr unten links): Zahl der Züge bis zur (nächsten) Auslösung
			const n = card.tmr > 0 ? card.tmr : card.cd > 0 ? card.cd : 0;
			let tm = el.querySelector(".ctimer");
			if (n && !tm) { tm = document.createElement("div"); tm.className = "ctimer"; tm.innerHTML = '<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M2 1h8M2 15h8M3 1c0 4 3 5 3 7s-3 3-3 7M9 1c0 4-3 5-3 7s3 3 3 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M4.2 13.6c.6-1.6 1.8-2.1 1.8-2.1s1.2.5 1.8 2.1z" fill="currentColor"/></svg><span></span>'; el.appendChild(tm); }
			if (tm && !n) tm.remove();
			else if (tm) { tm.querySelector("span").textContent = n; tm.title = L("Löst in " + n + (n === 1 ? " Zug" : " Zügen") + " aus", "Triggers in " + n + (n === 1 ? " turn" : " turns")); }
		}
		el.classList.toggle("locked", !!card.locked);
		let ar = el.querySelector(".armor");
		if ((card.armor || 0) > 0) {
			if (!ar) { ar = document.createElement("div"); ar.className = "armor"; el.appendChild(ar); }
			if (ar.textContent !== String(card.armor)) ar.textContent = card.armor;
		} else if (ar) ar.remove();
		let po = el.querySelector(".poison");
		if ((card.poison || 0) > 0) {
			if (!po) { po = document.createElement("div"); po.className = "poison"; po.title = "Vergiftet: verliert am Ende jedes Zuges ihres Besitzers Stärke"; el.appendChild(po); }
			const t = "☠" + (card.poison > 1 ? card.poison : "");
			if (po.textContent !== t) po.textContent = t;
		} else if (po) po.remove();
	}

	// Große Karte (Inspektor, Auswahl, Deckbuilder-Detail)
	function large(d, opts = {}) {
		const f = root.FACTIONS[d.faction];
		const el = document.createElement("div");
		el.className = "bigcard" + (d.hero ? " hero" : "") + " t-" + d.type + " f-" + d.faction + (d.beta ? " beta c-" + d.color : "");
		el.style.setProperty("--fc", f ? f.color : "#8a7a55");
		const prem = opts.premium && root.Premium && root.Premium.enabled && root.Premium.has(d);
		if (prem) el.classList.add("premium");
		let html = '<div class="art" style="background-image:' + artBg(d, true) + '">' + (prem ? root.Premium.videoHTML(d) : "") + '</div><div class="shade"></div>';
		if (isUnitLike(d)) html += '<div class="bpw">' + (opts.power !== undefined ? opts.power : d.base) + "</div>";
		else {
			const b = badgeIcon(d);
			if (b) html += '<div class="bpw icon" style="background-image:url(' + icon("power_" + b) + ')"></div>';
		}
		const chips = [];
		if (d.type === "unit" && !d.beta) chips.push(icon("card_row_" + d.row));
		for (const ab of d.abilities.slice().reverse()) {
			const n = abilityIconName(ab);
			if (n && d.type === "unit") chips.push(icon("card_ability_" + n));
		}
		if (chips.length) html += '<div class="chips">' + chips.map(s => '<img src="' + s + '" alt="">').join("") + "</div>";
		if (d.beta && opts.side) html += '<div class="bside ' + opts.side + '">' + (opts.side === "op" ? L("Gegner", "Enemy") : L("Eigene", "Ally")) + "</div>";
		if (d.type === "leader" && f) html += '<img class="lshield" src="' + icon("deck_shield_" + d.faction) + '" alt="">';
		html += '<div class="plate"><div class="nm">' + esc(d.name) + '</div><div class="tl">' + esc(typeLine(d)) + "</div></div>";
		if (opts.count !== undefined) html += '<div class="cnt">' + opts.count + "</div>";
		el.innerHTML = html;
		return el;
	}

	// Detailpanel = große Karte + Effekte
	function detail(d, opts = {}) {
		const wrap = document.createElement("div");
		wrap.className = "card-detail";
		wrap.appendChild(large(d, opts));
		const info = document.createElement("div");
		info.className = "card-info";
		const f = root.FACTIONS[d.faction];
		info.innerHTML = '<h3>' + esc(d.name) + '</h3><div class="sub">' + esc(typeLine(d)) +
			(isUnitLike(d) && d.beta ? '' : d.type === "unit" ? ' · Stärke ' + d.base + (opts.power !== undefined && opts.power !== d.base ? ' → <b class="' + (opts.power > d.base ? "up" : "down") + '">' + opts.power + "</b>" : "") : "") +
			(d.beta ? (isUnitLike(d) ? " · " + L("Stärke ", "Power ") + d.base + (opts.power !== undefined && opts.power !== d.base ? ' → <b class="' + (opts.power > d.base ? "up" : "down") + '">' + opts.power + "</b>" : "") + (d.armor && opts.armor === undefined ? " · " + L("Rüstung ", "Armor ") + d.armor : "") : "") : (f ? ' · <span style="color:' + f.color + '">' + esc(f.short) + "</span>" : d.neutral ? " · Neutral" : "")) + "</div>" +
			// Beta im Spiel: aktuelle Stärke, aktuelle Basisstärke und Original-Basisstärke getrennt anzeigen
			(d.beta && isUnitLike(d) && opts.base !== undefined ? '<div class="pw-stats">' +
				'<span><small>' + L("Stärke", "Power") + '</small><b class="' + (opts.power > opts.base ? "up" : opts.power < opts.base ? "down" : "") + '">' + opts.power + "</b></span>" +
				'<span><small>' + L("Basisstärke", "Base power") + '</small><b class="' + (opts.base > d.base ? "up" : opts.base < d.base ? "down" : "") + '">' + opts.base + "</b></span>" +
				'<span><small>' + L("Original", "Original") + "</small><b>" + d.base + "</b></span>" +
				(opts.armor || d.armor ? '<span><small>' + L("Rüstung", "Armor") + '</small><b class="' + ((opts.armor || 0) < (d.armor || 0) ? "down" : (opts.armor || 0) > (d.armor || 0) ? "up" : "") + '">' + (opts.armor || 0) + (d.armor ? '<i class="pw-of">/' + d.armor + "</i>" : "") + "</b></span>" : "") + "</div>" : "") +
			(opts.locked ? '<div class="fx-line warn"><img class="fx-icon" src="' + icon("card_ability_lock") + '"><div><b>Gesperrt</b><span>Die Fähigkeiten dieser Karte wirken nicht.</span></div></div>' : "") +
			effectsHTML(d);
		wrap.appendChild(info);
		return wrap;
	}

	function leaderMeta(d) {
		if (d && d.beta) return { passive: false, desc: d.text };
		if (d && d.px && root.pxText) return { passive: false, desc: d.px.map(e => root.pxText(e)).join(" ") };
		return (d && root.ABILITIES[d.abilities[0]]) || {};
	}
	root.CardView = { leaderMeta, small, large, detail, setPower, effects, effectsHTML, typeLine, thumb, full, back, icon, esc, artBg, abilityIconName, mainAbility, ROW_DE };
})(window);
