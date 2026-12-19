-- Torneo: qualificazioni a gironi invece dei passaggi diretti (richiesta di Mirko del 19/12 mattina).
-- Con più di 8 iscritti (fino a 16): 4 gironi all'italiana di amichevoli (turno 1, incontri con `girone`),
-- passano i primi 2 di ogni girone ai quarti: A1-B2, C1-D2, B1-A2, D1-C2. Classifica del girone: vittorie, poi
-- scontri tra chi è a pari vittorie, poi sorteggio (chiave casuale fissata alla generazione, quindi stabile).
-- Con 8 o meno iscritti resta il tabellone diretto di prima. Niente delete: le edizioni vecchie restano.

alter table public.torneo_incontri add column girone text check (girone ~ '^[A-D]$');
alter table public.torneo_stato add column gironi int not null default 0;

create table public.torneo_gironi (
  edizione int not null,
  girone text not null check (girone ~ '^[A-D]$'),
  profilo_id uuid not null references public.profili (id) on delete cascade,
  ordine int not null,
  sorteggio double precision not null default random(),
  primary key (edizione, profilo_id)
);
comment on table public.torneo_gironi is 'Chi sta in quale girone di qualificazione, per edizione. sorteggio = spareggio casuale stabile.';
create index torneo_gironi_profilo_id_idx on public.torneo_gironi (profilo_id);
alter table public.torneo_gironi enable row level security;
revoke all on public.torneo_gironi from anon, authenticated;
grant select on public.torneo_gironi to authenticated;
grant select, insert, update, delete on public.torneo_gironi to service_role;
create policy "membri leggono i gironi del torneo" on public.torneo_gironi for select to authenticated
  using ((select private.e_membro()));

-- Classifica dei gironi di un'edizione. pari = a pari vittorie e scontri diretti con qualcuno (deciso dal sorteggio).
create function private.torneo_classifica(p_edizione int)
returns table (girone text, profilo_id uuid, vittorie int, giocate int, posizione int, pari boolean, completo boolean)
language sql stable security definer set search_path = '' as $$
  with membri as (
    select g.girone, g.profilo_id, g.sorteggio from public.torneo_gironi g where g.edizione = p_edizione
  ), partite as (
    select i.girone, i.giocatore1, i.giocatore2, i.vincitore from public.torneo_incontri i
    where i.edizione = p_edizione and i.girone is not null
  ), v as (
    select m.*,
           (select count(*) from partite p where p.girone = m.girone and p.vincitore = m.profilo_id)::int as vittorie,
           (select count(*) from partite p where p.girone = m.girone and p.vincitore is not null
              and m.profilo_id in (p.giocatore1, p.giocatore2))::int as giocate
    from membri m
  ), h as (
    select v.*,
           (select count(*) from partite p join v v2 on v2.girone = v.girone
              and v2.profilo_id = case when p.giocatore1 = v.profilo_id then p.giocatore2 else p.giocatore1 end
            where p.girone = v.girone and p.vincitore = v.profilo_id and v2.vittorie = v.vittorie)::int as diretti
    from v
  )
  select h.girone, h.profilo_id, h.vittorie, h.giocate,
         (row_number() over (partition by h.girone order by h.vittorie desc, h.diretti desc, h.sorteggio))::int,
         exists (select 1 from h h2 where h2.girone = h.girone and h2.profilo_id <> h.profilo_id
                 and h2.vittorie = h.vittorie and h2.diretti = h.diretti),
         not exists (select 1 from partite p where p.girone = h.girone and p.vincitore is null)
  from h;
$$;
revoke all on function private.torneo_classifica(int) from public;
grant execute on function private.torneo_classifica(int) to authenticated, service_role;

create function public.torneo_classifica(p_edizione int)
returns table (girone text, profilo_id uuid, vittorie int, giocate int, posizione int, pari boolean, completo boolean)
language sql stable security invoker set search_path = '' as $$ select * from private.torneo_classifica(p_edizione) $$;
revoke all on function public.torneo_classifica(int) from public, anon;
grant execute on function public.torneo_classifica(int) to authenticated, service_role;

