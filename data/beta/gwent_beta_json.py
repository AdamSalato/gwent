#!/usr/bin/env python3
"""
Erzeugt aus den Original-Client-Daten der Gwent Open Beta 0.9.24.3.432
(Repo GwentBetaClassic, Datei data/beta924/normalized/catalog.json):

    karten_beta.json     alle Karten inkl. Tokens, mit Werten, Texten, Keywords, Bildname
    keywords_beta.json   offizielle Keyword-Erklärungen der Beta + Karten, die sie nutzen
    reiheneffekte_beta.json  Hazards/Boons mit ihren echten Zahlenwerten aus dem Client

Aufruf:
    python gwent_beta_json.py PFAD/ZU/catalog.json [--ziel ordner] [--sprache en_us|ru_ru]
"""
import argparse
import collections
import json
import re
from pathlib import Path

FRAKTION = {1: "Neutral", 2: "Monsters", 4: "Nilfgaard", 8: "Northern Realms",
            16: "Scoia'tael", 32: "Skellige"}
FARBE = {1: "Leader", 2: "Bronze", 4: "Silver", 8: "Gold"}
SELTENHEIT = {1: "Common", 2: "Rare", 4: "Epic", 8: "Legendary"}
TYP = {4: "Unit", 2: "Special"}

# Reiheneffekte (LocationToken-Bits) – Namen über die Karten ermittelt, die sie auslösen
REIHENEFFEKT = {
    1: ("Biting Frost", "Hazard"), 2: ("Impenetrable Fog", "Hazard"),
    4: ("Torrential Rain", "Hazard"), 8: ("unbenutzt (8)", "Hazard"),
    16: ("Korathi Heatwave", "Hazard"), 32: ("Ragh Nar Roog", "Hazard"),
    64: ("Skellige Storm", "Hazard"), 128: ("Golden Froth", "Boon"),
    256: ("Full Moon", "Boon"), 512: ("Pit Trap", "Hazard"),
    1024: ("Dragon's Dream", "Hazard"), 2048: ("Blood Moon", "Hazard"),
    4096: ("unbenutzt (4096)", "Hazard"),
}


def text_sauber(s):
    """Client-Markup (<keyword=x>, <b>, <#hex>, \\n) in lesbaren Text umwandeln."""
    if not s:
        return ""
    s = s.replace("\\n", "\n")
    s = re.sub(r"</?keyword[^>]*>|</?b>|<#[0-9A-Fa-f]+>|</color>", "", s)
    return re.sub(r"[ \t]+\n", "\n", s).strip()


def variablen(knoten, ziel):
    a = knoten.get("attributes", {})
    if "Name" in a and "V" in a and a.get("Type", "").endswith("Var"):
        ziel.setdefault(a["Name"], a["V"])
    for k in knoten.get("children", []):
        variablen(k, ziel)
    return ziel


def finde(knoten, typ, ziel):
    a = knoten.get("attributes", {})
    if a.get("Type") == typ:
        ziel.append(a)
    for k in knoten.get("children", []):
        finde(k, typ, ziel)
    return ziel


