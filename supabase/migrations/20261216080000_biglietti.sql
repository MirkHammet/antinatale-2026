-- Biglietto nominativo: si emette da solo quando un ospite conferma "ci sono" nelle presenze.
-- Il QR contiene solo il codice casuale; la regia lo scansiona all'ingresso e segna l'orario di entrata.
-- Nome, soprannome e foto non stanno qui: il biglietto li legge dal profilo, così si aggiorna da solo.

create table public.biglietti (
  profilo_id uuid primary key references public.profili (id) on delete cascade,
  numero int not null check (numero > 0),
  codice text not null unique default replace(gen_random_uuid()::text, '-', ''),
  fila text not null,
  posto text not null,
  emesso_il timestamptz not null default now(),
  entrato_il timestamptz,
  -- differito: quando qualcuno si ritira i numeri dopo il suo scalano di uno
  constraint biglietti_numero_unico unique (numero) deferrable initially deferred
);
comment on table public.biglietti is 'Un biglietto per ospite che partecipa. numero in ordine di conferma, codice = contenuto del QR, entrato_il segnato dalla regia allo scan.';

alter table public.biglietti enable row level security;
revoke all on public.biglietti from anon, authenticated;
grant select on public.biglietti to authenticated;
grant update (entrato_il) on public.biglietti to authenticated;
grant select, insert, update, delete on public.biglietti to service_role;

create policy "ognuno vede il proprio biglietto, la regia tutti" on public.biglietti for select to authenticated
  using (profilo_id = (select auth.uid()) or (select private.e_staff()));
create policy "la regia segna gli ingressi" on public.biglietti for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

-- Fila e posto goliardici: si pesca un posto non ancora assegnato (se finiscono, uno qualsiasi).
create function private.biglietti_emetti(p_profilo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  file text[] := array['69', '666', '0', 'XXX', '88', '18+', '34', '1'];
  posti text[] := array['A 90°', 'In ginocchio', 'Di schiena', 'Pecorina', 'Smorzacandela', 'Missionario',
    'A cavalcioni', 'Contro il muro', 'Sdraiato', 'Accovacciato', 'Sulla Bibbia', 'In braccio a Gesù',
    'Tra le palle', 'A gambe aperte', 'Sul presepe', 'Nel confessionale', 'Sotto l''altare', 'A 69'];
  v_posto text;
begin
  -- un ospite alla volta: il numero progressivo non si ripete
  lock table public.biglietti in share row exclusive mode;
  if exists (select 1 from public.biglietti where profilo_id = p_profilo) then return; end if;
  select p into v_posto from unnest(posti) p
    where p not in (select posto from public.biglietti) order by random() limit 1;
  insert into public.biglietti (profilo_id, numero, fila, posto)
  values (
    p_profilo,
    coalesce((select max(numero) from public.biglietti), 0) + 1,
    file[1 + floor(random() * array_length(file, 1))::int],
    coalesce(v_posto, posti[1 + floor(random() * array_length(posti, 1))::int])
  );
end;
$$;

-- Chi conferma riceve il biglietto; chi poi dice che non viene lo perde (se non è già entrato)
-- e i numeri dopo il suo scalano, così restano 1..N senza buchi.
create function private.biglietti_da_presenza() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_numero int;
begin
  if new.partecipa then
    perform private.biglietti_emetti(new.profilo_id);
  else
    lock table public.biglietti in share row exclusive mode;
    delete from public.biglietti where profilo_id = new.profilo_id and entrato_il is null
      returning numero into v_numero;
    if v_numero is not null then
      update public.biglietti set numero = numero - 1 where numero > v_numero;
    end if;
  end if;
  return null;
end;
$$;

revoke all on function private.biglietti_emetti(uuid), private.biglietti_da_presenza() from public;

create trigger presenze_biglietto after insert or update of partecipa on public.presenze
for each row execute function private.biglietti_da_presenza();

-- Quanti biglietti sono stati emessi (il "/15" sul biglietto): gli ospiti vedono solo il proprio.
create function private.biglietti_totale() returns int
language sql stable security definer set search_path = '' as $$
  select case when (select private.e_membro()) then (select count(*)::int from public.biglietti) end;
$$;
revoke all on function private.biglietti_totale() from public;
grant execute on function private.biglietti_totale() to authenticated, service_role;

create function public.biglietti_totale() returns int
language sql stable security invoker set search_path = '' as $$ select private.biglietti_totale(); $$;
revoke all on function public.biglietti_totale() from public, anon;
grant execute on function public.biglietti_totale() to authenticated, service_role;

-- Biglietti per chi ha già confermato, in ordine di conferma.
do $$
declare r record;
begin
  for r in select profilo_id from public.presenze where partecipa order by creato_il loop
    perform private.biglietti_emetti(r.profilo_id);
  end loop;
end;
$$;

-- Il biglietto in app e la lista della regia si aggiornano in diretta (ingresso segnato, nuovi biglietti).
alter publication supabase_realtime add table public.biglietti;
