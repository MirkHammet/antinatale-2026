-- Squizz dopo i test di Mirko (18/12):
-- - mai ripetizioni: un brano già suonato, un testo già chiesto o una domanda da fan già fatta non tornano più,
--   anche se il round è stato annullato (resta "consumato"); solo "Azzera tutto" rimette tutto in gioco;
-- - residui per tipo (e per categoria delle domande da fan) con quiz_residui();
-- - serie automatiche: N domande di un tipo o miste, che scorrono da sole (quiz_serie + quiz_tick);
-- - tempo di risposta predefinito 15 secondi.
-- quiz_tick la chiamano ogni secondo la TV e la regia: chiude il round scaduto e, finita la pausa, lancia il prossimo.

-- ---------------------------------------------------------------- versi candidati per "completa il verso"
create or replace function private.quiz_versi_candidati()
returns table (brano_id text, titolo text, testo_id text, riga text, dopo text)
language sql stable security definer set search_path = '' as $$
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
    select c.brano_id, lower(c.riga) as riga_l, count(*) as volte from candidati c group by 1, 2
  )
  select c.brano_id, c.titolo, c.testo_id, c.riga, c.dopo
  from candidati c
  join conteggi a on a.brano_id = c.brano_id and a.riga_l = lower(c.riga) and a.volte = 1
  join conteggi d on d.brano_id = c.brano_id and d.riga_l = lower(c.dopo) and d.volte = 1
  where char_length(c.riga) between 15 and 90 and char_length(c.dopo) between 15 and 90
    and lower(c.riga) <> lower(c.dopo)
    and c.riga !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]'
    and c.dopo !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]';
$$;

-- Brani e testi già usati da un tipo di round (anche annullati: restano consumati).
create or replace function private.quiz_brani_usati(p_tipo text)
returns setof text
language sql stable security definer set search_path = '' as $$
  select s.brano_id from public.quiz_soluzioni s join public.quiz_round r on r.id = s.round_id
  where r.tipo = p_tipo and s.brano_id is not null;
$$;

-- ---------------------------------------------------------------- residui
create or replace function private.quiz_residui()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_brano int;
  v_verso int;
  v_lore jsonb;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select count(distinct b.id) into v_brano
  from public.brani b join public.versioni v on v.brano_id = b.id
  where b.votabile and b.tipo = 'canzone' and v.tipo in ('studio', 'live') and v.parti is null and v.durata_s >= 40
    and b.id not in (select private.quiz_brani_usati('brano'));
  select count(distinct c.brano_id) into v_verso
  from private.quiz_versi_candidati() c
  where c.brano_id not in (select private.quiz_brani_usati('verso'));
  select coalesce(jsonb_object_agg(f.filone, f.n), '{}'::jsonb) into v_lore from (
    select q.filone, count(*) filter (where q.numero not in (
      select s.domanda_numero from public.quiz_soluzioni s where s.domanda_numero is not null)) as n
    from public.quiz_domande q where q.attiva group by q.filone
  ) f;
  return jsonb_build_object('brano', v_brano, 'verso', v_verso, 'lore', v_lore);
end;
$$;

-- ---------------------------------------------------------------- lancio senza ripetizioni
create or replace function private.quiz_lancia(p_tipo text, p_durata_s numeric, p_tempo_s int)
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
  v_tempo int := least(greatest(coalesce(p_tempo_s, 15), 5), 120);
begin
  if not private.e_staff() then
    raise exception 'Solo la regia lancia lo Squizz';
  end if;
  if exists (select 1 from public.quiz_round where stato = 'aperto') then
    raise exception 'C''e gia un round aperto: chiudilo o annullalo';
  end if;

  if p_tipo = 'brano' then
    select b.id, b.titolo, b.gruppo, v.id, v.percorso, v.durata_s
      into v_brano, v_giusta, v_gruppo, v_versione, v_percorso, v_durata
    from public.brani b
    join public.versioni v on v.brano_id = b.id
    where b.votabile and b.tipo = 'canzone'
      and v.tipo in ('studio', 'live') and v.parti is null and v.durata_s >= 40
      and b.id not in (select private.quiz_brani_usati('brano'))
    order by (v.tipo = 'studio') desc, random()
    limit 1;
    if v_brano is null then
      raise exception 'Brani finiti: sono usciti tutti';
    end if;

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

    v_inizio := round((v_durata * 0.12 + random() * greatest(v_durata * 0.88 - v_durata_estratto - 15 - v_durata * 0.12, 0))::numeric, 1);

  elsif p_tipo = 'verso' then
    select c.brano_id, c.titolo, c.testo_id, c.riga, c.dopo
      into v_brano, v_gruppo, v_testo, v_domanda, v_giusta
    from private.quiz_versi_candidati() c
    where c.brano_id not in (select private.quiz_brani_usati('verso'))
    order by random()
    limit 1;
    if v_brano is null then
      raise exception 'Testi finiti: sono usciti tutti';
    end if;
    v_domanda := v_domanda || E'\n' || chr(8230);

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

