-- Trombola: al massimo 3 canti per cartella (le altre categorie restano a 6), così chi arriva tardi
-- non si ritrova una cartella piena di canzoni già passate. Revisione voci del 17 dicembre.
create or replace function private.tombola_mia_cartella()
returns table (posizione smallint, voce_id int, testo text, dettaglio text, categoria text, segnata_il timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  io uuid := (select auth.uid());
  p int;
begin
  if not private.e_membro() then
    raise exception 'Solo per gli invitati';
  end if;
  -- finché la regia non consegna le cartelle non si crea e non si mostra niente
  if not (select s.cartelle_consegnate from public.tombola_stato s where s.id = 1) then
    return;
  end if;
  select s.partita into p from public.tombola_stato s where s.id = 1;
  if not exists (select 1 from public.tombola_caselle c where c.partita = p and c.profilo_id = io) then
    if (select count(*) from public.tombola_voci v where v.attiva) < 15 then
      raise exception 'Servono almeno 15 voci attive per fare le cartelle';
    end if;
    insert into public.tombola_caselle (partita, profilo_id, posizione, voce_id)
    select p, io, (row_number() over () - 1)::smallint, scelte.id
    from (
      select x.id from (
        select v.id, v.categoria, row_number() over (partition by v.categoria order by random()) as n
        from public.tombola_voci v where v.attiva
      ) x
      where x.n <= case x.categoria when 'canto' then 3 else 6 end
      order by random()
      limit 15
    ) scelte
    on conflict do nothing;
  end if;
  return query
    select c.posizione, c.voce_id, v.testo, v.dettaglio, v.categoria, c.segnata_il
    from public.tombola_caselle c join public.tombola_voci v on v.id = c.voce_id
    where c.partita = p and c.profilo_id = io
    order by c.posizione;
end;
$$;
