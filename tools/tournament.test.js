"use strict";
// node --test tools/tournament.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
global.window = global;
for (const name of ["cards","decks","cards_beta","decks_beta","beta_fx","abilities","gwent","beta","ai","store","net","tournament","tournament-play"]) {
	const file = path.join(__dirname, "../javascript", name + ".js");
	vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
const E = GwentEngine, C = Cup;
E.initDefs(default_cards, global.card_aliases);
function setup(n = 2, goal = 3, edition = "beta") {
	Store.setEdition(edition);
	E.useEdition(edition);
	const pool = Store.starterList(edition);
	const players = Array.from({ length:n }, (_, i) => ({ name: "Player "+i, decks:C.draw(pool,edition), ready:true, connected:true }));
	return { edition, players, order:players.map((_,i)=>i), champion:null, goal };
}
function first(goal = 3) {
	const t = setup(2, goal);
	C.start(t);
	const m = t.matches[0];
	assert(C.choose(t,m,0,"ban",0));
	assert(C.choose(t,m,1,"ban",0));
	return [t,m];
}
function game(t,m,a,b,win) {
	assert(C.choose(t,m,0,"pick",a));
	assert(C.choose(t,m,1,"pick",b));
	const key = m.seed;
	assert(C.result(t,m,key,win));
	assert(!C.result(t,m,key,win));
}
test("Vier spielbare Decks aus vier verschiedenen Fraktionen mit je einem Anführer", () => {
	for (const ed of ["beta","classic"]) {
		const t=setup(2,3,ed), ds=t.players[0].decks;
		assert.throws(()=>C.lineup(ds.slice(1),ed));
		assert.throws(()=>C.lineup([ds[1],...ds.slice(1)],ed));
		assert.throws(()=>C.lineup([{...ds[0],leader:ds[1].leader},...ds.slice(1)],ed));
		assert.throws(()=>C.lineup([{...ds[0],cards:[]},...ds.slice(1)],ed));
		assert.deepEqual(C.lineup(ds,ed),ds);
	}
});
test("Bann und Deckwahl bleiben geheim, doppelte Eingaben sind gesperrt",()=>{
	const t=setup(4);
	C.start(t);
	const m=t.matches[0];
	assert(C.choose(t,m,0,"ban",3));
	assert(!C.choose(t,m,0,"ban",1));
	assert.deepEqual(C.view(t,1).matches[0].bans,[null,null]);
	assert.deepEqual(C.view(t,2).matches[0].bans,[null,null]);
	assert(C.choose(t,m,1,"ban",2));
	assert.deepEqual(C.view(t,1).matches[0].bans,[2,3]);
	assert(!C.choose(t,m,0,"pick",2));
	assert(!C.choose(t,m,1,"pick",3));
	assert(C.choose(t,m,0,"pick",3));
	assert.deepEqual(C.view(t,1).matches[0].picks,[null,null]);
	assert(!C.choose(t,m,0,"pick",1));
});
test("Challenger bis 3:2, Gleichstand wiederholt die Partie, Verliererdeck bleibt frei",()=>{
	const [t,m]=first();
	game(t,m,1,1,null);
	assert.deepEqual(m.picks,[1,1]);
	assert.deepEqual(m.score,[0,0]);
	assert(C.result(t,m,m.seed,0));
	assert(!C.choose(t,m,0,"pick",1));
	game(t,m,2,1,1); game(t,m,2,2,1); game(t,m,2,3,0); game(t,m,3,3,0);
	assert.equal(t.champion,0);
	assert.deepEqual(m.score,[3,2]);
	assert.deepEqual(C.standings(t).map(r=>[r.rank,r.won,r.lost]),[[1,3,2],[2,2,3]]);
});
test("Best of 3 erlaubt den erneuten Einsatz des Siegerdecks",()=>{
	const [t,m]=first(2);
	game(t,m,3,1,1); game(t,m,3,1,1);
	assert.equal(t.champion,1);
});
test("Turnierbaum für 2–16 Teilnehmer, Freilose, Fortschritt und neue Banns je Duell",()=>{
	for (let n=2;n<=16;n++) {
		const t=setup(n);
		t.order=C.shuffle(t.order);
		t.players.forEach(p=>p.ai=true);
		C.start(t);
		assert.equal(t.matches.filter(m=>m.stage==="bye").length,2**Math.ceil(Math.log2(n))-n);
		for(const m of t.matches) {
			if(m.stage==="bye") continue;
			assert.equal(m.stage,"ban");
			assert.deepEqual(m.bans,[null,null]);
			assert(!m.ids.includes(null));
			for(let i=0;i<3;i++){
				C.bots(t,m);
				assert.equal(m.stage,"play");
				assert(C.result(t,m,m.seed,1));
			}
			assert.equal(new Set(m.games.map(g=>g.decks[1])).size,3);
		}
		assert.equal(t.matches.filter(m=>m.stage==="done").length,n-1);
		assert.equal(t.champion,t.order.at(-1));
		assert.equal(C.standings(t).filter(r=>r.losses).length,n-1);
	}
});
test("Am selben Gerät laufen Kartentausch und Entscheidungen nacheinander",async()=>{
	for (const ed of ["classic","beta"]) {
		const t=setup(2,3,ed);
		C.start(t);
		const m=t.matches[0];
		m.picks=[0,0];
		let busy=false;
		const ctrl={
			async choose(g,p,r) {
				assert(!busy);
				busy=true;
				await Promise.resolve();
				busy=false;
				return r.kind==="option"?r.options[0].id:[];
			},
			chooseAction:()=>({type:"pass"})
		};
		const g=E.createGame({...C.gameOptions(t,m),controllers:[ctrl,ctrl]});
		g.hotseat=true;
		await g.run();
		assert(g.s.over);
	}
});
test("Zwei Gäste spielen ohne Gastgeber im Duell, Ergebnis zählt einmal und nur bei Übereinstimmung",()=>{
	const t=setup(4);
	t.code="ROOM";
	C.start(t);
	const m=t.matches[1], inbox=[];
	const host=Object.create(Tournament.prototype);
	Object.assign(host,{t,reports:new Map(),sync(){},room:{to(id,msg){inbox.push([id,msg]);}}});
	const cmd=(id,msg)=>host.command(id,{match:1,number:0,seed:m.seed,...msg});
	cmd(0,{type:"choice",phase:"ban",index:3});
	assert.deepEqual(m.bans,[null,null]);
	for(const phase of ["ban","pick"]) for(const id of [2,3]) cmd(id,{type:"choice",phase,index:phase==="ban"?1:2});
	cmd(2,{type:"move",data:[1]});
	assert.equal(inbox[0][0],3);
	cmd(2,{type:"result",win:0});
	assert.deepEqual(m.score,[0,0]);
	cmd(3,{type:"result",win:0});
	assert.deepEqual(m.score,[1,0]);
	cmd(2,{type:"choice",phase:"pick",index:3});
	assert.deepEqual(m.picks,[null,null]);
});
test("Die Online-Ansicht lässt sich vor und nach jedem Spiel prüfen", () => {
	const t = setup(5);
	t.matches = C.bracket(t.order);
	const view = () => JSON.parse(JSON.stringify(C.view(t, 1)));
	const check = () => C.validateView(view(), t.edition);
	check();
	C.start(t);
	check();
	const m = t.matches[0];
	C.choose(t,m,0,"ban",0);
	check();
	C.choose(t,m,1,"ban",0);
	check();
	C.choose(t,m,0,"pick",2);
	C.choose(t,m,1,"pick",1);
	check();
	const broken = view();
	broken.matches[0].picks[1] = 4;
	assert.throws(() => C.validateView(broken,t.edition));
	assert(C.result(t,m,m.seed,0));
	assert.equal(m.stage,"pick");
	assert.equal(m.seed,undefined);
	check();
});
test("Nur der bisherige Gast kann zurückkehren, Spielstand und Deckwahl bleiben erhalten", () => {
	const [t,m] = first();
	t.code = "ROOM";
	game(t,m,1,1,0);
	C.choose(t,m,0,"pick",2);
	C.choose(t,m,1,"pick",1);
	const key = m.seed;
	const host = Object.assign(Object.create(Tournament.prototype), {
		t, reports:new Map([[0,[0]]]), tickets:{1:"guest"}, sync(){}
	});
	host.disconnected(1);
	assert(!host.reports.has(0));
	assert(!t.players[1].connected);
	assert.throws(() => host.seat({ticket:"other"},new Map()));
	assert.equal(host.seat({ticket:"guest"},new Map()).id,1);
	assert(t.players[1].connected);
	assert(!C.result(t,m,key,1));
	assert.deepEqual(m.picks,[2,1]);
	assert.deepEqual(m.score,[1,0]);
	assert(C.result(t,m,m.seed,1));
});
test("Loser-Bracket für 2–16: raus erst nach zwei Niederlagen, Plätze und Online-Ansicht stimmen", () => {
	for (let n = 2; n <= 16; n++) for (let run = 0; run < 40; run++) {
		const t = setup(n);
		t.losers = true;
		t.order = C.shuffle(t.order);
		t.players.forEach(p => p.ai = true);
		C.start(t);
		let guard = 0;
		while (t.champion === null) {
			assert(++guard < 100);
			const open = t.matches.filter(m => m.stage === "ban");
			assert(open.length, "Turnier hängt bei " + n);
			const m = open[Math.floor(Math.random() * open.length)];
			const win = Math.random() < .5 ? 0 : 1;
			C.bots(t, m);
			while (m.stage !== "done") { assert(C.result(t, m, m.seed, win)); C.bots(t, m); }
			C.validateView(JSON.parse(JSON.stringify(C.view(t, 0))), t.edition);
		}
		const rows = C.standings(t);
		assert.equal(rows[0].id, t.champion);
		assert(rows[0].losses < 2);
		assert(rows.slice(1).every(r => r.losses === 2 && r.rank > 1));
		assert.deepEqual(rows.map(r => r.rank), rows.map(r => r.rank).slice().sort((a, b) => a - b));
		assert.equal(rows[1].rank, 2);
		const again = t.matches.at(-1);
		assert.equal(t.matches.filter(m => m.stage === "done").length, 2 * n - 2 + (again.stage === "done" ? 1 : 0));
		assert.equal(t.matches.filter(m => m.bracket === "l").length, n - 2);
	}
});
