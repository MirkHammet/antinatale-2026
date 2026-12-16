-- Ritocchi prima di aprire l'app agli amici (16 dicembre).

-- Profilo: il campo gruppo_preferito diventa "Artista preferito" nell'app, con scelte nuove
-- (fuori Dark Polo Gang, nessuno l'aveva scelta), e una domanda nuova: "Perché odi Padre Pio?".
alter table public.profili drop constraint profili_gruppo_preferito_check;
alter table public.profili add constraint profili_gruppo_preferito_check
  check (gruppo_preferito in ('Prophilax', 'San Culamo', 'Burzum', 'Orietta Berti', 'Sirvano al pianobar'));
alter table public.profili add column perche_odi_padre_pio text
  check (char_length(perche_odi_padre_pio) <= 200);
grant update (perche_odi_padre_pio) on public.profili to authenticated;

-- Tombola: le cartelle restano nascoste finché la regia non le consegna (o avvia la partita),
-- così nessuno si ritrova una cartella fatta con le voci provvisorie.
alter table public.tombola_stato add column cartelle_consegnate boolean not null default false;
comment on column public.tombola_stato.cartelle_consegnate is
  'false = gli ospiti vedono "Quando Babbo Anale ti consegnerà la cartella, apparirà qui." e non si crea nessuna cartella.';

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
        select v.id, row_number() over (partition by v.categoria order by random()) as n
        from public.tombola_voci v where v.attiva
      ) x
      where x.n <= 6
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

-- Comandi della regia: in più consegna e ritira le cartelle; avvia le consegna da solo.
create or replace function private.tombola_regia(p_azione text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  case p_azione
    when 'avvia', 'riapri' then
      update public.tombola_stato set stato = 'in_corso', cartelle_consegnate = true where id = 1;
      update public.serata set gioco_attivo = 'tombola' where id = 1;
    when 'consegna' then
      update public.tombola_stato set cartelle_consegnate = true where id = 1;
    when 'ritira' then
      update public.tombola_stato set cartelle_consegnate = false where id = 1;
    when 'ferma' then
      update public.tombola_stato set stato = 'ferma' where id = 1;
      update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'tombola';
    when 'nuova' then
      update public.tombola_stato set partita = partita + 1, stato = 'ferma' where id = 1;
    when 'azzera' then
      delete from public.punti where gioco = 'tombola';
      delete from public.tombola_premi where true;
      delete from public.tombola_caselle where true;
      update public.tombola_stato set partita = partita + 1, stato = 'ferma' where id = 1;
      update public.serata set gioco_attivo = null where id = 1 and gioco_attivo = 'tombola';
    else
      raise exception 'Azione sconosciuta: %', p_azione;
  end case;
end;
$$;
