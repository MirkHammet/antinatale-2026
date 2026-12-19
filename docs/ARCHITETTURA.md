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
  `vista {auto | testo | classifica | logo}`, `ricarica`, `rileggi_proiezioni`, `dita {recap, avanza, scaletta_id?}`,
  `scaletta_attiva {lista: principale | intervallo, subito?}` (tipi in `src/comune/player.ts`).
- L'estratto del quiz non tocca `serata.brano_id`: la risposta resta segreta. Mette in pausa il brano in corso.
- Il player aggiorna `serata` (media, brano, versione, `scaletta_id`, `in_riproduzione`, `iniziato_il`) e manda ogni secondo
  lo stato istantaneo (posizione, volume, prossimo) in broadcast sul canale Realtime `player-antinatale`, senza scrivere nel database.
- `scaletta`: creata dalla classifica del voto, riordinata dalla regia. Con l'automatico acceso, a fine brano la TV mostra le
  classifiche per 10 secondi e poi parte il prossimo. Due liste (`scaletta.lista`): `principale` (dal voto, con gli
  intervalli Dita) e `intervallo` (giochi, sigarette, cena). Il player segue `serata.scaletta_attiva`; cambiando lista si
  riparte dalla prima voce non suonata di quella lista, quindi l'intervallo non consuma la principale. L'intervallo
  non ha Dita né intro staccate e ricomincia da capo quando finisce (si azzerano i suoi `suonato_il`).
  "Crea dalla classifica" (scheda Scaletta) rifà la principale con i primi N votati (N scelto in regia, 60 di default,
  ricordato sul tablet) e un intervallo Dita ogni 3 brani, poi rifà l'intervallo: tutte le canzoni votabili che non sono
  nella principale, prima le votate in ordine di classifica, poi le altre mescolate. "Rigenera l'intervallo" rifà solo quello.
- Versione automatica (`versione_id` null, `play {brano_id}`): la live se c'è, poi lo studio dello stesso album, poi uno
  studio qualsiasi, poi la prima; mai karaoke. Regola unica in `src/comune/versioni.ts` (player e regia). Intro staccate
  solo se hanno lo stesso album della versione scelta (quindi niente intro sulle live). Il testo segue la versione
  (`versioni.testo_id`, poi `brani.testo_id`). Lo Squizz sceglie le sue versioni da sé.

## Dita dei San Culamo

- I 14 Dito sono i brani `dito-1` ... `dito-14` (tipo `intermezzo`, non votabili: restano fuori dai versi dello Squizz,
  che prende solo `tipo = 'canzone'`). Testi in `testi` con id `dito-N`, collegati da `brani.testo_id`; finché Mirko non
  li carica contengono "Testo in arrivo".
- Caricare i testi: `/mnt/project-files/contenuti/dita-testi.md` (una sezione `## Dito N` a testa), poi
  `python3 /mnt/project-files/contenuti/carica-dita.py dita-testi.md > dita.sql` ed eseguire `dita.sql` col connettore
  (sono `update public.testi set testo = ... where id = 'dito-N'`). Attenzione: `importa-catalogo` riscrive
  `brani.testo_id` dal JSON; se si reimporta il catalogo, rilanciare
  `update public.brani set testo_id = id where id ~ '^dito-([1-9]|1[0-4])$'`.
- Stato nella riga unica `dita_stato` (Realtime): `prossimo` (1-14, 15 = finite), `recap` (`chiedi` | `sempre` | `mai`; `chiedi_recap` non si usa più), `fino_a` (fin dove
  arriva la Dita in corso, per i testi cumulativi), `domanda_scaletta_id`/`domanda_scade_il` (pop-up di recap in regia).
- Una voce `scaletta.tipo = 'dita'` (brano_id null) non ha un Dito fisso: quando il player ci arriva prende `prossimo`.
  Con recap `sempre` parte il recap senza chiedere, con `mai` solo il nuovo Dito; con `chiedi` scrive la domanda in `dita_stato` e la regia mostra "Recap delle Dita?" (nel mini player,
  da qualunque scheda) con 10 s: Sì = comando `dita {recap: true, avanza: true, scaletta_id}`, dal Dito 1 fino al nuovo
  di fila; No o nessuna risposta = solo il nuovo. Dita finite: l'intervallo si salta.
