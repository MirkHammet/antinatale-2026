-- Blocco A dei ritocchi finali: versione live di default (solo codice), Dita dei San Culamo negli intermezzi,
-- scaletta secondaria per gli intervalli (giochi, sigarette, cena).
-- Niente SQL distruttivo: solo colonne nuove, una tabella nuova e righe nuove.

-- ---------------------------------------------------------------- scaletta: tipo di voce e lista
alter table public.scaletta
  add column if not exists tipo text not null default 'brano',
  add column if not exists lista text not null default 'principale';
alter table public.scaletta alter column brano_id drop not null;
alter table public.scaletta
  add constraint scaletta_tipo_check check (tipo in ('brano', 'dita')),
  add constraint scaletta_lista_check check (lista in ('principale', 'intervallo')),
  add constraint scaletta_brano_check check ((tipo = 'brano') = (brano_id is not null));
comment on column public.scaletta.tipo is 'brano = un brano del catalogo; dita = intervallo Dita dei San Culamo (il Dito lo sceglie il player al momento: il prossimo non ancora suonato).';
comment on column public.scaletta.lista is 'principale = scaletta dal voto; intervallo = scaletta secondaria per giochi, pause e cena (non consuma la principale).';
create index if not exists scaletta_lista_posizione_idx on public.scaletta (lista, posizione);

-- ---------------------------------------------------------------- serata: quale scaletta segue il player
alter table public.serata
  add column if not exists scaletta_attiva text not null default 'principale';
alter table public.serata
  add constraint serata_scaletta_attiva_check check (scaletta_attiva in ('principale', 'intervallo'));
comment on column public.serata.scaletta_attiva is 'Scaletta da cui il player prende il prossimo brano: principale o intervallo.';

-- ---------------------------------------------------------------- stato delle Dita (riga unica)
create table if not exists public.dita_stato (
  id smallint primary key default 1 check (id = 1),
  prossimo int not null default 1 check (prossimo between 1 and 15),
  chiedi_recap boolean not null default true,
  fino_a int check (fino_a between 1 and 14),
  domanda_scaletta_id bigint references public.scaletta (id) on delete set null,
  domanda_scade_il timestamptz,
  aggiornato_il timestamptz not null default now()
);
comment on table public.dita_stato is 'Dita dei San Culamo: prossimo Dito da suonare (15 = finite), recap sì/no, fin dove arriva la Dita in corso (testi cumulativi), domanda di recap in attesa in regia.';
create index if not exists dita_stato_domanda_idx on public.dita_stato (domanda_scaletta_id);
insert into public.dita_stato (id) values (1) on conflict (id) do nothing;

create or replace function private.dita_stato_aggiornato()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.aggiornato_il := now();
  return new;
end;
$$;
create trigger dita_stato_aggiornato_il before update on public.dita_stato
  for each row execute function private.dita_stato_aggiornato();

alter table public.dita_stato enable row level security;
revoke all on public.dita_stato from anon, authenticated;
grant select, update on public.dita_stato to authenticated;
grant select, insert, update, delete on public.dita_stato to service_role;
create policy "membri leggono le dita" on public.dita_stato for select to authenticated
  using ((select private.e_membro()));
create policy "la regia aggiorna le dita" on public.dita_stato for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
alter publication supabase_realtime add table public.dita_stato;

-- ---------------------------------------------------------------- testi delle Dita: segnaposto
-- I testi veri li carica Mirko sabato mattina (update di testi.testo per id, vedi docs/ARCHITETTURA.md).
-- Le Dita sono brani tipo 'intermezzo': i versi dello Squizz prendono solo tipo 'canzone' e votabile, quindi restano fuori.
insert into public.testi (id, testo, fonte)
select 'dito-' || n, 'Testo in arrivo', 'segnaposto'
from generate_series(1, 14) n
on conflict (id) do nothing;
update public.brani b set testo_id = b.id
where b.id ~ '^dito-([1-9]|1[0-4])$' and b.testo_id is null;
