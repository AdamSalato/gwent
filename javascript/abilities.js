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
	cintra_slaughter: { name: "Gemetzel von Cintra", icon: "cintra_slaughter", desc: "Mit der Spezialkarte „Gemetzel von Cintra“ werden alle eigenen Einheiten mit dieser Fähigkeit vernichtet – du ziehst so viele Karten, wie Einheiten vernichtet wurden." },
	resilience: { name: "Widerstandskraft", icon: "resilience", desc: "Bleibt für die nächste Runde liegen, wenn eine andere eigene Einheit dieselbe Fähigkeit hat." },
	witcher_wolf_school: { name: "Wolfsschule", icon: "witcher_wolf_school", desc: "+2 Stärke für jede weitere eigene Hexer-Einheit der Wolfsschule." },
	witcher_viper_school: { name: "Vipernschule", icon: "witcher_viper_school", desc: "+2 Stärke für jede weitere eigene Hexer-Einheit der Vipernschule." },
	witcher_bear_school: { name: "Bärenschule", icon: "witcher_bear_school", desc: "+2 Stärke für jede weitere eigene Hexer-Einheit der Bärenschule." },
	witcher_cat_school: { name: "Katzenschule", icon: "witcher_cat_school", desc: "+2 Stärke für jede weitere eigene Hexer-Einheit der Katzenschule." },
	witcher_griffin_school: { name: "Greifenschule", icon: "witcher_griffin_school", desc: "+2 Stärke für jede weitere eigene Hexer-Einheit der Greifenschule." },
	shield: { name: "Schild", icon: "shield", desc: "Schützt die Einheiten dieser Reihe vor allen Fähigkeiten (außer Wetter)." },
	shield_c: { name: "Nahkampfschild", icon: "shield", desc: "Schützt deine Nahkampfreihe vor allen Fähigkeiten (außer Wetter)." },
	shield_r: { name: "Fernkampfschild", icon: "shield", desc: "Schützt deine Fernkampfreihe vor allen Fähigkeiten (außer Wetter)." },
	shield_s: { name: "Belagerungsschild", icon: "shield", desc: "Schützt deine Belagerungsreihe vor allen Fähigkeiten (außer Wetter)." },
	seize: { name: "Ergreifen", icon: "seize", desc: "Holt die schwächste(n) Nahkampfeinheit(en) des Gegners auf deine Seite. Ihre Fähigkeiten wirken nicht mehr." },
	lock: { name: "Sperre", icon: "lock", desc: "Auf eine gegnerische Reihe gelegt: Die Fähigkeit der nächsten dort gespielten Einheit wird aufgehoben (Einheiten ohne Fähigkeit und Helden ausgenommen)." },
	knockback: { name: "Rückstoß", icon: "knockback", desc: "Schiebt alle Einheiten einer gegnerischen Nah- oder Fernkampfreihe eine Reihe nach hinten (nicht auf geschützte Reihen)." },
	toussaint_wine: { name: "Toussaint-Wein", icon: "toussaint_wine", desc: "Auf Nah- oder Fernkampfreihe: +2 Stärke für alle Einheiten der Reihe. Max. 1 pro Reihe." },
	bank: { name: "Bank", icon: "bank", desc: "Ziehe eine Karte aus deinem Deck." },
	witch_hunt: { name: "Hexenjagd", icon: "witch_hunt", desc: "Vernichtet die schwächste(n) Einheit(en) der gegenüberliegenden gegnerischen Reihe." },
	whorshipper: { name: "Anbeter", icon: "whorshipper", desc: "+1 Stärke für alle eigenen angebeteten Einheiten." },
	whorshipped: { name: "Angebetet", icon: "whorshipped", desc: "Erhält +1 Stärke für jeden eigenen Anbeter auf dem Feld." },
	inspire: { name: "Inspirieren", icon: "inspire", desc: "Alle eigenen Einheiten mit „Inspirieren“ übernehmen die höchste Grundstärke unter ihnen (Wetter wirkt weiterhin)." },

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
	queen_calanthe: { leader: true, desc: "Spiele eine Einheit aus deiner Hand und ziehe danach eine Karte." },
	fake_ciri: { leader: true, desc: "Wirf eine Karte ab und ziehe 2 Karten." },
	radovid_stern: { leader: true, desc: "Wirf 2 Karten ab und ziehe 1 Karte deiner Wahl aus deinem Deck." },
	radovid_ruthless: { leader: true, desc: "Versengen-Effekte sind für den Rest der Runde aufgehoben." },
	vilgefortz_magician_kovir: { leader: true, passive: true, desc: "Passiv: Halbiert die Stärke aller Spione (für beide Spieler)." },
	cosimo_malaspina: { leader: true, desc: "Vernichtet die stärkste(n) gegnerische(n) Nahkampfeinheit(en), wenn die Reihe 10+ Stärke hat." },
	alzur_maker: { leader: true, desc: "Vernichte eine eigene Einheit und beschwöre einen Koshchey." },
	vilgefortz_sorcerer: { leader: true, desc: "Entfernt alle Wettereffekte vom Spielfeld." },
	anna_henrietta_duchess: { leader: true, desc: "Zerstört ein Kommandantenhorn in einer gegnerischen Reihe deiner Wahl." },
	anna_henrietta_ladyship: { leader: true, desc: "Belebe eine Einheit aus deinem Friedhof wieder und spiele sie sofort." },
	anna_henrietta_grace: { leader: true, desc: "Köder-Effekte sind für den Rest der Runde aufgehoben." },
	meve_princess: { leader: true, desc: "Wähle eine gegnerische Reihe mit 10+ Stärke: Ihre stärkste(n) Einheit(en) werden vernichtet." },
	meve_white_queen: { leader: true, passive: true, desc: "Passiv: Sanitäter beleben 2 Einheiten statt einer wieder (für beide Spieler)." },
	carlo_varese: { leader: true, desc: "Wähle eine gegnerische Reihe mit 10+ Stärke: Ihre stärkste(n) Einheit(en) werden vernichtet." },
	francis_bedlam: { leader: true, desc: "Schickt alle Spione auf dem Feld (beider Seiten) in den Friedhof." },
	cyprian_wiley: { leader: true, desc: "Holt die schwächste(n) Nahkampfeinheit(en) des Gegners auf deine Seite." },
	gudrun_bjornsdottir: { leader: true, desc: "Beschwört Flyndrs Mannschaft in deine Nahkampfreihe." },
	cyrus_hemmelfart: { leader: true, desc: "Lege Dimeritium-Fesseln (Sperre) auf eine gegnerische Reihe deiner Wahl." },
	azar_javed: { leader: true, desc: "Vernichtet den schwächsten gegnerischen Helden auf dem Feld." },
	zerrikanterment: { leader: true, passive: true, desc: "Passiv: Der Bonus durch Anbeter wird verdoppelt." },
	baal_zebuth: { leader: true, desc: "Wähle 2 Karten aus dem Friedhof des Gegners und mische sie zurück in sein Deck." },
	rarog: { leader: true, desc: "Nimm eine zufällige Karte aus deinem Friedhof auf die Hand, der Rest wird ins Deck gemischt." }
};

