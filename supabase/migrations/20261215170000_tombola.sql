-- Tombola Antinatale: ogni ospite ha una cartella casuale di 15 voci (3 righe da 5) e segna da sé
-- quello che succede durante la serata. Il registro delle caselle segnate è pubblico: chi bara viene sputtanato.
-- Premi in punti (tabella public.punti, gioco 'tombola') al primo che fa ambo, terno, quaterna, cinquina e tombola.
-- Le voci NON stanno in questa migrazione (il repository è pubblico): si caricano a parte nella tabella tombola_voci.

-- ---------------------------------------------------------------- voci
create table public.tombola_voci (
  id int generated always as identity primary key,
  testo text not null check (char_length(testo) between 1 and 60),
  dettaglio text check (char_length(dettaglio) <= 200),
  categoria text not null check (categoria in ('canto', 'bestemmia', 'evento', 'frase')),
  attiva boolean not null default true,
  creato_il timestamptz not null default now()
);
comment on table public.tombola_voci is 'Elenco delle voci della tombola (frasi dei testi, bestemmie, eventi). Le cartelle pescano tra quelle attive.';

-- ---------------------------------------------------------------- valori dei premi
create table public.tombola_valori (
  tipo text primary key check (tipo in ('ambo', 'terno', 'quaterna', 'cinquina', 'tombola')),
  soglia smallint not null,
  punti int not null check (punti >= 0)
);
comment on table public.tombola_valori is 'Punti per premio. soglia = caselle segnate nella stessa riga (15 = tutta la cartella per la tombola).';
insert into public.tombola_valori (tipo, soglia, punti) values
  ('ambo', 2, 5), ('terno', 3, 10), ('quaterna', 4, 15), ('cinquina', 5, 25), ('tombola', 15, 50);

-- ---------------------------------------------------------------- stato (riga unica)
create table public.tombola_stato (
  id smallint primary key default 1 check (id = 1),
  partita int not null default 1,
  stato text not null default 'ferma' check (stato in ('ferma', 'in_corso', 'finita')),
  aggiornato_il timestamptz not null default now()
);
comment on table public.tombola_stato is 'Partita corrente e stato. Si segna solo con stato in_corso. La cambia la regia con tombola_regia().';
insert into public.tombola_stato (id) values (1);
create trigger tombola_stato_aggiornato_il before update on public.tombola_stato
for each row execute function private.tocca_aggiornato_il();

-- ---------------------------------------------------------------- cartelle (una riga per casella)
create table public.tombola_caselle (
  partita int not null,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  posizione smallint not null check (posizione between 0 and 14),
  voce_id int not null references public.tombola_voci (id) on delete cascade,
  segnata_il timestamptz,
  primary key (partita, profilo_id, posizione),
  unique (partita, profilo_id, voce_id)
);
comment on table public.tombola_caselle is 'Cartella di ogni ospite: riga = posizione / 5. segnata_il valorizzata = casella segnata (registro pubblico).';
create index tombola_caselle_profilo_id_idx on public.tombola_caselle (profilo_id);
create index tombola_caselle_voce_id_idx on public.tombola_caselle (voce_id);
create index tombola_caselle_segnate_idx on public.tombola_caselle (partita, segnata_il) where segnata_il is not null;

-- ---------------------------------------------------------------- premi vinti
create table public.tombola_premi (
  partita int not null,
  tipo text not null references public.tombola_valori (tipo),
  profilo_id uuid not null references public.profili (id) on delete cascade,
  punti int not null,
  punti_id bigint references public.punti (id) on delete set null,
  voce_id int references public.tombola_voci (id) on delete set null,
  creato_il timestamptz not null default now(),
  primary key (partita, tipo)
);
comment on table public.tombola_premi is 'Un vincitore per premio e partita (la chiave primaria garantisce che vinca solo il primo).';
create index tombola_premi_profilo_id_idx on public.tombola_premi (profilo_id);
create index tombola_premi_punti_id_idx on public.tombola_premi (punti_id);
create index tombola_premi_voce_id_idx on public.tombola_premi (voce_id);

-- ---------------------------------------------------------------- permessi e RLS
alter table public.tombola_voci enable row level security;
alter table public.tombola_valori enable row level security;
alter table public.tombola_stato enable row level security;
alter table public.tombola_caselle enable row level security;
alter table public.tombola_premi enable row level security;

