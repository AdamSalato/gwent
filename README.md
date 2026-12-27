# Gwent - Fanmade Project

Gwent im Browser – gegen die KI oder online gegen Freunde, am PC, auf dem Handy oder als installierbare Web-App.
Zwei Modi: **Classic** (das Kartenspiel aus *The Witcher 3* inkl. Erweiterungen) und **Gwent Beta** (*GWENT: The Witcher Card Game*, Open Beta v0.9.24).

**Spielen:** `index.html` im Browser öffnen oder über GitHub Pages veröffentlichen (Workflow liegt in `.github/workflows/pages.yml`).

## Turnier-Modus

Im Hauptmenü können 2 bis 16 Teilnehmer ein K.-o.-Turnier starten. Über **Bearbeiten** wählt jeder vier Decks mit unterschiedlichen Fraktionen und Anführern. Die Paarungen lassen sich vor dem Start mischen. Freilose werden automatisch verteilt.

- **Lokal** spielen mehrere Menschen nacheinander an einem Gerät. Erst nach der Übergabe die eigene Hand aufdecken. Freie Plätze können mit KI besetzt werden.
- **Online** erstellt der Gastgeber einen Raum. Gäste wählen dieselbe Edition und treten mit dem sechsstelligen Raumcode bei. Pro Gerät bzw. Tab spielt eine Person. Der Gastgeber muss den Tab geöffnet lassen. Bei einer Unterbrechung im selben Tab erneut beitreten. Die laufende Partie beginnt mit denselben Decks von vorn, abgeschlossene Partien zählen weiter.
- **Challenger-Regeln** folgen dem [Conquest-Format](https://masters.playgwent.com/en/news/7121/tournament-decks). Beide Seiten bannen verdeckt je ein gegnerisches Deck. Wer mit jedem der drei übrigen Decks einmal gewinnt, kommt weiter. Beim nächsten Duell stehen alle vier Decks wieder bereit.
- **Best of 3** verwendet denselben Bann. Zwei Siege genügen, Siegerdecks bleiben verfügbar. In beiden Formaten wird bei Unentschieden mit denselben Decks wiederholt.

Über die Krone im Spiel öffnest du den Turnierbaum und die Standings. Wähle eine Paarung für die Decklisten und bisherigen Ergebnisse. Der Turnierstand wird pro Edition im Browser des Gastgebers gespeichert.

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