var ROW_NAMES = { close: "Nahkampf", ranged: "Fernkampf", siege: "Belagerung", agile: "Nah-/Fernkampf", agile_cr: "Nah-/Fernkampf", agile_cs: "Nah-/Belagerung", agile_rs: "Fern-/Belagerung", agile_crs: "Alle Reihen", weather: "Wetter", leader: "Anführer", "": "Spezial" };

var FACTIONS = {
	realms: { name: "Nördliche Königreiche", short: "Nördliche Königreiche", color: "#3b6fb6", passive: "Ziehe eine Karte, wenn du eine Runde gewinnst." },
	nilfgaard: { name: "Kaiserreich Nilfgaard", short: "Nilfgaard", color: "#c9a227", passive: "Gewinnt jede Runde, die unentschieden endet." },
	monsters: { name: "Monster", short: "Monster", color: "#b3312c", passive: "Nach jeder Runde bleibt eine zufällige eigene Einheit liegen." },
	scoiatael: { name: "Scoia'tael", short: "Scoia'tael", color: "#3f8a3a", passive: "Du entscheidest, wer den ersten Zug macht." },
	skellige: { name: "Skellige", short: "Skellige", color: "#6b4aa8", passive: "Zu Beginn der 3. Runde kommen 2 zufällige Einheiten aus deinem Friedhof aufs Feld." },
	witcher_universe: { name: "Hexer-Universum", short: "Hexer", color: "#8a8f98", passive: "Einmal pro Runde darfst du einen Zug aussetzen (ohne zu passen).", active: true },
	toussaint: { name: "Toussaint", short: "Toussaint", color: "#b8457a", passive: "Ziehe eine Karte, wenn du eine Runde verlierst." },
	lyria_rivia: { name: "Lyria & Rivia", short: "Lyria & Rivia", color: "#c0602a", passive: "Einmal pro Spiel: Moralschub (+1) auf eine eigene Reihe deiner Wahl.", active: true },
	syndicate: { name: "Syndikat", short: "Syndikat", color: "#2f8f8a", passive: "Startet mit dem Helden Sigi Reuven auf dem Feld." },
	zerrikania: { name: "Zerrikanien", short: "Zerrikanien", color: "#d08a1f", passive: "Verlierst du eine Runde, belebst du eine Einheit deiner Wahl aus dem Friedhof wieder." }
};
var FACTION_ORDER = ["realms", "nilfgaard", "monsters", "scoiatael", "skellige", "witcher_universe", "toussaint", "lyria_rivia", "syndicate", "zerrikania"];

