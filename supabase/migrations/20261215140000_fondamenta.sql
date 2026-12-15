-- Fondamenta Antinatale 2026: profili, catalogo, stato della serata, comandi di regia, punti, voto della setlist.
-- Convenzioni: nomi in italiano; RLS su ogni tabella; funzioni privilegiate nello schema private (non esposto).

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------- profili
create table public.profili (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 40),
  slug text not null unique,
  soprannome text check (char_length(soprannome) <= 40),
  ruolo text not null default 'ospite' check (ruolo in ('ospite', 'staff')),
  bestemmia_preferita text check (char_length(bestemmia_preferita) <= 120),
  anni_odio_gesu int check (anni_odio_gesu between 0 and 120),
  gruppo_preferito text check (gruppo_preferito in ('Prophilax', 'San Culamo', 'Dark Polo Gang')),
  foto_path text,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
comment on table public.profili is 'Un profilo per ospite. Creato solo dalla funzione edge accesso (nome + password + codice invito). ruolo staff = regia.';

create function private.e_membro() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profili where id = (select auth.uid()));
$$;

create function private.e_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profili where id = (select auth.uid()) and ruolo = 'staff');
$$;

revoke all on function private.e_membro(), private.e_staff() from public;
grant execute on function private.e_membro(), private.e_staff() to authenticated, service_role;

create function private.tocca_aggiornato_il() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.aggiornato_il := now();
  return new;
end;
$$;

create trigger profili_aggiornato_il before update on public.profili
for each row execute function private.tocca_aggiornato_il();

alter table public.profili enable row level security;
revoke all on public.profili from anon, authenticated;
grant select on public.profili to authenticated;
grant update (soprannome, bestemmia_preferita, anni_odio_gesu, gruppo_preferito, foto_path) on public.profili to authenticated;

create policy "membri leggono i profili" on public.profili for select to authenticated
  using ((select private.e_membro()));
create policy "ognuno modifica il proprio profilo" on public.profili for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "la regia modifica tutti i profili" on public.profili for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

-- ---------------------------------------------------------------- impostazioni (solo service role)
create table public.impostazioni (
  chiave text primary key,
  valore text not null
);
comment on table public.impostazioni is 'Segreti e parametri letti solo dalle funzioni edge (codice invito, slug dello staff). Nessun accesso da client.';
alter table public.impostazioni enable row level security;
revoke all on public.impostazioni from anon, authenticated;

-- ---------------------------------------------------------------- catalogo
create table public.album (
  id text primary key,
  titolo text not null,
  gruppo text not null,
  anno int,
  tipo text,
  cartella text not null
);

create table public.testi (
  id text primary key,
  testo text not null,
  fonte text
);

create table public.brani (
  id text primary key,
  titolo text not null,
  gruppo text not null,
  gruppi text[] not null default '{}',
  album_id text references public.album (id),
  anno int,
  traccia int,
  tipo text not null check (tipo in ('canzone', 'intro', 'intermezzo')),
  votabile boolean not null default false,
  testo_id text references public.testi (id),
  intro_di text references public.brani (id)
);
create index brani_album_id_idx on public.brani (album_id);
create index brani_testo_id_idx on public.brani (testo_id);
create index brani_intro_di_idx on public.brani (intro_di);

create table public.versioni (
  id bigint generated always as identity primary key,
  brano_id text not null references public.brani (id) on delete cascade,
  percorso text not null unique,
  album_id text references public.album (id),
  gruppo text,
  anno int,
  disco int,
  traccia int,
  durata_s numeric,
  tipo text not null check (tipo in ('studio', 'live', 'karaoke', 'intro', 'intermezzo')),
  testo_id text references public.testi (id),
  parti jsonb
);
comment on column public.versioni.percorso is 'Relativo alla cartella locale antinatale sul Mac; il player locale lo serve come /media/<percorso>.';
comment on column public.versioni.parti is 'Per i brani in piu tracce (Trombopolis): [{percorso, traccia, durata_s}] da suonare in fila.';
create index versioni_brano_id_idx on public.versioni (brano_id);
create index versioni_album_id_idx on public.versioni (album_id);
create index versioni_testo_id_idx on public.versioni (testo_id);

create table public.proiezioni (
  id text primary key,
  titolo text not null,
  percorso text not null unique,
  durata_s numeric,
  disponibile boolean not null default true,
  aggiornato_il timestamptz not null default now()
);
comment on table public.proiezioni is 'Film e video della cartella Proiezioni. La scrive il player sul Mac a ogni avvio, leggendo la cartella.';

alter table public.album enable row level security;
alter table public.testi enable row level security;
alter table public.brani enable row level security;
alter table public.versioni enable row level security;
alter table public.proiezioni enable row level security;
revoke all on public.album, public.testi, public.brani, public.versioni, public.proiezioni from anon, authenticated;
grant select on public.album, public.testi, public.brani, public.versioni, public.proiezioni to authenticated;
grant insert, update, delete on public.proiezioni to authenticated;

