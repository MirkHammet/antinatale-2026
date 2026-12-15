-- Bucket pubblico per le icone dell'app (manifest, apple-touch-icon, favicon).
-- Le icone devono essere scaricabili senza accesso, ma il repository e' pubblico e non deve contenere
-- materiali dei Prophilax: per questo stanno qui e non in public/. Solo lettura pubblica per URL;
-- nessuna policy su storage.objects, il caricamento passa dalla funzione edge carica-icone (service role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('icone', 'icone', true, 1048576, array['image/png', 'image/svg+xml'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
