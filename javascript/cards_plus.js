"use strict";
/*
 * Classic Plus – Kartenpool
 * Grundlage sind die klassischen Karten (default_cards) plus das Syndikat und ausgewählte Karten aus
 * Gwent Classic v5.0 (nt_card_dict). Gleiche Karten mit mehreren Bildvarianten sind zu einer Karte
 * zusammengefasst („3/3“). Bronze-Einheiten bis 3×, Helden 1×.
 *
 * px = datengesteuerte Effekte (siehe gwent.js → pxDo):
 *   on:  deploy (Einsatz) · death (Todeswunsch) · discard (Abgeworfen) · aura (dauerhaft) · special (Zauberkunde) · play (Spezialkarte)
 *   fx:  boost · damage · armor · armorToPower · draw · discard · revive · reviveSelf · summon · spawn · consume · lock
 *        coins · pay · reload · weather · move · special · kill · steal · tagAura · selfPer · weatherLord
 */
var plus_card_dict = (function () {
	const C = typeof default_cards !== "undefined" ? default_cards : {};
	const N = typeof nt_card_dict !== "undefined" ? nt_card_dict : {};
	const P = {};
	// Karte aus Klassisch (bzw. v5.0) übernehmen und anpassen; from = Quellschlüssel
	function take(key, over, from) {
		const src = C[from || key] || N[from || key];
		if (!src) throw new Error("Classic Plus: Quelle fehlt für " + (from || key));
		const raw = Object.assign({}, src, over || {});
		if (from && from !== key && raw.target === undefined) raw.target = "";
		if (from && from !== key && (src.target === key || src.target === from)) raw.target = "";
		P[key] = raw;
	}
	// Variante aus v5.0 bevorzugen
	function takeN(key, over, from) {
		const src = N[from || key] || C[from || key];
		if (!src) throw new Error("Classic Plus: Quelle fehlt für " + (from || key));
		P[key] = Object.assign({}, src, over || {});
	}
	// neue Karte: deck = Fraktion (bzw. "special realms" …), img = vorhandenes Bild
	function add(key, deck, row, strength, name, img, over) {
		P[key] = Object.assign({ name, deck, row, strength: String(strength), ability: "", filename: "", img, count: "1", quote: "" }, over || {});
	}
	const S = n => String(n);

	// ------------------------------------------------------------------ Neutral & Spezialkarten
	take("spe_decoy"); take("spe_horn"); take("spe_scorch");
	take("spe_frost"); take("spe_fog"); take("spe_rain", { count: "3" }); take("spe_clear", { count: "3" }); take("spe_storm");
	take("ntr_ciri"); take("ntr_geralt"); take("ntr_roach"); take("ntr_triss", { px: [{ on: "deploy", fx: "damage", t: "pick", n: 3 }] });
	take("ntr_yennefer"); take("ntr_mysterious_elf"); take("ntr_dandelion");
	take("ntr_emiel", { strength: "3", px: [{ on: "deploy", fx: "consume", from: "grave", opt: true }] });
	take("ntr_vesemir", { strength: "5", px: [{ on: "deploy", fx: "boost", t: "rand", n: 2 }] });
	take("ntr_villen"); take("ntr_zoltan", { strength: "4", ability: "comrade" });
	take("ntr_olgierd", { ability: "morale immortal", strength: "5" });
	take("ntr_gaunter_odimm"); take("ntr_gaunter_odimm_darkness");
	take("ntr_cow"); take("ntr_chort");
	add("ntr_swallow", "special", "", 0, "Swallow Potion", "witcher_universe_swallow_potion", { count: "2", px: [{ on: "play", fx: "boost", t: "pick", n: 5 }] });

	// ------------------------------------------------------------------ Nördliche Königreiche
	// Archetypen: Belagerungsmaschinen + Mannschaften · Rüstung & Ritter · Soldaten-Schwarm · Spione
	for (const k of ["nr_foltest_king", "nr_foltest_lord", "nr_foltest_siegemaster", "nr_foltest_steelforged", "nr_foltest_son_of_medell"]) take(k);
	take("nr_ballista", { strength: "4", count: "3", tags: "machine", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("nr_catapult", { count: "2", tags: "machine" }, "nr_catapult_1");
	take("nr_trebuchet", { strength: "4", count: "2", tags: "machine", px: [{ on: "deploy", fx: "damage", t: "rand", n: 2 }] });
	take("nr_siege_tower", { strength: "5", count: "2", tags: "machine", px: [{ on: "aura", fx: "tagAura", tag: "machine", scope: "board", n: 1 }] });
	take("nr_kaedwen_siege", { count: "3", tags: "crew", px: [{ on: "deploy", fx: "reload", t: "pick" }] });
	take("nr_banner_nurse", { tags: "crew" });
	take("nr_blue_stripes", { count: "3", tags: "soldier" }, "nr_blue_stripes_1");
	take("nr_poor_infantry", { strength: "2", count: "3", ability: "muster bond", tags: "soldier" }, "nr_poor_infantry_1");
	take("nr_redania", { strength: "3", count: "3", armor: 2, tags: "soldier", px: [{ on: "deploy", fx: "armor", t: "row", tag: "soldier", n: 1 }] });
	take("nr_crinfrid", { count: "3" }, "nr_crinfrid_1");
	take("nr_dethmold", { strength: "4", tags: "mage", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 2 }] });
	take("nr_keira", { strength: "4", tags: "mage", px: [{ on: "deploy", fx: "boost", t: "pick", n: 3 }] });
	take("nr_sabrina", { strength: "3", tags: "mage", px: [{ on: "deploy", fx: "damage", t: "pick", n: 3 }] });
	take("nr_sheala", { strength: "3", tags: "mage", px: [{ on: "deploy", fx: "damage", t: "row", n: 1 }] });
	take("nr_sheldon", { armor: 3 });
	take("nr_siegfried", { armor: 3, tags: "knight", px: [{ on: "deploy", fx: "armor", t: "all", tag: "knight", n: 1 }] });
	take("nr_ves", { strength: "4", tags: "soldier", px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "soldier", n: 1, max: 5 }] });
	take("nr_yarpen", { strength: "3", armor: 3, px: [{ on: "deploy", fx: "armor", t: "row", n: 1 }] });
	take("nr_stennis"); take("nr_dijkstra"); take("nr_thaler");
	take("nr_esterad"); take("nr_philippa", { px: [{ on: "deploy", fx: "damage", t: "rand", k: 3, n: 1 }] });
	take("nr_natalis", { px: [{ on: "deploy", fx: "boost", t: "all", tag: "soldier", n: 1 }] });
	take("nr_vernon", { strength: "8", px: [{ on: "aura", fx: "armorBonus", scope: "board" }] });
	add("pr_trebuchet", "realms", "siege", 5, "Reinforced Trebuchet", "realms_reinforced_trebuchet_1", { count: "2", armor: 2, tags: "machine", px: [{ on: "deploy", fx: "damage", t: "rand", k: 3, n: 1 }] });
	add("pr_battering_ram", "realms", "siege", 4, "Battering Ram", "realms_battering_ram", { count: "2", tags: "machine", px: [{ on: "deploy", fx: "damage", t: "pick", n: 3 }] });
	add("pr_carroballista", "realms", "siege", 5, "Reinforced Ballista", "realms_reinforced_ballista_1", { count: "2", armor: 2, tags: "machine", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	add("pr_sapper", "realms", "siege", 3, "Kaedweni Siege Support", "realms_kaedweni_siege_support_1", { count: "2", tags: "crew", px: [{ on: "deploy", fx: "reload", t: "pick" }] });
	add("pr_winch", "realms", "siege", 2, "Siege Winch", "lyria_rivia_winch", { count: "2", tags: "crew", px: [{ on: "deploy", fx: "boost", t: "all", tag: "machine", n: 2 }] });
	add("pr_redanian_knight", "realms", "close", 5, "Redanian Knight", "realms_redanian_knight", { count: "3", armor: 3, ability: "muster", tags: "knight" });
	add("pr_redanian_elite", "realms", "close", 6, "Redanian Elite", "realms_redanian_elite", { count: "2", armor: 2, tags: "knight", px: [{ on: "deploy", fx: "armor", t: "all", tag: "knight", n: 2 }] });
	add("pr_blacksmith", "realms", "siege", 3, "Smith of Vizima", "lyria_rivia_blacksmith", { count: "2", px: [{ on: "deploy", fx: "armor", t: "pick", n: 4 }] });
	add("pr_drummer", "realms", "close", 2, "Temerian Drummer", "realms_temerian_drummer", { count: "2", tags: "soldier", px: [{ on: "aura", fx: "tagAura", tag: "soldier", scope: "board", n: 1 }] });
	add("pr_temerian_infantry", "realms", "close", 3, "Temerian Infantry", "realms_temerian_soldier_1", { count: "3", ability: "muster", tags: "soldier" });
	add("pr_redanian_archer", "realms", "ranged", 4, "Redanian Archer", "realms_redanian_archer", { count: "3", tags: "soldier", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 1 }] });
	add("pr_heavy_cavalry", "realms", "close", 5, "Dun Banner Heavy Cavalry", "realms_dun_banner_heavy_cavalry_1", { count: "2", armor: 1, tags: "knight", px: [{ on: "aura", fx: "armorBonus", scope: "row" }] });
	add("pr_kaedweni_knight", "realms", "close", 6, "Kaedweni Knight", "realms_kaedweni_knight", { count: "2", armor: 2, tags: "knight", px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "knight", n: 1, max: 4 }] });
	add("pr_mantlet", "special realms", "", 0, "Mantlet", "special_mantlet", { count: "2", px: [{ on: "play", fx: "armor", t: "all", n: 2 }] });
	takeN("spe_royal_guards", { deck: "special realms", count: "1" });
	takeN("spe_royal_decree", { deck: "special realms", count: "1" });

	// ------------------------------------------------------------------ Nilfgaard
	// Archetypen: Spione · Soldaten-Disziplin · Handverstärkung (Alchemie) · Kontrolle/Sperre
	for (const k of ["ne_emhyr_imperial", "ne_emhyr_emperor", "ne_emhyr_whiteflame", "ne_emhyr_relentless", "ne_emhyr_invader_of_the_north"]) take(k);
	take("ne_impera_brigade", { strength: "4", count: "3", ability: "", tags: "soldier", px: [{ on: "aura", fx: "selfPer", what: "spies", n: 2, max: 4 }] }, "ne_impera_brigade_1");
	take("ne_nauzicaa", { count: "3", tags: "soldier" }, "ne_nauzicaa_1");
	take("ne_young_emissary", { count: "3", strength: "2", ability: "emissary" }, "ne_young_emissary_1");
	take("ne_black_archer", { count: "2", strength: "9", tags: "soldier" }, "ne_black_archer_1");
	take("ne_archer_support", { count: "2" });
	take("ne_albrich", { tags: "mage", px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", k: 2, n: 2 }] });
	take("ne_assire", { strength: "4", tags: "mage", px: [{ on: "deploy", fx: "boost", t: "all", z: "hand", n: 1 }] });
	take("ne_cahir", { strength: "5", px: [{ on: "deploy", fx: "damage", t: "pick", n: 3 }] });
	take("ne_cynthia", { px: [{ on: "aura", fx: "selfPer", what: "spies", n: 2, max: 3 }] });
	take("ne_fringilla", { strength: "5", tags: "mage", px: [{ on: "deploy", fx: "lock" }] });
	take("ne_heavy_zerri", { tags: "machine" });
	take("ne_zerri", { count: "2", tags: "machine", px: [{ on: "deploy", fx: "damage", t: "rand", n: 2 }] });
	take("ne_rotten", { tags: "machine", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 2 }] });
	take("ne_letho"); take("ne_menno"); take("ne_tibor");
	take("ne_moorvran", { strength: "8", px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", k: 2, n: 3 }] });
	take("ne_morteisen", { strength: "2", ability: "emissary" });
	take("ne_puttkammer", { px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", n: 3 }] });
	take("ne_rainfarn", { px: [{ on: "deploy", fx: "lock" }] });
	take("ne_renuald", { tags: "soldier" });
	take("ne_shilard"); take("ne_stefan");
	take("ne_vattier", { px: [{ on: "deploy", fx: "lock" }] });
	take("ne_siege_engineer", { tags: "machine" });
	take("ne_siege_support");
	take("ne_sweers", { px: [{ on: "aura", fx: "selfPer", what: "spies", n: 3, max: 3 }] });
	take("ne_vanhemar", { tags: "mage", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("ne_vreemde", { strength: "5", tags: "soldier", px: [{ on: "deploy", fx: "boost", t: "all", tag: "soldier", n: 1 }] });
	add("pn_alba_pikeman", "nilfgaard", "close", 3, "Alba Pikeman", "nilfgaard_alba_pikeman_1", { count: "3", ability: "muster", tags: "soldier" });
	add("pn_cataphract", "nilfgaard", "close", 7, "Ard Feainn Heavy Cavalry", "nilfgaard_ard_feainn_heavy_cavalry", { count: "2", tags: "soldier" });
	add("pn_officer", "nilfgaard", "close", 4, "Nausicaa Standard Bearer", "nilfgaard_nausicaa_standard_bearer", { count: "2", tags: "soldier", px: [{ on: "aura", fx: "tagAura", tag: "soldier", scope: "row", n: 1 }] });
	add("pn_envoy", "nilfgaard", "close", 5, "Imperial Emissary", "nilfgaard_emissary", { count: "2", ability: "emissary", strength: "3" });
	add("pn_rience", "nilfgaard", "ranged", 5, "Jan Calveit", "nilfgaard_jan_calveit", { ability: "hero", px: [{ on: "aura", fx: "selfPer", what: "spies", n: 2, max: 5 }] });
	add("pn_alchemist", "nilfgaard", "ranged", 3, "Imperial Practitioner", "nilfgaard_imperial_practitioner", { count: "2", tags: "mage", px: [{ on: "deploy", fx: "boost", t: "all", z: "hand", n: 1 }] });
	add("pn_enforcers", "nilfgaard", "close", 4, "Impera Enforcers", "nilfgaard_impera_enforcers", { count: "2", tags: "soldier", px: [{ on: "deploy", fx: "damage", t: "rand", kPer: "spies", n: 2 }] });
	add("pn_spotter", "nilfgaard", "ranged", 3, "Spotter", "nilfgaard_spotter", { count: "2", px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", n: 4 }] });
	add("pn_daerlan", "nilfgaard", "close", 5, "Daerlan Soldier", "nilfgaard_daerlan_soldier", { count: "3", tags: "soldier", px: [{ on: "deploy", fx: "boost", t: "rand", tag: "soldier", n: 1 }] });
	add("pn_golem", "nilfgaard", "siege", 6, "Imperial Golem", "nilfgaard_imperial_golem", { armor: 4, tags: "machine" });
	takeN("spe_dimeritium_shackles", { deck: "special nilfgaard", count: "2" });

	// ------------------------------------------------------------------ Monster
	// Archetypen: Verschlingen (Nekker/Ghule) · Todeswunsch · Frost der Wilden Jagd · Bestien & Vollmond / Schwarm
	for (const k of ["mo_eredin_commander", "mo_eredin_bringer_of_death", "mo_eredin_destroyer", "mo_eredin_king", "mo_eredin_the_treacherous"]) take(k);
	take("mo_nekker", { strength: "3", count: "3", tags: "nekker", px: [{ on: "death", fx: "boost", t: "all", z: "every", tag: "nekker", n: 1 }] });
	take("mo_ghoul", { strength: "3", count: "3", tags: "nekker", px: [{ on: "deploy", fx: "consume", from: "grave", opt: true }] });
	take("mo_arachas", { count: "3", tags: "insect" }); take("mo_arachas_behemoth", { tags: "insect" });
	take("mo_botchling"); add("mo_lubberkin", "monsters", "close", 7, "Lubberkin", "monsters_lubberkin", { count: "0" });
	take("mo_celaeno_harpy", { px: [{ on: "death", fx: "draw", n: 1 }] });
	take("mo_harpy", { count: "3", px: [{ on: "death", fx: "summon", key: "mo_harpy", n: 1 }] });
	take("mo_cockatrice", { strength: "3", px: [{ on: "deploy", fx: "consume", from: "board", opt: true }] });
	take("mo_witch_velen"); take("mo_witch_velen_1"); take("mo_witch_velen_2");
	take("mo_draug"); take("mo_imlerith", { tags: "wildhunt", px: [{ on: "deploy", fx: "weather", type: "frost" }] });
	take("mo_kayran", { tags: "beast" }); take("mo_leshen", { px: [{ on: "deploy", fx: "consume", from: "board", opt: true }] });
	take("mo_earth_elemental", { armor: 3 });
	take("mo_endrega", { strength: "3", count: "3", tags: "insect", px: [{ on: "death", fx: "damage", t: "rand", n: 2 }] });
	take("mo_fiend", { strength: "5", tags: "beast", px: [{ on: "deploy", fx: "consume", from: "board", opt: true }] });
	take("mo_fire_elemental", { strength: "5", px: [{ on: "death", fx: "damage", t: "rand", n: 4 }] });
	take("mo_fogling", { count: "2", px: [{ on: "aura", fx: "weatherLord", type: "any", n: 3 }] });
	take("mo_forktail", { strength: "4", px: [{ on: "deploy", fx: "consume", from: "board", opt: true }] });
	take("mo_frightener", { px: [{ on: "death", fx: "damage", t: "strongest", n: 4 }] });
	take("mo_gargoyle", { px: [{ on: "death", fx: "boost", t: "row", n: 2 }] });
	take("mo_gravehag", { strength: "3", px: [{ on: "deploy", fx: "consume", from: "grave", opt: true }] });
	take("mo_gryffin", { tags: "beast", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("mo_frost_giant", { px: [{ on: "aura", fx: "weatherLord", type: "any", n: 3 }] });
	take("mo_mighty_maiden", { strength: "4", px: [{ on: "death", fx: "damage", t: "row", n: 1 }] });
	for (const k of ["mo_bruxa", "mo_ekkima", "mo_fleder", "mo_garkain", "mo_katakan"]) take(k, { tags: "beast" });
	take("mo_werewolf", { count: "2", tags: "beast" });
	take("mo_wyvern", { strength: "3", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("mo_toad");
	takeN("mo_caranthir", { tags: "wildhunt" }); takeN("mo_foglet"); takeN("mo_plague_maiden");
	add("pm_wh_rider", "monsters", "close", 4, "Wild Hunt Rider", "monsters_wild_hunt_rider_1", { count: "3", tags: "wildhunt", px: [{ on: "aura", fx: "weatherLord", type: "frost", n: 2 }] });
	add("pm_wh_warrior", "monsters", "close", 5, "Wild Hunt Warrior", "wild_hunt_wild_hunt_warrior_1", { count: "2", tags: "wildhunt", px: [{ on: "aura", fx: "weatherLord", type: "frost", n: 2 }] });
	add("pm_wh_hound", "monsters", "close", 3, "Wild Hunt Hound", "wild_hunt_wild_hunt_hound_1", { count: "2", tags: "wildhunt beast", px: [{ on: "deploy", fx: "weather", type: "frost" }, { on: "aura", fx: "weatherLord", type: "frost", n: 1 }] });
	add("pm_nithral", "monsters", "close", 6, "Nithral", "monsters_nithral", { ability: "hero", tags: "wildhunt", px: [{ on: "deploy", fx: "damage", t: "weather", n: 2 }] });
	add("pm_rotfiend", "monsters", "close", 4, "Drowner", "velen_drowner", { count: "3", px: [{ on: "death", fx: "damage", t: "row", n: 2 }] });
	add("pm_archespore", "monsters", "ranged", 2, "Arachas Drone", "monsters_arachas_drone", { count: "3", tags: "insect", px: [{ on: "death", fx: "damage", t: "rand", n: 3 }] });
	add("pm_nightwraith", "monsters", "ranged", 5, "Nightwraith", "velen_nightwraith", { tags: "beast", px: [{ on: "deploy", fx: "boost", t: "all", tag: "beast", n: 1 }] });
	add("pm_fullmoon", "special monsters", "", 0, "Moonlight", "monsters_moonlight", { ability: "fullmoon", count: "2", tags: "", px: [{ on: "aura", fx: "tagAura", tag: "beast", scope: "slot", n: 3 }] });
	add("pm_arachas_queen", "monsters", "ranged", 6, "Arachas Queen", "monsters_arachas_queen", { ability: "hero", tags: "insect", px: [{ on: "deploy", fx: "consume", from: "board", opt: true }, { on: "deploy", fx: "consume", from: "board", opt: true }] });
	add("pm_alghoul", "monsters", "close", 4, "Alghoul", "monsters_alghoul", { count: "2", tags: "nekker", px: [{ on: "deploy", fx: "consume", from: "grave", opt: true }] });
	add("pm_ice_troll", "monsters", "siege", 5, "Ice Troll", "monsters_ice_troll", { count: "2", tags: "wildhunt", px: [{ on: "aura", fx: "weatherLord", type: "any", n: 2 }] });
	takeN("spe_curse", { deck: "special monsters", count: "2" });

	// ------------------------------------------------------------------ Scoia'tael
	// Archetypen: Elfen-Schwarm · Zauber (Spezialkarten) · Zwerge mit Rüstung & Widerstandskraft · Bewegung
	for (const k of ["sc_francesca_queen", "sc_francesca_beautiful", "sc_francesca_daisy", "sc_francesca_pureblood", "sc_francesca_hope_of_the_aen_seidhe"]) take(k);
	take("sc_elf_skirmisher", { strength: "3", count: "3", tags: "elf" });
	take("sc_dol_infantry", { strength: "5", count: "3", tags: "elf", px: [{ on: "deploy", fx: "move", n: 1 }] });
	take("sc_vrihedd_brigade", { count: "2", tags: "elf", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("sc_vrihedd_cadet", { strength: "3", count: "2", tags: "elf", px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "elf", n: 1, max: 4 }] });
	take("sc_dol_archer", { count: "2", tags: "elf", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 1 }] });
	take("sc_havekar_support", { count: "3" }); take("sc_havekar_nurse", { count: "3" });
	take("sc_mahakam", { count: "3", armor: 2, ability: "resilience", tags: "dwarf" });
	take("sc_dwarf", { count: "3", armor: 1, tags: "dwarf" });
	take("sc_dennis", { strength: "5", tags: "dwarf", px: [{ on: "deploy", fx: "armor", t: "all", tag: "dwarf", n: 2 }] });
	take("sc_barclay", { armor: 3, tags: "dwarf" });
	take("sc_ciaran", { tags: "elf", px: [{ on: "deploy", fx: "move", n: 2 }] });
	take("sc_filavandrel", { strength: "5", tags: "elf", px: [{ on: "deploy", fx: "boost", t: "all", tag: "elf", n: 1 }] });
	take("sc_ida", { strength: "3", tags: "elf mage", px: [{ on: "deploy", fx: "special" }] });
	take("sc_milva", { strength: "8", tags: "elf" });
	take("sc_riordain", { strength: "2", tags: "elf", px: [{ on: "special", fx: "boost", n: 1 }] });
	take("sc_toruviel", { tags: "elf", px: [{ on: "special", fx: "boost", n: 2 }] });
	take("sc_yaevinn", { tags: "elf", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("sc_eithne", { px: [{ on: "deploy", fx: "special" }] });
	take("sc_iorveth", { tags: "elf" }); take("sc_saskia");
	take("sc_isengrim", { ability: "hero", tags: "elf", px: [{ on: "aura", fx: "tagAura", tag: "elf", scope: "board", n: 1 }] });
	take("sc_schirru");
	add("ps_dol_protector", "scoiatael", "ranged", 3, "Dol Blathanna Protector", "scoiatael_dol_blathanna_guard_1", { count: "3", tags: "elf", px: [{ on: "special", fx: "boost", n: 2 }] });
	add("ps_mahakam_guard", "scoiatael", "close", 4, "Mahakam Guard", "scoiatael_mahakam_guard_1", { count: "3", armor: 3, ability: "resilience", tags: "dwarf", px: [{ on: "deploy", fx: "armor", t: "all", tag: "dwarf", n: 1 }] });
	add("ps_dwarf_mercenary", "scoiatael", "close", 5, "Dwarven Mercenary", "scoiatael_dwarven_mercenary_1", { count: "3", ability: "resilience", tags: "dwarf" });
	add("ps_elven_scout", "scoiatael", "ranged", 3, "Elven Scout", "scoiatael_elven_scout", { count: "3", tags: "elf", px: [{ on: "deploy", fx: "boost", t: "row", tag: "elf", n: 1 }] });
	add("ps_vrihedd_dragoon", "scoiatael", "agile", 4, "Vrihedd Dragoon", "scoiatael_vrihedd_dragoon_1", { count: "2", tags: "elf", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 1 }] });
	add("ps_brouver", "scoiatael", "close", 7, "Brouver Hoog", "scoiatael_brouver_hoog", { ability: "hero", tags: "dwarf", px: [{ on: "deploy", fx: "boost", t: "all", tag: "dwarf", n: 1 }] });
	add("ps_aelirenn", "scoiatael", "close", 6, "Aelirenn", "scoiatael_aelirenn", { ability: "hero", tags: "elf", px: [{ on: "deploy", fx: "summon", key: "sc_elf_skirmisher", n: 3 }] });
	add("ps_elven_ward", "special scoiatael", "", 0, "Elven Ward", "special_sign_quen", { ability: "shield", count: "2" });
	add("ps_gust", "special scoiatael", "", 0, "Aen Seidhe Gust", "special_sign_aard", { ability: "knockback", count: "2" });
	add("ps_glamour", "special scoiatael", "", 0, "Glamour", "special_sign_axii", { ability: "seize", count: "1" });
	add("ps_mead", "special scoiatael", "", 0, "Mahakam Ale", "scoiatael_mahakam_ale", { ability: "toussaint_wine", count: "2" });

	// ------------------------------------------------------------------ Skellige
	// Archetypen: Großschwerter & Wiederbelebung · Veteranen (Deck/Friedhof verstärken) · Abwerfen · Berserker
	take("sk_crach_an_craite"); take("sk_king_bran");
	take("sk_craite_warrior", { count: "3", tags: "warrior" }, "sk_craite_warrior_1");
	add("pk_greatsword", "skellige", "close", 5, "An Craite Greatsword", "skellige_an_craite_greatsword", { count: "3", tags: "warrior", px: [{ on: "deploy", fx: "boost", t: "self", perm: true, n: 2 }] });
	take("sk_war_longship", { strength: "4", count: "3", tags: "ship" }, "sk_war_longship_1");
	take("sk_light_longship", { count: "3", tags: "ship", px: [{ on: "deploy", fx: "damage", t: "rand", n: 1 }] });
	take("sk_shield_maiden", { count: "3", tags: "warrior" }, "sk_shield_maiden_1");
	take("sk_cerys", { target: "sk_shield_maiden" });
	take("sk_brokva_archer", { strength: "4", count: "2", px: [{ on: "deploy", fx: "damage", t: "rand", k: 2, n: 1 }] });
	take("sk_dimun_pirate");
	take("sk_heymaey", { px: [{ on: "deploy", fx: "discard", from: "deck", n: 2 }] });
	take("sk_tordarroch", { strength: "3", tags: "veteran", px: [{ on: "deploy", fx: "boost", t: "all", z: "deck", n: 1 }] });
	take("sk_donar", { px: [{ on: "deploy", fx: "lock" }] });
	take("sk_draig"); take("sk_ermion"); take("sk_hemdall"); take("sk_hjalmar"); take("sk_kambi");
	take("sk_olaf", { strength: "10" });
	take("sk_holger", { px: [{ on: "deploy", fx: "discard", from: "hand", n: 1 }, { on: "deploy", fx: "draw", n: 1 }] });
	take("sk_madman_lugos", { strength: "4", px: [{ on: "deploy", fx: "discard", from: "deck", n: 3 }] });
	take("sk_blueboy", { strength: "5", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	take("sk_svanrige", { strength: "3", px: [{ on: "deploy", fx: "revive", t: "rand" }] });
	take("sk_udalryk", { strength: "7", px: [{ on: "discard", fx: "reviveSelf" }] });
	take("sk_berserker"); take("sk_young_berserker"); take("sk_vildkaarl"); take("sk_young_vildkaarl");
	take("sk_birna"); take("spe_mardroeme");
	takeN("sk_arnvald"); takeN("sk_gremist");
	takeN("spe_skellige_fleet", { count: "2" });
	add("pk_veteran", "skellige", "close", 3, "Tuirseach Veteran", "skellige_tuirseach_veteran", { count: "3", tags: "veteran", px: [{ on: "deploy", fx: "boost", t: "all", z: "hg", n: 1 }] });
	add("pk_raider", "skellige", "close", 5, "An Craite Raiders", "skellige_an_craite_raiders", { count: "3", tags: "warrior", px: [{ on: "discard", fx: "reviveSelf" }] });
	add("pk_corsair", "skellige", "ranged", 4, "Dimun Pirate Captain", "skellige_dimun_pirate_captain", { count: "2", px: [{ on: "discard", fx: "damage", t: "rand", n: 4 }] });
	add("pk_morkvarg", "skellige", "close", 9, "Morkvarg", "skellige_morkvarg", { ability: "hero", px: [{ on: "discard", fx: "reviveSelf" }] });
	add("pk_harald", "skellige", "ranged", 7, "Harald the Cripple", "skellige_harald_cripple", { ability: "hero", px: [{ on: "deploy", fx: "damage", t: "rand", k: 6, n: 1 }] });
	add("pk_bearmaster", "skellige", "close", 3, "Tuirseach Bearmaster", "skellige_tuirseach_bearmaster", { count: "2", tags: "warrior", px: [{ on: "deploy", fx: "summon", key: "sk_berserker", n: 1 }] });
	add("pk_shieldwall", "skellige", "close", 4, "Drummond Warmonger", "skellige_drummond_warmonger", { count: "2", tags: "warrior", px: [{ on: "aura", fx: "selfPer", what: "grave", tag: "warrior", n: 1, max: 4 }] });

	// ------------------------------------------------------------------ Syndikat
	// Archetypen: Kronen (verdienen & ausgeben) · Ewiges Feuer (Hexenjagd) · Banden-Schwarm · Informanten (Spione)
	for (const k of ["sy_carlo_varese", "sy_francis_bedlam", "sy_cyprian_wiley", "sy_gudrun_bjornsdottir", "sy_cyrus_hemmelfart", "sy_azar_javed"]) takeN(k);
	takeN("sy_sigi_reuven", { strength: "5" }); takeN("sy_flyndr_crew"); takeN("sy_inquisitional_pyres"); takeN("sy_failed_experiment");
	takeN("sy_witch_hunter", { count: "2", tags: "fire" });
	takeN("sy_witch_hunter_executioner", { count: "2", tags: "fire" });
	takeN("sy_caleb_menge", { tags: "fire" });
	takeN("sy_eternal_fire_inquisitor", { tags: "fire" });
	takeN("sy_eternal_fire_priest", { count: "3", tags: "fire", target: "" }, "sy_eternal_fire_priest_1");
	takeN("sy_cleric_flaming_rose", { ability: "", tags: "fire", px: [{ on: "aura", fx: "tagAura", tag: "fire", scope: "board", n: 1 }] });
	takeN("sy_flaming_rose_footman", { strength: "5", count: "2", armor: 2, tags: "fire" });
	takeN("sy_temple_guard", { count: "2", tags: "fire", armor: 1 });
	takeN("sy_inquisitor_helveed", { strength: "6", tags: "fire", px: [{ on: "deploy", fx: "spawn", key: "sy_inquisitional_pyres" }] });
	takeN("sy_cleaver_gang", { count: "3", tags: "gang", target: "" }, "sy_cleaver_gang_1");
	takeN("sy_robber", { count: "3", tags: "gang", target: "" }, "sy_robber_1");
	takeN("sy_freak_show", { count: "3", tags: "mutant", target: "" }, "sy_freak_show_1");
	takeN("sy_mutant", { count: "3", tags: "mutant" });
	takeN("sy_mutated_hound", { count: "2", tags: "mutant", target: "" }, "sy_mutated_hound_1");
	takeN("sy_mutant_maker", { tags: "mutant" });
	takeN("sy_sausage_maker", { tags: "gang" });
	takeN("sy_beggar", { tags: "gang" });
	takeN("sy_fence", { strength: "4", tags: "gang", px: [{ on: "deploy", fx: "coins", n: 3 }] });
	takeN("sy_payroll_specialist", { tags: "gang", px: [{ on: "deploy", fx: "coins", n: 2 }] });
	takeN("sy_casino_bouncers", { strength: "5", count: "2", tags: "gang", px: [{ on: "deploy", fx: "pay", cost: 3, then: [{ fx: "boost", t: "self", n: 4 }] }] });
	takeN("sy_adriano_mink", { strength: "5", tags: "gang", px: [{ on: "deploy", fx: "pay", cost: 2, then: [{ fx: "damage", t: "pick", n: 4 }] }] });
	takeN("sy_lonely_champion", { strength: "7", px: [{ on: "deploy", fx: "pay", cost: 2, then: [{ fx: "boost", t: "self", n: 4 }] }] });
	takeN("sy_hammond", { strength: "5", tags: "gang", px: [{ on: "deploy", fx: "pay", cost: 3, then: [{ fx: "damage", t: "rand", k: 2, n: 3 }] }] });
	takeN("sy_boris", { strength: "7" });
	takeN("sy_halfling_safecracker", { strength: "6", px: [{ on: "deploy", fx: "coins", n: 2 }] });
	takeN("sy_imke"); takeN("sy_walter_veritas"); takeN("sy_rico_meiersdorf");
	takeN("sy_salamandra_assassin", { count: "2", target: "" }, "sy_salamandra_assassin");
	takeN("sy_salamandra_mage", { strength: "4", tags: "mage", px: [{ on: "deploy", fx: "damage", t: "pick", n: 2 }] });
	takeN("sy_mutant_killer"); takeN("sy_graden"); takeN("sy_passiflora"); takeN("sy_stolen_mutagens");
	takeN("sy_tamara_strenger"); takeN("sy_nathaniel_pastodi", { px: [{ on: "deploy", fx: "coins", n: 1 }] }); takeN("sy_saul_navarette");
	takeN("sy_madame_luiza", { strength: "5", px: [{ on: "deploy", fx: "coins", n: 4 }] });
	takeN("sy_whoreson_senior", { strength: "4", px: [{ on: "aura", fx: "selfPer", what: "coins", n: 1, max: 9 }] });
	takeN("sy_igor_hook", { strength: "7", px: [{ on: "deploy", fx: "pay", cost: 5, then: [{ fx: "kill", t: "strongest" }] }] });
	takeN("sy_bare_knuckle_brawler"); takeN("sy_greater_brothers"); takeN("sy_professor"); takeN("sy_savolla"); takeN("sy_jacques_aldersberg"); takeN("sy_frightener");
	takeN("spe_vivaldi_bank", { ability: "", count: "2", px: [{ on: "play", fx: "coins", n: 2 }, { on: "play", fx: "draw", n: 1 }] });
	add("py_execution", "special syndicate", "", 0, "Execution", "special_execution", { count: "2", px: [{ on: "play", fx: "kill", t: "pick", max: 5 }] });
	add("py_bribe", "special syndicate", "", 0, "Bribe", "special_decoration", { count: "1", px: [{ on: "play", fx: "pay", cost: 4, then: [{ fx: "steal", max: 7 }] }] });
	add("py_purge", "special syndicate", "", 0, "Purge", "special_cull", { ability: "cull", count: "1" });

	// ------------------------------------------------------------------ Erweiterung: Zugende, Rundenende, Passen, Gift, Anführer
	const set = (k, over) => { if (!P[k]) throw new Error("Classic Plus: unbekannt " + k); Object.assign(P[k], over); };
	const lead = (k, px, extra) => set(k, Object.assign({ ability: "px_leader", px }, extra || {}));

	// Nördliche Königreiche – Maschinen feuern am Zugende bzw. zum Rundenende, Rüstung als Leitmotiv
	set("pr_trebuchet", { px: [{ on: "roundEnd", fx: "damage", t: "rand", k: 3, n: 1 }] });
	add("pr_reinforced_tower", "realms", "siege", 5, "Reinforced Siege Tower", "realms_reinforced_tower", { count: "1", armor: 2, tags: "machine", px: [{ on: "turnEnd", fx: "damage", t: "strongest", n: 1 }] });
	add("pr_foltest_pride", "realms", "siege", 3, "Foltest's Pride", "realms_foltest_pride", { count: "1", tags: "machine", px: [{ on: "roundEnd", fx: "damage", t: "strongest", n: 4 }] });
	add("pr_henselt", "realms", "close", 6, "Henselt of Kaedwen", "realms_henselt", { ability: "hero", px: [{ on: "deploy", fx: "reload", t: "all" }] });
	add("pr_kerack_marine", "realms", "close", 4, "Kerack Marines", "realms_kerack_fleet_marine_1", { count: "3", armor: 2, tags: "soldier" });
	add("pr_tridam_infantry", "realms", "close", 3, "Tridam Infantry", "realms_tridam_infantry", { count: "3", armor: 4, tags: "soldier knight" });
	lead("nr_foltest_king", [{ on: "use", fx: "boost", t: "all", tag: "soldier", n: 2 }]);
	lead("nr_foltest_son_of_medell", [{ on: "use", fx: "reload", t: "all" }]);
	lead("nr_foltest_steelforged", [{ on: "use", fx: "armor", t: "all", n: 2 }]);

	// Nilfgaard – Armbrustschützen schießen am Zugende, Alchemie mit Gift
	set("ne_black_archer", { strength: "6", px: [{ on: "turnEnd", fx: "damage", t: "rand", n: 1 }] });
	add("pn_crossbowman", "nilfgaard", "ranged", 3, "Ard Feainn Crossbowman", "nilfgaard_ard_feainn_crossbowman", { count: "3", tags: "soldier", px: [{ on: "turnEnd", fx: "damage", t: "rand", n: 1 }] });
	add("pn_rot_tosser", "nilfgaard", "siege", 3, "Rot Tosser", "nilfgaard_rot_tosser", { count: "3", tags: "machine alchemy", px: [{ on: "deploy", fx: "poison", t: "pick", n: 1 }] });
	add("pn_epidemic", "special nilfgaard", "", 0, "Epidemic", "nilfgaard_epidemic", { count: "1", px: [{ on: "play", fx: "poison", t: "rand", k: 3, n: 1 }] });
	add("pn_auckes", "nilfgaard", "ranged", 5, "Auckes", "witcher_universe_auckes", { count: "1", tags: "alchemy", px: [{ on: "deploy", fx: "poison", t: "pick", n: 1 }, { on: "aura", fx: "selfPer", what: "poisoned", n: 1, max: 4 }] });
	add("pn_serrit", "nilfgaard", "ranged", 5, "Serrit", "witcher_universe_serrit", { count: "1", tags: "alchemy", px: [{ on: "deploy", fx: "venom", n: 2 }] });
	add("pn_kolgrim", "nilfgaard", "close", 6, "Kolgrim", "witcher_universe_kolgrim", { count: "1", tags: "alchemy", px: [{ on: "deploy", fx: "kill", only: "poisoned", max: 8 }] });
	add("pn_ivar", "nilfgaard", "ranged", 7, "Ivar Evil-Eye", "witcher_universe_ivar", { ability: "hero", tags: "alchemy", px: [{ on: "deploy", fx: "poison", t: "row", n: 1 }] });
	add("pn_vicovaro", "nilfgaard", "ranged", 2, "Vicovaro Medic", "nilfgaard_vicovaro_medic", { count: "2", ability: "medic" });
	lead("ne_emhyr_emperor", [{ on: "use", fx: "drawPer", what: "spies", max: 3 }]);
	lead("ne_emhyr_whiteflame", [{ on: "use", fx: "poison", t: "rand", k: 3, n: 1 }]);
	lead("ne_emhyr_invader_of_the_north", [{ on: "use", fx: "boost", t: "rand", z: "hand", k: 2, n: 3 }]);

	// Monster – Gift der Mantikor, Opfer für Todeswünsche
	add("pm_manticore", "monsters", "ranged", 5, "Manticore", "monsters_manticore_venom", { count: "1", tags: "beast", px: [{ on: "deploy", fx: "poison", t: "pick", n: 2 }] });
	add("pm_armored_arachas", "monsters", "siege", 4, "Armored Arachas", "monsters_armoured_arachas", { count: "2", armor: 3, tags: "insect", px: [{ on: "death", fx: "poison", t: "rand", n: 1 }] });
	add("pm_dagon", "monsters", "close", 7, "Dagon", "monsters_dagon", { ability: "hero", px: [{ on: "deploy", fx: "sacrifice", opt: true }, { on: "deploy", fx: "draw", n: 1 }] });
	add("pm_alp", "monsters", "ranged", 4, "Alp", "monsters_alp", { count: "2", tags: "beast", px: [{ on: "turnEnd", fx: "damage", t: "rand", n: 1 }] });
	add("pm_cyclops", "monsters", "close", 7, "Cyclops", "monsters_cyclops", { count: "1", px: [{ on: "roundEnd", fx: "sacrifice", opt: true }] });
	lead("mo_eredin_the_treacherous", [{ on: "use", fx: "sacrifice" }, { on: "use", fx: "draw", n: 1 }]);

	// Scoia'tael – Fallensteller und Scharfschützen als Finisher, wachsende Dryaden
	add("ps_trapper", "scoiatael", "ranged", 3, "Dol Blathanna Trapper", "scoiatael_dol_blathanna_trapper", { count: "3", tags: "elf", px: [{ on: "roundEnd", fx: "damage", t: "rand", n: 2 }] });
	add("ps_deadeye", "scoiatael", "ranged", 4, "Elven Deadeye", "scoiatael_elven_deadeye", { count: "2", tags: "elf", px: [{ on: "pass", fx: "damage", t: "strongest", n: 3 }] });
	add("ps_dryad", "scoiatael", "ranged", 3, "Dryad Ranger", "scoiatael_dryads_1", { count: "3", tags: "elf dryad", px: [{ on: "turnEnd", fx: "boost", t: "self", n: 1 }] });
	add("ps_saboteur", "scoiatael", "close", 3, "Vrihedd Saboteur", "scoiatael_vrihedd_saboteur", { count: "2", tags: "elf", px: [{ on: "deploy", fx: "lock" }] });
	set("sc_milva", { strength: "6", px: [{ on: "roundEnd", fx: "damage", t: "strongest", n: 4 }] });
	lead("sc_francesca_pureblood", [{ on: "use", fx: "special" }]);
	lead("sc_francesca_hope_of_the_aen_seidhe", [{ on: "use", fx: "move", n: 2 }, { on: "use", fx: "damage", t: "weather", n: 2 }]);

	// Skellige – Langschiffe beschießen den stärksten Gegner, Abwurf-Anführer
	set("sk_war_longship", { strength: "3", px: [{ on: "turnEnd", fx: "damage", t: "strongest", n: 1 }] });
	add("pk_longship", "skellige", "siege", 4, "An Craite Longship", "skellige_longship", { count: "2", tags: "ship", px: [{ on: "roundEnd", fx: "damage", t: "strongest", n: 3 }] });
	add("pk_whale_harpooner", "skellige", "ranged", 4, "Whale Harpooner", "skellige_whale_harpooner", { count: "2", px: [{ on: "deploy", fx: "damage", t: "strongest", n: 3 }] });
	add("pk_svalblod", "skellige", "close", 4, "Svalblod Fanatic", "skellige_svalblod_fanatic", { count: "3", tags: "warrior", px: [{ on: "discard", fx: "damage", t: "rand", n: 3 }] });
	for (const k of ["sk_war_longship", "sk_light_longship", "pk_longship"]) P[k].px = (P[k].px || []).concat([{ on: "aura", fx: "weatherLord", type: "any", n: 1 }]);
	lead("sk_king_bran", [{ on: "use", fx: "discard", from: "deck", n: 3 }]);
	lead("sk_crach_an_craite", [{ on: "use", fx: "revive" }, { on: "use", fx: "boost", t: "all", tag: "warrior", z: "hdg", n: 1 }]);
	add("pk_holger_leader", "skellige", "leader", 0, "Holger Blackhand", "skellige_holger_blakhand", { ability: "px_leader", px: [{ on: "use", fx: "damage", t: "pick", n: 6 }] });
	add("pk_birna_leader", "skellige", "leader", 0, "Birna Bran", "skellige_birna", { ability: "px_leader", px: [{ on: "use", fx: "weather", type: "fog" }, { on: "use", fx: "boost", t: "all", tag: "ship", n: 2 }] });

	// Syndikat – Zinsen, Schmuggelgift, Kopfgeld als Finisher
	add("sy_px_sewer_raider", "syndicate", "ranged", 3, "Sewer Raider", "syndicate_sewer_raider", { count: "2", tags: "gang", px: [{ on: "pass", fx: "coins", n: 3 }] });
	add("sy_px_ransacker", "syndicate", "close", 4, "Tidecloak Ransacker", "syndicate_tidecloak_ransacker", { count: "3", tags: "gang", px: [{ on: "turnEnd", fx: "coins", n: 1 }] });
	add("sy_px_fisstech", "syndicate", "ranged", 3, "Fisstech Trafficker", "syndicate_fisstech_trafficker", { count: "2", tags: "gang", px: [{ on: "deploy", fx: "poison", t: "pick", n: 1 }, { on: "deploy", fx: "pay", cost: 2, then: [{ fx: "venom", n: 1 }] }] });
	add("sy_px_sukrus", "syndicate", "close", 6, "Sukrus", "syndicate_sukrus", { count: "1", px: [{ on: "roundEnd", fx: "pay", cost: 3, then: [{ fx: "damage", t: "strongest", n: 5 }] }] });
	lead("sy_francis_bedlam", [{ on: "use", fx: "coins", n: 5 }]);
	lead("sy_azar_javed", [{ on: "use", fx: "pay", cost: 4, then: [{ fx: "kill", t: "strongest" }] }]);

	// ------------------------------------------------------------------ Balance (nach KI-Simulationen)
	set("sk_craite_warrior", { strength: "5" });
	set("pk_greatsword", { strength: "4" });
	set("pk_veteran", { strength: "2" });
	set("sk_war_longship", { strength: "2" });
	for (const k of ["sk_war_longship", "sk_light_longship", "pk_longship"]) P[k].px = P[k].px.map(e => e.fx === "weatherLord" ? Object.assign({}, e, { n: 0 }) : e);
	set("pk_birna_leader", { px: [{ on: "use", fx: "weather", type: "fog" }, { on: "use", fx: "boost", t: "all", tag: "ship", n: 1 }] });
	set("nr_crinfrid", { strength: "4" });
	set("nr_catapult", { strength: "7" });
	set("ps_trapper", { strength: "4", px: [{ on: "roundEnd", fx: "damage", t: "rand", n: 3 }] });
	set("ps_deadeye", { strength: "5", px: [{ on: "pass", fx: "damage", t: "strongest", n: 4 }] });
	set("ps_saboteur", { strength: "4" });
	set("sc_francesca_hope_of_the_aen_seidhe", { px: [{ on: "use", fx: "move", n: 2 }, { on: "use", fx: "damage", t: "rand", k: 3, n: 2 }] });
	set("pm_rotfiend", { px: [{ on: "death", fx: "damage", t: "row", n: 3 }] });
	set("mo_endrega", { strength: "4" });
	set("mo_nekker", { strength: "4" });
	set("mo_eredin_the_treacherous", { px: [{ on: "use", fx: "sacrifice" }, { on: "use", fx: "draw", n: 2 }] });
	set("pr_heavy_cavalry", { strength: "6" });
	set("nr_ballista", { strength: "5" });
	set("sk_light_longship", { px: P.sk_light_longship.px.filter(e => e.fx !== "weatherLord") });
	set("pk_longship", { px: P.pk_longship.px.filter(e => e.fx !== "weatherLord") });
	set("ne_emhyr_emperor", { px: [{ on: "use", fx: "drawPer", what: "spies", max: 2 }] });
	set("pk_greatsword", { strength: "3" });
	set("ps_trapper", { px: [{ on: "roundEnd", fx: "damage", t: "rand", k: 2, n: 2 }] });
	set("ps_dryad", { strength: "4" });
	set("sk_king_bran", { px: [{ on: "use", fx: "discard", t: "pick", n: 3 }] });
	set("nr_redania", { strength: "4" });
	set("nr_foltest_steelforged", { px: [{ on: "use", fx: "armor", t: "all", n: 3 }] });
	set("sk_craite_warrior", { strength: "4" });
	set("sk_shield_maiden", { strength: "3" });
	set("pk_raider", { strength: "4" });
	set("nr_foltest_king", { px: [{ on: "use", fx: "boost", t: "all", tag: "soldier", n: 1 }] });
	set("pn_daerlan", { px: [{ on: "deploy", fx: "boost", t: "rand", tag: "soldier", n: 2 }] });
	set("pn_rot_tosser", { strength: "4" });
	set("pn_epidemic", { count: "2" });
	set("sc_elf_skirmisher", { strength: "4" });
	set("sc_francesca_hope_of_the_aen_seidhe", { px: [{ on: "use", fx: "move", n: 2 }, { on: "use", fx: "damage", t: "rand", k: 4, n: 2 }] });
	set("ne_impera_brigade", { px: [{ on: "aura", fx: "selfPer", what: "spies", n: 2, max: 2 }] });
	set("pr_sapper", { strength: "4" });
	set("nr_trebuchet", { strength: "5" });
	set("sy_casino_bouncers", { px: [{ on: "deploy", fx: "pay", cost: 3, then: [{ fx: "boost", t: "self", n: 5 }] }] });
	set("sy_adriano_mink", { px: [{ on: "deploy", fx: "pay", cost: 2, then: [{ fx: "damage", t: "pick", n: 5 }] }] });
	set("pk_whale_harpooner", { px: [{ on: "deploy", fx: "damage", t: "strongest", n: 2 }] });
	set("sy_sigi_reuven", { strength: "7" });

	// ------------------------------------------------------------------ Überarbeitung 2: weniger Schaden, mehr Typ-Synergien
	// Nördliche Königreiche (Maschinen behalten ihren Beschuss)
	set("nr_dethmold", { px: [{ on: "deploy", fx: "lock" }] });
	set("nr_sheala", { px: [{ on: "deploy", fx: "armor", t: "row", n: 2 }] });
	set("nr_philippa", { strength: "8", px: [{ on: "deploy", fx: "draw", n: 1 }] });
	set("pr_redanian_archer", { px: [{ on: "deploy", fx: "boost", t: "row", tag: "soldier", n: 1 }] });
	// Nilfgaard (Soldaten schießen weiterhin)
	set("ne_cahir", { px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "soldier", n: 1, max: 4 }] });
	set("ne_vanhemar", { px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", n: 2 }] });
	// Monster
	set("mo_endrega", { px: [{ on: "death", fx: "boost", t: "rand", n: 2 }] });
	set("mo_frightener", { px: [{ on: "death", fx: "draw", n: 1 }] });
	set("mo_gryffin", { px: [{ on: "deploy", fx: "boost", t: "all", tag: "beast", n: 1 }] });
	set("mo_wyvern", { px: [{ on: "deploy", fx: "poison", t: "pick", n: 1 }] });
	set("pm_alp", { px: [{ on: "turnEnd", fx: "boost", t: "rand", tag: "beast", n: 1 }] });
	set("mo_mighty_maiden", { px: [{ on: "death", fx: "boost", t: "row", n: 1 }] });
	set("pm_rotfiend", { px: [{ on: "death", fx: "damage", t: "row", n: 2 }] });
	// Scoia'tael
	set("sc_vrihedd_brigade", { px: [{ on: "deploy", fx: "move", n: 1 }] });
	set("sc_dol_archer", { px: [{ on: "special", fx: "boost", n: 1 }] });
	set("sc_yaevinn", { px: [{ on: "deploy", fx: "tutor", type: "special" }] });
	set("ps_vrihedd_dragoon", { px: [{ on: "deploy", fx: "move", n: 1 }] });
	// Skellige – Langschiffe ohne Schaden, dafür ein reines Kanonenschiff
	set("sk_war_longship", { px: P.sk_war_longship.px.filter(e => e.fx !== "damage") });
	set("sk_light_longship", { px: P.sk_light_longship.px.filter(e => e.fx !== "damage") });
	if (!P.sk_war_longship.px.length) delete P.sk_war_longship.px;
	if (!P.sk_light_longship.px.length) delete P.sk_light_longship.px;
	set("sk_war_longship", { strength: "3" });
	add("pk_drakkar", "skellige", "siege", 3, "Dimun Drakkar", "skellige_war_longship_2", { count: "2", tags: "ship", px: [{ on: "turnEnd", fx: "damage", t: "strongest", n: 1 }] });
	set("sk_brokva_archer", { px: [{ on: "deploy", fx: "boost", t: "rand", n: 2 }] });
	set("sk_blueboy", { px: [{ on: "deploy", fx: "discard", from: "hand", n: 1 }, { on: "deploy", fx: "draw", n: 1 }] });
	set("pk_harald", { px: [{ on: "deploy", fx: "damage", t: "rand", k: 4, n: 1 }] });
	set("pk_svalblod", { px: [{ on: "discard", fx: "boost", t: "all", z: "hand", tag: "warrior", n: 1 }, { on: "hurt", fx: "boost", t: "self", n: 3 }] });
	// Syndikat – Kronen nur noch über Karten
	set("sy_hammond", { px: [{ on: "deploy", fx: "pay", cost: 3, then: [{ fx: "boost", t: "all", tag: "gang", n: 2 }] }] });
	set("sy_salamandra_mage", { px: [{ on: "deploy", fx: "poison", t: "pick", n: 1 }] });
	set("sy_sigi_reuven", { count: "1", px: [{ on: "deploy", fx: "coins", n: 3 }] });

	// ------------------------------------------------------------------ Neutral: Hexer und berühmte Figuren
	set("ntr_vesemir", { tags: "witcher", px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "witcher", n: 1, max: 3 }] });
	set("ntr_geralt", { tags: "witcher" });
	set("ntr_triss", { px: [{ on: "deploy", fx: "move", n: 1 }, { on: "deploy", fx: "boost", t: "pick", n: 2 }] });
	add("nx_eskel", "neutral", "close", 8, "Eskel", "witcher_universe_eskel", { ability: "hero", tags: "witcher", px: [{ on: "deploy", fx: "summon", key: "nx_lambert", n: 1 }] });
	add("nx_lambert", "neutral", "close", 5, "Lambert", "witcher_universe_lambert", { count: "1", tags: "witcher", px: [{ on: "deploy", fx: "boost", t: "all", tag: "witcher", n: 2 }] });
	add("nx_coen", "neutral", "close", 5, "Coën", "witcher_universe_coen", { count: "1", armor: 2, tags: "witcher", px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "witcher", n: 1, max: 3 }] });
	add("nx_leo_bonhart", "neutral", "close", 9, "Leo Bonhart", "witcher_universe_leo_bonhart", { ability: "hero", px: [{ on: "deploy", fx: "kill", t: "strongest", max: 6 }] });
	add("nx_vilgefortz", "neutral", "ranged", 6, "Vilgefortz", "witcher_universe_vilgefortz_sorcerer", { ability: "hero", tags: "mage", px: [{ on: "deploy", fx: "sacrificeStrike" }] });
	add("nx_dorregaray", "neutral", "ranged", 5, "Dorregaray of Vole", "witcher_universe_dorregaray", { ability: "hero", tags: "mage", px: [{ on: "deploy", fx: "cycle", n: 2, back: 1 }] });
	add("nx_djinn", "neutral", "siege", 4, "Djinn", "witcher_universe_djinn", { ability: "hero", px: [{ on: "deploy", fx: "special" }] });
	add("nx_iris", "neutral", "ranged", 3, "Iris von Everec", "witcher_universe_iris_von_everec", { ability: "hero", px: [{ on: "aura", fx: "selfPer", what: "grave", n: 1, max: 8 }] });
	add("nx_phoenix", "neutral", "agile", 6, "Phoenix", "witcher_universe_phoenix", { ability: "hero", px: [{ on: "roundEnd", fx: "revive", t: "rand" }] });
	add("nx_ortolan", "neutral", "siege", 4, "Grandmaster Ortolan", "witcher_universe_ortolan", { count: "1", tags: "mage", px: [{ on: "deploy", fx: "boost", t: "rand", z: "hand", n: 3 }] });
	add("nx_bloody_baron", "neutral", "close", 6, "Bloody Baron", "witcher_universe_bloody_baron", { count: "1", px: [{ on: "deploy", fx: "consume", from: "board", opt: true }] });
	add("nx_renfri", "neutral", "close", 5, "Renfri", "witcher_universe_renfri", { count: "1", px: [{ on: "pass", fx: "boost", t: "self", n: 4 }] });
	add("nx_essi", "neutral", "ranged", 3, "Essi Daven", "witcher_universe_essi_daven", { count: "1", px: [{ on: "deploy", fx: "boost", t: "row", n: 2 }] });
	add("nx_myrgtabrakke", "neutral", "siege", 7, "Myrgtabrakke", "witcher_universe_myrgtabrakke", { count: "1", px: [{ on: "hurt", fx: "boost", t: "self", n: 3 }] });
	add("nx_alzur", "special", "", 0, "Alzur's Thunder", "special_sign_igni", { count: "1", px: [{ on: "play", fx: "damage", t: "pick", n: 6 }] });
	add("nx_white_gull", "special", "", 0, "White Gull", "special_toussaint_wine", { count: "2", px: [{ on: "play", fx: "cleanse" }, { on: "play", fx: "boost", t: "all", n: 1 }] });
	add("nx_portal", "special", "", 0, "Portal", "special_dimensional_door", { count: "1", px: [{ on: "play", fx: "tutor" }] });

	// ------------------------------------------------------------------ Scoia'tael: Zauber-Kontrolle
	add("ps_ithlinne", "scoiatael", "ranged", 5, "Ithlinne Aegli", "scoiatael_ithlinne", { ability: "hero", tags: "elf mage", px: [{ on: "aura", fx: "selfPer", what: "specials", n: 1, max: 6 }] });
	add("ps_farseer", "scoiatael", "ranged", 3, "Elven Farseer", "scoiatael_farseer", { count: "2", tags: "elf mage", px: [{ on: "aura", fx: "selfPer", what: "specials", n: 1, max: 4 }] });
	add("ps_aglais", "scoiatael", "ranged", 4, "Aglaïs", "scoiatael_aglais", { ability: "hero", tags: "elf mage", px: [{ on: "deploy", fx: "recast" }] });
	add("ps_malena", "scoiatael", "close", 4, "Malena", "scoiatael_malena", { count: "1", tags: "elf", px: [{ on: "deploy", fx: "lock" }] });
	add("ps_vines", "special scoiatael", "", 0, "Brokilon Vines", "special_sign_yrden", { count: "2", px: [{ on: "play", fx: "lock" }, { on: "play", fx: "lock" }] });
	add("ps_dryad_venom", "special scoiatael", "", 0, "Dryad Venom", "special_morana", { count: "2", px: [{ on: "play", fx: "poison", t: "pick", n: 2 }] });
	add("ps_westwind", "special scoiatael", "", 0, "Wind of Dol Blathanna", "special_stribog", { count: "2", px: [{ on: "play", fx: "move", n: 2 }] });
	add("ps_memory", "special scoiatael", "", 0, "Memory of the Aen Seidhe", "special_veles", { count: "1", px: [{ on: "play", fx: "recast" }] });
	add("ps_moonsong", "special scoiatael", "", 0, "Moon Song", "special_devana", { count: "2", px: [{ on: "play", fx: "draw", n: 1 }] });

	// ------------------------------------------------------------------ Anführer: alle mit eigener, beschriebener Fähigkeit
	lead("nr_foltest_lord", [{ on: "use", fx: "clearWeather" }, { on: "use", fx: "draw", n: 1 }]);
	lead("nr_foltest_siegemaster", [{ on: "use", fx: "horn", r: 2 }]);
	lead("ne_emhyr_imperial", [{ on: "use", fx: "weather", type: "pick" }]);
	lead("ne_emhyr_relentless", [{ on: "use", fx: "stealGrave" }]);
	lead("mo_eredin_commander", [{ on: "use", fx: "horn", r: 0 }]);
	lead("mo_eredin_bringer_of_death", [{ on: "use", fx: "recall" }]);
	lead("mo_eredin_destroyer", [{ on: "use", fx: "cycle", n: 2, back: 1 }]);
	lead("mo_eredin_king", [{ on: "use", fx: "weather", type: "pick" }]);
	lead("sc_francesca_queen", [{ on: "use", fx: "scorchRow", r: 0 }]);
	lead("sc_francesca_beautiful", [{ on: "use", fx: "horn", r: 1 }]);
	lead("sc_francesca_daisy", [{ on: "use", fx: "tutor", type: "special" }]);
	set("sc_francesca_hope_of_the_aen_seidhe", { px: [{ on: "use", fx: "move", n: 2 }] });
	set("pk_holger_leader", { px: [{ on: "use", fx: "boost", t: "all", tag: "warrior", n: 2 }] });
	lead("sy_carlo_varese", [{ on: "use", fx: "scorchRow" }]);
	lead("sy_cyprian_wiley", [{ on: "use", fx: "steal", max: 4 }]);
	lead("sy_gudrun_bjornsdottir", [{ on: "use", fx: "spawn", key: "sy_flyndr_crew" }]);
	lead("sy_cyrus_hemmelfart", [{ on: "use", fx: "lock" }]);
	// Balance (Runde 3)
	set("sc_elf_skirmisher", { strength: "3" });
	set("ps_dwarf_mercenary", { strength: "4" });
	set("sy_fence", { px: [{ on: "deploy", fx: "coins", n: 4 }] });
	set("sy_payroll_specialist", { px: [{ on: "deploy", fx: "coins", n: 3 }] });
	set("sy_halfling_safecracker", { px: [{ on: "deploy", fx: "coins", n: 3 }] });
	set("sy_madame_luiza", { px: [{ on: "deploy", fx: "coins", n: 5 }] });
	set("sy_nathaniel_pastodi", { px: [{ on: "deploy", fx: "coins", n: 2 }] });
	set("sy_francis_bedlam", { px: [{ on: "use", fx: "coins", n: 6 }] });
	set("pr_redanian_knight", { strength: "6" });
	set("pr_tridam_infantry", { strength: "4" });
	set("sc_isengrim", { px: [{ on: "aura", fx: "tagAura", tag: "elf", scope: "row", n: 1 }] });
	set("sc_dol_infantry", { strength: "4" });
	set("sy_px_ransacker", { strength: "5" });
	set("sy_cleaver_gang", { strength: "4" });
	set("pn_alba_pikeman", { strength: "4" });
	set("pn_crossbowman", { strength: "4" });
	set("pm_wh_rider", { strength: "5" });
	set("ne_impera_brigade", { strength: "3" });
	set("pk_greatsword", { strength: "4" });
	set("pk_raider", { strength: "5" });
	set("ne_young_emissary", { strength: "1" });
	set("sc_vrihedd_cadet", { px: [{ on: "aura", fx: "selfPer", what: "tag", tag: "elf", n: 1, max: 3 }] });
	set("ps_aelirenn", { px: [{ on: "deploy", fx: "summon", key: "sc_elf_skirmisher", n: 2 }] });
	set("ps_mahakam_guard", { strength: "3" });
	set("pn_rience", { px: [{ on: "aura", fx: "selfPer", what: "spies", n: 2, max: 3 }] });
	set("mo_eredin_the_treacherous", { px: [{ on: "use", fx: "sacrifice" }, { on: "use", fx: "draw", n: 1 }] });
	set("pr_battering_ram", { strength: "5" });
	set("pr_kaedweni_knight", { strength: "7" });
	set("pn_daerlan", { strength: "6" });
	set("ps_trapper", { strength: "5" });
	set("ne_impera_brigade", { px: [{ on: "aura", fx: "selfPer", what: "spies", n: 1, max: 3 }] });
	set("mo_eredin_the_treacherous", { px: [{ on: "use", fx: "sacrifice" }, { on: "use", fx: "draw", n: 2 }] });
	set("pm_wh_warrior", { strength: "6" });
	set("pm_ice_troll", { strength: "6" });
	set("sy_witch_hunter", { strength: "1" });
	set("sc_elf_skirmisher", { count: "3" });
	set("ps_elven_scout", { px: [{ on: "deploy", fx: "boost", t: "row", tag: "elf", n: 1 }], strength: "2" });
	set("pn_officer", { px: [{ on: "aura", fx: "tagAura", tag: "soldier", scope: "row", n: 2 }] });
	set("sy_whoreson_senior", { strength: "5" });
	set("pk_drakkar", { strength: "4" });
	set("pn_envoy", { strength: "2" });

	// ------------------------------------------------------------------ Überarbeitung 3: Manöver, Unwetter-Harpunen, Königsmörder
	set("ne_letho", { strength: "8", px: [{ on: "deploy", fx: "regicide", n: 3 }] });
	set("pk_drakkar", { img: "realms_skellige_fleet_2" });
	set("pk_whale_harpooner", { px: [{ on: "deploy", fx: "move", n: 1 }] });
	add("pk_blue_whale", "skellige", "siege", 6, "Blue Whale", "skellige_blue_whale", { count: "1", px: [{ on: "deploy", fx: "pull", n: 2 }] });
	// Scoia'tael: Hinterhalt & Manöver – eigene Einheiten wechseln die Reihe und lösen dabei „Bewegt“ aus
	add("ps_swordmaster", "scoiatael", "close", 5, "Elven Swordmaster", "scoiatael_elven_swordmaster", { count: "3", tags: "elf", px: [{ on: "moved", fx: "boost", t: "self", n: 3 }] });
	add("ps_hr_skirmisher", "scoiatael", "ranged", 4, "Aen Seidhe Skirmisher", "scoiatael_elf_skirmisher_1", { count: "3", tags: "elf", px: [{ on: "deploy", fx: "shift", n: 1 }, { on: "moved", fx: "damage", t: "rand", n: 1 }] });
	add("ps_sentry", "scoiatael", "ranged", 5, "Dol Blathanna Sentry", "scoiatael_dol_blathanna_sentry", { count: "3", tags: "elf", px: [{ on: "deploy", fx: "shift", n: 2 }] });
	add("ps_vrihedd_officer", "scoiatael", "close", 5, "Vrihedd Officer", "scoiatael_vrihedd_officer", { count: "3", tags: "elf", px: [{ on: "turnEnd", fx: "shift", n: 1 }] });
	add("nx_lebioda", "neutral", "close", 4, "Prophet Lebioda", "witcher_universe_prophet_lebioda", { ability: "hero", px: [{ on: "turnEnd", fx: "wander" }, { on: "journey", fx: "boost", t: "self", n: 10 }] });
	add("nx_marching_orders", "special", "", 0, "Marching Orders", "realms_marching_orders", { count: "1", px: [{ on: "play", fx: "shift", n: 3 }] });
	return P;
})();
