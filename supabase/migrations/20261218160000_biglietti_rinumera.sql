-- Numeri dei biglietti sempre 1..N senza buchi, in ordine di iscrizione all'app (profili.creato_il).
-- Prima si scalavano solo quando qualcuno diceva "non vengo": un profilo cancellato lasciava un buco.
-- Ora ogni volta che un biglietto nasce o sparisce (anche per cancellazione del profilo) si rinumera tutto.

create function private.biglietti_rinumera() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.biglietti b set numero = o.n
  from (
    select b2.profilo_id, row_number() over (order by p.creato_il, p.id)::int as n
    from public.biglietti b2 join public.profili p on p.id = b2.profilo_id
  ) o
  where b.profilo_id = o.profilo_id and b.numero <> o.n;
  return null;
end;
$$;
revoke all on function private.biglietti_rinumera() from public;

create trigger biglietti_rinumera after insert or delete on public.biglietti
for each statement execute function private.biglietti_rinumera();

-- Lo scalare a mano non serve più: ci pensa il trigger qui sopra.
create or replace function private.biglietti_da_presenza() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.partecipa then
    perform private.biglietti_emetti(new.profilo_id);
  else
    delete from public.biglietti where profilo_id = new.profilo_id and entrato_il is null;
  end if;
  return null;
end;
$$;

-- Rinumera i biglietti già emessi.
update public.biglietti b set numero = o.n
from (
  select b2.profilo_id, row_number() over (order by p.creato_il, p.id)::int as n
  from public.biglietti b2 join public.profili p on p.id = b2.profilo_id
) o
where b.profilo_id = o.profilo_id and b.numero <> o.n;
