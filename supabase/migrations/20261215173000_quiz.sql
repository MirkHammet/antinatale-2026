-- Quiz Antinatale: "indovina il brano" (estratto audio suonato dal player) e "completa il verso" (dai testi).
-- La soluzione sta in quiz_soluzioni, leggibile solo dalla regia finché il round è aperto.
-- Ogni telefono misura da sé il tempo tra la comparsa delle opzioni e il tocco (tempo_ms).
-- Punti ai giusti in ordine di tempo: 10, 7, 5, poi 2 a tutti gli altri giusti. Scritti in public.punti (gioco 'quiz').

-- ---------------------------------------------------------------- tabelle
create table public.quiz_round (
  id bigint generated always as identity primary key,
  numero int not null,
  tipo text not null check (tipo in ('brano', 'verso')),
  stato text not null default 'aperto' check (stato in ('aperto', 'chiuso', 'annullato')),
  domanda text,
  opzioni jsonb not null check (jsonb_typeof(opzioni) = 'array' and jsonb_array_length(opzioni) = 4),
  risposte int not null default 0,
  aperto_il timestamptz not null default now(),
  scade_il timestamptz not null,
  chiuso_il timestamptz,
  creato_da uuid references public.profili (id) on delete set null
);
comment on table public.quiz_round is 'Un round del quiz. opzioni = 4 etichette mostrate sui telefoni; la soluzione e in quiz_soluzioni.';
create index quiz_round_creato_da_idx on public.quiz_round (creato_da);
create unique index quiz_round_un_solo_aperto on public.quiz_round ((true)) where stato = 'aperto';

create table public.quiz_soluzioni (
  round_id bigint primary key references public.quiz_round (id) on delete cascade,
  corretta smallint not null check (corretta between 0 and 3),
  brano_id text references public.brani (id) on delete set null,
  versione_id bigint references public.versioni (id) on delete set null,
  testo_id text references public.testi (id) on delete set null,
  inizio_s numeric,
  durata_s numeric
);
comment on table public.quiz_soluzioni is 'Risposta giusta del round: la vede solo la regia finche il round e aperto, poi tutti.';
create index quiz_soluzioni_brano_id_idx on public.quiz_soluzioni (brano_id);
create index quiz_soluzioni_versione_id_idx on public.quiz_soluzioni (versione_id);
create index quiz_soluzioni_testo_id_idx on public.quiz_soluzioni (testo_id);

create table public.quiz_risposte (
  round_id bigint not null references public.quiz_round (id) on delete cascade,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  scelta smallint not null check (scelta between 0 and 3),
  tempo_ms int not null check (tempo_ms between 0 and 600000),
  creato_il timestamptz not null default now(),
  corretta boolean,
  posizione int,
  punti int,
  primary key (round_id, profilo_id)
);
comment on table public.quiz_risposte is 'Una risposta per ospite e round, solo tramite quiz_rispondi. corretta/posizione/punti si riempiono alla chiusura.';
create index quiz_risposte_profilo_id_idx on public.quiz_risposte (profilo_id);

alter table public.quiz_round enable row level security;
alter table public.quiz_soluzioni enable row level security;
alter table public.quiz_risposte enable row level security;
revoke all on public.quiz_round, public.quiz_soluzioni, public.quiz_risposte from anon, authenticated;
grant select on public.quiz_round, public.quiz_soluzioni, public.quiz_risposte to authenticated;
grant select, insert, update, delete on public.quiz_round, public.quiz_soluzioni, public.quiz_risposte to service_role;

create policy "membri leggono i round del quiz" on public.quiz_round for select to authenticated
  using ((select private.e_membro()));
create policy "soluzione visibile alla regia o a round finito" on public.quiz_soluzioni for select to authenticated
  using (
    (select private.e_staff())
    or ((select private.e_membro()) and exists (
      select 1 from public.quiz_round r where r.id = round_id and r.stato <> 'aperto'))
  );
create policy "risposte: le proprie, tutte a round finito, tutte per la regia" on public.quiz_risposte for select to authenticated
  using (
    profilo_id = (select auth.uid())
    or (select private.e_staff())
    or ((select private.e_membro()) and exists (
      select 1 from public.quiz_round r where r.id = round_id and r.stato <> 'aperto'))
  );

