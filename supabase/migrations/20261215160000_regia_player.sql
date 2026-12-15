-- Regia, player e TV: scaletta della serata, brano corrente nella scaletta, esito dei comandi.

-- ---------------------------------------------------------------- scaletta
create table public.scaletta (
  id bigint generated always as identity primary key,
  posizione int not null,
  brano_id text not null references public.brani (id) on delete cascade,
  versione_id bigint references public.versioni (id) on delete set null,
  suonato_il timestamptz,
  aggiunto_da uuid default auth.uid() references public.profili (id) on delete set null,
  creato_il timestamptz not null default now()
);
comment on table public.scaletta is 'Scaletta della serata: nasce dalla classifica del voto, la regia la riordina. versione_id null = versione scelta dal player (studio se c''è).';
comment on column public.scaletta.posizione is 'Ordine di esecuzione crescente; può avere buchi.';
create index scaletta_posizione_idx on public.scaletta (posizione);
create index scaletta_brano_id_idx on public.scaletta (brano_id);
create index scaletta_versione_id_idx on public.scaletta (versione_id);
create index scaletta_aggiunto_da_idx on public.scaletta (aggiunto_da);

alter table public.scaletta enable row level security;
revoke all on public.scaletta from anon, authenticated;
grant select, insert, update, delete on public.scaletta to authenticated;
grant select, insert, update, delete on public.scaletta to service_role;

create policy "membri leggono la scaletta" on public.scaletta for select to authenticated
  using ((select private.e_membro()));
create policy "la regia aggiunge alla scaletta" on public.scaletta for insert to authenticated
  with check ((select private.e_staff()));
create policy "la regia modifica la scaletta" on public.scaletta for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia toglie dalla scaletta" on public.scaletta for delete to authenticated
  using ((select private.e_staff()));

-- ---------------------------------------------------------------- serata: dove siamo nella scaletta
alter table public.serata
  add column scaletta_id bigint references public.scaletta (id) on delete set null,
  add column iniziato_il timestamptz;
comment on column public.serata.scaletta_id is 'Voce della scaletta in riproduzione (null se il brano è stato scelto fuori scaletta).';
comment on column public.serata.iniziato_il is 'Quando è partito il media corrente: serve a telefoni e TV per stimare a che punto siamo.';
create index serata_scaletta_id_idx on public.serata (scaletta_id);

-- ---------------------------------------------------------------- comandi: esito
alter table public.comandi_regia add column errore text;
comment on column public.comandi_regia.errore is 'Scritto dal player se il comando non è andato a buon fine (file mancante, comando sconosciuto...).';
create index comandi_regia_da_eseguire_idx on public.comandi_regia (creato_il) where eseguito_il is null;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.scaletta;
