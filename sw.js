"use strict";
// Service Worker: macht Gwent als Web-App installierbar und offline spielbar (gegen die KI).
// Code (HTML/JS/CSS) kommt immer zuerst aus dem Netz, damit neue Versionen sofort ankommen;
// Bilder, Sounds und Schriften werden beim ersten Laden gespeichert und danach aus dem Speicher geliefert.
const CACHE = "gwent-v2";
const SHELL = [
	"./", "index.html", "rules.html", "manifest.webmanifest", "css/style.css", "css/rules.css",
	"javascript/thumbs.js", "javascript/cards.js", "javascript/decks.js", "javascript/cards_beta.js", "javascript/beta_fx.js",
	"javascript/decks_beta.js", "javascript/abilities.js", "javascript/gwent.js", "javascript/beta.js", "javascript/ai.js",
	"javascript/store.js", "javascript/audio.js", "javascript/premium.js", "javascript/cardview.js", "javascript/ui.js", "javascript/deckbuilder.js",
	"css/tournament.css", "javascript/tournament.js", "javascript/tournament-net.js", "javascript/tournament-ui.js", "javascript/tournament-play.js",
	"javascript/net.js", "javascript/app.js", "images/start.jpg?v=2", "images/app/icon-192.png", "images/app/icon-512.png"
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
	// Einzeln laden, damit eine fehlende Datei nicht die ganze Installation verhindert
	e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
	e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function isCode(url, req) {
	return req.mode === "navigate" || /\.(html|js|css|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
}
async function networkFirst(req) {
	const c = await caches.open(CACHE);
	try {
		const res = await fetch(req, { cache: "no-cache" });
		if (res && res.ok) c.put(req, res.clone());
		return res;
	} catch (err) {
		const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" });
		if (hit) return hit;
		if (req.mode === "navigate") { const idx = await c.match("index.html"); if (idx) return idx; }
		throw err;
	}
}
const REFRESH_MS = 3 * 24 * 3600 * 1000; // gespeicherte Bilder höchstens alle 3 Tage im Hintergrund erneuern
async function cacheFirst(req) {
	const c = await caches.open(CACHE);
	const hit = await c.match(req);
	const load = () => fetch(req).then(res => { if (res && (res.ok || res.type === "opaque")) c.put(req, res.clone()); return res; });
	if (hit) {
		const age = Date.now() - (Date.parse(hit.headers.get("date") || "") || 0);
		if (age > REFRESH_MS) load().catch(() => {});
		return hit;
	}
	try { return await load(); } catch (err) { return new Response("", { status: 504, statusText: "offline" }); }
}

self.addEventListener("fetch", e => {
	const req = e.request;
	if (req.method !== "GET") return;
	const url = new URL(req.url);
	if (url.origin === self.location.origin) {
		if (req.headers.has("range")) return; // Audio-Teilanfragen nicht anfassen
		e.respondWith(isCode(url, req) ? networkFirst(req) : cacheFirst(req));
	} else if (FONT_HOSTS.includes(url.hostname)) {
		e.respondWith(cacheFirst(req));
	}
	// alles andere (YouTube-Musik, PeerJS für Online-Spiele) läuft direkt übers Netz
});
