# Classic Plus (entfernt)

Der Modus „Classic Plus“ wurde im Dezember 2026 aus dem Spiel genommen. Hier liegt alles, was dazugehörte:

- `cards_plus.js` – Kartenpool (Klassisch + Syndikat + ausgewählte Karten aus Gwent Classic v5.0, datengesteuerte Effekte `px`)
- `decks_plus.js` – die Startdecks
- `karten_plus.json` – derselbe Kartenpool als JSON (inkl. Startdecks und Bildpfad je Karte)
- `images/sm/` – Artworks, die nur von Classic Plus genutzt wurden

Die Spiellogik (`pxDo` usw. in `javascript/gwent.js`) und die Fähigkeitstexte (`ABILITIES_PLUS` in `javascript/abilities.js`) sind noch im Code vorhanden.
Zum Reaktivieren: beide JS-Dateien zurück nach `javascript/` legen, in `index.html` und `rules.html` wieder einbinden und die Bilder zurück nach `images/sm/` verschieben.