revoke all on public.tombola_voci, public.tombola_valori, public.tombola_stato, public.tombola_caselle, public.tombola_premi
  from anon, authenticated;
grant select on public.tombola_voci, public.tombola_valori, public.tombola_stato, public.tombola_caselle, public.tombola_premi
  to authenticated;
grant insert, update on public.tombola_voci to authenticated;
grant update (punti) on public.tombola_valori to authenticated;
grant select, insert, update, delete on public.tombola_voci, public.tombola_valori, public.tombola_stato, public.tombola_caselle, public.tombola_premi
  to service_role;

create policy "membri leggono le voci della tombola" on public.tombola_voci for select to authenticated
  using ((select private.e_membro()));
create policy "la regia aggiunge voci della tombola" on public.tombola_voci for insert to authenticated
  with check ((select private.e_staff()));
create policy "la regia modifica voci della tombola" on public.tombola_voci for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "membri leggono i valori della tombola" on public.tombola_valori for select to authenticated
  using ((select private.e_membro()));
create policy "la regia cambia i valori della tombola" on public.tombola_valori for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "membri leggono lo stato della tombola" on public.tombola_stato for select to authenticated
  using ((select private.e_membro()));
create policy "membri leggono le cartelle della tombola" on public.tombola_caselle for select to authenticated
  using ((select private.e_membro()));
create policy "membri leggono i premi della tombola" on public.tombola_premi for select to authenticated
  using ((select private.e_membro()));
-- Caselle, stato e premi si scrivono solo dalle funzioni qui sotto.

-- ---------------------------------------------------------------- funzioni (logica in private, involucri in public)