def kategorie_bits(t):
    out = []
    for w, wort in enumerate(t.get("categoryWords", [])):
        v = int(wort["decimal"])
        out += [w * 64 + b for b in range(64) if v >> b & 1]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("catalog")
    ap.add_argument("--ziel", default="gwent_beta_daten")
    ap.add_argument("--sprache", default="en_us")
    args = ap.parse_args()

    d = json.loads(Path(args.catalog).read_text(encoding="utf-8"))
    if d.get("target") != "0.9.24.3.432":
        print("Warnung: catalog.json meldet Version", d.get("target"))
    loc = d["localization"][args.sprache]
    ziel = Path(args.ziel)
    ziel.mkdir(parents=True, exist_ok=True)

    # Fähigkeits-Variablen je Karte (für {Damage}, {MaxTargets} ...)
    var = collections.defaultdict(dict)
    effekt_quellen = collections.defaultdict(set)
    effekt_werte = {}
    for ab in d["abilities"]:
        tid = ab.get("templateId")
        if tid:
            variablen(ab["sourceTree"], var[tid])
            for a in finde(ab["sourceTree"], "LocationTokensVar", []):
                if a.get("V") not in (None, "0"):
                    effekt_quellen[int(a["V"])].add(tid)
        else:
            tok = int(ab["attributes"].get("LocationToken", 0))
            if tok:
                effekt_werte[tok] = {k: int(v) for k, v in variablen(ab["sourceTree"], {}).items()
                                     if k not in ("TargetRow", "Location")}

    templates = d["templates"]
    name_von = {t["templateId"]: loc.get(f'{t["templateId"]}_name', "") for t in templates}
    # Fallback: Werte der sammelbaren Version gleichen Namens
    var_nach_name = {}
    for t in templates:
        if t["attributes"].get("Availability") == "1":
            var_nach_name.setdefault(name_von[t["templateId"]], var[t["templateId"]])

    karten, kw_nutzung, offen = [], collections.defaultdict(list), []
    for t in templates:
        tid = t["templateId"]
        f = t["fields"]
        roh = loc.get(f"{tid}_tooltip", "")
        werte = dict(var_nach_name.get(name_von[tid], {}))
        werte.update(var[tid])
        werte.update({k: v for k, v in f.items() if k in ("Armor", "Power")})

        def ersetze(m):
            if m.group(1) in werte:
                return str(werte[m.group(1)])
            offen.append((tid, m.group(1)))
            return m.group(0)
        roh_aufgeloest = re.sub(r"\{(\w+)\}", ersetze, roh)
        keywords = list(dict.fromkeys(re.findall(r"<keyword=(\w+)>", roh)))
        bits = kategorie_bits(t)
        kategorien = [loc[f"card_category_{b}"] for b in bits if f"card_category_{b}" in loc]
        p = t.get("placement", {})
        eigene, gegner = int(p.get("PlayerSide", 0)), int(p.get("OpponentSide", 0))
        sammelbar = t["attributes"].get("Availability") == "1" and f.get("Kind") == 1
        if not name_von[tid]:
            continue  # interne Einträge ohne Namen (z. B. Fraktions-Platzhalter)
        fraktion = FRAKTION.get(f.get("FactionId"), str(f.get("FactionId")))
        karte = {
            "card_id": tid,
            "name": name_von[tid],
            "sammelbar": sammelbar,
            "anfuehrer": f.get("Tier") == 1,
            "fraktion": fraktion,
            "farbe": FARBE.get(f.get("Tier"), f.get("Tier")),
            "typ": TYP.get(f.get("Type"), f.get("Type")),
            "seltenheit": SELTENHEIT.get(f.get("Rarity"), f.get("Rarity")),
            "staerke": f.get("Power"),
            "ruestung": f.get("Armor"),
            "timer": None if f.get("InitialTimer", -1) < 0 else f["InitialTimer"],
            "kategorien": kategorien,
            "faehigkeit": text_sauber(roh_aufgeloest),
            "faehigkeit_markup": roh_aufgeloest.replace("\\n", "\n"),
            "keywords": keywords,
            "flavor": text_sauber(loc.get(f"{tid}_fluff", "")),
            "werte": werte,
            "spielbar_eigene_seite": eigene != 0,
            "spielbar_gegner_seite": gegner != 0,
            "spying": eigene == 0 and gegner != 0,
            "platzierung_roh": {"eigene": eigene, "gegner": gegner},
            "verknuepfte_karte": f.get("LinkedTemplateId") or None,
            "art_id_beta": int(t["art"]["ArtId"]),
            "audio_id": int(t["art"]["AudioId"]),
            "bild": f"bilder/{dateiname(fraktion)}/{tid}_{dateiname(name_von[tid])}.jpg",
            "kategorie_bits_roh": bits,
        }
        karten.append(karte)
        for k in keywords:
            kw_nutzung[k].append({"card_id": tid, "name": karte["name"], "fraktion": fraktion,
                                  "sammelbar": sammelbar})

    karten.sort(key=lambda k: (not k["sammelbar"], k["fraktion"], k["name"]))
    schreibe(ziel / "karten_beta.json", {
        "version": d.get("target"), "sprache": args.sprache,
        "anzahl": len(karten), "anzahl_sammelbar": sum(k["sammelbar"] for k in karten),
        "hinweis": "sammelbar=false sind Tokens/erzeugte Karten (Spawn/Create/Transform).",
        "karten": karten})

    # Keywords
    keywords = []
    for key, txt in loc.items():
        if not key.startswith("keyword_"):
            continue
        code = key[len("keyword_"):]
        m = re.match(r"<b><#[0-9A-Fa-f]+>(.*?):</color></b>\s*(.*)", txt, re.S)
        name, erkl = (m.group(1), m.group(2)) if m else (code, txt)
        keywords.append({"code": code, "keyword": name, "erklaerung": text_sauber(erkl),
                         "anzahl_karten": len(kw_nutzung.get(code, [])),
                         "karten": kw_nutzung.get(code, [])})
    keywords.sort(key=lambda k: k["keyword"].lower())
    schreibe(ziel / "keywords_beta.json", {"version": d.get("target"), "anzahl": len(keywords),
                                           "keywords": keywords})

    # Reiheneffekte
    effekte = []
    for bit in sorted(effekt_werte):
        name, art = REIHENEFFEKT.get(bit, (f"unbekannt ({bit})", "?"))
        effekte.append({"bit": bit, "name": name, "art": art, "werte": effekt_werte[bit],
                        "ausgeloest_von": sorted({name_von[q] for q in effekt_quellen.get(bit, [])})})
    entfernen = {bit: sorted({name_von[q] for q in qs}) for bit, qs in effekt_quellen.items()
                 if bit not in effekt_werte}
    schreibe(ziel / "reiheneffekte_beta.json", {
        "version": d.get("target"),
        "regel": loc.get("keyword_hazard", ""),
        "effekte": effekte,
        "masken_entfernen": {str(k): v for k, v in entfernen.items()}})

    print(f"karten_beta.json: {len(karten)} Karten ({sum(k['sammelbar'] for k in karten)} sammelbar)")
    print(f"keywords_beta.json: {len(keywords)} Keywords")
    print(f"reiheneffekte_beta.json: {len(effekte)} Reiheneffekte")
    if offen:
        print("Nicht aufgelöste Platzhalter:", offen)


def dateiname(text):
    text = re.sub(r"[^\w\- ]+", "", str(text), flags=re.UNICODE).strip()
    return re.sub(r"\s+", "_", text)[:80] or "unbenannt"


def schreibe(pfad, daten):
    pfad.write_text(json.dumps(daten, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
