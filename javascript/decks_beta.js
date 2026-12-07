"use strict";
// Starterdecks für den Modus „Gwent Beta“ (v0.9.24): 25–40 Karten, max. 4 Gold, 6 Silber, Bronze je 3×
const beta_premade_decks = [
	{ title: "Wilde Jagd & Frost", titleEn: "Wild Hunt & Frost", faction: "monsters", leader: "b200158",
		description: "Beißender Frost auf gegnerische Reihen – die Wilde Jagd trifft unter Frost doppelt so hart.", descriptionEn: "Biting Frost on enemy rows – the Wild Hunt hits twice as hard under Frost.",
		cards: [["b132102", 1], ["b132104", 1], ["b112106", 1], ["b112103", 1], ["b132214", 1], ["b132206", 1], ["b132207", 1], ["b132208", 1], ["b113309", 1], ["b113201", 1], ["b132309", 3], ["b132310", 2], ["b132402", 2], ["b113302", 2], ["b132303", 3], ["b132304", 3], ["b132212", 2]] },
	{ title: "Spione & Elite", titleEn: "Spies & Elite", faction: "nilfgaard", leader: "b200164",
		description: "Botschafter und Spione auf der gegnerischen Seite – die Impera-Brigade wächst mit jedem Spion.", descriptionEn: "Ambassadors and spies on the enemy side – the Impera Brigade grows with every spy.",
		cards: [["b162102", 1], ["b162107", 1], ["b163101", 1], ["b162105", 1], ["b162211", 1], ["b200041", 1], ["b162213", 1], ["b162206", 1], ["b162209", 1], ["b162204", 1], ["b162315", 3], ["b162312", 3], ["b162307", 3], ["b162313", 2], ["b162305", 3], ["b162318", 3], ["b162311", 3]] },
	{ title: "Maschinen & Besatzung", titleEn: "Machines & Crew", faction: "realms", leader: "b200170",
		description: "Kaedweni-Besatzung neben Belagerungsmaschinen – Crewed-Effekte feuern doppelt.", descriptionEn: "Kaedweni crew next to siege engines – Crewed effects fire twice.",
		cards: [["b122102", 1], ["b201621", 1], ["b201618", 1], ["b122103", 1], ["b201748", 1], ["b122204", 1], ["b122209", 1], ["b113201", 1], ["b123201", 1], ["b122208", 1], ["b122214", 3], ["b122302", 3], ["b122304", 3], ["b122309", 2], ["b200049", 3], ["b122316", 3], ["b200299", 2]] },
	{ title: "Elfen-Schwarm", titleEn: "Elf Swarm", faction: "scoiatael", leader: "b200165",
		description: "Viele Elfen, Vorhut-Verbesserungen und Überfälle von Morenn und Toruviel.", descriptionEn: "Many Elves, Vanguard boosts and ambushes by Morenn and Toruviel.",
		cards: [["b142103", 1], ["b142101", 1], ["b142104", 1], ["b142102", 1], ["b142211", 1], ["b142206", 1], ["b142204", 1], ["b142208", 1], ["b142209", 1], ["b113309", 1], ["b142309", 3], ["b142303", 3], ["b142310", 3], ["b201636", 2], ["b142305", 2], ["b201638", 1], ["b142316", 3], ["b142301", 2]] },
	{ title: "Abwerfen & Berserker", titleEn: "Discard & Berserkers", faction: "skellige", leader: "b200159",
		description: "Abgeworfene Raider kehren zurück, Langschiffe feuern bei jedem Abwurf, Berserker verwandeln sich in Bären.", descriptionEn: "Discarded Raiders return, Longships fire on every discard, Berserkers turn into bears.",
		cards: [["b152106", 1], ["b152103", 1], ["b200028", 1], ["b200104", 1], ["b152209", 1], ["b152213", 1], ["b152201", 1], ["b152203", 1], ["b201646", 1], ["b113201", 1], ["b152316", 3], ["b152314", 3], ["b200036", 3], ["b152301", 3], ["b152302", 3], ["b152303", 3], ["b152304", 2]] }
];
if (typeof window !== "undefined") window.beta_premade_decks = beta_premade_decks;
if (typeof globalThis !== "undefined") globalThis.beta_premade_decks = beta_premade_decks;
