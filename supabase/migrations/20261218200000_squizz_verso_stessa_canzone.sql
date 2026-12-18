-- Squizz "Completa il verso": una delle tre sbagliate è un altro verso della stessa canzone (non quello giusto),
-- le altre due vengono da altre canzoni. Cambia solo la scelta delle sbagliate; il resto di quiz_lancia è identico.
-- Nota: le tre sbagliate si mescolano (array_agg ... order by random()) prima di inserire la giusta in posizione
-- casuale, così la sbagliata della stessa canzone non sta sempre nello stesso punto.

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

    -- Una sbagliata è un altro verso della STESSA canzone (non quello giusto, non quello della domanda):
    -- chi la conosce deve scegliere tra due versi plausibili. Le altre due vengono da altre canzoni.
    -- "order by random()" nell'array_agg: senza, la sbagliata della stessa canzone starebbe sempre prima delle altre.
    select array_agg(t.riga order by random()) into v_altre from (
      select u.riga from (
      select z.riga, 0 as priorita from (
        select v.riga
        from private.quiz_versi v
        where v.brano_id = v_brano
          and lower(v.riga) <> lower(v_giusta) and lower(v.riga) <> lower(split_part(v_domanda, E'\n', 1))
          and char_length(v.riga) between greatest(15, char_length(v_giusta) - 25) and least(90, char_length(v_giusta) + 25)
        order by random()
        limit 1
      ) z
      union all
      select y.riga, 1 as priorita from (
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
      ) y
      ) u
      order by u.priorita, random()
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
