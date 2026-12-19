-- Bestemmie subliminali nei testi della pagina Live (solo telefoni).
-- Le bestemmie non stanno nel repository: si leggono dal DB. Fonte: la bestemmia preferita dei partecipanti
-- (profili con biglietto, che gli ospiti non possono leggere da soli) più le voci attive della categoria
-- "bestemmia" della Trombola. Ordine stabile (alfabetico, senza doppioni): così ogni telefono, con lo stesso
-- seme (id del testo), sceglie le stesse bestemmie nelle stesse righe.

create function private.subliminali()
returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.e_membro() then
    raise exception 'Solo per gli invitati';
  end if;
  return query
  select distinct x.t from (
    select btrim(p.bestemmia_preferita) as t
    from public.profili p
    join public.biglietti b on b.profilo_id = p.id
    union all
    select btrim(v.testo) from public.tombola_voci v where v.categoria = 'bestemmia' and v.attiva
  ) x
  where x.t is not null and x.t <> ''
  order by x.t;
end $$;

revoke all on function private.subliminali() from public;
grant execute on function private.subliminali() to authenticated, service_role;

create function public.subliminali()
returns setof text
language sql stable security invoker set search_path = '' as $$ select * from private.subliminali() $$;

revoke all on function public.subliminali() from public, anon;
grant execute on function public.subliminali() to authenticated, service_role;