create policy "membri leggono gli album" on public.album for select to authenticated using ((select private.e_membro()));
create policy "membri leggono i testi" on public.testi for select to authenticated using ((select private.e_membro()));
create policy "membri leggono i brani" on public.brani for select to authenticated using ((select private.e_membro()));
create policy "membri leggono le versioni" on public.versioni for select to authenticated using ((select private.e_membro()));
create policy "membri leggono le proiezioni" on public.proiezioni for select to authenticated using ((select private.e_membro()));
create policy "la regia inserisce proiezioni" on public.proiezioni for insert to authenticated with check ((select private.e_staff()));
create policy "la regia aggiorna proiezioni" on public.proiezioni for update to authenticated using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia cancella proiezioni" on public.proiezioni for delete to authenticated using ((select private.e_staff()));

-- ---------------------------------------------------------------- stato della serata
create table public.serata (
  id smallint primary key default 1 check (id = 1),
  voto_aperto boolean not null default true,
  voto_chiude_il timestamptz not null default '2026-12-19 15:00:00+01',
  fase text not null default 'attesa',
  media_tipo text check (media_tipo in ('brano', 'proiezione')),
  brano_id text references public.brani (id),
  versione_id bigint references public.versioni (id),
  proiezione_id text references public.proiezioni (id),
  in_riproduzione boolean not null default false,
  gioco_attivo text,
  aggiornato_il timestamptz not null default now()
);
comment on table public.serata is 'Riga unica con lo stato in diretta: voto, cosa suona, gioco attivo. La scrive solo la regia; tutti la seguono in Realtime.';
create index serata_brano_id_idx on public.serata (brano_id);
create index serata_versione_id_idx on public.serata (versione_id);
create index serata_proiezione_id_idx on public.serata (proiezione_id);
insert into public.serata (id) values (1);

create trigger serata_aggiornato_il before update on public.serata
for each row execute function private.tocca_aggiornato_il();

alter table public.serata enable row level security;
revoke all on public.serata from anon, authenticated;
grant select, update on public.serata to authenticated;
create policy "membri leggono la serata" on public.serata for select to authenticated using ((select private.e_membro()));
create policy "la regia aggiorna la serata" on public.serata for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

-- ---------------------------------------------------------------- comandi di regia (tablet -> player)
create table public.comandi_regia (
  id bigint generated always as identity primary key,
  comando text not null,
  argomenti jsonb not null default '{}',
  creato_da uuid not null default auth.uid() references public.profili (id),
  creato_il timestamptz not null default now(),
  eseguito_il timestamptz
);
create index comandi_regia_creato_da_idx on public.comandi_regia (creato_da);
alter table public.comandi_regia enable row level security;
revoke all on public.comandi_regia from anon, authenticated;
grant select, insert, update on public.comandi_regia to authenticated;
create policy "la regia legge i comandi" on public.comandi_regia for select to authenticated using ((select private.e_staff()));
create policy "la regia invia comandi" on public.comandi_regia for insert to authenticated
  with check ((select private.e_staff()) and creato_da = (select auth.uid()));
create policy "il player segna i comandi eseguiti" on public.comandi_regia for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

-- ---------------------------------------------------------------- punti e classifica generale
create table public.punti (
  id bigint generated always as identity primary key,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  punti int not null,
  gioco text not null check (gioco in ('tombola', 'quiz', 'ruota', 'picchiaduro', 'manuale')),
  motivo text not null,
  riferimento text,
  assegnato_da uuid references public.profili (id),
  creato_il timestamptz not null default now()
);
comment on table public.punti is 'Registro unico dei punti. I giochi scrivono qui dalle loro funzioni; la regia aggiunge punti manuali (es. picchiaduro).';
create index punti_profilo_id_idx on public.punti (profilo_id);
create index punti_assegnato_da_idx on public.punti (assegnato_da);
alter table public.punti enable row level security;
revoke all on public.punti from anon, authenticated;
grant select, insert, delete on public.punti to authenticated;
create policy "membri leggono i punti" on public.punti for select to authenticated using ((select private.e_membro()));
create policy "la regia assegna punti" on public.punti for insert to authenticated
  with check ((select private.e_staff()) and assegnato_da = (select auth.uid()));
create policy "la regia annulla punti" on public.punti for delete to authenticated using ((select private.e_staff()));

create view public.classifica_generale with (security_invoker = true) as
select p.id as profilo_id, p.nome, p.soprannome, p.foto_path,
       coalesce(sum(pt.punti), 0)::int as totale,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'tombola'), 0)::int as tombola,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'quiz'), 0)::int as quiz,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'ruota'), 0)::int as ruota,
       coalesce(sum(pt.punti) filter (where pt.gioco in ('picchiaduro', 'manuale')), 0)::int as altro
