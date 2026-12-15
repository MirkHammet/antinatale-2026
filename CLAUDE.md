# Antinatale 2026: regole per chi lavora su questo repository

Web app privata per una festa tra amici (omaggio da fan ai Prophilax). Testi in italiano, tono goliardico.
Il piano completo è nel Doc del progetto; qui ci sono le regole tecniche comuni a tutti i sotto task.

## Regole fisse

- Niente materiali dei Prophilax nel repository (è pubblico): loghi, immagini, testi delle canzoni e MP3 stanno
  nel database o nel bucket privato `grafica`, leggibili solo dopo l'accesso. Mai testi delle canzoni a memoria.
- Tutto passa da Supabase (progetto `ndttyxncyucmqmplwlwb`). Niente server da tenere acceso, tranne il player locale sul Mac.
- Ogni tabella ha RLS. Le funzioni privilegiate stanno nello schema `private` (non esposto), con `search_path = ''`.
  Helper: `private.e_membro()`, `private.e_staff()`, `private.voto_aperto()`.
- Le nuove tabelle non ricevono privilegi in automatico: fai `grant` espliciti ad `authenticated` (solo ciò che serve)
  e `service_role`. Mai ad `anon`.
- Migrazioni in `supabase/migrations/AAAAMMGGhhmmss_nome.sql`, applicate con il connettore Supabase. Una per sotto task,
  con tabelle prefissate dal gioco (`tombola_*`, `quiz_*`, `ruota_*`).
- Punti dei giochi: sempre in `public.punti` (colonna `gioco`), mai tabelle di punteggio parallele. La classifica generale
  è la vista `classifica_generale`.
- Stato in diretta: la riga unica `public.serata` (cosa suona, gioco attivo); comandi tablet → player in `public.comandi_regia`.
- Realtime: aggiungi le tue tabelle a `supabase_realtime` solo se i client le devono seguire.

## Codice

- Vite + React + TypeScript, tre app separate: `index.html` (ospiti), `regia.html` (staff), `tv.html` (player/TV sul Mac).
  Il codice della regia non va mai importato dall'app ospiti.
- Codice comune in `src/comune/` (client Supabase, sessione, tema, `useSerata`, `useRicaricaSu`).
- Giochi lato ospite in `src/ospiti/giochi/<gioco>/`, lato regia in `src/regia/<gioco>/`, lato TV in `src/tv/<gioco>/`.
- Grafica: `src/comune/tema.css` (blu notte innevata, oro, rosso; font Bangers, Anton, Permanent Marker), come la locandina.
- Pensata per il telefono: tocchi grandi, niente hover, testi leggibili. I testi delle canzoni si mostrano con `white-space: pre-line`.
- Prima di aprire una pull request: `npm run check` e `npm run build` devono passare.
- Pull request verso `main`, un ramo per sotto task. GitHub Pages pubblica `main` da solo.
