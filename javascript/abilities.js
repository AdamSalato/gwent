"use strict";
// Deutsche Namen und Beschreibungen aller Fähigkeiten, Anführer und Fraktionen.
// Die Spiellogik selbst steckt in gwent.js – hier stehen nur Texte und Metadaten.

var ABILITIES = {
	hero: { name: "Held", icon: null, desc: "Wird von keiner Spezialkarte, keinem Wetter und keiner Fähigkeit beeinflusst." },
	agile: { name: "Beweglich", icon: "agile", desc: "Kann in die Nahkampf- oder die Fernkampfreihe gelegt werden." },
	clear: { name: "Klares Wetter", icon: null, desc: "Entfernt alle Wetterkarten vom Spielfeld." },
	frost: { name: "Klirrender Frost", icon: null, desc: "Setzt die Stärke aller Nahkampfeinheiten beider Spieler auf 1." },
	fog: { name: "Undurchdringlicher Nebel", icon: null, desc: "Setzt die Stärke aller Fernkampfeinheiten beider Spieler auf 1." },
	rain: { name: "Strömender Regen", icon: null, desc: "Setzt die Stärke aller Belagerungseinheiten beider Spieler auf 1." },
	storm: { name: "Skellige-Sturm", icon: null, desc: "Setzt die Stärke aller Fern- und Belagerungseinheiten beider Spieler auf 1." },
	decoy: { name: "Köder", icon: "decoy", desc: "Tausche den Köder gegen eine eigene Einheit auf dem Feld – sie kehrt auf deine Hand zurück." },
	horn: { name: "Kommandantenhorn", icon: "horn", desc: "Verdoppelt die Stärke aller Einheiten dieser Reihe. Max. 1 pro Reihe." },
	mardroeme: { name: "Mardroeme", icon: "mardroeme", desc: "Verwandelt alle Berserker in dieser Reihe." },
	berserker: { name: "Berserker", icon: "berserker", desc: "Verwandelt sich in einen Bären, sobald Mardroeme in seiner Reihe liegt." },
	scorch: { name: "Versengen", icon: "scorch", desc: "Vernichtet die stärkste(n) Einheit(en) auf dem gesamten Spielfeld (keine Helden, keine geschützten Reihen)." },
	scorch_c: { name: "Versengen – Nahkampf", icon: "scorch_combat", desc: "Vernichtet die stärkste(n) Nahkampfeinheit(en) des Gegners, wenn seine Nahkampfreihe zusammen 10 oder mehr Stärke hat." },
	scorch_r: { name: "Versengen – Fernkampf", icon: "scorch_combat", desc: "Vernichtet die stärkste(n) Fernkampfeinheit(en) des Gegners, wenn seine Fernkampfreihe zusammen 10 oder mehr Stärke hat." },
	scorch_s: { name: "Versengen – Belagerung", icon: "scorch_combat", desc: "Vernichtet die stärkste(n) Belagerungseinheit(en) des Gegners, wenn seine Belagerungsreihe zusammen 10 oder mehr Stärke hat." },
	muster: { name: "Sammeln", icon: "muster", desc: "Spielt sofort alle Karten mit demselben Namen aus deinem Deck und deiner Hand." },
	spy: { name: "Spion", icon: "spy", desc: "Wird auf die Seite des Gegners gelegt (zählt für ihn) – du ziehst 2 Karten." },
	medic: { name: "Sanitäter", icon: "medic", desc: "Wähle eine Einheit aus deinem Friedhof und spiele sie sofort (keine Helden, keine Spezialkarten)." },
	morale: { name: "Moralschub", icon: "morale", desc: "+1 Stärke für alle anderen Einheiten in dieser Reihe." },
	bond: { name: "Enge Bindung", icon: "bond", desc: "Liegen mehrere Karten mit gleichem Namen in einer Reihe, wird ihre Stärke mit ihrer Anzahl multipliziert." },
	avenger: { name: "Rächer", icon: "avenger", desc: "Verlässt diese Karte das Spielfeld, wird eine neue, stärkere Einheit an ihre Stelle gerufen." },

	// Anführer
	foltest_king: { leader: true, desc: "Spiele sofort einen „Undurchdringlichen Nebel“ aus deinem Deck." },
	foltest_lord: { leader: true, desc: "Entfernt alle Wettereffekte vom Spielfeld." },
	foltest_siegemaster: { leader: true, desc: "Verdoppelt deine Belagerungsreihe (wirkungslos, wenn dort schon ein Kommandantenhorn liegt)." },
	foltest_steelforged: { leader: true, desc: "Vernichtet die stärkste(n) gegnerische(n) Belagerungseinheit(en), wenn die Reihe 10+ Stärke hat." },
	foltest_son: { leader: true, desc: "Vernichtet die stärkste(n) gegnerische(n) Fernkampfeinheit(en), wenn die Reihe 10+ Stärke hat." },
	emhyr_imperial: { leader: true, desc: "Spiele sofort einen „Strömenden Regen“ aus deinem Deck." },
	emhyr_emperor: { leader: true, desc: "Sieh dir 3 zufällige Karten aus der Hand des Gegners an." },
	emhyr_whiteflame: { leader: true, passive: true, desc: "Passiv: Hebt die Anführerfähigkeit des Gegners auf (und die eigene)." },
	emhyr_relentless: { leader: true, desc: "Nimm eine Einheit aus dem Friedhof des Gegners auf deine Hand." },
	emhyr_invader: { leader: true, passive: true, desc: "Passiv: Wiederbelebungen (Sanitäter usw.) wählen zufällige Einheiten – für beide Spieler." },
	eredin_commander: { leader: true, desc: "Verdoppelt deine Nahkampfreihe (wirkungslos, wenn dort schon ein Kommandantenhorn liegt)." },
	eredin_bringer_of_death: { leader: true, desc: "Nimm eine Einheit aus deinem Friedhof auf deine Hand." },
	eredin_destroyer: { leader: true, desc: "Wirf 2 Karten ab und ziehe 1 Karte deiner Wahl aus deinem Deck." },
	eredin_king: { leader: true, desc: "Spiele sofort eine beliebige Wetterkarte aus deinem Deck." },
	eredin_treacherous: { leader: true, passive: true, desc: "Passiv: Verdoppelt die Stärke aller Spione (für beide Spieler)." },
	francesca_queen: { leader: true, desc: "Vernichtet die stärkste(n) gegnerische(n) Nahkampfeinheit(en), wenn die Reihe 10+ Stärke hat." },
	francesca_beautiful: { leader: true, desc: "Verdoppelt deine Fernkampfreihe (wirkungslos, wenn dort schon ein Kommandantenhorn liegt)." },
	francesca_daisy: { leader: true, passive: true, desc: "Passiv: Ziehe zu Spielbeginn eine zusätzliche Karte." },
	francesca_pureblood: { leader: true, desc: "Spiele sofort einen „Klirrenden Frost“ aus deinem Deck." },
	francesca_hope: { leader: true, desc: "Verschiebt deine beweglichen Einheiten in die Reihe, in der sie am stärksten sind." },
	crach_an_craite: { leader: true, desc: "Mischt die Friedhöfe beider Spieler zurück in ihre Decks." },
	king_bran: { leader: true, passive: true, desc: "Passiv: Deine Einheiten verlieren bei schlechtem Wetter nur die Hälfte ihrer Stärke." },
};