// ---------------------------------------------------------------------------------------------
// Novigrad Tavern Version (Regeln von Gwent Classic v5.0): Ergänzungen und abweichende Texte.
// Die Engine blendet diese Einträge beim Wechsel in den Modus ein (GwentEngine.useEdition).
var ABILITIES_NT = {
	agile: { name: "Beweglich (Nah/Fern)", icon: "agile", desc: "Kann in die Nahkampf- oder die Fernkampfreihe gelegt werden." },
	agile_cr: { name: "Beweglich (Nah/Fern)", icon: "agile", desc: "Kann in die Nahkampf- oder die Fernkampfreihe gelegt werden." },
	agile_cs: { name: "Beweglich (Nah/Belagerung)", icon: "agile", desc: "Kann in die Nahkampf- oder die Belagerungsreihe gelegt werden." },
	agile_rs: { name: "Beweglich (Fern/Belagerung)", icon: "agile", desc: "Kann in die Fernkampf- oder die Belagerungsreihe gelegt werden." },
	agile_crs: { name: "Beweglich (alle Reihen)", icon: "agile", desc: "Kann in jede Kampfreihe gelegt werden." },
	hero: { name: "Held", icon: null, desc: "Wird von keiner Spezialkarte, keinem Wetter und keiner Fähigkeit beeinflusst (außer sie entziehen den Heldenstatus)." },
	clear: { name: "Klares Wetter", icon: null, desc: "Entfernt alle Wettereffekte vom Spielfeld." },
	frost: { name: "Klirrender Frost", icon: null, desc: "Setzt die Stärke aller Nahkampfeinheiten beider Spieler auf 1. Trägt eine Einheit diese Fähigkeit, spielt sie die passende Wetterkarte aus deinem Deck." },
	storm: { name: "Skellige-Sturm", icon: null, desc: "Wähle: Nah- und Fernkampfreihe oder Fern- und Belagerungsreihe beider Spieler werden auf 1 gesetzt." },
	white_frost: { name: "Weißer Frost", icon: null, desc: "Setzt die Stärke aller Einheiten in den 2 angegebenen Reihen beider Spieler auf 1." },
	sandstorm: { name: "Sandsturm", icon: null, desc: "Setzt die Stärke aller Nah- und Fernkampfeinheiten beider Spieler auf 1." },
	sandstorm_immunity: { name: "Sandsturm-Immunität", icon: "sandstorm_immunity", desc: "Sandsturm wirkt nicht auf diese Einheit." },
	spider_web: { name: "Riesenspinnennetze", icon: null, desc: "Setzt die Stärke aller Nahkampfeinheiten beider Spieler auf 1." },
	tse_tse: { name: "Tsetsefliegen", icon: null, desc: "Setzt die Stärke aller Fernkampfeinheiten beider Spieler auf 1." },
	dragon_wrath: { name: "Drachenzorn", icon: null, desc: "Setzt die Stärke aller Belagerungseinheiten beider Spieler auf 1." },
	fog_summoning: { name: "Nebelruf", icon: "fog_summoning", desc: "Wird „Undurchdringlicher Nebel“ gespielt, kommt diese Karte aus Deck oder Friedhof aufs Feld. Nebel wirkt nicht auf sie." },
	adaptive: { name: "Anpassungsfähig", icon: "adaptive", desc: "Unter Wettereinfluss beträgt die Stärke 2 statt 1." },
	toussaint_wine: { name: "Toussaint-Wein", icon: "toussaint_wine", desc: "Auf Nah- oder Fernkampfreihe: +3 Stärke für alle Einheiten der Reihe. Max. 1 pro Reihe." },
	witch_hunt: { name: "Hexenjagd", icon: "witch_hunt", desc: "Vernichtet die schwächste Einheit der gegenüberliegenden gegnerischen Reihe (bei Gleichstand wählst du)." },
	cull: { name: "Auslese", icon: "cull", desc: "Vernichtet die schwächste(n) Einheit(en) auf dem gesamten Spielfeld (keine Helden, keine geschützten Reihen)." },
	comrade: { name: "Kamerad", icon: "comrade", desc: "Schützt eine eigene Einheit einmal vor der Vernichtung – auf Wunsch zusätzlich sich selbst." },
	invoke: { name: "Anrufung", icon: "invoke", desc: "Ruft eine der zugehörigen Karten aus deinem Deck aufs Feld." },
	emissary: { name: "Gesandter", icon: "emissary", desc: "Wird auf die Seite des Gegners gelegt. Ziehe 1 Karte – oder sieh dir die obersten 4 Karten deines Decks an und lege beliebige davon unter das Deck." },
	necrophage: { name: "Nekrophage", icon: "necrophage", desc: "Mische bis zu 2 Einheiten aus deinem Friedhof zurück in dein Deck." },
	goetia: { name: "Goetia", icon: "goetia", desc: "Nimm eine Karte deiner Wahl aus dem Deck auf die Hand und mische danach eine Handkarte ins Deck." },
	ambush: { name: "Hinterhalt", icon: "ambush", desc: "Spielt der Gegner eine Einheit in die gegenüberliegende Reihe, ziehst du 2 Karten und diese Karte kommt in den Friedhof." },
	skellige_fleet: { name: "Skellige-Flotte", icon: "skellige_fleet", desc: "Ziehe sofort 1 Karte – oder 2 Karten am Ende der Runde (max. 3 Karten pro Runde)." },
	royal_decree: { name: "Königlicher Erlass", icon: "royal_decree", desc: "Nutze die Fähigkeit deines Anführers (auch wenn sie schon verbraucht ist)." },
	summon_one_of: { name: "Herbeirufen", icon: "summon_one_of", desc: "Ruft eine der zugehörigen Karten aus Deck, Hand oder Friedhof aufs Feld." },
	immortal: { name: "Unsterblich", icon: "immortal", desc: "Bleibt 2 Runden auf dem Feld und kann nicht durch Fähigkeiten vernichtet werden." },
	monster_toussaint: { name: "Monster von Toussaint", icon: "monster_toussaint", desc: "Ab dem nächsten Zug kannst du statt einer Karte diese Einheit in ihre stärkere Gestalt verwandeln (Fraktionsfähigkeit)." },
	aerondight: { name: "Aerondight", icon: "aerondight", desc: "Deine Einheit mit der höchsten Grundstärke wechselt in die Belagerungsreihe – dort wird ihre Stärke verdreifacht." },
	bait: { name: "Köder (Bindung)", icon: "bait", desc: "Spiele sofort eine Karte mit „Enge Bindung“ aus deinem Deck." },
	soothsayer: { name: "Wahrsagerin", icon: "soothsayer", desc: "Jede Wahrsagerin auf deiner Seite lässt dich durch die Velen-Fähigkeit eine Karte mehr ziehen." },
	curse: { name: "Fluch", icon: "curse", desc: "Auf eine beliebige Reihe legen: Die nächste dort gespielte Einheit (kein Held) wird vernichtet – ihre Fähigkeiten wirken nicht." },
	door: { name: "Dimensionstor", icon: "door", desc: "Solange es offen ist, wird am Ende deines Zuges die oberste Deckkarte aufgedeckt: Passt sie in die Reihe des Tors, wird sie dort gespielt, sonst zurückgemischt. Spezialkarten darfst du spielen." },
	door_o: { name: "Navigator", icon: "door_o", desc: "Öffnet das Dimensionstor seiner Reihe, wenn noch keines offen ist. Verlässt der letzte Navigator die Reihe, schließt es sich." },
	sage: { name: "Weiser", icon: "sage", desc: "Sieh dir die obersten 4 Karten deines Decks an und lege beliebige davon unter das Deck." },
	zirael: { name: "Zireael", icon: "zirael", desc: "Decke 5 Karten deines Decks auf, nimm bis zu 2 davon auf die Hand und mische den Rest zurück." },
	naglfar: { name: "Naglfar", icon: "naglfar", desc: "Spiele sofort bis zu 2 Karten mit „Naglfar“ im Namen aus deinem Deck." },
	omen: { name: "Omen", icon: "omen", desc: "Erzeugt eine Kopie von „Katze und Hund“ auf deiner Hand." },
	trade: { name: "Handel", icon: "trade", desc: "Nimm eine Einheit aus dem Deck des Gegners auf die Hand – dafür erhält er einen zufälligen Runenstein aus deinem Deck." },
	clairvoyance: { name: "Hellsicht", icon: "clairvoyance", desc: "Sieh dir die obersten 3 Karten deines Decks oder 3 zufällige Handkarten des Gegners an." },
	ofiri_envoy: { name: "Ofirischer Gesandter", icon: "ofiri_envoy", desc: "Wird auf die Seite des Gegners gelegt. Ziehe 2 Karten – eine davon darfst du aus dem Deck des Gegners ziehen." },
	rune_call: { name: "Runenschmied", icon: "rune_call", desc: "Nimm einen Runenstein deiner Wahl aus dem Deck auf die Hand." },
	wish1: { name: "Boshafter Wunsch I", icon: "wish1", desc: "Nimm 1 von 3 zufälligen gegnerischen Handkarten. Preis: Deine stärkste andere Einheit (Stärke ≥ 6, kein Held) wird vernichtet." },
	wish2: { name: "Boshafter Wunsch II", icon: "wish2", desc: "Nimm 1 der obersten 3 Karten deines Decks. Preis: Deine stärkste andere Einheit (Stärke ≥ 6, kein Held) wird vernichtet." },
	wish3: { name: "Boshafter Wunsch III", icon: "wish3", desc: "Vernichte eine gegnerische Einheit (kein Held). Preis: Deine stärkste andere Einheit (Stärke ≥ 7, kein Held) wird vernichtet." },
	doppler: { name: "Doppler", icon: "doppler", desc: "Wird zu einer Kopie (nur Stärke) einer gegnerischen Einheit aus der gegenüberliegenden Reihe." },
	decoration: { name: "Auszeichnung", icon: "decoration", desc: "Befördert eine eigene Einheit zum Helden." },
	chernobog: { name: "Tschernobog", icon: "chernobog", desc: "Verdoppelt die Stärke einer eigenen Nahkampfeinheit (kein Held)." },
	perun: { name: "Perun", icon: "perun", desc: "+5 Stärke für eine eigene Fernkampfeinheit (kein Held)." },
	svarog: { name: "Svarog", icon: "svarog", desc: "Setzt eine gegnerische Belagerungseinheit (kein Held) auf Stärke 1." },
	triglav: { name: "Triglav", icon: "triglav", desc: "Entzieht einem gegnerischen Helden den Heldenstatus." },
	veles: { name: "Veles", icon: "veles", desc: "Deine stärkste Einheit wechselt in die Belagerungsreihe – dort wird ihre Stärke verdoppelt." },
	morana: { name: "Morana", icon: "morana", desc: "Setzt eine gegnerische Nahkampfeinheit (kein Held) auf Stärke 1." },
	devana: { name: "Devana", icon: "devana", desc: "Setzt alle gegnerischen Fernkampfeinheiten (keine Helden) auf Stärke 2." },
	zoria: { name: "Zorja", icon: "zoria", desc: "Lässt die gegnerische Nahkampfreihe gefrieren (wie Klirrender Frost, nur beim Gegner)." },
	stribog: { name: "Stribog", icon: "stribog", desc: "Holt die schwächste(n) gegnerische(n) Fernkampfeinheit(en) auf deine Seite." },

	// Anführer (v5.0)
	foltest_king: { leader: true, desc: "Spiele sofort einen „Undurchdringlichen Nebel“ oder „Strömenden Regen“ aus deinem Deck." },
	emhyr_imperial: { leader: true, desc: "Nimm eine Einheit (kein Held) aus dem Friedhof des Gegners auf die Hand. Lege danach eine Handkarte unter dein Deck." },
	emhyr_emperor: { leader: true, desc: "Sieh dir 4 zufällige Handkarten des Gegners an und wähle eine – er muss sie in seinem nächsten Zug spielen (sofern er nicht passt)." },
	emhyr_whiteflame: { leader: true, passive: true, desc: "Passiv: Ziehst du durch Spione oder Gesandte, darfst du stattdessen aus dem Deck des Gegners ziehen (max. 3 Karten pro Partie)." },
	emhyr_relentless: { leader: true, desc: "Vernichte eine eigene Einheit oder einen eigenen Helden. Nimm danach einen Spion oder Gesandten aus deinem Deck auf die Hand." },
	emhyr_invader: { leader: true, desc: "Spiele aus dem Friedhof jedes Spielers eine Einheit oder einen Helden auf dessen Seite." },
	eredin_commander: { leader: true, desc: "Nimm bis zu 2 eigene Einheiten oder Helden vom Feld zurück auf die Hand." },
	francesca_daisy: { leader: true, passive: true, desc: "Passiv: Ziehe zu Spielbeginn 13 Karten und mische 2 davon zurück ins Deck." },
	francesca_pureblood: { leader: true, desc: "Verschiebe bis zu 3 gegnerische Einheiten oder Helden in andere gegnerische Reihen." },
	francesca_hope: { leader: true, desc: "Verschiebe bis zu 4 eigene Einheiten oder Helden in andere eigene Reihen." },
	crach_an_craite: { leader: true, desc: "Mischt die Friedhöfe beider Spieler zurück in ihre Decks – eine Karte deines Friedhofs darfst du behalten." },
	king_bran: { leader: true, desc: "Einmal pro Partie zu Beginn einer Runde: Nimm einen Skellige-Sturm aus dem Deck auf die Hand. In dieser Runde wirkt Wetter auf deine Einheiten nur halb." },
	birna: { leader: true, desc: "Nimm eine Karte mit Mardroeme oder Berserker aus dem Deck: Einheiten werden sofort gespielt, Spezialkarten kommen auf die Hand." },
	madman_lugos: { leader: true, desc: "Einmal pro Partie zu Beginn einer Runde: Der Gegner zeigt dir 2 zufällige Handkarten – eine davon muss er abwerfen." },
	holger_blakhand: { leader: true, desc: "Setze die Stärke einer Einheit (kein Held) auf einen Wert von 0 bis 10 – bis Rundenende. 2 Einsätze pro Partie." },
	radovid_king_redania: { leader: true, desc: "Decke 3 Einheiten deines Decks auf (keine Spione/Gesandten), spiele eine davon sofort und mische die anderen zurück." },
	radovid_mad_king: { leader: true, desc: "Vernichte die stärkste Karte auf dem Feld (Einheit oder Held). Bei Gleichstand wählst du eine." },
	radovid_strategist: { leader: true, desc: "Nimm einen eigenen Helden vom Feld zurück auf die Hand." },
	anna_henrietta_duchess: { leader: true, desc: "Spiele sofort einen Helden aus deinem Friedhof." },
	anna_henrietta_ladyship: { leader: true, desc: "Verwandle ein Toussaint-Monster in zweiter Gestalt zurück in seine schwächere Form (später erneut verwandelbar)." },
	anna_henrietta_little_weasel: { leader: true, desc: "Entziehe einem gegnerischen Helden den Heldenstatus." },
	lady_wood_whispess: { leader: true, desc: "Nimm bis zu 3 Einheiten aus deinem Friedhof auf die Hand, die in dieser Runde vernichtet wurden." },
	lady_wood_brewess: { leader: true, passive: true, desc: "Passiv: Löst die Velen-Fähigkeit aus, deckst du 2 Karten auf – eine spielst du sofort, die andere wird zurückgemischt." },
	lady_wood_weavess: { leader: true, desc: "Spiele sofort einen Fluch aus deinem Deck." },
	ghost_tree: { leader: true, desc: "Vernichte die schwächste Einheit auf dem Feld (beliebiger Spieler). Bei Gleichstand wählst du." },
	auberon_king: { leader: true, desc: "Nimm beliebig viele Navigatoren aus Deck oder Friedhof auf die Hand und mische dafür gleich viele Handkarten ins Deck." },
	winter_queen: { leader: true, desc: "Spiele sofort eine Spezialkarte aus deinem Deck." },
	caranthir_navigator: { leader: true, passive: true, desc: "Passiv: Du kannst zwei Dimensionstore gleichzeitig öffnen." },
	imlerith_general: { leader: true, passive: true, desc: "Passiv: Deine Navigatoren können nicht vernichtet werden." },
	cyrus_hemmelfart1: { leader: true, desc: "Spiele einen Inquisitionsscheiterhaufen (Hexenjagd) in eine Nah- oder Fernkampfreihe." },
	nibras: { leader: true, desc: "Decke 3 Einheiten deines Decks auf (keine Spione/Gesandten), spiele eine davon sofort und mische die anderen zurück." },
	ofir_aamad: { leader: true, passive: true, desc: "Passiv: Für jede gezogene Karte erhältst du +1 Gesamtstärke in dieser Runde." },
	nibras_gale: { leader: true, desc: "Sieh dir die obersten 3 Karten des gegnerischen Decks an: Eine nimmst du auf die Hand, die anderen kommen in seinen Friedhof." },
	ofir_aamad_crown: { leader: true, passive: true, desc: "Passiv: Du beginnst die Partie mit dem Ofirischen Prinzen auf dem Feld." },
	novigrad_sigismund: { leader: true, passive: true, desc: "Passiv: Einmal pro Partie wird die erste Vernichtung einer eigenen Einheit verhindert." },
	novigrad_sigismund2: { leader: true, passive: true, desc: "Passiv: Legt dir der Gegner einen Spion, ziehst du 1 Karte." }
};
var FACTIONS_NT = {
	realms: { passive: "Ziehe eine Karte, wenn du eine Runde verlierst." },
	monsters: { passive: "Einmal pro Partie darfst du am Rundenende eine eigene Einheit vom Feld zurück auf die Hand nehmen." },
	scoiatael: { passive: "Du entscheidest in jeder Runde, wer beginnt." },
	toussaint: { passive: "Tausche zu Spielbeginn 3 statt 2 Karten. Statt eine Karte zu spielen, kannst du ein Toussaint-Monster verwandeln.", active: true },
	redania: { name: "Redanien", short: "Redanien", color: "#b02a2a", passive: "Einmal pro Partie darfst du einen Zug aussetzen (ohne zu passen).", active: true },
	velen: { name: "Velen", short: "Velen", color: "#6e7b3a", passive: "Wird eine Einheit vernichtet, ziehst du am Ende deines Zuges eine Karte (+1 je Wahrsagerin)." },
	wild_hunt: { name: "Wilde Jagd", short: "Wilde Jagd", color: "#4a7fa8", passive: "Startet mit 11 Handkarten. Ab Runde 2 wählst du jede Runde einen neuen Anführer. Navigatoren öffnen Dimensionstore." },
	ofir: { name: "Ofir", short: "Ofir", color: "#d4a63a", passive: "Einmal pro Partie: Spiele eine Wetterkarte deiner Wahl aus deinem Deck.", active: true },
	novigrad: { name: "Freie Stadt Novigrad", short: "Novigrad", color: "#7a5c3a", passive: "Du darfst zu Spielbeginn 3 statt 2 Karten tauschen." }
};
var FACTION_ORDER_NT = ["realms", "nilfgaard", "monsters", "scoiatael", "skellige", "redania", "toussaint", "velen", "wild_hunt", "witcher_universe", "lyria_rivia", "syndicate", "zerrikania", "ofir", "novigrad"];