-- ---------------------------------------------------------------- funzioni privilegiate (schema private)
create function private.quiz_lancia(p_tipo text, p_durata_s numeric, p_tempo_s int)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_round bigint;
  v_numero int;
  v_corretta int := floor(random() * 4)::int;
  v_giusta text;
  v_domanda text;
  v_brano text;
  v_gruppo text;
  v_versione bigint;
  v_percorso text;
  v_durata numeric;
  v_inizio numeric;
  v_testo text;
  v_altre text[];
  v_opzioni text[];
  v_durata_estratto numeric := least(greatest(coalesce(p_durata_s, 10), 3), 30);
  v_tempo int := least(greatest(coalesce(p_tempo_s, 25), 5), 120);
begin
  if not private.e_staff() then
    raise exception 'Solo la regia lancia il quiz';
  end if;
  if exists (select 1 from public.quiz_round where stato = 'aperto') then
    raise exception 'C''e gia un round aperto: chiudilo o annullalo';
  end if;

  if p_tipo = 'brano' then
    -- Brano votabile con una versione suonabile, evitando quelli gia usati nel quiz finche ce ne sono.
    select b.id, b.titolo, b.gruppo, v.id, v.percorso, v.durata_s
      into v_brano, v_giusta, v_gruppo, v_versione, v_percorso, v_durata
    from public.brani b
    join public.versioni v on v.brano_id = b.id
    where b.votabile and b.tipo = 'canzone'
      and v.tipo in ('studio', 'live') and v.parti is null and v.durata_s >= 40
    order by (b.id in (select s.brano_id from public.quiz_soluzioni s where s.brano_id is not null)),
             (v.tipo = 'studio') desc, random()
    limit 1;
    if v_brano is null then
      raise exception 'Nessun brano adatto al quiz nel catalogo';
    end if;

    -- Tre titoli diversi, dello stesso gruppo quando possibile.
    select array_agg(t.titolo) into v_altre from (
      select x.titolo from (
        select distinct on (lower(b.titolo)) b.titolo, b.gruppo
        from public.brani b
        where b.votabile and b.tipo = 'canzone' and lower(b.titolo) <> lower(v_giusta)
        order by lower(b.titolo), (b.gruppo = v_gruppo) desc
      ) x
      order by (x.gruppo = v_gruppo) desc, random()
      limit 3
    ) t;

    -- Partenza casuale lontana da inizio e fine del brano.
    v_inizio := round((v_durata * 0.12 + random() * greatest(v_durata * 0.88 - v_durata_estratto - 15 - v_durata * 0.12, 0))::numeric, 1);

  elsif p_tipo = 'verso' then
    -- Un verso e quello che lo segue, entrambi unici nel testo (cosi la continuazione non e ambigua).
    with candidati as (
      select b.id as brano_id, b.titolo, b.testo_id, l.riga, l.n,
             lead(l.riga) over (partition by b.id order by l.n) as dopo
      from public.brani b
      join public.testi t on t.id = b.testo_id
      cross join lateral (
        select btrim(r) as riga, n
        from unnest(string_to_array(replace(t.testo, E'\r', ''), E'\n')) with ordinality as u(r, n)
      ) l
      where b.votabile and b.tipo = 'canzone' and l.riga <> ''
    ),
    conteggi as (
      select brano_id, lower(riga) as riga_l, count(*) as volte from candidati group by 1, 2
    )
    select c.brano_id, c.titolo, c.testo_id, c.riga, c.dopo
      into v_brano, v_gruppo, v_testo, v_domanda, v_giusta
    from candidati c
    join conteggi a on a.brano_id = c.brano_id and a.riga_l = lower(c.riga) and a.volte = 1
    join conteggi d on d.brano_id = c.brano_id and d.riga_l = lower(c.dopo) and d.volte = 1
    where char_length(c.riga) between 15 and 90 and char_length(c.dopo) between 15 and 90
      and lower(c.riga) <> lower(c.dopo)
      and c.riga !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]' and c.dopo !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]'
    order by (c.brano_id in (select s.brano_id from public.quiz_soluzioni s
                             join public.quiz_round r on r.id = s.round_id
                             where r.tipo = 'verso' and s.brano_id is not null)),
             random()
    limit 1;
    if v_brano is null then
      raise exception 'Nessun verso adatto nei testi';
    end if;
    v_domanda := v_domanda || E'\n' || chr(8230); -- il verso seguito da "…"

    -- Tre versi presi da altri brani, di lunghezza simile.
    select array_agg(t.riga) into v_altre from (
      select x.riga from (
        select distinct on (lower(btrim(r))) btrim(r) as riga
        from public.brani b
        join public.testi te on te.id = b.testo_id
        cross join lateral unnest(string_to_array(replace(te.testo, E'\r', ''), E'\n')) as u(r)
        where b.votabile and b.id <> v_brano
          and char_length(btrim(r)) between greatest(15, char_length(v_giusta) - 20) and least(90, char_length(v_giusta) + 20)
          and lower(btrim(r)) <> lower(v_giusta)
          and btrim(r) !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]'
      ) x
      order by random()
      limit 3
    ) t;
    -- In v_gruppo c'e il titolo del brano: la domanda lo mostra come aiuto.
    v_domanda := v_gruppo || E'\n' || v_domanda;
  else
    raise exception 'Tipo di round sconosciuto: %', p_tipo;
  end if;

  if coalesce(array_length(v_altre, 1), 0) < 3 then
    raise exception 'Non trovo abbastanza risposte sbagliate';
  end if;

  v_opzioni := v_altre[1:v_corretta] || v_giusta || v_altre[v_corretta + 1:3];
  select coalesce(max(numero), 0) + 1 into v_numero from public.quiz_round where stato <> 'annullato';

  insert into public.quiz_round (numero, tipo, domanda, opzioni, scade_il, creato_da)
  values (v_numero, p_tipo, case when p_tipo = 'verso' then v_domanda end, to_jsonb(v_opzioni),
          now() + make_interval(secs => v_tempo + case when p_tipo = 'brano' then 1 else 0 end),
          (select auth.uid()))
  returning id into v_round;

  insert into public.quiz_soluzioni (round_id, corretta, brano_id, versione_id, testo_id, inizio_s, durata_s)
  values (v_round, v_corretta, v_brano, v_versione, v_testo,
          case when p_tipo = 'brano' then v_inizio end,
          case when p_tipo = 'brano' then v_durata_estratto end);

  if p_tipo = 'brano' then
    insert into public.comandi_regia (comando, argomenti, creato_da)
    values ('estratto', jsonb_build_object('versione_id', v_versione, 'percorso', v_percorso,
            'inizio_s', v_inizio, 'durata_s', v_durata_estratto, 'round_id', v_round), (select auth.uid()));
  end if;

  update public.serata set gioco_attivo = 'quiz' where id = 1 and gioco_attivo is distinct from 'quiz';
  return v_round;
