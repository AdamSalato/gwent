#!/bin/sh
# Verschiebt die nicht mehr geladenen Kartendaten der Novigrad Tavern Version in den legacy-Ordner.
# Einmal ausführen im Projektordner:  sh tools/aufraeumen.sh
set -e
cd "$(dirname "$0")/.."
[ -f javascript/cards_nt.js ] && git mv javascript/cards_nt.js legacy/novigrad-tavern/cards_nt.js
echo "Fertig. Jetzt committen."
