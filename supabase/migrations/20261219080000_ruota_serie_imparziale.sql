-- Rota del Porcoddio, correzioni di Mirko del 19/12 mattina:
-- 1. Niente "piatti" nell'app: si chiamano serie (💩 Merda, 🥛 Sperma, 🧿 Gonorrea, 🩷 Majin cappella).
-- 2. Ogni spicchio premio mette in palio una statuina precisa (ruota_stato.in_palio), mostrata sulla ruota prima del giro;
--    si rimescola a ogni giro annunciato dalla TV.
-- 3. Ruota imparziale: ogni spicchio ha la stessa probabilità, per tutti (niente più 25/40/60/100%).
-- 4. Modalità libera: gira anche chi ha già vinto (senza poter vincere un secondo premio).

-- ================================================================ serie
update public.ruota_premi set emoji = case piatto
    when 'marrone' then '💩' when 'bianco' then '🥛' when 'blu' then '🧿' when 'rosa' then '🩷' end,
  descrizione = case piatto
    when 'marrone' then 'Serie Merda' when 'bianco' then 'Serie Sperma' when 'blu' then 'Serie Gonorrea'
    when 'rosa' then 'Serie Majin cappella' end
where piatto is not null;

-- anteprima nella vista dei rimasti
create or replace view public.ruota_premi_stato with (security_invoker = true) as
select p.id, p.nome, p.descrizione, p.emoji, p.quantita, p.attivo,
       (r.n + a.n)::int as assegnati,
       greatest(p.quantita - r.n - a.n, 0)::int as rimasti,
       p.piatto, p.etichetta, r.n::int as assegnati_ruota, a.n::int as assegnati_altri,
       p.immagine
from public.ruota_premi p
cross join lateral (select count(*) as n from public.ruota_giri g
                    where g.premio_id = p.id and g.tipo = 'premio' and g.premio_annullato_il is null) r
cross join lateral (select count(*) as n from public.gadget_assegnati x
                    where x.premio_id = p.id and x.annullato_il is null) a;
grant select on public.ruota_premi_stato to authenticated, service_role;

-- ================================================================ statuine in palio sugli spicchi
alter table public.ruota_stato add column in_palio jsonb not null default '{}'::jsonb;
comment on column public.ruota_stato.in_palio is 'Spicchio premio → statuina in palio ({"<spicchio_id>": <premio_id>}). Si rimescola a ogni giro annunciato.';

