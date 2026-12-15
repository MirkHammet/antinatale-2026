-- Ruota: anche chi ha già vinto può girare (un giro solo, senza premio: penitenza o punti),
-- e la regia può annullare un premio vinto, che torna tra i disponibili e rende di nuovo eleggibile chi l'aveva vinto.

alter table public.ruota_giri
  add column premio_annullato_il timestamptz,
  add column premio_annullato_da uuid references public.profili (id) on delete set null;
comment on column public.ruota_giri.premio_annullato_il is 'Se valorizzato, la regia ha annullato questo premio: non conta più né per la persona né per le quantità.';
create index ruota_giri_premio_annullato_da_idx on public.ruota_giri (premio_annullato_da);

drop index public.ruota_giri_un_premio_a_testa;
create unique index ruota_giri_un_premio_a_testa on public.ruota_giri (profilo_id)
  where tipo = 'premio' and premio_annullato_il is null;

create or replace view public.ruota_premi_stato with (security_invoker = true) as
select p.id, p.nome, p.descrizione, p.emoji, p.quantita, p.attivo,
       count(g.id)::int as assegnati,
       greatest(p.quantita - count(g.id), 0)::int as rimasti
from public.ruota_premi p
left join public.ruota_giri g on g.premio_id = p.id and g.premio_annullato_il is null
group by p.id;

-- Chi ha un premio valido?
create function private.ruota_ha_vinto(p_profilo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ruota_giri
    where profilo_id = p_profilo and tipo = 'premio' and premio_annullato_il is null
  );
$$;

-- La regia abilita chiunque, anche chi ha già vinto (girerà senza premio).
create or replace function private.ruota_abilita(p_profilo uuid) returns public.ruota_turni
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia abilita la ruota';
  end if;
  if not exists (select 1 from public.profili where id = p_profilo) then
    raise exception 'Profilo inesistente';
  end if;
  if exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'C''è già un turno in corso: concludilo o annullalo';
  end if;
  insert into public.ruota_turni (profilo_id, abilitato_da) values (p_profilo, auth.uid()) returning * into t;
  update public.serata set gioco_attivo = 'ruota' where id = 1;
  return t;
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
    raise exception 'La ruota sta ancora girando, calma';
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
    raise exception 'La ruota non ha spicchi di tipo %', v_tipo;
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
            case when v_punti >= 0 then 'Ruota della fortuna: +' || v_punti else 'Ruota della fortuna: ' || v_punti end,
            'ruota_giro:' || g.id);
  end if;

  -- il turno finisce col premio; chi ha già vinto (o se i premi sono finiti) fa un giro solo
  if v_tipo = 'premio' or premi_rimasti = 0 or ha_vinto then
    update public.ruota_turni set stato = 'concluso', concluso_il = now() where id = t.id;
  end if;
  return g;
end;
$$;

-- La regia annulla un premio vinto: torna disponibile e la persona può vincerne di nuovo.
create function private.ruota_annulla_premio(p_giro bigint) returns public.ruota_giri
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
  return g;
end;
$$;

revoke all on function private.ruota_ha_vinto(uuid), private.ruota_annulla_premio(bigint) from public;
grant execute on function private.ruota_ha_vinto(uuid), private.ruota_annulla_premio(bigint) to authenticated, service_role;

create function public.ruota_annulla_premio(p_giro bigint) returns public.ruota_giri
language sql security invoker set search_path = '' as $$ select private.ruota_annulla_premio(p_giro); $$;
revoke all on function public.ruota_annulla_premio(bigint) from public, anon;
grant execute on function public.ruota_annulla_premio(bigint) to authenticated, service_role;
