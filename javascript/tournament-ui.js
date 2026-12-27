"use strict";
(function (root) {
	const C = root.Cup, S = root.Store, E = root.GwentEngine, esc = root.CardView.esc;
	const shield = d => '<img class="cup-shield" alt="' + esc(root.FACTIONS[d.faction].short) + '" src="images/icons/deck_shield_' + d.faction + '.png">';
	const name = p => esc(p.name);
	const button = (cmd, label, cls = "", disabled = false) =>
		'<button type="button" class="btn ' + cls + '" data-cup="' + cmd + '"' + (disabled ? " disabled" : "") + '>' + label + '</button>';
	const rules = t => t.goal === 3 ? "Challenger-Regeln" : "Best of 3";
	const stages = ["Finale", "Halbfinale", "Viertelfinale", "Achtelfinale"];
	// Name der Runde, in der das Duell m steht
	function round(t, m) {
		if (!t.losers) return stages[Math.log2(t.matches.length + 1) - 1 - m.round];
		if (m.bracket === "f") return "Grand Final";
		if (m.bracket === "r") return "Entscheidungsduell";
		const cols = [...new Set(t.matches.filter(x => x.bracket === m.bracket).map(x => x.round))];
		const left = cols.length - 1 - cols.indexOf(m.round);
		if (m.bracket === "w") return left ? "Winner · " + stages[left] : "Winner-Finale";
		return left ? "Loser-Runde " + (cols.indexOf(m.round) + 1) : "Loser-Finale";
	}
	const human = (t, id) => !t.players[id].ai;
	const action = (m, side) => m.stage === "ban" ? m.bans[1 - side] === null : m.stage === "pick" && m.picks[side] === null;
	const state = m => ({ ban: "Bann", pick: "Deckwahl", play: "Im Spiel", done: "Beendet", bye: "Freilos", waiting: "Offen" })[m.stage];
	function details(d, note = "") {
		return `<details class="cup-deck"><summary>${shield(d)}<span><b>${esc(d.title)}</b><small>${esc(E.DEFS[d.leader].name)} · ${d.cards.reduce((s, c) => s + c[1], 0)} Karten</small></span><em>${note}</em></summary>
			${root.DeckListView.html(d.cards, d.edition)}</details>`;
	}
	function node(t, m) {
		const rows = m.ids.map((id, i) => {
			const p = t.players[id];
			const from = t.matches.find(x => x.next === m.id && x.side === i);
			const drop = t.matches.find(x => x.drop === m.id && x.dropSide === i);
			const text = p ? name(p) : from ? "Sieger aus " + (from.id + 1) : drop ? "Verlierer aus " + (drop.id + 1) :
				m.bracket === "r" ? "Nur falls nötig" : "Freilos";
			return `<span class="cup-side ${!p ? "blank" : m.winner === id ? "won" : ""}"><span>${text}</span>${p?.ai ? "<small>KI</small>" : ""}<b>${p && t.started && !["bye","waiting"].includes(m.stage) ? m.score[i] : "–"}</b></span>`;
		}).join("");
		const bye = m.stage === "bye" || (!m.bracket || m.bracket === "w") && !m.round && m.ids[1] === null;
		const label = bye ? "Freilos" : m.bracket === "r" && t.champion !== null && m.ids[0] === null ? "Entfällt" : t.started ? state(m) : "Paarung";
		return `<div class="cup-node"><button type="button" class="cup-pair ${m.stage}" data-cup="match:${m.id}" ${m.ids.includes(null) ? "disabled" : ""}><small>#${m.id + 1} · ${label}</small>${rows}</button></div>`;
	}
	function columns(t, list, cls = "") {
		const cols = new Map();
		for (const m of list) {
			if (!cols.has(m.round)) cols.set(m.round, []);
			cols.get(m.round).push(m);
		}
		return `<div class="cup-scroll"><div class="cup-tree ${cls}">${[...cols.values()].map(col =>
			`<section><h4>${round(t, col[0])}</h4><div>${col.map(m => node(t, m)).join("")}</div></section>`).join("")}</div></div>`;
	}
	function tree(t) {
		if (!t.losers) return columns(t, t.matches);
		const part = (...kinds) => t.matches.filter(m => kinds.includes(m.bracket));
		const lb = part("l");
		return '<h4 class="cup-branch">Winner-Bracket</h4>' + columns(t, part("w")) +
			(lb.length ? '<h4 class="cup-branch">Loser-Bracket · zweite Chance</h4>' + columns(t, lb, "cup-flat") : "") +
			'<h4 class="cup-branch">Finale</h4>' + columns(t, part("f", "r"), "cup-flat");
	}
	function standings(t) {
		return `<div class="cup-scroll"><table class="cup-table"><thead><tr><th>Platz</th><th>Teilnehmer</th><th>Duelle</th><th>Partien</th><th>Status</th><th>Decks</th></tr></thead><tbody>${C.standings(t).map(r => {
			const p = t.players[r.id];
			const m = t.matches.find(x => x.ids.includes(r.id) && !["done","bye"].includes(x.stage));
			const status = r.rank === 1 ? "Turniersieg" : r.rank ? "Ausgeschieden" : !p.connected ? "Offline" : m ? round(t, m) : "Weiter";
			return `<tr class="${r.rank === 1 ? "cup-first" : ""}"><td>${r.rank || "–"}</td><td>${name(p)}${p.ai ? " · KI" : ""}</td><td>${r.wins} : ${r.losses}</td><td>${r.won} : ${r.lost}</td><td>${status}</td><td>${button("decks:" + r.id, "Ansehen", "small")}</td></tr>`;
		}).join("")}</tbody></table></div>`;
	}
	class CupUI {
		constructor(c) {
			this.c = c;
			this.app = c.app;
			this.el = document.querySelector("#screen-tournament");
			this.el.onclick = e => this.click(e);
			this.el.onchange = e => {
				try {
					if (e.target.id === "cup-count") c.resize(Number(e.target.value));
					else if (e.target.matches("[data-role-id]")) this.role(+e.target.dataset.roleId, e.target.value);
					else return;
					c.sync();
				} catch (err) { this.app.toast(err.message); this.render(); }
			};
		}
		click(e) {
			const b = e.target.closest("[data-cup]");
			if (!b || b.disabled) return;
			const [cmd, value] = b.dataset.cup.split(":");
			try { this.handle(cmd, Number(value)); } catch (err) { this.app.toast(err.message); }
		}
		role(i, role) {
			const c = this.c, t = c.t;
			if (t.started || c.guest || c.room?.links.has(i) || (!i && t.code)) return;
			delete c.tickets[i];
			const p = t.players[i] = c.player(i, role === "ai");
			if (t.code && !p.ai) { p.ready = p.connected = false; p.decks = []; }
		}
		handle(cmd, i) {
			const c = this.c, t = c.t, m = t.matches[i];
			switch (cmd) {
				case "menu":
					if (c.room) return this.app.confirm("Raum verlassen?", c.guest ? "Du kannst in diesem Tab mit dem Raumcode zurückkehren." : "Alle Verbindungen werden getrennt. Nur abgeschlossene Partien zählen.", "Verlassen", () => c.leave());
					return this.app.show("home");
				case "new": return this.app.confirm("Neues Turnier?", "Der gespeicherte Turnierbaum wird ersetzt.", "Neu beginnen", () => { c.leave(); c.reset(); c.open(); });
				case "host": return c.connect(true, t.code);
				case "join": return c.connect(false, this.el.querySelector("#cup-code").value.trim().toUpperCase());
				case "cancel": return c.room.fail("Verbindungsaufbau abgebrochen.");
				case "goal": t.goal = i; break;
				case "losers": t.losers = !!i; break;
				case "shuffle": t.order = C.shuffle(t.order); break;
				case "bots": t.players.forEach((p, id) => { if (id && !c.room?.links.has(id) && !c.tickets[id]) this.role(id, "ai"); }); break;
				case "start": C.start(t); break;
				case "edit": return this.edit(i);
				case "decks": return this.deckView(i);
				case "match": return this.match(i);
				case "choice": return this.decision(m);
				case "play": return c.play(m);
				case "retry": delete m.error; break;
				case "copy": return navigator.clipboard?.writeText(t.code).then(() => this.app.toast("Raumcode kopiert."), () => this.app.toast(t.code));
				default: return;
			}
			c.sync();
		}
		network() {
			const c = this.c, t = c.t;
			if (c.room && !c.room.opened) return 'Verbindung wird aufgebaut … ' + button("cancel", "Abbrechen", "small");
			const join = `<div class="cup-join"><input id="cup-code" maxlength="6" aria-label="Turniercode" placeholder="Raumcode">${button("join","Beitreten")}</div>`;
			if (t.code && !c.room) return `<span>Raum <strong class="cup-code">${esc(t.code)}</strong></span>${button("host","Raum fortsetzen","primary")}${join}`;
			if (t.code) return `<span>${c.guest ? "Mitspieler" : "Gastgeber"} · Raum <strong class="cup-code">${esc(t.code)}</strong></span>
				${button("copy","Code kopieren","small")}
				<small>${t.started ? "Lass diesen Tab während des Turniers geöffnet." : c.guest ? "Lege deine vier Decks fest." : "Teile den Code mit deinen Mitspielern. Lass diesen Tab geöffnet."}</small>`;
			if (t.started) return "<small>Lokal · Ein Gerät</small>" + join;
			return `${button("host","Online-Raum erstellen","",t.players[0].ai)}${join}`;
		}
		setup() {
			const c = this.c, t = c.t, guest = c.guest, n = t.players.length;
			const roster = t.players.map((p, i) => {
				const own = !t.code || i === c.me;
				const editable = own || (!guest && p.ai);
				const role = guest || (t.code && (!i || c.room?.links.has(i))) ? `<small>${i === c.me ? "Du" : p.ai ? "KI" : p.connected ? "Online" : "Offen"}</small>` :
					`<select data-role-id="${i}" aria-label="Typ für Platz ${i+1}"><option value="human">${t.code ? "Gast" : "Mensch"}</option><option value="ai" ${p.ai ? "selected" : ""}>KI</option></select>`;
				return `<div class="cup-person"><span class="cup-num">${i+1}</span><div><b>${name(p)}</b><small>${p.connected ? p.ready ? (p.ai ? "KI" : "Bereit") + " · 4 Decks" : "Wählt Decks" : "Warte auf Gast"}</small></div>
					${role}${editable ? button("edit:"+i, !p.ready ? "Bereit?" : "Bearbeiten", "small" + (!p.ready ? " primary" : "")) : p.decks.length ? button("decks:"+i,"Decks","small") : "<span></span>"}</div>`;
			}).join("");
			return `<aside class="cup-panel"><div class="cup-line"><h3>Teilnehmer</h3><select aria-label="Teilnehmerzahl" id="cup-count" ${guest ? "disabled" : ""}>${Array.from({length:15},(_,j) => `<option ${n === j+2 ? "selected" : ""}>${j+2}</option>`).join("")}</select></div>
				<p>${t.code ? "Jeder Gast wählt seine Decks selbst." : "Lokal spielt ihr abwechselnd an einem Gerät."} Vier Decks pro Person, jede Fraktion und jeder Anführer höchstens einmal.</p>
				${roster}${!guest ? `<div class="cup-tools">${button("bots","Mit KI auffüllen","small ghost")}${button("shuffle","Neu auslosen","small ghost")}</div>
				${button("start","Turnier starten","big primary",t.players.some(p=>!p.ready || !p.connected) || !c.active || !!c.room && !c.room.opened)}` : button("edit:"+c.me,"Meine Decks wählen","big primary")}</aside>`;
		}
		duels() {
			const c = this.c, t = c.t;
			return t.matches.filter(m => !["done","waiting","bye"].includes(m.stage)).map(m => {
				const online = m.ids.every(i => t.players[i].connected);
				const mine = !t.code || m.ids.includes(c.me);
				const pending = this.nextSide(m);
				let btn = button("match:"+m.id, "Details", "small");
				if (m.stage === "play" && c.finished?.id === m.id && c.finished.seed === m.seed) btn = "<small>Ergebnis wird abgeglichen …</small>";
				else if (m.error && !c.guest) btn = button("retry:"+m.id, "Erneut versuchen");
				else if (!online || !c.active) btn += "<small>Warte auf Verbindung</small>";
				else if (mine && pending >= 0) btn = button("choice:"+m.id, (m.stage === "ban" ? "Deck bannen" : "Deck wählen"), "primary");
				else if (!t.code && m.stage === "play" && m.ids.some(i=>human(t,i))) btn = button("play:"+m.id, "Partie starten","primary");
				else if (mine && m.stage !== "play") btn += "<small>Warte auf Gegner</small>";
				return `<div class="cup-duel"><small>#${m.id+1} · ${round(t,m)} · ${state(m)}</small><b>${name(t.players[m.ids[0]])} &nbsp; ${m.score.join(" : ")} &nbsp; ${name(t.players[m.ids[1]])}</b>
				${pending >= 0 && mine ? '<small>' + name(t.players[m.ids[pending]]) + ' ist dran</small>' : ""}
				<div class="cup-tools">${btn}</div></div>`;
			}).join("");
		}
		nextSide(m) {
			const c = this.c, t = c.t;
			return m.ids.findIndex((id, i) => human(t,id) && (!t.code || id===c.me) && action(m,i));
		}
		render() {
			const c = this.c, t = c.t;
			const input = this.el.querySelector("#cup-code");
			const focused = input && document.activeElement === input;
			const scroll = [...this.el.querySelectorAll(".cup-scroll")].map(x => [x.scrollLeft, x.scrollTop]);
			const champ = t.champion !== null;
			const text = t.goal === 3 ? "Best of 5 · Mit jedem der drei übrigen Decks einmal gewinnen. Siegerdecks scheiden für dieses Duell aus." :
				"Zwei Siege entscheiden. Alle drei übrigen Decks bleiben nach einem Sieg spielbar.";
			this.el.innerHTML = `<header class="cup-head">${button("menu","← Menü","ghost")}<span>${esc(E.EDITIONS[t.edition].name)}</span></header>
			<main class="cup-wrap"><div class="cup-line"><div><div class="cup-kicker">${t.losers ? "Doppel-K.-o." : "K.-o.-System"} · ${t.players.length} Teilnehmer</div><h1>${champ ? "Turniersieg · "+name(t.players[t.champion]) : t.started ? "Turnierstand" : "Turnier erstellen"}</h1></div>
			${c.guest ? "" : button("new","Neues Turnier","small ghost")}</div>
			<div class="cup-tools cup-network">${this.network()}</div>
			<div class="cup-layout" ${c.room && !c.room.opened ? "inert" : ""}>
			${t.started ? `<aside class="cup-panel"><h3>${champ ? "Endstand" : "Aktuelle Duelle"}</h3>
			${champ ? '<div class="cup-champ">♛<b>'+name(t.players[t.champion])+'</b></div>' : this.duels()}
			<p>${rules(t)}${t.losers ? " · mit Loser-Bracket" : ""} · ${text}</p>${t.code ? button("decks:"+c.me,"Meine Decks") : ""}</aside>` : this.setup()}
			<div class="cup-main">
			${!t.started ? `<section class="cup-panel"><div class="cup-line"><h3>Regeln</h3><div class="seg">${[3,2].map(n=>button("goal:"+n, rules({goal:n}), t.goal===n?"on":"", c.guest)).join("")}</div></div>
			<p>Vor jedem Duell bannt jeder verdeckt ein gegnerisches Deck. ${text} Bei Gleichstand wird die Partie mit denselben Decks wiederholt.</p>
			<div class="seg">${[0,1].map(n=>button("losers:"+n, n ? "Mit Loser-Bracket" : "Einfaches K.-o.", !!t.losers===!!n?"on":"", c.guest)).join("")}</div>
			<p>${t.losers ? "Zweite Chance: Wer zum ersten Mal verliert, spielt im Loser-Bracket weiter. Erst die zweite Niederlage wirft raus. Gewinnt im Grand Final der Spieler aus dem Loser-Bracket, folgt ein Entscheidungsduell." : "Wer ein Duell verliert, scheidet aus."}</p></section>` : ""}
			<section class="cup-panel"><h3>Turnierbaum</h3>${tree(t)}<small>Wähle eine Paarung, um die Decks und Ergebnisse anzusehen.</small></section>
			${t.started ? '<section class="cup-panel"><h3>Standings</h3>'+standings(t)+'</section>' : ""}</div></div></main>`;
			this.el.querySelectorAll(".cup-scroll").forEach((x, i) => { if (scroll[i]) [x.scrollLeft, x.scrollTop] = scroll[i]; });
			const next = this.el.querySelector("#cup-code");
			if (next && input) {
				next.value = input.value;
				if (focused) next.focus({ preventScroll: true });
			}
		}
		edit(id) {
			const c = this.c, t = c.t, p = t.players[id];
			if (t.started || t.code && c.me !== id && !(p.ai && !c.guest)) return;
			const pool = c.pool;
			let ds = p.decks.slice();
			const el = this.editing = document.createElement("div");
			el.className = "cup-editor";
			el.innerHTML = `<label>Name <input maxlength="20" value="${name(p)}"></label>
				<p>Wähle vier Decks aus vier Fraktionen. Klappe ein Deck auf, um seine Karten zu sehen.</p>
				<div class="cup-slots"></div><button type="button" class="btn small">Vier zufällige Decks</button>`;
			const container = el.querySelector(".cup-slots");
			const rerender = () => {
				container.innerHTML = ds.map((d,i) => {
					const choices = pool.filter(x => !ds.some((other,j) => i!==j && (other.faction===x.faction || other.leader===x.leader)));
					const group = (title, list) => list.length ? `<optgroup label="${esc(title)}">${list.map(x=>`<option value="${pool.indexOf(x)}">${esc(x.title)} · ${esc(E.DEFS[x.leader].name)}${x.event ? " · "+esc(x.event) : ""}</option>`).join("")}</optgroup>` : "";
					return `<div><select aria-label="Deck ${i+1} ändern" data-slot="${i}"><option value="">Deck ${i+1} wechseln …</option>
						${group("Eigene Decks",choices.filter(x=>!x.starter))}${group("Basisdecks",choices.filter(x=>x.starter&&!x.tournament))}${group("Turnierdecks",choices.filter(x=>x.tournament))}</select>${details(d)}</div>`;
				}).join("");
			};
			rerender();
			container.onchange = e => {
				if (e.target.value==="") return;
				ds[+e.target.dataset.slot] = pool[+e.target.value];
				rerender();
			};
			el.querySelector("button").onclick = () => { ds=c.draw(); rerender(); };
			this.app.dialog("Vier Decks · " + p.name, el, [{label:"Abbrechen"}, {label:c.guest ? "Bereit" : "Übernehmen",primary:true,action:()=>{
				try {
					if (c.t.started) return;
					const msg = {type:"profile", name:el.querySelector("input").value, decks:C.lineup(ds,t.edition)};
					if (p.ai) {
						const n = msg.name.replace(/[<>]/g,"").trim();
						if (!n || t.players.some((x,i)=>i!==id && x.name.toLowerCase()===n.toLowerCase())) throw Error("Bitte eindeutigen Namen wählen.");
						p.decks=msg.decks; p.name=n; c.sync();
					} else c.send(id,msg);
				} catch(e) { this.app.toast(e.message); return false; }
			}}],"wide");
		}
		dialog(title, html, back) {
			const el = document.createElement("div");
			el.className = "cup-read";
			el.innerHTML = html;
			el.onclick = e => this.click(e);
			const buttons = [{ label:"Schließen" }];
			if (back) buttons.unshift({label:"← Turnier",action:()=>{ this.showOverview(); return false; }});
			this.app.dialog(title,el,buttons,"wide");
			return el;
		}
		showOverview() {
			this.overview = this.dialog("Turnierstand · " + rules(this.c.t), "");
			this.refreshOverview();
		}
		refreshOverview() {
			if (!this.overview?.isConnected) return;
			const t = this.c.t;
			this.overview.innerHTML = tree(t) + standings(t);
		}
		deckView(id) {
			const p = this.c.t.players[id];
			this.dialog("Decks · "+p.name,p.decks.map(d=>details(d)).join(""),this.c.playing);
		}
		match(id) {
			const t = this.c.t, m = t.matches[id];
			if (m.ids.includes(null)) return;
			const players = m.ids.map(i=>t.players[i]);
			const html = players.map((p,s)=>`<section><h3>${name(p)} · ${m.score[s]}</h3>${p.decks.map((d,j)=>{
				const banned = m.stage!=="ban" && m.bans[s]===j;
				const won = m.games.some(g=>g.win===s && g.decks[s]===j);
				return details(d, banned ? "Gebannt" : won ? "Sieg" : m.stage==="play" && m.picks[s]===j ? "Im Spiel" : "");
			}).join("")}</section>`).join("");
			const history = m.games.map((g,i)=>`<p>${i+1}. ${g.decks.map((j,s)=>esc(players[s].decks[j].title)).join(" – ")} · <b>${g.win===null ? "Unentschieden" : name(players[g.win])+" gewinnt"}</b></p>`).join("");
			this.dialog(round(t,m)+" · Duell "+(id+1),'<div class="cup-slots">'+html+'</div>'+history,this.c.playing);
		}
		decision(m) {
			const c = this.c, t = c.t, s = this.nextSide(m);
			if (s < 0) return;
			const phase = m.stage, ban = phase==="ban", id = m.ids[s];
			const p = t.players[ban ? m.ids[1-s] : id];
			const options = C.available(t,m,s);
			const el = document.createElement("div");
			el.className = "cup-read";
			el.innerHTML = `<p>${ban ? "Wähle ein Deck von "+name(p)+", das für dieses Duell gesperrt wird." : "Wähle dein Deck für Partie "+(m.games.length+1)+"."} Die Wahl bleibt bis zur Entscheidung der Gegenseite verdeckt.</p>` +
				p.decks.map((d,i)=>{
					const blocked = !ban && !options.includes(i);
					return `<div class="cup-option">${details(d, blocked ? i===m.bans[s] ? "Gebannt" : "Gewonnen" : "")}
					<button type="button" class="btn" data-option="${i}" ${blocked ? "disabled" : ""}>${ban ? "Bannen" : "Wählen"}</button></div>`;
				}).join("");
			let selected;
			el.onclick = e => {
				const b = e.target.closest("[data-option]");
				if (!b || b.disabled) return;
				selected = +b.dataset.option;
				el.querySelectorAll("[data-option]").forEach(x=>x.classList.toggle("primary",x===b));
			};
			this.app.dialog(t.players[id].name + (ban ? " · Bann" : " · Deckwahl"),el,[{label:"Zurück"},{label:ban?"Bann bestätigen":"Deck bestätigen",primary:true,action:()=>{
				if (selected===undefined) { this.app.toast("Wähle zuerst ein Deck."); return false; }
				this.app.closeDialog();
				c.send(id,{type:"choice",match:m.id,phase,index:selected,number:m.games.length});
				if (!t.code && m.stage==="play") c.play(m);
				return false;
			}}],"wide");
		}
		handoff(player) {
			const el = document.createElement("div");
			el.className = "cup-cover";
			el.innerHTML = '<div><div class="cup-kicker">Gerät weitergeben an</div><h1>'+esc(player)+'</h1><button type="button" class="btn primary">Meine Hand anzeigen</button></div>';
			document.querySelector("#screen-game").inert = true;
			document.body.appendChild(el);
			this.cover = el;
			return new Promise(resolve => {
				this.release = resolve;
				el.querySelector("button").onclick = () => this.uncover();
				el.querySelector("button").focus();
			});
		}
		uncover() {
			document.querySelector("#screen-game").inert = false;
			this.cover?.remove();
			this.release?.();
			this.cover = this.release = null;
		}
	}
	root.CupUI = CupUI;
})(window);