-- Turni successivi: dai gironi (quando un girone è completo) per i quarti, poi dai vincitori; finalina dai perdenti
-- delle semifinali.
create or replace function private.torneo_propaga(p_edizione int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t int;
  v_turni int;
  v_gironi int;
begin
  select turni, gironi into v_turni, v_gironi from public.torneo_stato where id = 1;
  for t in 2 .. v_turni loop
    if t = 2 and v_gironi > 0 then
      -- quarti: (girone, posizione) del giocatore 1 e 2 per ogni incontro
      update public.torneo_incontri i set
        giocatore1 = (select c.profilo_id from private.torneo_classifica(p_edizione) c
                      where c.completo and c.girone = x.g1 and c.posizione = x.p1),
        giocatore2 = (select c.profilo_id from private.torneo_classifica(p_edizione) c
                      where c.completo and c.girone = x.g2 and c.posizione = x.p2)
      from (values (1, 'A', 1, 'B', 2), (2, 'C', 1, 'D', 2), (3, 'B', 1, 'A', 2), (4, 'D', 1, 'C', 2))
           as x(pos, g1, p1, g2, p2)
      where i.edizione = p_edizione and i.turno = 2 and i.posizione = x.pos and i.vincitore is null;
    else
      update public.torneo_incontri i set
        giocatore1 = (select a.vincitore from public.torneo_incontri a
                      where a.edizione = p_edizione and a.turno = t - 1 and a.posizione = 2 * i.posizione - 1),
        giocatore2 = (select b.vincitore from public.torneo_incontri b
                      where b.edizione = p_edizione and b.turno = t - 1 and b.posizione = 2 * i.posizione)
      where i.edizione = p_edizione and i.turno = t and i.posizione >= 1 and i.vincitore is null;
    end if;
  end loop;
  update public.torneo_incontri i set
    giocatore1 = (select case when a.vincitore = a.giocatore1 then a.giocatore2 when a.vincitore = a.giocatore2 then a.giocatore1 end
                  from public.torneo_incontri a where a.edizione = p_edizione and a.turno = v_turni - 1 and a.posizione = 1),
    giocatore2 = (select case when b.vincitore = b.giocatore1 then b.giocatore2 when b.vincitore = b.giocatore2 then b.giocatore1 end
                  from public.torneo_incontri b where b.edizione = p_edizione and b.turno = v_turni - 1 and b.posizione = 2)
  where i.edizione = p_edizione and i.turno = v_turni and i.posizione = 0 and i.vincitore is null;
end;
$$;

create or replace function private.torneo_genera(p_forza boolean default false) returns public.torneo_stato
language plpgsql security definer set search_path = '' as $$
declare
  s public.torneo_stato;
  v_n int;
  v_dim int := 2;
  v_turni int := 1;
  v_gironi int := 0;
  v_bye int;
  v_veri int;
  v_ed int;
  ordine uuid[];
  t int;
  p int;
  g int;
  k int := 0;
  v_da int := 1;
  v_quanti int;
  membri uuid[];
  coppie int[][];
  c int[];
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select * into s from public.torneo_stato where id = 1 for update;
  if not p_forza and exists (select 1 from public.torneo_incontri
                             where edizione = s.edizione and not bye and vincitore is not null) then
    raise exception 'Ci sono già dei risultati: per rifare il tabellone conferma l''azzeramento';
  end if;

  -- prima chi arriva dall'inizio, poi prima di cena, poi dopo cena; a caso dentro ogni gruppo
  select array_agg(e.profilo_id order by e.arrivo, random()) into ordine from private.torneo_iscritti_elenco() e;
  v_n := coalesce(cardinality(ordine), 0);
  if v_n < 2 then
    raise exception 'Servono almeno 2 iscritti';
  end if;
  if v_n > 16 then
    raise exception 'Al massimo 16 iscritti';
  end if;

  delete from public.punti where gioco = 'picchiaduro' and riferimento like 'torneo:' || s.edizione || ':%';
  if s.gadget_id is not null then
    perform private.gadget_blocca_pila();
    update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
    where id = s.gadget_id and annullato_il is null;
  end if;
  v_ed := s.edizione + 1;

  if v_n > 8 then
    -- 4 gironi (i primi più numerosi), riempiti in ordine di arrivo: l'ultimo girone gioca per ultimo
    v_gironi := 4;
    v_turni := 4;  -- gironi, quarti, semifinali, finale
    for g in 1 .. 4 loop
      v_quanti := v_n / 4 + case when g <= v_n % 4 then 1 else 0 end;
      membri := ordine[v_da : v_da + v_quanti - 1];
      v_da := v_da + v_quanti;
      for p in 1 .. v_quanti loop
        insert into public.torneo_gironi (edizione, girone, profilo_id, ordine) values (v_ed, chr(64 + g), membri[p], p);
      end loop;
      coppie := case v_quanti
        when 2 then array[[1, 2]]
        when 3 then array[[1, 2], [2, 3], [1, 3]]
        else array[[1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3]] end;
      foreach c slice 1 in array coppie loop
        k := k + 1;
        insert into public.torneo_incontri (edizione, turno, posizione, girone, giocatore1, giocatore2)
        values (v_ed, 1, k, chr(64 + g), membri[c[1]], membri[c[2]]);
      end loop;
    end loop;
  else
    while v_dim < v_n loop
      v_dim := v_dim * 2;
      v_turni := v_turni + 1;
    end loop;
    v_bye := v_dim - v_n;
    v_veri := v_dim / 2 - v_bye;
    for p in 1 .. v_veri loop
      insert into public.torneo_incontri (edizione, turno, posizione, giocatore1, giocatore2)
      values (v_ed, 1, p, ordine[2 * p - 1], ordine[2 * p]);
    end loop;
    for p in 1 .. v_bye loop
      insert into public.torneo_incontri (edizione, turno, posizione, giocatore1, vincitore, bye, deciso_il)
      values (v_ed, 1, v_veri + p, ordine[2 * v_veri + p], ordine[2 * v_veri + p], true, now());
    end loop;
  end if;

  update public.torneo_stato set edizione = v_ed, turni = v_turni, gironi = v_gironi, giocatori = v_n, generato_il = now(),
    primo = null, secondo = null, terzo = null, concluso = false, gadget_id = null, gadget_esaurito = false,
    aggiornato_il = now()
  where id = 1;

  -- turni a eliminazione vuoti (2^(turni - t) incontri), finale per il 3° posto se ci sono almeno 4 giocatori
  for t in 2 .. v_turni loop
    for p in 1 .. (1 << (v_turni - t)) loop
      insert into public.torneo_incontri (edizione, turno, posizione) values (v_ed, t, p);
    end loop;
  end loop;
  if v_n >= 4 then
    insert into public.torneo_incontri (edizione, turno, posizione) values (v_ed, v_turni, 0);
  end if;

  perform private.torneo_propaga(v_ed);
  select * into s from public.torneo_stato where id = 1;
  return s;
end;
$$;

-- Come prima, più i gironi: un risultato di girone si cambia solo finché i quarti dei suoi qualificati non sono giocati.
create or replace function private.torneo_vince(p_incontro bigint, p_vincitore uuid) returns public.torneo_incontri
language plpgsql security definer set search_path = '' as $$
declare
  s public.torneo_stato;
  i public.torneo_incontri;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select * into s from public.torneo_stato where id = 1 for update;
  select * into i from public.torneo_incontri where id = p_incontro for update;
  if not found or i.edizione <> s.edizione then
    raise exception 'Incontro non trovato nel tabellone attuale';
  end if;
  if i.bye then
    raise exception 'Questo è un passaggio del turno automatico';
  end if;
  if p_vincitore is not null and (i.giocatore1 is null or i.giocatore2 is null) then
    raise exception 'L''incontro non ha ancora tutti e due i giocatori';
  end if;
  if p_vincitore is not null and p_vincitore not in (i.giocatore1, i.giocatore2) then
    raise exception 'Il vincitore deve essere uno dei due giocatori';
  end if;
  if i.vincitore is not distinct from p_vincitore then
    return i;
  end if;
  if i.girone is not null then
    if exists (select 1 from public.torneo_incontri d
               join public.torneo_gironi g on g.edizione = d.edizione and g.girone = i.girone
                 and g.profilo_id in (d.giocatore1, d.giocatore2)
               where d.edizione = i.edizione and d.turno = 2 and d.vincitore is not null) then
      raise exception 'I quarti di questo girone sono già stati giocati: annulla prima quelli';
    end if;
  elsif i.posizione >= 1 and exists (
       select 1 from public.torneo_incontri d
       where d.edizione = i.edizione and d.vincitore is not null
         and ((d.turno = i.turno + 1 and d.posizione = (i.posizione + 1) / 2)
              or (i.turno = s.turni - 1 and d.turno = s.turni and d.posizione = 0))) then
    raise exception 'Il risultato è già servito per l''incontro dopo: annulla prima quello';
  end if;

  update public.torneo_incontri set vincitore = p_vincitore,
    deciso_il = case when p_vincitore is null then null else now() end,
    deciso_da = case when p_vincitore is null then null else auth.uid() end
  where id = p_incontro
  returning * into i;
  perform private.torneo_propaga(i.edizione);
  perform private.torneo_esito(i.edizione);
  return i;
end;
$$;

alter publication supabase_realtime add table public.torneo_gironi;
