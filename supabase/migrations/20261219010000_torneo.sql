-- Torneo del picchiaduro dei Prophilax (blocco D dei ritocchi finali).
-- Eliminazione diretta: il gioco gira sul Mac di Mirko, qui solo iscritti, tabellone, vincitori, punti e gadget.
-- * Iscritti (D6): tutti i partecipanti (presenze.partecipa), la regia può togliere/rimettere qualcuno (torneo_iscritti).
-- * Tabellone: chi arriva dall'inizio gioca i primi incontri, poi prima di cena; chi arriva dopo cena prende i bye
--   e gioca più tardi. Ogni rigenerazione apre una nuova "edizione": le righe vecchie restano (niente delete).
-- * Punti in public.punti con gioco 'picchiaduro' (colonna torneo dell'Analità), scala private.punti_scala('torneo'):
--   scritti quando il podio è completo, tolti se si annulla un risultato che lo cambia.
-- * Gadget: al vincitore della finale, dalla pila condivisa (private.gadget_estrai('torneo', 'torneo:<edizione>', ...)).

-- ================================================================ tabelle
create table public.torneo_iscritti (
  profilo_id uuid primary key references public.profili (id) on delete cascade,
  iscritto boolean not null default true,
  aggiornato_il timestamptz not null default now()
);
comment on table public.torneo_iscritti is 'Eccezioni agli iscritti del torneo: senza riga un partecipante è iscritto. Scritta solo da torneo_iscrivi.';

create table public.torneo_stato (
  id int primary key default 1 check (id = 1),
  edizione int not null default 0,
  turni int not null default 0,
  giocatori int not null default 0,
  generato_il timestamptz,
  primo uuid references public.profili (id) on delete set null,
  secondo uuid references public.profili (id) on delete set null,
  terzo uuid references public.profili (id) on delete set null,
  concluso boolean not null default false,
  gadget_id bigint references public.gadget_assegnati (id) on delete set null,
  gadget_esaurito boolean not null default false,
  aggiornato_il timestamptz not null default now()
);
comment on table public.torneo_stato is 'Riga unica: edizione corrente del tabellone, podio, punti scritti (concluso) e gadget del vincitore.';
insert into public.torneo_stato (id) values (1) on conflict (id) do nothing;
create index torneo_stato_primo_idx on public.torneo_stato (primo);
create index torneo_stato_secondo_idx on public.torneo_stato (secondo);
create index torneo_stato_terzo_idx on public.torneo_stato (terzo);
create index torneo_stato_gadget_id_idx on public.torneo_stato (gadget_id);

create table public.torneo_incontri (
  id bigint generated always as identity primary key,
  edizione int not null,
  turno int not null check (turno >= 1),
  -- posizione nel turno da 1; 0 = finale per il 3° posto (turno dell'ultimo, si gioca prima della finale)
  posizione int not null check (posizione >= 0),
  giocatore1 uuid references public.profili (id) on delete set null,
  giocatore2 uuid references public.profili (id) on delete set null,
  vincitore uuid references public.profili (id) on delete set null,
  bye boolean not null default false,
  deciso_il timestamptz,
  deciso_da uuid references public.profili (id) on delete set null,
  unique (edizione, turno, posizione)
);
comment on table public.torneo_incontri is 'Incontri del tabellone per edizione. Turno 1 con i bye; i turni dopo si riempiono dai vincitori.';
create index torneo_incontri_giocatore1_idx on public.torneo_incontri (giocatore1);
create index torneo_incontri_giocatore2_idx on public.torneo_incontri (giocatore2);
create index torneo_incontri_vincitore_idx on public.torneo_incontri (vincitore);
create index torneo_incontri_deciso_da_idx on public.torneo_incontri (deciso_da);

alter table public.torneo_iscritti enable row level security;
alter table public.torneo_stato enable row level security;
alter table public.torneo_incontri enable row level security;
revoke all on public.torneo_iscritti, public.torneo_stato, public.torneo_incontri from anon, authenticated;
grant select on public.torneo_iscritti, public.torneo_stato, public.torneo_incontri to authenticated;
grant select, insert, update, delete on public.torneo_iscritti, public.torneo_stato, public.torneo_incontri to service_role;
create policy "la regia legge gli iscritti del torneo" on public.torneo_iscritti for select to authenticated
  using ((select private.e_staff()));
create policy "membri leggono lo stato del torneo" on public.torneo_stato for select to authenticated
  using ((select private.e_membro()));
create policy "membri leggono gli incontri del torneo" on public.torneo_incontri for select to authenticated
  using ((select private.e_membro()));

-- ================================================================ iscritti
-- Iscritti: partecipanti non tolti dalla regia, con l'ordine di arrivo (0 inizio, 1 prima di cena, 2 dopo cena).
create function private.torneo_iscritti_elenco()
returns table (profilo_id uuid, arrivo int)
language sql stable security definer set search_path = '' as $$
  select pr.profilo_id,
         case pr.arrivo when 'inizio' then 0 when 'prima_cena' then 1 when 'dopo_cena' then 2 else 1 end
  from public.presenze pr
  left join public.torneo_iscritti i on i.profilo_id = pr.profilo_id
  where pr.partecipa and coalesce(i.iscritto, true);
$$;

create function private.torneo_iscrivi(p_profilo uuid, p_iscritto boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  insert into public.torneo_iscritti (profilo_id, iscritto) values (p_profilo, p_iscritto)
  on conflict (profilo_id) do update set iscritto = excluded.iscritto, aggiornato_il = now();
end;
$$;

-- ================================================================ tabellone
-- Riempie i turni successivi dai vincitori (solo gli incontri non ancora decisi) e la finale per il 3° posto
-- dai perdenti delle semifinali.
create function private.torneo_propaga(p_edizione int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t int;
  v_turni int;
begin
  select turni into v_turni from public.torneo_stato where id = 1;
  for t in 2 .. v_turni loop
    update public.torneo_incontri i set
      giocatore1 = (select a.vincitore from public.torneo_incontri a
                    where a.edizione = p_edizione and a.turno = t - 1 and a.posizione = 2 * i.posizione - 1),
      giocatore2 = (select b.vincitore from public.torneo_incontri b
                    where b.edizione = p_edizione and b.turno = t - 1 and b.posizione = 2 * i.posizione)
    where i.edizione = p_edizione and i.turno = t and i.posizione >= 1 and i.vincitore is null;
  end loop;
  -- 3° posto: perdenti delle due semifinali (turno precedente all'ultimo)
  update public.torneo_incontri i set
    giocatore1 = (select case when a.vincitore = a.giocatore1 then a.giocatore2 when a.vincitore = a.giocatore2 then a.giocatore1 end
                  from public.torneo_incontri a where a.edizione = p_edizione and a.turno = v_turni - 1 and a.posizione = 1),
    giocatore2 = (select case when b.vincitore = b.giocatore1 then b.giocatore2 when b.vincitore = b.giocatore2 then b.giocatore1 end
                  from public.torneo_incontri b where b.edizione = p_edizione and b.turno = v_turni - 1 and b.posizione = 2)
  where i.edizione = p_edizione and i.turno = v_turni and i.posizione = 0 and i.vincitore is null;
end;
$$;

-- Podio, punti e gadget dopo ogni cambio. Punti solo a podio completo; gadget appena c'è il vincitore della finale.
create function private.torneo_esito(p_edizione int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.torneo_stato;
  f public.torneo_incontri;
  tz public.torneo_incontri;
  v_primo uuid;
  v_secondo uuid;
  v_terzo uuid;
  v_completo boolean;
  v_scala int[] := private.punti_scala('torneo');
  g public.gadget_assegnati;
begin
  select * into s from public.torneo_stato where id = 1 for update;
  select * into f from public.torneo_incontri where edizione = p_edizione and turno = s.turni and posizione = 1;
  select * into tz from public.torneo_incontri where edizione = p_edizione and turno = s.turni and posizione = 0;

  v_primo := f.vincitore;
  if f.vincitore is not null then
    v_secondo := case when f.vincitore = f.giocatore1 then f.giocatore2 else f.giocatore1 end;
  end if;
  if tz.id is not null then
    v_terzo := tz.vincitore;
    v_completo := v_primo is not null and v_terzo is not null;
  elsif s.turni >= 2 then
    -- niente finalina (3 giocatori): terzo = chi ha perso la semifinale vera
    select case when a.vincitore = a.giocatore1 then a.giocatore2 else a.giocatore1 end into v_terzo
    from public.torneo_incontri a
    where a.edizione = p_edizione and a.turno = s.turni - 1 and not a.bye and a.vincitore is not null
    limit 1;
    v_completo := v_primo is not null;
  else
    v_completo := v_primo is not null;
  end if;

  -- punti: riscritti solo se il podio cambia
  if v_completo is distinct from s.concluso
     or v_primo is distinct from s.primo or v_secondo is distinct from s.secondo or v_terzo is distinct from s.terzo then
    delete from public.punti where gioco = 'picchiaduro' and riferimento like 'torneo:' || p_edizione || ':%';
    if v_completo then
      insert into public.punti (profilo_id, punti, gioco, motivo, riferimento, assegnato_da)
      select x.profilo, v_scala[x.pos], 'picchiaduro', x.motivo, 'torneo:' || p_edizione || ':' || x.pos, auth.uid()
      from (values (v_primo, 1, 'Torneo: campione del picchiaduro'),
                   (v_secondo, 2, 'Torneo: finalista'),
                   (v_terzo, 3, 'Torneo: terzo posto')) as x(profilo, pos, motivo)
      where x.profilo is not null and coalesce(v_scala[x.pos], 0) <> 0;
    end if;
  end if;

  -- gadget del vincitore della finale
  if v_primo is distinct from s.primo then
    if s.gadget_id is not null then
      perform private.gadget_blocca_pila();
      update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
      where id = s.gadget_id and annullato_il is null;
      s.gadget_id := null;
    end if;
    s.gadget_esaurito := false;
    if v_primo is not null then
      g := private.gadget_estrai('torneo', 'torneo:' || p_edizione, v_primo);
      s.gadget_id := g.id;
      s.gadget_esaurito := g.id is null;
    end if;
  end if;

  update public.torneo_stato set primo = v_primo, secondo = v_secondo, terzo = v_terzo, concluso = coalesce(v_completo, false),
    gadget_id = s.gadget_id, gadget_esaurito = s.gadget_esaurito, aggiornato_il = now()
  where id = 1;
end;
$$;

-- Genera il tabellone (nuova edizione). Se l'edizione corrente ha già risultati serve p_forza:
-- i suoi punti e il suo gadget vengono annullati.
create function private.torneo_genera(p_forza boolean default false) returns public.torneo_stato
language plpgsql security definer set search_path = '' as $$
declare
  s public.torneo_stato;
  v_n int;
  v_dim int := 2;
  v_turni int := 1;
  v_bye int;
  v_veri int;  -- incontri veri del primo turno
  v_ed int;
  ordine uuid[];
  t int;
  p int;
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
  while v_dim < v_n loop
    v_dim := v_dim * 2;
    v_turni := v_turni + 1;
  end loop;
  v_bye := v_dim - v_n;
  v_veri := v_dim / 2 - v_bye;

  -- l'edizione vecchia: via punti e gadget, poi si riparte da un'edizione nuova
  delete from public.punti where gioco = 'picchiaduro' and riferimento like 'torneo:' || s.edizione || ':%';
  if s.gadget_id is not null then
    perform private.gadget_blocca_pila();
    update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
    where id = s.gadget_id and annullato_il is null;
  end if;
  v_ed := s.edizione + 1;
  update public.torneo_stato set edizione = v_ed, turni = v_turni, giocatori = v_n, generato_il = now(),
    primo = null, secondo = null, terzo = null, concluso = false, gadget_id = null, gadget_esaurito = false,
    aggiornato_il = now()
  where id = 1;

  -- primo turno: prima gli incontri veri (in ordine di arrivo), poi i bye dei più tardivi
  for p in 1 .. v_veri loop
    insert into public.torneo_incontri (edizione, turno, posizione, giocatore1, giocatore2)
    values (v_ed, 1, p, ordine[2 * p - 1], ordine[2 * p]);
  end loop;
  for p in 1 .. v_bye loop
    insert into public.torneo_incontri (edizione, turno, posizione, giocatore1, vincitore, bye, deciso_il)
    values (v_ed, 1, v_veri + p, ordine[2 * v_veri + p], ordine[2 * v_veri + p], true, now());
  end loop;
  -- turni successivi vuoti, finale per il 3° posto se ci sono almeno 4 giocatori
  for t in 2 .. v_turni loop
    for p in 1 .. (v_dim >> t) loop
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

-- Segna il vincitore di un incontro (p_vincitore null = annulla il risultato). Si può cambiare o annullare
-- solo finché gli incontri che dipendono da questo non hanno un risultato.
create function private.torneo_vince(p_incontro bigint, p_vincitore uuid) returns public.torneo_incontri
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
    return i;  -- doppio tocco
  end if;
  -- incontri a valle già decisi: prima vanno annullati quelli
  if i.posizione >= 1 and exists (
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

revoke all on function private.torneo_iscritti_elenco(), private.torneo_iscrivi(uuid, boolean),
  private.torneo_propaga(int), private.torneo_esito(int), private.torneo_genera(boolean),
  private.torneo_vince(bigint, uuid) from public;
grant execute on function private.torneo_iscritti_elenco(), private.torneo_propaga(int), private.torneo_esito(int) to service_role;
grant execute on function private.torneo_iscrivi(uuid, boolean), private.torneo_genera(boolean),
  private.torneo_vince(bigint, uuid) to authenticated, service_role;

create function public.torneo_iscrivi(p_profilo uuid, p_iscritto boolean) returns void
language sql security invoker set search_path = '' as $$ select private.torneo_iscrivi(p_profilo, p_iscritto) $$;
create function public.torneo_genera(p_forza boolean default false) returns public.torneo_stato
language sql security invoker set search_path = '' as $$ select private.torneo_genera(p_forza) $$;
create function public.torneo_vince(p_incontro bigint, p_vincitore uuid) returns public.torneo_incontri
language sql security invoker set search_path = '' as $$ select private.torneo_vince(p_incontro, p_vincitore) $$;
revoke all on function public.torneo_iscrivi(uuid, boolean), public.torneo_genera(boolean),
  public.torneo_vince(bigint, uuid) from public, anon;
grant execute on function public.torneo_iscrivi(uuid, boolean), public.torneo_genera(boolean),
  public.torneo_vince(bigint, uuid) to authenticated, service_role;

alter publication supabase_realtime add table public.torneo_stato, public.torneo_incontri, public.torneo_iscritti;