-- Domande da fan: filtro per più categorie (null o vuoto = tutte), mai ripetute.
drop function public.quiz_lancia_lore(text, int);
drop function private.quiz_lancia_lore(text, int);
create function private.quiz_lancia_lore(p_filoni text[], p_tempo_s int)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  d public.quiz_domande;
  v_opzioni text[];
  v_corretta int;
  v_numero int;
  v_round bigint;
  v_tempo int := least(greatest(coalesce(p_tempo_s, 15), 5), 120);
begin
  if not private.e_staff() then
    raise exception 'Solo la regia lancia lo Squizz';
  end if;
  if exists (select 1 from public.quiz_round where stato = 'aperto') then
    raise exception 'C''e gia un round aperto: chiudilo o annullalo';
  end if;

  select q.* into d
  from public.quiz_domande q
  where q.attiva and (coalesce(cardinality(p_filoni), 0) = 0 or q.filone = any (p_filoni))
    and q.numero not in (select s.domanda_numero from public.quiz_soluzioni s where s.domanda_numero is not null)
  order by random()
  limit 1;
  if d.numero is null then
    raise exception 'Domande da fan finite per le categorie scelte';
  end if;

  select array_agg(o order by random()) into v_opzioni
  from unnest(array[d.giusta, d.plausibile, d.ignorante, d.goliardica]) as o;
  v_corretta := array_position(v_opzioni, d.giusta) - 1;

  select coalesce(max(numero), 0) + 1 into v_numero from public.quiz_round where stato <> 'annullato';

  insert into public.quiz_round (numero, tipo, domanda, opzioni, scade_il, creato_da)
  values (v_numero, 'lore', d.domanda, to_jsonb(v_opzioni), now() + make_interval(secs => v_tempo), (select auth.uid()))
  returning id into v_round;

  insert into public.quiz_soluzioni (round_id, corretta, domanda_numero)
  values (v_round, v_corretta, d.numero);

  update public.serata set gioco_attivo = 'quiz' where id = 1 and gioco_attivo is distinct from 'quiz';
  return v_round;
end;
$$;

-- ---------------------------------------------------------------- serie automatiche
create table public.quiz_serie (
  id smallint primary key default 1 check (id = 1),
  attiva boolean not null default false,
  tipo text not null default 'misto' check (tipo in ('brano', 'verso', 'lore', 'misto')),
  filoni text[] not null default '{}',
  totale int not null default 0,
  fatte int not null default 0,
  tempo_s int not null default 15,
  durata_s numeric not null default 10,
  pausa_s int not null default 12,
  errore text,
  aggiornato_il timestamptz not null default now()
);
comment on table public.quiz_serie is 'Serie di round in corso (riga unica): quiz_tick lancia il prossimo finita la pausa dopo la chiusura.';
insert into public.quiz_serie (id) values (1);

alter table public.quiz_serie enable row level security;
revoke all on public.quiz_serie from anon, authenticated;
grant select on public.quiz_serie to authenticated;
grant select, insert, update, delete on public.quiz_serie to service_role;
create policy "membri leggono la serie" on public.quiz_serie for select to authenticated using ((select private.e_membro()));

create function private.quiz_avvia_serie(p_tipo text, p_quante int, p_filoni text[], p_tempo_s int, p_durata_s numeric)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  if p_tipo not in ('brano', 'verso', 'lore', 'misto') then
    raise exception 'Tipo sconosciuto: %', p_tipo;
  end if;
  update public.quiz_serie
     set attiva = true, tipo = p_tipo, filoni = coalesce(p_filoni, '{}'), totale = least(greatest(coalesce(p_quante, 1), 1), 200),
         fatte = 0, tempo_s = least(greatest(coalesce(p_tempo_s, 15), 5), 120),
         durata_s = least(greatest(coalesce(p_durata_s, 10), 3), 30), errore = null, aggiornato_il = now()
   where id = 1;
  perform private.quiz_tick();
end;
$$;

create function private.quiz_ferma_serie()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  update public.quiz_serie set attiva = false, aggiornato_il = now() where id = 1;
end;
$$;

