-- La regia carica e sostituisce le immagini della grafica (bucket privato, letto dai membri).
create policy "la regia carica la grafica" on storage.objects for insert to authenticated
  with check (bucket_id = 'grafica' and (select private.e_staff()));
create policy "la regia aggiorna la grafica" on storage.objects for update to authenticated
  using (bucket_id = 'grafica' and (select private.e_staff()))
  with check (bucket_id = 'grafica' and (select private.e_staff()));
create policy "la regia cancella la grafica" on storage.objects for delete to authenticated
  using (bucket_id = 'grafica' and (select private.e_staff()));