- Scheda di regia 🖕 Dita: stato, recap Chiedi / Sempre / Mai, "Fai partire il Dito N" / "Recap fino al Dito N" (avanzano),
  "Solo recap" (fino all'ultimo suonato, non avanza), cambio del prossimo Dito.
- Durante una Dita la TV (`SchermoBrano`) e la pagina Live mostrano i testi dal Dito 1 fino a `fino_a`, con quello in
  riproduzione evidenziato (`src/comune/TestoDita.tsx`). Tutti i testi passano da `src/comune/TestoCanzone.tsx`.
- Bestemmie subliminali (solo pagina Live dei telefoni, mai TV né Dita): `TestoCanzone` con la prop `subliminale`
  (`src/comune/subliminali.ts`). Una riga vuota singola su 5 tra le strofe (almeno 1 se ce n'è una), al massimo 2
  per canzone; nei testi senza righe vuote (quasi due su tre) una riga sottile aggiunta ogni 12 versi, al massimo 2. Scelta
  deterministica col seme = id del testo. Le bestemmie arrivano dalla rpc `subliminali()` (bestemmie preferite dei
  profili con biglietto + voci attive "bestemmia" della Trombola), mai dal repo. Il testo resta nella riga vuota
  (altezza invariata) con un colore che stacca dallo sfondo del 5% circa (`tema.css`, `.verso.subliminale`).
- TV: proiezione a tutto schermo > schermo del gioco attivo (`SCHERMI_TV[serata.gioco_attivo]`) > vista scelta dalla regia >
  testo del brano in corso > classifiche.

## Rota del Porcoddio e pila dei gadget

- 12 spicchi (`ruota_spicchi`): 4 premio, uno per piatto di stampa (`piatto` bianco, marrone, rosa, blu, colore dello
  spicchio = colore del piatto), 4 penitenza, 4 punti (+10, −5, +5, −10), alternati. Se un piatto è esaurito il suo
  spicchio vale (e si disegna come) penitenza: lo calcolano `private.ruota_esegui` e `spicchiEffettivi` in `src/comune/ruota.ts`.
- Pila unica dei gadget: `ruota_premi` (18 statuine, `quantita` 1, `piatto`, `etichetta`). I rimasti (`ruota_premi_stato`)
  tolgono i premi della Rota (`ruota_giri` non annullati) e le assegnazioni degli altri giochi (`gadget_assegnati`).
  Gli altri giochi (Trombola, Torneo, Squizz) chiamano dalle loro funzioni security definer
  `private.gadget_estrai(gioco, riferimento, profilo_id)`: pezzo a caso (qualunque piatto), lock unico sulla pila
  (`private.gadget_blocca_pila`), idempotente per `(gioco, riferimento)`, `null` se la pila è vuota.
  La regia annulla con `gadget_annulla(id)` (il pezzo torna nella pila) e può darne uno a mano con `gadget_assegna`.
- Esito di un giro: `private.ruota_esegui` (premio con probabilità 25/40/60/100% al giro 1/2/3/4+, spicchio premio a caso
  tra i piatti non esauriti, poi un pezzo di quel piatto; altrimenti penitenza o punti). Penitenze con `extra`:
  `ospite` (la Rota sceglie un partecipante da imitare), `san_culamo` (un brano tra i San Culamo più votati in scaletta);
  il dettaglio finisce in `ruota_giri.extra`.
- Immagini dei gadget: `ruota_premi.immagine` = `gadget/<slug>.webp` nel bucket privato `grafica` (anteprime delle statuine,
  caricate con la funzione edge `carica-grafica`, protetta da `token_import`). Componente comune `src/comune/Gadget.tsx`
  (`SchedaGadget`, `CAMPI_GADGET` per gli embed `gadget:gadget_id (...)`).
- Trombola: `tombola_valori.gadget` dice quali premi danno anche un gadget (ambo, terno, quaterna, cinquina; la trombola no,
  vale 100 punti). Trigger su `tombola_premi`: dopo l'insert estrae il gadget (`riferimento = tombola:<partita>:<tipo>`) e scrive
  `gadget_id` o `gadget_esaurito`; dopo il delete (annullamento o "Azzera tutto") lo annulla e il pezzo torna nella pila.
- Squizz: `quiz_concludi()` dalla regia ferma la serie, rifiuta se c'è una domanda ancora aperta, congela la classifica grezza
  in `quiz_esito.classifica`, decreta il vincitore (a sorte tra i primi a pari merito, `sorteggiato`), estrae il gadget
  (`riferimento = squizz:<n>`) e porta la TV sullo Squizz (schermata di fine). Non scrive punti. Finché `quiz_esito.concluso`
  un trigger su `quiz_round` rifiuta i round nuovi; `quiz_riapri()` annulla il gadget e riapre.
- Modalità singola: la regia abilita un ospite (`ruota_abilita`), lui gira (`ruota_gira`) finché non vince.
- Modalità libera (`ruota_stato.libera`, `ruota_libera(bool)` dalla regia): ogni partecipante senza premio vede la leva e
  chiama `ruota_gira_libera(p_richiesta uuid, p_forza)`. Ogni giro è un turno a sé (`ruota_turni.libero`); la probabilità
  cresce coi giri senza premio di quell'ospite. Lock sulla riga `ruota_stato`: un giro alla volta, gli altri ricevono
  "Qualcuno sta girando, aspetta". La ruota resta occupata almeno 9 s e finché la TV non chiama `ruota_giro_finito(giro)`
  (al massimo 20 s); `ruota_sblocca()` dalla regia la libera subito. Lo stesso `p_richiesta` restituisce sempre lo stesso
  giro (doppio tocco, nuovo tentativo dopo un errore di rete).

## Analità: classifica generale e budget punti

Tutti i punti stanno in `public.punti` (colonna `gioco`). La vista `classifica_generale` (security invoker) somma per profilo:

| Colonna | Da dove viene |
| --- | --- |
| `tombola` | righe `gioco = 'tombola'` (premi della Trombola) |
| `quiz` | Squizz **normalizzato**: posizione tra i partecipanti (`presenze.partecipa`) per punti grezzi, valore dalla scala fissa; a pari merito la media arrotondata dei valori delle posizioni occupate. Finché nessuno ha punti Squizz vale 0 per tutti. Calcolato dal vivo da `private.quiz_normalizzato()`: nessuna riga scritta, resta giusto se un round viene annullato |
| `quiz_grezzo`, `quiz_posizione` | punti per risposta (righe `gioco = 'quiz'`) e posizione nel Squizz (null per chi non partecipa o se non si è ancora giocato) |
| `ruota` | righe `gioco = 'ruota'` |
| `torneo` | righe `gioco = 'picchiaduro'` (il torneo scrive con questo valore, già ammesso dal vincolo di `punti`) |
| `altro` | righe `gioco = 'manuale'` (punti a mano) |
| `totale` | `tombola + quiz (normalizzato) + ruota + torneo + altro` |
| `partecipa` | il profilo è tra i partecipanti della serata |

Le schermate dello Squizz (TV e telefono) mostrano la classifica grezza (`quiz_grezzo`); Analità (ospiti, TV, scheda 🏆 della regia)
mostra il totale e il dettaglio per gioco. Le scale stanno in un posto solo: `private.punti_scala(gioco)` (leggibile con la rpc
`punti_scala`).

### Budget punti (D11)

| Gioco | Punti | Ordine di grandezza per il vincitore |
| --- | --- | --- |
| Squizz | per posizione: 100, 80, 65, 52, 42, 34, 27, 21, 16, 12, 8, 5 | 100 |
| Torneo | solo top 3: 70, 45, 25 (`private.punti_scala('torneo')`) | 70 |
| Trombola | ambo 5, terno 10, quaterna 15, cinquina 25 (con gadget), trombola 100 senza gadget (`tombola_valori`, un vincitore per premio e partita) | 5-155 per partita, la trombola è quasi impossibile |
| Rota del Porcoddio | +5, +10, -5, -10 per spicchio | tipico tra -20 e +30 |
| Punti a mano | liberi dalla regia | - |

## Spettacoli in TV (pagelle, dashboard, Ultima Cena, torneo)

Meccanismo unico per le schermate a tutto schermo pilotate dalla regia (scheda 🎭 Spettacoli, `src/regia/spettacoli/`).

- `serata.gioco_attivo` vale `pagelle`, `dashboard`, `ultima_cena` (o `torneo`): la TV mostra lo schermo registrato in
  `src/tv/giochi/registro.ts` (codice in `src/tv/spettacoli/`). "Chiudi" rimette `gioco_attivo` a null solo se è uno
  spettacolo. L'app ospiti ignora i valori che non sono suoi giochi (`src/ospiti/pagine/Giochi.tsx`).
- `public.spettacolo` (riga unica, in realtime, letta e scritta solo dallo staff): `tipo`, `passo` (slide, profilo o fase),
  `dati` jsonb, `aggiornato_il`. Funzioni comuni in `src/comune/spettacoli.ts`: `avviaSpettacolo(tipo, dati, passo)`,
  `aggiornaSpettacolo({ passo, dati })`, `chiudiSpettacolo()`, hook `useSpettacolo()`. La TV riparte da capo a ogni
  cambio di `aggiornato_il`.
- Un nuovo spettacolo (es. il torneo): aggiungi l'id a `SPETTACOLI` in `src/comune/spettacoli.ts`, una riga nel registro TV
  e i suoi comandi nella scheda Spettacoli (o in una scheda di regia sua), usando `passo`/`dati` per lo stato.

| Spettacolo | `passo` | `dati` | Dati |
| --- | --- | --- | --- |
| `pagelle` | 0 copertina, 1..n profili in ordine di biglietto, n+1 chiusura | | `profili_pagelle` (solo staff) |
| `dashboard` | indice della slide (`SLIDE_DASHBOARD`) | | rpc `spettacolo_dashboard()` (solo staff, aggregati dal vivo) + `spettacolo_testi` (`dashboard.<slide>`, `dashboard.raccomandazioni.N`) |
| `ultima_cena` | | `{ fase: 'posa' \| 'scatto', conto: secondi, immagine }` | bucket privato `grafica`, `ultima-cena/ultima-cena-2026.jpg` |
| `torneo` | | | tabelle `torneo_*` (vedi "Torneo del picchiaduro"); lo avvia la scheda 🥊 Torneo |

- Pagelle e testi della dashboard li scrive Claude: script rieseguibili (`insert ... on conflict do update`) in
  `/mnt/project-files/contenuti/pagelle.sql` e `dashboard-testi.sql`, mai nel repo. Si correggono anche dalla regia (✏️).
- Ultima Cena: fotomontaggio e script in `/mnt/project-files/ultima-cena/`; il conto alla rovescia lo fa la TV da quando
  riceve il comando (niente orologi da sincronizzare); flash e otturatore (WebAudio) in TV. La funzione edge
  `grafica-serata` (token `impostazioni.token_import`, solo da riga di comando) dà gli URL firmati delle facce dei
  partecipanti e carica immagini in `grafica/ultima-cena/` o `grafica/spettacoli/`.

## Torneo del picchiaduro

Eliminazione diretta; il gioco gira sul Mac di Mirko, l'app tiene iscritti, tabellone, vincitori, punti e gadget.

- Iscritti: tutti i partecipanti (`presenze.partecipa`); `torneo_iscritti` tiene solo le eccezioni (regia: `torneo_iscrivi`).
- `torneo_genera(p_forza)` (regia): ordina per arrivo (inizio, prima di cena, dopo cena; a caso dentro ogni gruppo), crea un
  tabellone da 2^k con i primi incontri per chi arriva prima e i bye ai più tardivi (incontri con `bye`, vincitore già segnato).
  Ogni generazione apre una nuova `torneo_stato.edizione` (le righe vecchie restano). Con risultati già segnati serve
  `p_forza` (doppio tocco in regia): punti e gadget dell'edizione vecchia vengono tolti.
- Qualificazioni (più di 8 iscritti, fino a 16): `torneo_stato.gironi = 4`, il turno 1 sono 4 gironi all'italiana di
  amichevoli (`torneo_incontri.girone` A-D, membri in `torneo_gironi`, riempiti in ordine di arrivo: l'ultimo girone ha
  i tardivi). Classifica con la rpc `torneo_classifica(edizione)`: vittorie, poi scontri tra chi è a pari vittorie, poi
  `torneo_gironi.sorteggio` (casuale, fissato alla generazione). A girone completo i primi 2 vanno ai quarti (turno 2):
  A1-B2, C1-D2, B1-A2, D1-C2. Un risultato di girone si cambia finché i quarti di quel girone non sono giocati.
  Con 8 o meno iscritti niente gironi: tabellone diretto (con i bye se servono).
- `torneo_vince(incontro, vincitore | null)` (regia): segna o annulla; rifiuta se l'incontro dopo ha già un risultato.
  I turni dopo si riempiono da soli (`private.torneo_propaga`); la finale per il 3° posto (`posizione = 0` nell'ultimo turno,
  si gioca prima della finale) prende i perdenti delle semifinali. Prossimo incontro = il primo con due giocatori e senza
  vincitore, in ordine di turno e posizione.
- `private.torneo_esito`: col vincitore della finale estrae il gadget (`gadget_estrai('torneo', 'torneo:<edizione>', ...)`);
  a podio completo scrive i punti in `punti` con `gioco = 'picchiaduro'`, `riferimento = torneo:<edizione>:<posizione>`,
  scala `private.punti_scala('torneo')` (70/45/25). Se un annullamento cambia il podio, punti e gadget si rifanno.
- Schermi: regia `src/regia/torneo/`, TV `src/tv/torneo/` (spettacolo `torneo`: prossimo incontro + tabellone, poi il
  campione con il gadget), ospiti `src/ospiti/giochi/torneo/` (sola lettura: quando tocca a te). Tabellone comune in
  `src/comune/Tabellone.tsx`, dati in `src/comune/torneo.ts`.
