# Gwent - Fanmade Project

Gwent im Browser – gegen die KI oder online gegen Freunde, am PC, auf dem Handy oder als installierbare Web-App.
Zwei Modi: **Classic** (das Kartenspiel aus *The Witcher 3* inkl. Erweiterungen) und **Gwent Beta** (*GWENT: The Witcher Card Game*, Open Beta v0.9.24).

**Spielen:** `index.html` im Browser öffnen oder über GitHub Pages veröffentlichen (Workflow liegt in `.github/workflows/pages.yml`).

## Deck-Format (JSON)

```json
{
  "title": "Mein Deck",
  "edition": "beta",
  "faction": "realms",
  "leader": "b200168",
  "cards": [["b122306", 3], ["b201704", 1]]
}
```

`edition`: `classic` oder `beta` · Fraktionen: `realms`, `nilfgaard`, `monsters`, `scoiatael`, `skellige`.
Kartenschlüssel stehen in `javascript/cards.js` (Classic) und `javascript/cards_beta.js` (Beta). Auch eine Liste mehrerer Decks wird importiert.

## Quellen

- Grundlage: [Gwent Classic](https://github.com/asundr/gwent-classic) von asundr (Classic-Karten und -Artworks)
- Beta-Kartendaten: [gwent-data-release](https://github.com/jamieadkins95/gwent-data-release) (v0.9.24, inkl. deutscher Texte)
- Beta-Artworks und animierte Premium-Versionen: [gwent.one](https://gwent.one) bzw. Kartenbilder aus dem Spiel
- Online-Modus: [PeerJS](https://peerjs.com) (WebRTC) · Schriften: Google Fonts

## Lizenz

Code: siehe `LICENSE`. Gwent, The Witcher sowie alle Bilder, Videos und Sounds gehören CD PROJEKT RED.
Dies ist ein nicht-kommerzielles Fan-Projekt.
