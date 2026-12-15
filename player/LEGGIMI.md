# Player Antinatale (Mac collegato alla TV)

1. Copia questa cartella `player/` sul Mac (va bene ovunque, per esempio dentro `~/workspaces/mirko/antinatale/`).
2. Doppio clic su **Antinatale Player.command** (la prima volta: tasto destro → Apri, per il permesso di macOS).
   Si apre il Terminale con il server locale e Chrome a schermo intero sulla pagina TV.
3. Alla prima apertura entra con il profilo staff (resta salvato nel Chrome dedicato al player).

Cosa fa il server (`server.mjs`, solo Node, nessuna dipendenza):

- serve i media della cartella `~/workspaces/mirko/antinatale` come `/media/<percorso>` (percorsi di `versioni.percorso`);
- legge `Proiezioni/`: i `.mp4` diventano proiezioni disponibili, i `.lnk` sono segnaposto, gli AVI vengono
  convertiti da soli in MP4 H.264/AAC con ffmpeg (uno alla volta, il file nuovo compare accanto all'originale);
- serve l'app da GitHub Pages con una copia su disco (`~/.antinatale-player/sito`) se internet fa i capricci.

Variabili utili: `ANTINATALE_DIR` (cartella media), `ANTINATALE_PORTA` (8026), `ANTINATALE_DIST` (build locale, per le prove:
`npm run build && ANTINATALE_DIST=dist node player/server.mjs`).

Scorciatoie sulla TV: spazio play/pausa, ← → precedente/prossimo, ↑ ↓ volume, J/L −10/+10 s, S stop,
A vista automatica, T testo, C classifica, G logo, F schermo intero, H aiuto.