var ROW_NAMES = { close: "Nahkampf", ranged: "Fernkampf", siege: "Belagerung", agile: "Nah-/Fernkampf", agile_cr: "Nah-/Fernkampf", agile_cs: "Nah-/Belagerung", agile_rs: "Fern-/Belagerung", agile_crs: "Alle Reihen", weather: "Wetter", leader: "Anführer", "": "Spezial" };

var FACTIONS = {
	realms: { name: "Nördliche Königreiche", short: "Nördliche Königreiche", color: "#3b6fb6", passive: "Ziehe eine Karte, wenn du eine Runde gewinnst." },
	nilfgaard: { name: "Kaiserreich Nilfgaard", short: "Nilfgaard", color: "#c9a227", passive: "Gewinnt jede Runde, die unentschieden endet." },
	monsters: { name: "Monster", short: "Monster", color: "#b3312c", passive: "Nach jeder Runde bleibt eine zufällige eigene Einheit liegen." },
	scoiatael: { name: "Scoia'tael", short: "Scoia'tael", color: "#3f8a3a", passive: "Du entscheidest, wer den ersten Zug macht." },
	skellige: { name: "Skellige", short: "Skellige", color: "#6b4aa8", passive: "Zu Beginn der 3. Runde kommen 2 zufällige Einheiten aus deinem Friedhof aufs Feld." },
};
