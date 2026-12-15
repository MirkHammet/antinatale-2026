-- La regia (PannelloPlayer) segue in diretta l'elenco delle proiezioni che il player sul Mac aggiorna all'avvio:
-- senza la tabella nella pubblicazione, Supabase rifiuta l'intero canale Realtime.
alter publication supabase_realtime add table public.proiezioni;
