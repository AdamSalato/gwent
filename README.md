# Gwent - Fanmade Project

Das Kartenspiel Gwent aus *The Witcher 3* im Browser – gegen die KI oder online gegen Freunde.
Basiert auf [Gwent Classic](https://github.com/asundr/gwent-classic) (Version 3.1 bzw. 5.0), wurde aber komplett neu aufgebaut.

## Funktionen

- **Zwei Spielmodi** (Umschalter im Hauptmenü):
  - **Classic** – das Original aus The Witcher 3 inkl. *Herzen aus Stein* und *Blood & Wine*: 5 Fraktionen (Nördliche Königreiche, Nilfgaard, Monster, Scoia'tael, Skellige) + Neutrale, 22 Anführer, je ein „Base Deck“ pro Fraktion als Starterdeck
  - **Gwent Beta** – das eigenständige *GWENT: The Witcher Card Game* in der letzten Open-Beta-Version v0.9.24: 480 Karten + Tokens, 21 Anführer (als Einheit einmal pro Partie spielbar), Gold/Silber/Bronze (25–40 Karten, max. 4 Gold, 6 Silber, Bronze 3×), drei frei wählbare Reihen mit Positionen (max. 9 Einheiten), Gefahren & Segen pro Reihe, Rüstung, Sperre, Spionage, Überfall, Resilienz; Ziehen 10/2/1, Tauschen 3/1/1, Gleichstand = beide gewinnen die Runde; Kartentexte Deutsch oder Englisch (Einstellungen → Kartensprache); 5 Starterdecks
- Starterdecks bleiben erhalten und können als Kopie bearbeitet werden; eigene Decks gehören jeweils zu einem Modus
- **Gegen die KI** in drei Schwierigkeitsgraden (die KI simuliert jeden möglichen Zug und plant ihr Passen) – oder **KI gegen KI** zuschauen
- **Online gegen Menschen**: Raum erstellen, Code oder Link teilen, spielen – ohne eigenen Server (WebRTC über PeerJS)
- **Deckbuilder** mit Suche, Filtern (Reihe, Held, Spezial, Fähigkeit, nur Fraktion / nur Neutral), Sortierung, kompakter Deckliste, Anführerwahl und **Import/Export als JSON** (Datei oder Zwischenablage; auch das alte Gwent-Classic-Format)
- **Lesbare Effekte**: deutsche Beschreibungen aller Fähigkeiten, Karteninspektor beim Überfahren, Detailansicht per Rechtsklick/langem Drücken, Spielverlauf
- **Musik und Soundeffekte** getrennt abschaltbar (♫ / 🔊 oben rechts bzw. im Spiel unten rechts), Lautstärke in den Einstellungen
- Statistik (Siege, Niederlagen, beste Serie), Emotes im Online-Modus, Revanche
- **Handy, Tablet und Web-App**: Touch-Bedienung, angepasste Menüs und Deckbuilder, installierbar als App (Vollbild, offline gegen die KI)

## Auf dem Handy spielen / als App installieren

- Im **Querformat** spielen (im Hochformat erscheint ein Hinweis). Das Spielbrett nutzt auf Handys die volle Bildschirmbreite.
- **Tippen** ersetzt den Klick, **langes Drücken** den Rechtsklick (Kartendetails). Handkarten lassen sich auch auf eine Reihe **ziehen**.
- **Installieren:** In Chrome/Edge (Android, PC) erscheint im Hauptmenü „⤓ Als App installieren“; auf dem iPhone/iPad in Safari **Teilen → Zum Home-Bildschirm**. Die App startet dann im Vollbild und im Querformat.
- **Offline:** Nach dem ersten Besuch funktioniert das Spiel gegen die KI auch ohne Internet (Service Worker `sw.js`). Programmcode wird immer zuerst frisch aus dem Netz geladen, Bilder und Sounds kommen aus dem Speicher. Für Online-Partien und Musik ist weiterhin Internet nötig.

## Auf GitHub Pages veröffentlichen

1. Workflow-Datei an ihren Platz verschieben (einmalig):
   ```bash
   mkdir -p .github/workflows && mv tools/pages.yml .github/workflows/pages.yml
   ```
2. Alles in das Repository `gwent` pushen.
3. Im Repository: **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
4. Fertig – der Workflow `.github/workflows/pages.yml` läuft bei jedem Push auf `main`. Er erzeugt automatisch kleine **WebP-Vorschaubilder** (`tools/make_thumbs.py`, ca. 95 % weniger Bilddaten) und veröffentlicht die Seite unter `https://<benutzername>.github.io/gwent/`.

Alternativ (ohne Actions, Source „Deploy from a branch“) funktioniert die Seite auch – dann werden die großen Originalbilder geladen. Wer das will, kann die Vorschaubilder einmal lokal erzeugen und mitcommitten:

```bash
pip install pillow
python3 tools/make_thumbs.py
```

## Lokal spielen

`index.html` lässt sich direkt im Browser öffnen. Für Musik, Schriftarten und den Online-Modus ist eine Internetverbindung nötig.
Zum Testen des Online-Modus im selben Browser: `index.html?local=1` in zwei Tabs öffnen (lokaler Kanal statt WebRTC).

## Online-Modus – wie er funktioniert

Beide Browser berechnen das Spiel selbst mit demselben Zufalls-Seed (Lockstep); übertragen werden nur die Entscheidungen.
Die Verbindung läuft direkt zwischen den Browsern (WebRTC); nur der Verbindungsaufbau nutzt den kostenlosen öffentlichen PeerJS-Server.
In sehr restriktiven Netzwerken (manche Firmen- oder Mobilfunknetze) kann der direkte Verbindungsaufbau scheitern – dann hilft meist ein anderes Netz.
Jeder Zug wird per Prüfsumme abgeglichen; bei Abweichungen erscheint ein Hinweis.

## Deck-Format (JSON)

```json
{
  "title": "Mein Deck",
  "faction": "realms",
  "leader": "nr_foltest_king",
  "cards": [["spe_horn", 1], ["nr_ballista", 1], ["ntr_geralt", 1]]
}
```

Fraktionen: `realms`, `nilfgaard`, `monsters`, `scoiatael`, `skellige`.
Kartenschlüssel stehen in `javascript/cards.js` (Classic) bzw. `javascript/cards_beta.js` (Gwent Beta). Eine Liste mehrerer Decks (`[ {...}, {...} ]`) wird ebenfalls importiert.

## Projektstruktur

| Datei | Inhalt |
|---|---|
| `index.html` | Die komplette App (Menü, Deckwahl, Deckbuilder, Spiel) |
| `rules.html` | Regeln auf Deutsch |
| `css/style.css` | Gestaltung |
| `javascript/cards.js`, `decks.js` | Classic-Karten und Starterdecks |
| `javascript/beta.js`, `beta_fx.js`, `cards_beta.js`, `decks_beta.js` | Gwent Beta: Regel-Engine, Karteneffekte, Kartendaten, Starterdecks |
| `javascript/abilities.js` | Deutsche Texte für Fähigkeiten, Anführer und Fraktionen |
| `javascript/gwent.js` | Spiel-Engine (ohne DOM, deterministisch) |
| `javascript/ai.js` | KI-Gegner |
| `javascript/ui.js` | Spielbrett, Animationen, Eingaben |
| `javascript/deckbuilder.js` | Deckbuilder |
| `javascript/net.js` | Online-Modus |
| `javascript/app.js`, `store.js`, `audio.js`, `cardview.js` | Navigation, Speicher, Sound, Kartendarstellung |
| `manifest.webmanifest`, `sw.js`, `images/app/` | Web-App: Name, Symbole, Offline-Speicher |
| `tools/make_thumbs.py` | Erzeugt WebP-Vorschaubilder |

Eigene Decks, Einstellungen und Statistiken werden im Browser (localStorage) gespeichert.

## Legacy: Classic Plus und Novigrad Tavern Version

Beide Modi sind nicht mehr wählbar. Karten, Startdecks und die nur dort genutzten Artworks liegen unter `legacy/classic-plus/` und `legacy/novigrad-tavern/` (jeweils mit README und JSON). Der zugehörige Regelcode in `javascript/gwent.js` ist noch enthalten, wird aber nicht mehr geladen bzw. ausgeführt.

## Bilder für Gwent Beta

Die Kartenbilder für den Beta-Modus kommen aus dem Ordner `gwentCardImages` (Zuordnung über Karten-ID bzw. Namen). Einmalig im Projektordner ausführen – das Skript kopiert sie verkleinert nach `images/beta/<ID>.jpg` (mit Pillow auf 400 px Breite, sonst unverändert):

```bash
python3 tools/beta_bilder.py ~/Downloads/gwentCardImages/gwent_bilder
```

Kartendaten: `javascript/cards_beta.js` (aus gwent-data-release, Tag v0.9.24, inkl. deutscher Texte), Effekte: `javascript/beta_fx.js`, Regeln/Engine: `javascript/beta.js`.

## Premium-Karten (animiert, Gwent Beta)

Die animierten Premium-Versionen werden von gwent.one geladen, mit ffmpeg verkleinert (300 px, VP9) und unter `images/premium/<ID>.webm` gespeichert. `images/premium/index.json` listet, welche Karten eine Premium-Version haben:

```bash
sudo apt install ffmpeg            # einmalig
python3 tools/premium_videos.py    # alle Karten (dauert eine Weile, kann abgebrochen und fortgesetzt werden)
```

Alle Karten mit Video laufen dann animiert – im Deckbuilder und im Spiel (nur sichtbare Videos spielen). Im Deckbuilder lässt sich pro Karte (✦ in der Deckliste, beim Anführer per Knopf) oder für das ganze Deck („Alle Premium“ / „Alle normal“) die normale Version wählen; das wird im Deck gespeichert (`normal`), exportiert und online auch beim Gegner gezeigt. In den Einstellungen lassen sich die Animationen abschalten – auf Handys/Tablets sind sie standardmäßig aus.

## Aus der alten Version nicht mehr benötigt

Diese Dateien werden nicht mehr verwendet und können gelöscht werden:

```bash
git rm -r javascript/factions.js javascript/gametracker.js javascript/rules.js css/pure.min.css images/lg
```

## Lizenz & Hinweise

Code: siehe `LICENSE` (MIT mit „Commons Clause“ der Vorlage – nicht verkaufen).
Gwent, The Witcher sowie alle Bilder und Sounds gehören CD PROJEKT RED. Dies ist ein nicht-kommerzielles Fan-Projekt.