// ---------------------------------------------------------------------------------------------
// Classic Plus: Texte für die datengesteuerten Effekte (Feld „px“ der Karten)
var ABILITIES_PLUS = {
	fullmoon: { name: "Vollmond", icon: "morale", desc: "Auf eine eigene Reihe gelegt: Bestien in dieser Reihe erhalten +3." },
	toussaint_wine: { name: "Mahakam-Met", icon: "toussaint_wine", desc: "Auf Nah- oder Fernkampfreihe: +3 Stärke für alle Einheiten der Reihe. Max. 1 pro Reihe." },
	resilience: { name: "Widerstandskraft", icon: "resilience", desc: "Bleibt für die nächste Runde liegen, wenn eine andere eigene Einheit ebenfalls Widerstandskraft hat." }
};
var FACTIONS_PLUS = (function () {
	const t = "Keine Fraktionsfähigkeit – in Classic Plus entscheiden Anführer und Archetypen.";
	const o = {};
	for (const f of ["realms", "nilfgaard", "monsters", "scoiatael", "skellige", "syndicate"]) o[f] = { passive: t };
	return o;
})();
ABILITIES_PLUS.px_leader = { leader: true, desc: "" };
var PX_TAGS = { soldier: "Soldaten", machine: "Belagerungsmaschinen", crew: "Mannschaften", knight: "Ritter", elf: "Elfen", dwarf: "Zwerge", nekker: "Nekker", beast: "Bestien", wildhunt: "Einheiten der Wilden Jagd", insect: "Insektoiden", fire: "Einheiten des Ewigen Feuers", gang: "Bandenmitglieder", mutant: "Mutanten", veteran: "Veteranen", warrior: "Krieger", ship: "Schiffe", mage: "Magier", alchemy: "Alchemisten", dryad: "Dryaden" };
var PX_TRIG = { deploy: "Einsatz", death: "Todeswunsch", discard: "Abgeworfen", aura: "Dauerhaft", special: "Zauberkunde", play: "Effekt", turnEnd: "Zugende", roundEnd: "Rundenende", pass: "Beim Passen", use: "Anführerfähigkeit", hurt: "Wut", moved: "Bewegt", journey: "Reise" };
var PX_ICON = { boost: "morale", damage: "scorch_combat", armor: "shield", armorToPower: "morale", draw: "bank", discard: "necrophage", revive: "medic", reviveSelf: "medic", summon: "muster", spawn: "muster", consume: "goetia", lock: "lock", coins: "trade", pay: "trade", reload: "invoke", weather: "frost", move: "knockback", special: "royal_decree", kill: "scorch", steal: "seize", horn: "horn", clearWeather: "clear", scorchRow: "scorch_combat", recall: "medic", stealGrave: "seize", cycle: "bank", tutor: "royal_decree", recast: "royal_decree", sacrificeStrike: "scorch", poison: "curse", venom: "curse", cleanse: "medic", drawPer: "spy", sacrifice: "necrophage", armorBonus: "shield", tagAura: "inspire", selfPer: "whorshipped", weatherLord: "frost", shift: "knockback", wander: "knockback", pull: "frost", regicide: "scorch" };
function pxCardName(key) { const E = (typeof window !== "undefined" ? window : globalThis).GwentEngine; const d = E && E.DEFS[key]; return d ? "„" + d.name + "“" : key; }
function pxText(e) {
	const tag = e.tag ? (PX_TAGS[e.tag] || e.tag) : null;
	const own = tag ? "eigenen " + tag : "eigenen Einheiten";
	const zone = { hand: " auf deiner Hand", deck: " in deinem Deck", grave: " in deinem Friedhof", hdg: " auf der Hand, im Deck und im Friedhof", hd: " auf der Hand und im Deck", hg: " auf der Hand und im Friedhof", every: " auf dem Feld, auf der Hand und im Deck" }[e.z] || "";
	const k = e.k || 1;
	const mx = e.max ? " (max. " + e.max + ")" : "";
	switch (e.fx) {
		case "boost":
			if (e.t === "self") return "+" + e.n + " Grundstärke für diese Karte" + (e.perm ? " – bleibt dauerhaft, auch im Friedhof." : ".");
			if (e.t === "pick") return "+" + e.n + " für eine " + (tag ? "eigene Einheit (" + tag + ")" : "eigene Einheit") + " deiner Wahl" + zone + ".";
			if (e.t === "rand") return "+" + e.n + " für " + (k === 1 ? "eine zufällige" : k + " zufällige") + " " + (tag ? tag.replace(/en$/, "") : "eigene Einheit" + (k > 1 ? "en" : "")) + zone + ".";
			if (e.t === "row") return "+" + e.n + " für alle anderen " + own + " in dieser Reihe.";
			return "+" + e.n + " für alle " + (zone ? own + zone : "anderen " + own + " auf dem Feld") + (e.z && e.z !== "board" ? " (dauerhaft)" : "") + ".";
		case "damage": {
			if (e.kPer === "spies") return e.n + " Schaden an eine zufällige gegnerische Einheit – je eigenem Spion oder Gesandten auf der gegnerischen Seite.";
			const who = { pick: "einer gegnerischen Einheit deiner Wahl", rand: k === 1 ? "einer zufälligen gegnerischen Einheit" : k + "× einer zufälligen gegnerischen Einheit", strongest: "der stärksten gegnerischen Einheit", row: "allen gegnerischen Einheiten in der gegenüberliegenden Reihe", weather: "allen gegnerischen Einheiten in Reihen mit Wetter" }[e.t] || "allen gegnerischen Einheiten";
			if (e.t === "strongest") return e.n + " Schaden an die stärkste gegnerische Einheit.";
			return e.n + " Schaden " + (e.t === "rand" && k > 1 ? "an " + k + " zufällige gegnerische Einheiten" : "an " + who.replace(/^einer zufälligen/, "eine zufällige").replace(/^einer gegnerischen/, "eine gegnerische").replace(/^der /, "die ").replace(/^allen /, "alle ")) + ".";
		}
		case "armor": return e.t === "self" ? "Erhält " + e.n + " Rüstung." : (e.t === "pick" ? "Eine eigene Einheit deiner Wahl" : e.t === "row" ? "Alle " + own + " in dieser Reihe erhalten" : "Alle " + own + " erhalten").replace(/deiner Wahl$/, "deiner Wahl erhält") + " " + e.n + " Rüstung.";
		case "armorToPower": return "Die Rüstung aller eigenen Einheiten wird in Stärke umgewandelt.";
		case "draw": return "Ziehe " + e.n + " Karte" + (e.n > 1 ? "n" : "") + ".";
		case "discard": if (e.t === "pick") return "Wirf bis zu " + e.n + " Karten deiner Wahl aus deinem Deck ab (löst „Abgeworfen“ aus).";
			return e.from === "hand" ? "Wirf " + e.n + " Handkarte" + (e.n > 1 ? "n" : "") + " ab (löst „Abgeworfen“ aus)." : "Wirf die obersten " + e.n + " Karten deines Decks ab (löst „Abgeworfen“ aus).";
		case "revive": return "Belebe " + (e.t === "rand" ? "eine zufällige" : "eine") + " Einheit" + (tag ? " (" + tag + ")" : "") + " (kein Held) aus deinem Friedhof wieder.";
		case "reviveSelf": return "Kommt sofort aus dem Friedhof aufs Feld.";
		case "summon": return "Ruft " + (e.n > 1 ? "bis zu " + e.n + "× " : "") + pxCardName(e.key) + " aus Deck oder Hand aufs Feld.";
		case "spawn": return "Beschwört " + (k > 1 ? k + "× " : "") + pxCardName(e.key) + ".";
		case "consume": return e.from === "grave" ? "Verschlingt eine Einheit aus deinem Friedhof (sie wird verbannt) und erhält ihre Grundstärke" + (e.opt ? " (optional)" : "") + "." : "Verschlingt eine andere eigene Einheit auf dem Feld (löst ihren Todeswunsch aus) und erhält ihre Stärke" + (e.opt ? " (optional)" : "") + ".";
		case "lock": return "Sperrt eine gegnerische Einheit – ihre Fähigkeiten wirken nicht mehr.";
		case "coins": return "Erhalte " + e.n + " Kronen.";
		case "pay": return "Du kannst " + e.cost + " Kronen zahlen: " + [].concat(e.then || []).map(pxText).join(" ");
		case "reload": return e.t === "pick" ? "Nachladen: Eine eigene Belagerungsmaschine deiner Wahl löst ihren Einsatz erneut aus." : "Nachladen: Alle eigenen Belagerungsmaschinen lösen ihren Einsatz erneut aus.";
		case "weather": if (e.type === "pick") return "Spiele eine Wetterkarte deiner Wahl aus deinem Deck.";
			return "Spielt " + ({ frost: "Klirrenden Frost", fog: "Undurchdringlichen Nebel", rain: "Strömenden Regen" }[e.type] || "eine Wetterkarte") + " aus deinem Deck.";
		case "shift": return ((e.n || 1) > 1 ? "Verschiebe bis zu " + e.n + " andere eigene Einheiten" : "Verschiebe eine andere eigene Einheit") + " (auch Helden) in eine andere Reihe.";
		case "wander": return "Diese Karte wandert eine Reihe weiter: Nahkampf → Fernkampf → Belagerung → Fernkampf → Nahkampf …";
		case "pull": return "Ziehe " + ((e.n || 1) > 1 ? "bis zu " + e.n + " gegnerische Einheiten" : "eine gegnerische Einheit") + " (kein Held) in eine Reihe auf ihrer Seite, auf der Wetter liegt.";
		case "regicide": return "Königsmörder: Der Gegner verliert seine Anführerfähigkeit. Hat er sie schon benutzt, erhält stattdessen die stärkste gegnerische Einheit Gift " + (e.n || 3) + ".";
		case "move": return ((e.n || 1) > 1 ? "Verschiebe bis zu " + e.n + " gegnerische Einheiten" : "Verschiebe eine gegnerische Einheit") + " in eine andere Reihe.";
		case "special": return "Spiele eine Spezialkarte deiner Wahl aus deinem Deck.";
		case "poison": {
			const who = { pick: "eine gegnerische Einheit deiner Wahl", rand: (e.k || 1) === 1 ? "eine zufällige gegnerische Einheit" : (e.k) + " zufällige gegnerische Einheiten", strongest: "die stärkste gegnerische Einheit", row: "alle gegnerischen Einheiten in der gegenüberliegenden Reihe" }[e.t] || "alle gegnerischen Einheiten";
			return "Vergiftet " + who + (e.n > 1 ? " (" + e.n + " Giftstufen)" : "") + ". Gift: am Ende jedes Zuges ihres Besitzers −1 je Stufe.";
		}
		case "horn": return "Kommandantenhorn auf deine " + ["Nahkampf", "Fernkampf", "Belagerungs"][e.r] + "reihe (wirkungslos, wenn dort schon eines liegt).";
		case "clearWeather": return "Entfernt alle Wettereffekte.";
		case "scorchRow": return "Vernichtet die stärkste(n) Einheit(en) " + (e.r === undefined ? "einer gegnerischen Reihe deiner Wahl" : "der gegnerischen " + ["Nahkampf", "Fernkampf", "Belagerungs"][e.r] + "reihe") + ", wenn die Reihe 10 oder mehr Stärke hat.";
		case "recall": return "Nimm eine Einheit (kein Held) aus deinem Friedhof auf die Hand.";
		case "stealGrave": return "Nimm eine Einheit (kein Held) aus dem Friedhof des Gegners auf deine Hand.";
		case "cycle": return "Ziehe " + (e.n || 1) + " Karte" + ((e.n || 1) > 1 ? "n" : "") + " und lege danach " + (e.back || 1) + " Handkarte" + ((e.back || 1) > 1 ? "n" : "") + " unter dein Deck.";
		case "tutor": return "Nimm eine " + (e.type === "special" ? "Spezialkarte" : e.type === "weather" ? "Wetterkarte" : (tag ? "Karte (" + tag + ")" : "Karte")) + " deiner Wahl aus dem Deck auf die Hand.";
		case "recast": return "Spiele eine Spezialkarte aus deinem Friedhof erneut.";
		case "sacrificeStrike": return "Du kannst eine eigene Einheit (kein Held) opfern: Die stärkste gegnerische Einheit erleidet Schaden in Höhe ihrer Stärke.";
		case "venom": return "Alle vergifteten gegnerischen Einheiten erleiden sofort ihren Giftschaden" + (e.n > 1 ? " ×" + e.n : "") + ".";
		case "cleanse": return "Entfernt das Gift von allen eigenen Einheiten.";
		case "drawPer": return "Ziehe 1 Karte je eigenem Spion oder Gesandten auf der gegnerischen Seite" + mx + ".";
		case "sacrifice": return "Opfere eine eigene Einheit (kein Held) – ihr Todeswunsch wird ausgelöst.";
		case "kill": if (e.t === "strongest" && e.max) return "Vernichtet die stärkste gegnerische Einheit mit höchstens " + e.max + " Stärke (kein Held).";
			if (e.only) return "Vernichtet eine " + (e.only === "poisoned" ? "vergiftete" : "geschwächte") + " gegnerische Einheit" + (e.max ? " mit höchstens " + e.max + " Stärke" : "") + ".";
			return e.t === "strongest" ? "Vernichtet die stärkste gegnerische Einheit (kein Held)" + mx + "." : "Vernichtet eine gegnerische Einheit (kein Held)" + (e.max ? " mit höchstens " + e.max + " Stärke" : "") + ".";
		case "steal": return "Eine gegnerische Einheit" + (e.max ? " mit höchstens " + e.max + " Stärke" : "") + " wechselt auf deine Seite.";
		case "tagAura": return (e.on === "aura" && e.scope === "row" ? "Alle anderen " + own + " in dieser Reihe" : e.scope === "slot" ? "Alle " + own + " in dieser Reihe" : "Alle anderen " + own) + " erhalten +" + e.n + ".";
		case "selfPer": {
			const what = { spies: "eigenem Spion oder Gesandten beim Gegner", coins: "Krone in deinem Besitz", poisoned: "vergifteter gegnerischer Einheit", specials: "Spezial- oder Wetterkarte in deinem Friedhof", tag: "weiterer eigener Einheit" + (tag ? " (" + tag + ")" : ""), grave: (tag ? "Karte (" + tag + ")" : "Karte") + " in deinem Friedhof" }[e.what] || e.what;
			return "+" + e.n + " Stärke je " + what + mx + ".";
		}
		case "armorBonus": return (e.scope === "row" ? "Eigene Einheiten in dieser Reihe" : "Alle eigenen Einheiten") + " erhalten zusätzlich so viel Stärke, wie sie Rüstung haben.";
		case "weatherLord": return e.type === "any" ? "Immun gegen Wetter – liegt Wetter auf ihrer Reihe, erhält sie +" + e.n + "." : "Immun gegen Klirrenden Frost – liegt Frost auf ihrer Reihe, erhält sie +" + e.n + ".";
	}
	return "";
}
function pxEffects(d) {
	const out = [];
	if (d.armor) out.push({ icon: "shield", name: "Rüstung " + d.armor, desc: "Fängt " + d.armor + " Schaden ab, bevor die Stärke sinkt." });
	for (const e of d.px || []) {
		if (e.on === "special") { out.push({ icon: "royal_decree", name: PX_TRIG.special, desc: "Spielst du eine Spezial- oder Wetterkarte, erhält diese Karte auf der Hand oder im Deck dauerhaft +" + e.n + " Grundstärke." }); continue; }
		const pre = e.on === "moved" ? "Wird diese Karte in eine andere Reihe verschoben: " : e.on === "journey" ? "Ist diese Karte von der Nahkampf- in die Belagerungsreihe und zurück in die Nahkampfreihe gelangt: " : "";
		out.push({ icon: PX_ICON[e.fx] || "morale", name: PX_TRIG[e.on] || "Effekt", desc: pre + pxText(e) });
	}
	return out;
}
if (typeof module !== "undefined") module.exports = { ABILITIES, ROW_NAMES, FACTIONS, FACTION_ORDER, ABILITIES_NT, FACTIONS_NT, FACTION_ORDER_NT, ABILITIES_PLUS, FACTIONS_PLUS, pxText, pxEffects };