-- Un passo del motore: chiude il round scaduto, poi (se c'è una serie e la pausa è finita) lancia il prossimo.
create function private.quiz_tick()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.quiz_serie;
  aperto public.quiz_round;
  ultimo timestamptz;
  residui jsonb;
  disponibili text[];
  scelto text;
  lore_ok int;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select * into s from public.quiz_serie where id = 1 for update;

  select * into aperto from public.quiz_round where stato = 'aperto' order by id desc limit 1;
  if aperto.id is not null then
    if now() > aperto.scade_il + interval '1 second' then
      perform private.quiz_chiudi(aperto.id);
    end if;
    return;
  end if;

  if not s.attiva then
    return;
  end if;
  if s.fatte >= s.totale then
    update public.quiz_serie set attiva = false, aggiornato_il = now() where id = 1;
    return;
  end if;
  select max(chiuso_il) into ultimo from public.quiz_round;
  if ultimo is not null and s.fatte > 0 and now() < ultimo + make_interval(secs => s.pausa_s) then
    return;
  end if;

  residui := private.quiz_residui();
  select coalesce(sum(value::int), 0) into lore_ok
  from jsonb_each_text(residui -> 'lore')
  where coalesce(cardinality(s.filoni), 0) = 0 or key = any (s.filoni);
  disponibili := array_remove(array[
    case when (residui ->> 'brano')::int > 0 then 'brano' end,
    case when (residui ->> 'verso')::int > 0 then 'verso' end,
    case when lore_ok > 0 then 'lore' end], null);

  if s.tipo = 'misto' then
    scelto := disponibili[1 + floor(random() * coalesce(array_length(disponibili, 1), 0))::int];
  elsif s.tipo = any (disponibili) then
    scelto := s.tipo;
  end if;
  if scelto is null then
    update public.quiz_serie set attiva = false, errore = 'Domande finite', aggiornato_il = now() where id = 1;
    return;
  end if;

  begin
    if scelto = 'lore' then
      perform private.quiz_lancia_lore(s.filoni, s.tempo_s);
    else
      perform private.quiz_lancia(scelto, s.durata_s, s.tempo_s);
    end if;
  exception when others then
    update public.quiz_serie set attiva = false, errore = sqlerrm, aggiornato_il = now() where id = 1;
    return;
  end;
  update public.quiz_serie set fatte = fatte + 1, aggiornato_il = now() where id = 1;
end;
$$;

-- Azzera tutto: anche la serie e (cancellando i round) i brani, testi e domande già usciti.
create or replace function private.quiz_azzera()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  update public.quiz_serie set attiva = false, fatte = 0, totale = 0, errore = null, aggiornato_il = now() where id = 1;
  delete from public.punti where gioco = 'quiz';
  delete from public.quiz_round where true;
  update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'quiz';
end;
$$;

revoke all on function private.quiz_versi_candidati(), private.quiz_brani_usati(text), private.quiz_residui(),
  private.quiz_lancia_lore(text[], int), private.quiz_avvia_serie(text, int, text[], int, numeric),
  private.quiz_ferma_serie(), private.quiz_tick() from public, anon;
grant execute on function private.quiz_versi_candidati(), private.quiz_brani_usati(text), private.quiz_residui(),
  private.quiz_lancia_lore(text[], int), private.quiz_avvia_serie(text, int, text[], int, numeric),
  private.quiz_ferma_serie(), private.quiz_tick() to authenticated, service_role;

create function public.quiz_residui()
returns jsonb language sql security invoker set search_path = '' as $$ select private.quiz_residui() $$;
create function public.quiz_lancia_lore(filoni text[] default null, tempo_s int default 15)
returns bigint language sql security invoker set search_path = '' as $$ select private.quiz_lancia_lore(filoni, tempo_s) $$;
create function public.quiz_avvia_serie(tipo text, quante int default 1, filoni text[] default null, tempo_s int default 15, durata_s numeric default 10)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_avvia_serie(tipo, quante, filoni, tempo_s, durata_s) $$;
create function public.quiz_ferma_serie()
returns void language sql security invoker set search_path = '' as $$ select private.quiz_ferma_serie() $$;
create function public.quiz_tick()
returns void language sql security invoker set search_path = '' as $$ select private.quiz_tick() $$;

revoke all on function public.quiz_residui(), public.quiz_lancia_lore(text[], int),
  public.quiz_avvia_serie(text, int, text[], int, numeric), public.quiz_ferma_serie(), public.quiz_tick() from public, anon;
grant execute on function public.quiz_residui(), public.quiz_lancia_lore(text[], int),
  public.quiz_avvia_serie(text, int, text[], int, numeric), public.quiz_ferma_serie(), public.quiz_tick() to authenticated, service_role;

alter publication supabase_realtime add table public.quiz_serie;
