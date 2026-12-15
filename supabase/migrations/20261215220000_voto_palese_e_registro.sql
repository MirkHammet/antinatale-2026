-- Voto palese o segreto, scelto da ognuno, e registro degli eventi di voto.
-- public.voti resta lo stato attuale (una riga per persona e brano) e classifica_brani il suo riassunto ricalcolato;
-- voti_eventi tiene lo storico di ogni voto dato, cambiato o tolto, anche dopo la cancellazione di un profilo.

-- ---------------------------------------------------------------- palese o segreto
alter table public.profili add column voto_palese boolean not null default false;
comment on column public.profili.voto_palese is 'true = in classifica tutti vedono i suoi voti; false = i suoi voti contano solo nel totale anonimo.';
grant update (voto_palese) on public.profili to authenticated;

-- ---------------------------------------------------------------- registro degli eventi
create table public.voti_eventi (
  id bigint generated always as identity primary key,
  profilo_id uuid not null, -- senza chiave esterna: l'evento resta anche se il profilo viene cancellato
  nome text,                -- nome della persona quando ha votato (vuoto se il profilo era già cancellato)
  brano_id text not null,
  azione text not null check (azione in ('iniziale', 'voto', 'cambio', 'tolto')),
  peso_prima smallint,
  peso_dopo smallint,
  creato_il timestamptz not null default now()
);
comment on table public.voti_eventi is 'Storico del voto: iniziale (voti già presenti all''attivazione del registro), voto, cambio, tolto. Solo la regia lo legge; lo scrive un trigger su voti.';
create index voti_eventi_profilo_id_idx on public.voti_eventi (profilo_id);
create index voti_eventi_brano_id_idx on public.voti_eventi (brano_id);

alter table public.voti_eventi enable row level security;
revoke all on public.voti_eventi from anon, authenticated;
grant select on public.voti_eventi to authenticated;
grant select, insert, update, delete on public.voti_eventi to service_role;
create policy "la regia legge il registro dei voti" on public.voti_eventi for select to authenticated
  using ((select private.e_staff()));

create function private.registra_voto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.voti_eventi (profilo_id, nome, brano_id, azione, peso_prima, peso_dopo)
    values (new.profilo_id, (select p.nome from public.profili p where p.id = new.profilo_id), new.brano_id, 'voto', null, new.peso);
  elsif tg_op = 'UPDATE' then
    if new.peso is distinct from old.peso then
      insert into public.voti_eventi (profilo_id, nome, brano_id, azione, peso_prima, peso_dopo)
      values (new.profilo_id, (select p.nome from public.profili p where p.id = new.profilo_id), new.brano_id, 'cambio', old.peso, new.peso);
    end if;
  else
    insert into public.voti_eventi (profilo_id, nome, brano_id, azione, peso_prima, peso_dopo)
    values (old.profilo_id, (select p.nome from public.profili p where p.id = old.profilo_id), old.brano_id, 'tolto', old.peso, null);
  end if;
  return null;
end;
$$;
revoke all on function private.registra_voto() from public;
create trigger voti_registra after insert or update or delete on public.voti
for each row execute function private.registra_voto();

-- I voti già dati prima del registro entrano come "iniziale", con la loro ora.
insert into public.voti_eventi (profilo_id, nome, brano_id, azione, peso_prima, peso_dopo, creato_il)
select v.profilo_id, p.nome, v.brano_id, 'iniziale', null, v.peso, v.creato_il
from public.voti v join public.profili p on p.id = v.profilo_id
order by v.creato_il;

-- ---------------------------------------------------------------- dettaglio di un brano in classifica
-- Votanti palesi uno per uno; i segreti solo come conteggio per peso.
create function private.voti_brano(p_brano text)
returns table (palese boolean, profilo_id uuid, nome text, soprannome text, foto_path text, peso smallint, quanti int)
language sql stable security definer set search_path = '' as $$
  select x.* from (
    select true as palese, p.id as profilo_id, p.nome, p.soprannome, p.foto_path, v.peso, 1 as quanti
    from public.voti v join public.profili p on p.id = v.profilo_id
    where v.brano_id = p_brano and p.voto_palese
    union all
    select false, null::uuid, null::text, null::text, null::text, v.peso, count(*)::int
    from public.voti v join public.profili p on p.id = v.profilo_id
    where v.brano_id = p_brano and not p.voto_palese
    group by v.peso
  ) x
  where private.e_membro()
  order by x.palese desc, x.peso desc, x.nome;
$$;
revoke all on function private.voti_brano(text) from public, anon;
grant execute on function private.voti_brano(text) to authenticated, service_role;

create function public.voti_brano(p_brano text)
returns table (palese boolean, profilo_id uuid, nome text, soprannome text, foto_path text, peso smallint, quanti int)
language sql stable security invoker set search_path = '' as $$ select * from private.voti_brano(p_brano) $$;
revoke all on function public.voti_brano(text) from public, anon;
grant execute on function public.voti_brano(text) to authenticated, service_role;