-- p_tutti: rimescola tutti gli spicchi; altrimenti corregge solo quelli col premio non più disponibile.
create function private.ruota_rimescola_palio(p_tutti boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  vecchio jsonb;
  nuovo jsonb := '{}'::jsonb;
  s record;
  v_premio bigint;
begin
  select in_palio into vecchio from public.ruota_stato where id = 1;
  for s in select id, piatto from public.ruota_spicchi where attivo and tipo = 'premio' loop
    v_premio := null;
    if not p_tutti then
      select x.id into v_premio from public.ruota_premi_stato x
      where x.id = (vecchio ->> s.id::text)::bigint and x.attivo and x.rimasti > 0
        and (s.piatto is null or x.piatto = s.piatto);
    end if;
    if v_premio is null then
      select x.id into v_premio from public.ruota_premi_stato x
      where x.attivo and x.rimasti > 0 and (s.piatto is null or x.piatto = s.piatto)
      order by random() limit 1;
    end if;
    if v_premio is not null then
      nuovo := nuovo || jsonb_build_object(s.id::text, v_premio);
    end if;
  end loop;
  update public.ruota_stato set in_palio = nuovo, aggiornato_il = now()
  where id = 1 and in_palio is distinct from nuovo;
end;
$$;

-- ================================================================ giro imparziale
create or replace function private.ruota_esegui(p_turno public.ruota_turni, p_numero int, p_n int, p_forza real, p_richiesta uuid)
returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  g public.ruota_giri;
  ha_vinto boolean;
  prob numeric;
  v_tipo text;
  v_spicchio bigint;
  v_piatto text;
  v_premio_ok boolean;
  v_premio bigint;
  v_penitenza bigint;
  v_extra_tipo text;
  v_extra text;
  v_punti int;
begin
  perform private.gadget_blocca_pila();
  ha_vinto := private.ruota_ha_vinto(p_turno.profilo_id);

  -- tutti gli spicchi con la stessa probabilità; chi ha già vinto non può fermarsi su un premio ancora in palio
  select coalesce(avg(case when c.premio_ok then 1 else 0 end), 0) into prob
  from (select s.tipo = 'premio' and private.ruota_piatto_disponibile(s.piatto) as premio_ok
        from public.ruota_spicchi s where s.attivo) c
  where not (ha_vinto and c.premio_ok);

  select c.id, c.tipo, c.piatto, c.punti, c.premio_ok into v_spicchio, v_tipo, v_piatto, v_punti, v_premio_ok
  from (select s.id, s.tipo, s.piatto, s.punti, s.tipo = 'premio' and private.ruota_piatto_disponibile(s.piatto) as premio_ok
        from public.ruota_spicchi s where s.attivo) c
  where not (ha_vinto and c.premio_ok)
  order by random() limit 1;
  if v_spicchio is null then
    raise exception 'La Rota non ha spicchi';
  end if;

  if v_premio_ok then
    v_tipo := 'premio';
    -- la statuina mostrata sullo spicchio, se è ancora disponibile; altrimenti un'altra della stessa serie
    select x.id into v_premio from public.ruota_premi_stato x
    where x.id = ((select in_palio from public.ruota_stato where id = 1) ->> v_spicchio::text)::bigint
      and x.attivo and x.rimasti > 0 and (v_piatto is null or x.piatto = v_piatto);
    if v_premio is null then
      select x.id into v_premio from public.ruota_premi_stato x
      where x.attivo and x.rimasti > 0 and (v_piatto is null or x.piatto = v_piatto)
      order by random() limit 1;
    end if;
  elsif v_tipo = 'premio' then
    v_tipo := 'penitenza'; -- spicchio premio della serie esaurita
  end if;
  if v_tipo <> 'punti' then
    v_punti := null;
  end if;

  if v_tipo = 'penitenza' then
    select p.id, p.extra into v_penitenza, v_extra_tipo
    from public.ruota_penitenze p
    where p.attiva
    order by (select count(*) from public.ruota_giri x where x.penitenza_id = p.id), random()
    limit 1;
    if v_extra_tipo = 'ospite' then
      select 'Da imitare: ' || coalesce(nullif(pr.soprannome, ''), pr.nome) into v_extra
      from public.presenze pz join public.profili pr on pr.id = pz.profilo_id
      where pz.partecipa and pz.profilo_id <> p_turno.profilo_id
      order by random() limit 1;
    elsif v_extra_tipo = 'san_culamo' then
      select 'Brano da recensire: ' || b.titolo into v_extra
      from (select b.titolo
            from public.brani b
            left join public.classifica_brani c on c.brano_id = b.id
            where b.gruppo = 'San Culamo' and b.votabile
              and (exists (select 1 from public.scaletta sc where sc.brano_id = b.id)
                   or not exists (select 1 from public.scaletta sc join public.brani bb on bb.id = sc.brano_id
                                  where bb.gruppo = 'San Culamo'))
            order by coalesce(c.punti, 0) desc, random()
            limit 5) b
      order by random() limit 1;
    end if;
  end if;

  insert into public.ruota_giri
    (turno_id, profilo_id, numero, spicchio_id, tipo, premio_id, penitenza_id, punti, probabilita_premio, forza,
     richiesta_id, extra)
  values
    (p_turno.id, p_turno.profilo_id, p_numero, v_spicchio, v_tipo, v_premio, v_penitenza, v_punti, prob,
     least(greatest(coalesce(p_forza, 0.5), 0), 1), p_richiesta, v_extra)
  returning * into g;

  if v_tipo = 'punti' then
    insert into public.punti (profilo_id, punti, gioco, motivo, riferimento)
    values (p_turno.profilo_id, v_punti, 'ruota',
            case when v_punti >= 0 then 'Rota del Porcoddio: +' || v_punti else 'Rota del Porcoddio: ' || v_punti end,
            'ruota_giro:' || g.id);
  end if;

  update public.ruota_stato set giro_id = g.id, girato_il = now(), finito_il = null, aggiornato_il = now() where id = 1;
  return g;
end;
$$;

-- Modalità libera: gira chiunque partecipi, anche chi ha già vinto (per lui niente secondo premio).
create or replace function private.ruota_gira_libera(p_richiesta uuid, p_forza real default 0.5) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  s public.ruota_stato;
  t public.ruota_turni;
  g public.ruota_giri;
  io uuid := auth.uid();
  n int;
begin
  if io is null or not exists (select 1 from public.presenze where profilo_id = io and partecipa) then
    raise exception 'La Rota è solo per chi partecipa alla festa';
  end if;
  select * into s from public.ruota_stato where id = 1 for update;
  if p_richiesta is not null then
    select * into g from public.ruota_giri where richiesta_id = p_richiesta;
    if found then
      if g.profilo_id is distinct from io then
        raise exception 'Richiesta non valida';
      end if;
      return g;
    end if;
  end if;
  if not s.libera then
    raise exception 'La regia ha spento la Rota libera';
  end if;
  if exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'La regia ha chiamato qualcuno: aspetta';
  end if;
  if private.ruota_occupata() then
    raise exception 'Qualcuno sta girando, aspetta';
  end if;

  -- numero = quanti giri ha fatto questo ospite (solo per il racconto, la probabilità non cambia)
  select count(*) + 1 into n from public.ruota_giri where profilo_id = io;
  insert into public.ruota_turni (profilo_id, stato, libero, concluso_il)
  values (io, 'concluso', true, now()) returning * into t;
  g := private.ruota_esegui(t, least(n, 20), n, p_forza, p_richiesta);
  update public.serata set gioco_attivo = 'ruota' where id = 1 and gioco_attivo is distinct from 'ruota';
  return g;
end;
$$;

-- La TV ha annunciato l'esito: leva di nuovo disponibile e nuove statuine in palio.
create or replace function private.ruota_giro_finito(p_giro bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    return;
  end if;
  update public.ruota_stato set finito_il = now(), aggiornato_il = now()
  where id = 1 and giro_id = p_giro and finito_il is null;
  if found then
    perform private.ruota_rimescola_palio(true);
  end if;
end;
$$;

create or replace function private.ruota_sblocca() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia sblocca la Rota';
  end if;
  update public.ruota_stato set giro_id = null, finito_il = now(), aggiornato_il = now() where id = 1;
  perform private.ruota_rimescola_palio(true);
end;
$$;

create or replace function private.ruota_libera(p_accesa boolean) returns public.ruota_stato
language plpgsql security definer set search_path = '' as $$
declare
  s public.ruota_stato;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia cambia la modalità della Rota';
  end if;
  if p_accesa and exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'C''è un turno in corso: concludilo o annullalo prima';
  end if;
  update public.ruota_stato set libera = coalesce(p_accesa, false), aggiornato_il = now() where id = 1;
  perform private.ruota_rimescola_palio(false);
  if p_accesa then
    update public.serata set gioco_attivo = 'ruota' where id = 1;
  end if;
  select * into s from public.ruota_stato where id = 1;
  return s;
end;
$$;

-- Un premio che torna nella pila (o un gadget preso da un altro gioco) aggiorna le statuine in palio.
create or replace function private.ruota_annulla_premio(p_giro bigint) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  g public.ruota_giri;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia annulla i premi';
  end if;
  update public.ruota_giri
  set premio_annullato_il = now(), premio_annullato_da = auth.uid()
  where id = p_giro and tipo = 'premio' and premio_annullato_il is null
  returning * into g;
  if not found then
    raise exception 'Premio inesistente o già annullato';
  end if;
  perform private.ruota_rimescola_palio(false);
  return g;
end;
$$;

create or replace function private.gadget_annulla(p_id bigint) returns public.gadget_assegnati
language plpgsql security definer set search_path = '' as $$
declare
  a public.gadget_assegnati;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia annulla i gadget';
  end if;
  perform private.gadget_blocca_pila();
  update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
  where id = p_id and annullato_il is null
  returning * into a;
  if not found then
    raise exception 'Gadget inesistente o già annullato';
  end if;
  perform private.ruota_rimescola_palio(false);
  return a;
end;
$$;

create or replace function private.gadget_estrai(p_gioco text, p_riferimento text, p_profilo uuid)
returns public.gadget_assegnati
language plpgsql security definer set search_path = '' as $$
declare
  a public.gadget_assegnati;
  v_premio bigint;
begin
  perform private.gadget_blocca_pila();
  perform 1 from public.ruota_premi for update;
  if p_riferimento is not null then
    select * into a from public.gadget_assegnati
    where gioco = p_gioco and riferimento = p_riferimento and annullato_il is null;
    if found then
      return a;
    end if;
  end if;
  select s.id into v_premio from public.ruota_premi_stato s
  where s.attivo and s.rimasti > 0
  order by -ln(1 - random()) / s.rimasti
  limit 1;
  if v_premio is null then
    return null;
  end if;
  insert into public.gadget_assegnati (gioco, riferimento, profilo_id, premio_id)
  values (p_gioco, p_riferimento, p_profilo, v_premio)
  returning * into a;
  perform private.ruota_rimescola_palio(false);
  return a;
end;
$$;

revoke all on function private.ruota_rimescola_palio(boolean) from public;
grant execute on function private.ruota_rimescola_palio(boolean) to service_role;

select private.ruota_rimescola_palio(true);