end;
$$;

create function private.quiz_riascolta(p_round bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  insert into public.comandi_regia (comando, argomenti, creato_da)
  select 'estratto', jsonb_build_object('versione_id', s.versione_id, 'percorso', v.percorso,
         'inizio_s', s.inizio_s, 'durata_s', s.durata_s, 'round_id', s.round_id), (select auth.uid())
  from public.quiz_soluzioni s
  join public.versioni v on v.id = s.versione_id
  where s.round_id = p_round;
end;
$$;

create function private.quiz_rispondi(p_round bigint, p_scelta int, p_tempo_ms int)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.quiz_round;
begin
  if not private.e_membro() then
    raise exception 'Prima entra con il tuo nome';
  end if;
  select * into r from public.quiz_round where id = p_round;
  if r.id is null or r.stato <> 'aperto' then
    raise exception 'Il round e gia chiuso';
  end if;
  if now() > r.scade_il + interval '3 seconds' then
    raise exception 'Tempo scaduto';
  end if;
  if p_scelta is null or p_scelta not between 0 and 3 then
    raise exception 'Risposta non valida';
  end if;
  insert into public.quiz_risposte (round_id, profilo_id, scelta, tempo_ms)
  values (p_round, (select auth.uid()), p_scelta, least(greatest(coalesce(p_tempo_ms, 600000), 0), 600000))
  on conflict (round_id, profilo_id) do nothing;
  if not found then
    raise exception 'Hai gia risposto a questo round';
  end if;
  update public.quiz_round set risposte = risposte + 1 where id = p_round;
end;
$$;

create function private.quiz_chiudi(p_round bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.quiz_round;
  v_corretta int;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia chiude il round';
  end if;
  select * into r from public.quiz_round where id = p_round for update;
  if r.id is null or r.stato <> 'aperto' then
    return; -- gia chiuso: la TV e la regia possono chiamarla entrambe
  end if;
  select corretta into v_corretta from public.quiz_soluzioni where round_id = p_round;

  update public.quiz_round set stato = 'chiuso', chiuso_il = now() where id = p_round;

  with classifica as (
    select profilo_id, (scelta = v_corretta) as giusta,
           case when scelta = v_corretta
                then row_number() over (partition by (scelta = v_corretta) order by tempo_ms, creato_il) end as pos
    from public.quiz_risposte where round_id = p_round
  )
  update public.quiz_risposte q
     set corretta = c.giusta, posizione = c.pos,
         punti = case when not c.giusta then 0 when c.pos = 1 then 10 when c.pos = 2 then 7 when c.pos = 3 then 5 else 2 end
  from classifica c
  where q.round_id = p_round and q.profilo_id = c.profilo_id;

  insert into public.punti (profilo_id, punti, gioco, motivo, riferimento, assegnato_da)
  select q.profilo_id, q.punti, 'quiz',
         'Quiz round ' || r.numero || case when q.posizione <= 3 then ': ' || q.posizione || chr(176) || ' piu veloce' else ': risposta giusta' end
           || ' (' || replace(to_char(q.tempo_ms / 1000.0, 'FM990.00'), '.', ',') || ' s)',
         'quiz:' || p_round, (select auth.uid())
  from public.quiz_risposte q
  where q.round_id = p_round and q.punti > 0;
end;
$$;

create function private.quiz_annulla(p_round bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  update public.quiz_round set stato = 'annullato', chiuso_il = coalesce(chiuso_il, now()) where id = p_round;
  delete from public.punti where gioco = 'quiz' and riferimento = 'quiz:' || p_round;
  update public.quiz_risposte set punti = 0 where round_id = p_round;
end;
$$;

create function private.quiz_azzera()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  delete from public.punti where gioco = 'quiz';
  delete from public.quiz_round where true;
  update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'quiz';
end;
$$;

revoke all on function private.quiz_lancia(text, numeric, int), private.quiz_riascolta(bigint),
  private.quiz_rispondi(bigint, int, int), private.quiz_chiudi(bigint), private.quiz_annulla(bigint),
  private.quiz_azzera() from public, anon;
grant execute on function private.quiz_lancia(text, numeric, int), private.quiz_riascolta(bigint),
  private.quiz_rispondi(bigint, int, int), private.quiz_chiudi(bigint), private.quiz_annulla(bigint),
  private.quiz_azzera() to authenticated, service_role;

-- ---------------------------------------------------------------- RPC esposte (sottili, security invoker)
create function public.quiz_lancia(tipo text, durata_s numeric default 10, tempo_s int default 25)
returns bigint language sql security invoker set search_path = '' as $$ select private.quiz_lancia(tipo, durata_s, tempo_s) $$;
create function public.quiz_riascolta(round_id bigint)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_riascolta(round_id) $$;
create function public.quiz_rispondi(round_id bigint, scelta int, tempo_ms int)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_rispondi(round_id, scelta, tempo_ms) $$;
create function public.quiz_chiudi(round_id bigint)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_chiudi(round_id) $$;
create function public.quiz_annulla(round_id bigint)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_annulla(round_id) $$;
create function public.quiz_azzera()
returns void language sql security invoker set search_path = '' as $$ select private.quiz_azzera() $$;

revoke all on function public.quiz_lancia(text, numeric, int), public.quiz_riascolta(bigint),
  public.quiz_rispondi(bigint, int, int), public.quiz_chiudi(bigint), public.quiz_annulla(bigint),
  public.quiz_azzera() from public, anon;
grant execute on function public.quiz_lancia(text, numeric, int), public.quiz_riascolta(bigint),
  public.quiz_rispondi(bigint, int, int), public.quiz_chiudi(bigint), public.quiz_annulla(bigint),
  public.quiz_azzera() to authenticated, service_role;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.quiz_round, public.quiz_risposte;