-- Restituisce la cartella dell'utente per la partita corrente, creandola se manca.
-- Pesca 15 voci attive diverse, al massimo 6 per categoria, così ogni cartella è un misto.
create function private.tombola_mia_cartella()
returns table (posizione smallint, voce_id int, testo text, dettaglio text, categoria text, segnata_il timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  io uuid := (select auth.uid());
  p int;
begin
  if not private.e_membro() then
    raise exception 'Solo per gli invitati';
  end if;
  select s.partita into p from public.tombola_stato s where s.id = 1;
  if not exists (select 1 from public.tombola_caselle c where c.partita = p and c.profilo_id = io) then
    if (select count(*) from public.tombola_voci v where v.attiva) < 15 then
      raise exception 'Servono almeno 15 voci attive per fare le cartelle';
    end if;
    insert into public.tombola_caselle (partita, profilo_id, posizione, voce_id)
    select p, io, (row_number() over () - 1)::smallint, scelte.id
    from (
      select x.id from (
        select v.id, row_number() over (partition by v.categoria order by random()) as n
        from public.tombola_voci v where v.attiva
      ) x
      where x.n <= 6
      order by random()
      limit 15
    ) scelte
    on conflict do nothing;
  end if;
  return query
    select c.posizione, c.voce_id, v.testo, v.dettaglio, v.categoria, c.segnata_il
    from public.tombola_caselle c join public.tombola_voci v on v.id = c.voce_id
    where c.partita = p and c.profilo_id = io
    order by c.posizione;
end;
$$;

-- Segna (o toglie) una casella. Se segnando si completa un premio non ancora assegnato, lo vince l'utente:
-- il premio va in tombola_premi (chiave unica per partita e tipo) e i punti in public.punti.
-- Restituisce i premi appena vinti (vuoto se nessuno).
create function private.tombola_segna(p_posizione int, p_segnata boolean)
returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  io uuid := (select auth.uid());
  p int;
  st text;
  voce int;
  riga int := p_posizione / 5;
  in_riga int;
  totale int;
  premio record;
  nuovo_punti bigint;
begin
  if not private.e_membro() then
    raise exception 'Solo per gli invitati';
  end if;
  select s.partita, s.stato into p, st from public.tombola_stato s where s.id = 1;
  if st <> 'in_corso' then
    raise exception '%', case when st = 'finita' then 'La tombola è finita' else 'La tombola non è in corso' end;
  end if;

  update public.tombola_caselle c
     set segnata_il = case when p_segnata then coalesce(c.segnata_il, now()) else null end
   where c.partita = p and c.profilo_id = io and c.posizione = p_posizione
  returning c.voce_id into voce;
  if voce is null then
    raise exception 'Casella inesistente';
  end if;
  if not p_segnata then
    return;
  end if;

  select count(*) filter (where c.posizione / 5 = riga), count(*)
    into in_riga, totale
    from public.tombola_caselle c
   where c.partita = p and c.profilo_id = io and c.segnata_il is not null;

  for premio in
    select v.tipo, v.punti from public.tombola_valori v
    where (v.tipo <> 'tombola' and v.soglia <= in_riga) or (v.tipo = 'tombola' and totale >= 15)
    order by v.soglia
  loop
    insert into public.tombola_premi (partita, tipo, profilo_id, punti, voce_id)
    values (p, premio.tipo, io, premio.punti, voce)
    on conflict do nothing;
    if found then
      if premio.punti > 0 then
        insert into public.punti (profilo_id, punti, gioco, motivo, riferimento)
        values (io, premio.punti, 'tombola', 'Tombola: ' || premio.tipo, 'tombola:' || p || ':' || premio.tipo)
        returning id into nuovo_punti;
        update public.tombola_premi t set punti_id = nuovo_punti where t.partita = p and t.tipo = premio.tipo;
      end if;
      if premio.tipo = 'tombola' then
        update public.tombola_stato s set stato = 'finita' where s.id = 1;
      end if;
      return next premio.tipo;
    end if;
  end loop;
end;
$$;

-- Comandi della regia: avvia, ferma, riapri (dopo la tombola), nuova (nuova partita, i punti restano),
-- azzera (cancella cartelle, premi e punti della tombola: per ripartire dopo la prova generale).
create function private.tombola_regia(p_azione text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  case p_azione
    when 'avvia', 'riapri' then
      update public.tombola_stato set stato = 'in_corso' where id = 1;
      update public.serata set gioco_attivo = 'tombola' where id = 1;
    when 'ferma' then
      update public.tombola_stato set stato = 'ferma' where id = 1;
      update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'tombola';
    when 'nuova' then
      update public.tombola_stato set partita = partita + 1, stato = 'ferma' where id = 1;
    when 'azzera' then
      delete from public.punti where gioco = 'tombola';
      delete from public.tombola_premi where true;
      delete from public.tombola_caselle where true;
      update public.tombola_stato set partita = partita + 1, stato = 'ferma' where id = 1;
      update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'tombola';
    else
      raise exception 'Azione sconosciuta: %', p_azione;
  end case;
end;
$$;

-- La regia annulla un premio contestato (registro alla mano): toglie i punti e il premio torna in palio.
create function private.tombola_annulla_premio(p_tipo text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p int;
  pid bigint;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select partita into p from public.tombola_stato where id = 1;
  delete from public.tombola_premi where partita = p and tipo = p_tipo returning punti_id into pid;
  if pid is not null then
    delete from public.punti where id = pid;
  end if;
  update public.tombola_stato set stato = 'in_corso' where id = 1 and stato = 'finita' and p_tipo = 'tombola';
end;
$$;

revoke all on function private.tombola_mia_cartella(), private.tombola_segna(int, boolean),
  private.tombola_regia(text), private.tombola_annulla_premio(text) from public;
grant execute on function private.tombola_mia_cartella(), private.tombola_segna(int, boolean),
  private.tombola_regia(text), private.tombola_annulla_premio(text) to authenticated, service_role;

create function public.tombola_mia_cartella()
returns table (posizione smallint, voce_id int, testo text, dettaglio text, categoria text, segnata_il timestamptz)
language sql security invoker set search_path = '' as $$ select * from private.tombola_mia_cartella() $$;
create function public.tombola_segna(p_posizione int, p_segnata boolean default true)
returns setof text
language sql security invoker set search_path = '' as $$ select * from private.tombola_segna(p_posizione, p_segnata) $$;
create function public.tombola_regia(p_azione text)
returns void
language sql security invoker set search_path = '' as $$ select private.tombola_regia(p_azione) $$;
create function public.tombola_annulla_premio(p_tipo text)
returns void
language sql security invoker set search_path = '' as $$ select private.tombola_annulla_premio(p_tipo) $$;

revoke all on function public.tombola_mia_cartella(), public.tombola_segna(int, boolean),
  public.tombola_regia(text), public.tombola_annulla_premio(text) from public, anon;
grant execute on function public.tombola_mia_cartella(), public.tombola_segna(int, boolean),
  public.tombola_regia(text), public.tombola_annulla_premio(text) to authenticated, service_role;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.tombola_stato, public.tombola_caselle, public.tombola_premi;
