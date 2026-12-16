-- Nomi nuovi dei giochi (richiesta di Mirko, 16/12): Trombola, Squizz, Rota del Porcoddio.
-- Cambiano solo i motivi dei punti e i messaggi d'errore che vedono gli ospiti; tabelle, colonne e valori di gioco restano.

create or replace function private.tombola_segna(p_posizione int, p_segnata boolean)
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
    raise exception '%', case when st = 'finita' then 'La Trombola è finita' else 'La Trombola non è in corso' end;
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
        values (io, premio.punti, 'tombola', 'Trombola: ' || case when premio.tipo = 'tombola' then 'trombola' else premio.tipo end, 'tombola:' || p || ':' || premio.tipo)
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

create or replace function private.quiz_chiudi(p_round bigint)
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
         'Squizz round ' || r.numero || case when q.posizione <= 3 then ': ' || q.posizione || chr(176) || ' piu veloce' else ': risposta giusta' end
           || ' (' || replace(to_char(q.tempo_ms / 1000.0, 'FM990.00'), '.', ',') || ' s)',
         'quiz:' || p_round, (select auth.uid())
  from public.quiz_risposte q
  where q.round_id = p_round and q.punti > 0;
end;
$$;

create or replace function private.ruota_gira(p_forza real default 0.5) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
  g public.ruota_giri;
  n int;
  prob numeric;
  premi_rimasti int;
  ha_vinto boolean;
  v_tipo text;
  v_spicchio bigint;
  v_premio bigint;
  v_penitenza bigint;
  v_punti int;
  ultimo timestamptz;
begin
  select * into t from public.ruota_turni where stato = 'in_corso' for update;
  if not found or t.profilo_id is distinct from auth.uid() then
    raise exception 'Non è il tuo turno: aspetta che la regia ti chiami';
  end if;

  select max(creato_il), count(*) + 1 into ultimo, n from public.ruota_giri where turno_id = t.id;
  if ultimo is not null and now() - ultimo < interval '9 seconds' then
    raise exception 'La Rota sta ancora girando, calma';
  end if;

  ha_vinto := private.ruota_ha_vinto(t.profilo_id);
  select coalesce(sum(rimasti), 0) into premi_rimasti from public.ruota_premi_stato where attivo;
  prob := private.ruota_probabilita(n);
  if premi_rimasti = 0 or ha_vinto then
    prob := 0;
  end if;

  if random() < prob then
    v_tipo := 'premio';
    -- premio a caso, pesato sulle quantità rimaste
    select s.id into v_premio
    from public.ruota_premi_stato s
    where s.attivo and s.rimasti > 0
    order by -ln(1 - random()) / s.rimasti
    limit 1;
  else
    select tipo into v_tipo from public.ruota_spicchi where attivo and tipo <> 'premio' order by random() limit 1;
    v_tipo := coalesce(v_tipo, 'penitenza');
  end if;

  select id, punti into v_spicchio, v_punti
  from public.ruota_spicchi where attivo and tipo = v_tipo order by random() limit 1;
  if v_spicchio is null then
    raise exception 'La Rota non ha spicchi di tipo %', v_tipo;
  end if;

  if v_tipo = 'penitenza' then
    -- preferisce le penitenze non ancora uscite stasera
    select p.id into v_penitenza
    from public.ruota_penitenze p
    where p.attiva
    order by (select count(*) from public.ruota_giri x where x.penitenza_id = p.id), random()
    limit 1;
  end if;

  insert into public.ruota_giri
    (turno_id, profilo_id, numero, spicchio_id, tipo, premio_id, penitenza_id, punti, probabilita_premio, forza)
  values
    (t.id, t.profilo_id, n, v_spicchio, v_tipo, v_premio, v_penitenza, v_punti, prob,
     least(greatest(coalesce(p_forza, 0.5), 0), 1))
  returning * into g;

  if v_tipo = 'punti' then
    insert into public.punti (profilo_id, punti, gioco, motivo, riferimento)
    values (t.profilo_id, v_punti, 'ruota',
            case when v_punti >= 0 then 'Rota del Porcoddio: +' || v_punti else 'Rota del Porcoddio: ' || v_punti end,
            'ruota_giro:' || g.id);
  end if;

  -- il turno finisce col premio; chi ha già vinto (o se i premi sono finiti) fa un giro solo
  if v_tipo = 'premio' or premi_rimasti = 0 or ha_vinto then
    update public.ruota_turni set stato = 'concluso', concluso_il = now() where id = t.id;
  end if;
  return g;
end;
$$;
