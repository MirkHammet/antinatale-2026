#!/bin/zsh
# Doppio clic per accendere il player Antinatale sul Mac collegato alla TV.
# Avvia il server locale (media + app) e apre Chrome a schermo intero sulla pagina TV.
# Per spegnere: chiudi questa finestra del Terminale (o Ctrl+C) ed esci da Chrome con Cmd+Q.

QUI="${0:A:h}"
export ANTINATALE_DIR="${ANTINATALE_DIR:-$HOME/workspaces/mirko/antinatale}"
PORTA="${ANTINATALE_PORTA:-8026}"
URL="http://localhost:$PORTA/antinatale-2026/tv.html"

# Node: quello nel PATH, altrimenti l'ultimo installato con nvm o Homebrew.
NODE="$(command -v node)"
if [[ -z "$NODE" ]]; then
  for c in $HOME/.nvm/versions/node/*/bin/node(NOn) /opt/homebrew/bin/node /usr/local/bin/node; do
    [[ -x "$c" ]] && NODE="$c" && break
  done
fi
if [[ -z "$NODE" ]]; then
  echo "Non trovo Node.js. Installalo (brew install node) e riprova."
  read -k1 "?Premi un tasto per chiudere."
  exit 1
fi

echo "🎸 ANTINATALE 2026 · player"
echo "Node: $NODE ($("$NODE" -v))"
echo "Media: $ANTINATALE_DIR"
echo

# Se il player è già acceso non ne avvio un secondo: apro solo la pagina.
if ! curl -s -o /dev/null "http://localhost:$PORTA/api/stato"; then
  "$NODE" "$QUI/server.mjs" &
  SERVER=$!
  trap 'kill $SERVER 2>/dev/null' EXIT INT TERM
  for i in {1..40}; do
    curl -s -o /dev/null "http://localhost:$PORTA/api/stato" && break
    sleep 0.25
  done
fi

# Chrome con un profilo tutto suo: l'accesso staff resta salvato e l'audio parte senza clic.
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [[ -x "$CHROME" ]]; then
  "$CHROME" --user-data-dir="$HOME/.antinatale-player/chrome" \
    --autoplay-policy=no-user-gesture-required \
    --no-first-run --no-default-browser-check --disable-session-crashed-bubble \
    --start-fullscreen --app="$URL" >/dev/null 2>&1 &
else
  open "$URL"
fi

echo "Player acceso su $URL"
echo "Lascia aperta questa finestra durante la serata."
wait