from public.profili p
left join public.punti pt on pt.profilo_id = p.id
where p.ruolo = 'ospite' or exists (select 1 from public.punti x where x.profilo_id = p.id)
group by p.id;
revoke all on public.classifica_generale from anon, authenticated;
grant select on public.classifica_generale to authenticated;

-- ---------------------------------------------------------------- voto della setlist
create function private.voto_aperto() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select voto_aperto and now() < voto_chiude_il from public.serata where id = 1), false);
$$;
revoke all on function private.voto_aperto() from public;
grant execute on function private.voto_aperto() to authenticated, service_role;

create table public.voti (
  profilo_id uuid not null default auth.uid() references public.profili (id) on delete cascade,
  brano_id text not null references public.brani (id),
  peso smallint not null check (peso in (1, 3, 5)),
  creato_il timestamptz not null default now(),
  primary key (profilo_id, brano_id)
);
comment on table public.voti is 'Voto segreto: ognuno vede solo i suoi. 1 = preservativo, 3 = argento (max 3), 5 = oro (max 1).';
create index voti_brano_id_idx on public.voti (brano_id);
create unique index voti_un_solo_oro on public.voti (profilo_id) where peso = 5;

create function private.controlla_voto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.brani where id = new.brano_id and votabile) then
    raise exception 'Questo brano non si vota';
  end if;
  if new.peso = 3 and (
    select count(*) from public.voti
    where profilo_id = new.profilo_id and peso = 3 and brano_id <> new.brano_id
  ) >= 3 then
    raise exception 'Hai gia usato i 3 preservativi d''argento';
  end if;
  return new;
end;
$$;
create trigger voti_controlla before insert or update on public.voti
for each row execute function private.controlla_voto();

alter table public.voti enable row level security;
revoke all on public.voti from anon, authenticated;
grant select, insert, update, delete on public.voti to authenticated;
create policy "ognuno vede i propri voti" on public.voti for select to authenticated
  using (profilo_id = (select auth.uid()));
create policy "ognuno vota finche il voto e aperto" on public.voti for insert to authenticated
  with check (profilo_id = (select auth.uid()) and (select private.voto_aperto()) and (select private.e_membro()));
create policy "ognuno cambia i propri voti" on public.voti for update to authenticated
  using (profilo_id = (select auth.uid()) and (select private.voto_aperto()))
  with check (profilo_id = (select auth.uid()) and (select private.voto_aperto()));
create policy "ognuno toglie i propri voti" on public.voti for delete to authenticated
  using (profilo_id = (select auth.uid()) and (select private.voto_aperto()));

create table public.classifica_brani (
  brano_id text primary key references public.brani (id) on delete cascade,
  punti int not null default 0,
  voti int not null default 0,
  ori int not null default 0,
  argenti int not null default 0,
  aggiornato_il timestamptz not null default now()
);
comment on table public.classifica_brani is 'Totali anonimi del voto, aggiornati da trigger: e la classifica live.';

create function private.aggiorna_classifica_brani() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b text;
begin
  foreach b in array array_remove(array[
    case when tg_op in ('INSERT', 'UPDATE') then new.brano_id end,
    case when tg_op in ('UPDATE', 'DELETE') then old.brano_id end
  ], null) loop
    insert into public.classifica_brani as c (brano_id, punti, voti, ori, argenti, aggiornato_il)
    select b, coalesce(sum(peso), 0), count(*), count(*) filter (where peso = 5), count(*) filter (where peso = 3), now()
    from public.voti where brano_id = b
    on conflict (brano_id) do update
      set punti = excluded.punti, voti = excluded.voti, ori = excluded.ori,
          argenti = excluded.argenti, aggiornato_il = excluded.aggiornato_il;
  end loop;
  return null;
end;
$$;
create trigger voti_aggiorna_classifica after insert or update or delete on public.voti
for each row execute function private.aggiorna_classifica_brani();

alter table public.classifica_brani enable row level security;
revoke all on public.classifica_brani from anon, authenticated;
grant select on public.classifica_brani to authenticated;
create policy "membri leggono la classifica dei brani" on public.classifica_brani for select to authenticated
  using ((select private.e_membro()));

revoke all on function private.controlla_voto(), private.aggiorna_classifica_brani(), private.tocca_aggiornato_il() from public;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.serata, public.classifica_brani, public.punti, public.comandi_regia, public.profili;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('facce', 'facce', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('grafica', 'grafica', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']);

create policy "membri vedono facce e grafica" on storage.objects for select to authenticated
  using (bucket_id in ('facce', 'grafica') and (select private.e_membro()));
create policy "ognuno carica la propria faccia" on storage.objects for insert to authenticated
  with check (bucket_id = 'facce' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ognuno sostituisce la propria faccia" on storage.objects for update to authenticated
  using (bucket_id = 'facce' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'facce' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ognuno cancella la propria faccia" on storage.objects for delete to authenticated
  using (bucket_id = 'facce' and (storage.foldername(name))[1] = (select auth.uid())::text);
