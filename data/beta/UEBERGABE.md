# Übergabe: Gwent Beta 0.9.24.3.432 – Daten & Regeln

Ergebnisse aus einem anderen Chat für den Modus „Gwent Beta“. Alle Dateien liegen in `data/beta/`.

## Wichtigste Erkenntnisse
- **api.gwent.one liefert nur die aktuelle Version (14.10.0)**. Der Parameter `version` wird ignoriert, auch `version=beta`. Für Beta-Daten ist die API also **nicht** nutzbar.
- **Echte Beta-Daten** stammen aus dem Repo GwentBetaClassic (`~/Downloads/GwentBetaClassic--main/GwentBetaClassic--main/data/beta924/normalized/catalog.json`). Die Datei ist aus dem Original-Client 0.9.24.3.432 extrahiert und enthält englische und russische Texte.
- Die Karten-IDs sind seit der Beta gleich geblieben (z. B. Letho 162101). Die Art-IDs der Beta (z. B. 1621010) passen dagegen nicht zu gwent.one.

## Dateien
| Datei | Inhalt |
|---|---|
| `karten_beta.json` | 690 Karten: 479 sammelbar (davon 21 Anführer), 211 Tokens. Felder: card_id, name, sammelbar, anfuehrer, fraktion, farbe (Gold/Silver/Bronze/Leader), typ (Unit/Special), seltenheit, staerke, ruestung, timer, kategorien, faehigkeit (Klartext, Zahlen aufgelöst), faehigkeit_markup (mit `<keyword=x>`), keywords, flavor, werte, spying, spielbar_eigene_seite/gegner_seite, bild (`bilder/<Fraktion>/<id>_<Name>.jpg`) |
| `keywords_beta.json` | 79 offizielle Keyword-Erklärungen aus dem Beta-Client (code, keyword, erklaerung, karten) |
| `reiheneffekte_beta.json` | Hazards/Boons mit Client-Werten (Frost 2, Fog 2, Rain 1, Storm 2/1/1, Heatwave 2, Ragh Nar Roog 2, Dragon's Dream 4, Pit Trap 3, Golden Froth 1, Full Moon 2, Blood Moon 2) und auslösenden Karten |
| `regeln.json` | Spielregeln Beta: Deckbau 25–40 Karten, max. 4 Gold / 6 Silber je 1×, Bronze 3×, kein Recruit Cap; 3 Reihen, max. 9 Einheiten pro Reihe; Ziehen 10/2/1; Mulligan 3/1/1 (abgeleitet); Gleichstand = beide gewinnen die Runde; keine Gold-Immunität (nur Keyword Immune); Hazards ohne Zuglimit, werden durch neue Reiheneffekte ersetzt und am Rundenende entfernt |
| `gwent_beta_json.py` | erzeugt die drei JSONs aus catalog.json neu (`--sprache en_us` oder `ru_ru`) |
| `gwent_beta_bilder.py` | lädt die Bilder passend zu karten_beta.json (über Karten-ID → aktuelle Art-ID bei gwent.one; Ersatz: gerenderte Karte als PNG). Achtung: Bei später geänderten Bildern kommt das neue Bild |

## Hinweise zur Umsetzung
- Tokens (`sammelbar: false`) werden für Spawn/Create/Transform gebraucht und dürfen nicht in den Deckbuilder.
- `spying: true` heißt: Die Karte wird auf die Seite des Gegners gespielt, ihre Stärke zählt für ihn.
- Deutsche Kartentexte gibt es im Client nicht, nur EN/RU. Für Deutsch müssen die Texte übersetzt werden.
- Das Feld `regeln.json → sicherheit` zeigt, was belegt ist (`sicher`), was abgeleitet ist und was vom Nutzer festgelegt wurde (`nutzerangabe`).
