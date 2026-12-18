# Architettura

## Accesso

1. L'ospite apre il link privato `https://mirkhammet.github.io/antinatale-2026/?invito=<codice>`; il codice resta sul telefono.
2. Scrive nome e password (proposta: `porcodio1`). Il client prova `signInWithPassword` con l'email derivata dal nome
   (`<slug>@ospiti.antinatale.app`, vedi `src/comune/slug.ts`).
3. Se l'accesso fallisce, chiama la funzione edge `accesso`, che controlla il codice invito, crea l'utente e il profilo
   (ruolo `staff` per gli slug elencati in `impostazioni.staff`) oppure risponde che il nome esiste già.
4. Stesso nome = stesso profilo. Chi si registra direttamente con l'API senza passare da `accesso` non ha un profilo
   e le regole RLS non gli mostrano nulla.

## Tabelle principali

| Tabella | Chi legge | Chi scrive |
| --- | --- | --- |
| `profili` | membri | la funzione `accesso`; ognuno i propri campi; la regia |
| `album`, `brani`, `versioni`, `testi` | membri | funzione `importa-catalogo` |
| `proiezioni` | membri | regia/player |
| `serata` (riga unica) | membri | regia |
| `comandi_regia` | regia | regia |
| `voti` | ognuno i propri (voto segreto) | ognuno i propri, finché il voto è aperto |
| `classifica_brani` | membri | trigger sui voti |
| `punti` | membri | regia e funzioni dei giochi |
| `impostazioni` | nessun client | solo funzioni edge |

## Catalogo

Sorgente: `/mnt/project-files/catalogo/brani.json` (generato dalla cartella locale di Mirko). Si ricarica con la funzione
edge `importa-catalogo` (token in `impostazioni.token_import`). `versioni.percorso` è relativo alla cartella
`antinatale` sul Mac: il player locale lo serve come `/media/<percorso>`.

## Voto

Voti illimitati, uno per brano (peso 1); un oro (5) e tre argenti (3) a testa. Trigger e indice unico fanno rispettare
le regole; `classifica_brani` tiene i totali anonimi per la classifica live. Chiusura: `serata.voto_chiude_il`
(sabato 19 dicembre 2026, 15:00) o `serata.voto_aperto = false`.

## Regia, player e TV

- `tv.html` gira sul Mac collegato alla TV, aperta dal server locale `player/server.mjs` (doppio clic su
  `player/Antinatale Player.command`), che serve l'app e `/media/<percorso>` dalla cartella antinatale. Vedi `player/LEGGIMI.md`.
- La regia (tablet, telefono) scrive in `comandi_regia`; il player li esegue in ordine e segna `eseguito_il` ed `errore`.
  All'avvio i comandi più vecchi di 60 secondi vengono scartati. Comandi: `play {brano_id | versione_id | scaletta_id}`,
  `play_pausa`, `pausa`, `riprendi`, `stop`, `prossimo`, `precedente`, `volume {valore | delta}`, `cerca {posizione_s | delta_s}`,
  `proiezione {proiezione_id}`, `estratto {versione_id, percorso, inizio_s, durata_s, round_id}`, `auto {attivo}`, `pausa_brani {secondi}`,
  `vista {auto | testo | classifica | logo}`, `ricarica`, `rileggi_proiezioni` (tipi in `src/comune/player.ts`).
- L'estratto del quiz non tocca `serata.brano_id`: la risposta resta segreta. Mette in pausa il brano in corso.
- Il player aggiorna `serata` (media, brano, versione, `scaletta_id`, `in_riproduzione`, `iniziato_il`) e manda ogni secondo
  lo stato istantaneo (posizione, volume, prossimo) in broadcast sul canale Realtime `player-antinatale`, senza scrivere nel database.
- `scaletta`: creata dalla classifica del voto, riordinata dalla regia. Con l'automatico acceso, a fine brano la TV mostra le
  classifiche per 10 secondi e poi parte il prossimo.
- TV: proiezione a tutto schermo > schermo del gioco attivo (`SCHERMI_TV[serata.gioco_attivo]`) > vista scelta dalla regia >
  testo del brano in corso > classifiche.
