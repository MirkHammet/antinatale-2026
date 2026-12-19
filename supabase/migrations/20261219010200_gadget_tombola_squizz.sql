-- Gadget dalla pila condivisa per Trombola e Squizz (blocco G, 19/12; decisioni D12-D13 di Mirko).
-- 1. Trombola: ambo, terno, quaterna e cinquina danno anche un gadget estratto a caso dalla pila (ruota_premi);
--    la trombola (cartella piena) non dà gadget ma 100 punti. Il gadget si estrae e si annulla con trigger su
--    tombola_premi: le funzioni esistenti (tombola_segna, tombola_annulla_premio, tombola_regia 'azzera') non cambiano.
-- 2. Squizz: comando di fine (quiz_concludi) e riapertura (quiz_riapri), esito in quiz_esito (riga unica).
--    Concluso lo Squizz non si possono lanciare altri round. La conclusione non scrive punti (Analità li calcola già).
-- 3. Immagini dei gadget: ruota_premi.immagine = percorso nel bucket privato "grafica" (gadget/<slug>.webp).
-- Nessun dato viene cancellato: si aggiungono colonne, una tabella, funzioni e trigger.

-- ================================================================ immagini dei gadget
alter table public.ruota_premi add column if not exists immagine text check (char_length(immagine) <= 120);
comment on column public.ruota_premi.immagine is 'Anteprima della statuina nel bucket privato grafica (gadget/<slug>.webp).';
update public.ruota_premi set immagine = 'gadget/' || slug || '.webp' where slug is not null;

-- ================================================================ Trombola
alter table public.tombola_valori add column if not exists gadget boolean not null default false;
comment on column public.tombola_valori.gadget is 'Il premio dà anche un gadget estratto a caso dalla pila condivisa (ruota_premi).';
update public.tombola_valori set gadget = (tipo <> 'tombola');
-- D13: la trombola vale molti punti (100, non 150: 150 supererebbe il primo dello Squizz), modificabile dalla regia.
update public.tombola_valori set punti = 100 where tipo = 'tombola';
grant update (punti, gadget) on public.tombola_valori to authenticated;

alter table public.tombola_premi
  add column if not exists gadget_id bigint references public.gadget_assegnati (id) on delete set null,
  add column if not exists gadget_esaurito boolean not null default false;
comment on column public.tombola_premi.gadget_id is 'Gadget estratto per questo premio (null se il premio non dà gadget o la pila era vuota).';
comment on column public.tombola_premi.gadget_esaurito is 'Il premio dava un gadget ma la pila era vuota: vale solo i punti.';
create index if not exists tombola_premi_gadget_id_idx on public.tombola_premi (gadget_id);

-- Dopo l'assegnazione di un premio: se dà un gadget lo estrae (stessa transazione di tombola_segna).
create or replace function private.tombola_premio_estrai_gadget() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.gadget_assegnati;
begin
  if not coalesce((select v.gadget from public.tombola_valori v where v.tipo = new.tipo), false) then
    return null;
  end if;
  g := private.gadget_estrai('tombola', 'tombola:' || new.partita || ':' || new.tipo, new.profilo_id);
  update public.tombola_premi t set gadget_id = g.id, gadget_esaurito = (g.id is null)
  where t.partita = new.partita and t.tipo = new.tipo;
  return null;
end;
$$;

-- Premio annullato (o Trombola azzerata): il gadget torna nella pila.
create or replace function private.tombola_premio_rendi_gadget() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.gadget_blocca_pila();
  update public.gadget_assegnati a set annullato_il = now(), annullato_da = auth.uid()
  where a.gioco = 'tombola' and a.riferimento = 'tombola:' || old.partita || ':' || old.tipo and a.annullato_il is null;
  return null;
end;
$$;
revoke all on function private.tombola_premio_estrai_gadget(), private.tombola_premio_rendi_gadget() from public;

create trigger tombola_premi_estrai_gadget after insert on public.tombola_premi
for each row execute function private.tombola_premio_estrai_gadget();
create trigger tombola_premi_rendi_gadget after delete on public.tombola_premi
for each row execute function private.tombola_premio_rendi_gadget();

-- ================================================================ Squizz: esito e comando di fine
create table public.quiz_esito (
  id smallint primary key default 1 check (id = 1),
  concluso boolean not null default false,
  vincitore_id uuid references public.profili (id) on delete set null,
  punti_vincitore int,
  sorteggiato boolean not null default false,
  pari_merito int not null default 0,
  gadget_id bigint references public.gadget_assegnati (id) on delete set null,
  gadget_esaurito boolean not null default false,
  classifica jsonb not null default '[]'::jsonb,
  conclusioni int not null default 0,
  concluso_il timestamptz,
  riaperto_il timestamptz,
  aggiornato_il timestamptz not null default now()
);
comment on table public.quiz_esito is 'Riga unica. concluso = lo Squizz è finito: vincitore (sorteggiato tra i primi a pari merito), gadget e classifica grezza congelata. Scritta solo da quiz_concludi/quiz_riapri.';
create index quiz_esito_vincitore_id_idx on public.quiz_esito (vincitore_id);
create index quiz_esito_gadget_id_idx on public.quiz_esito (gadget_id);
insert into public.quiz_esito (id) values (1) on conflict do nothing;

alter table public.quiz_esito enable row level security;
revoke all on public.quiz_esito from anon, authenticated;
grant select on public.quiz_esito to authenticated;
grant select, insert, update on public.quiz_esito to service_role;
create policy "membri leggono l'esito dello Squizz" on public.quiz_esito for select to authenticated
  using ((select private.e_membro()));

-- Concluso lo Squizz, nessun round nuovo (vale per quiz_lancia, quiz_lancia_lore e le serie) finché non si riapre.
create or replace function private.quiz_round_se_aperto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select e.concluso from public.quiz_esito e where e.id = 1), false) then
    raise exception 'Lo Squizz è concluso: riaprilo dalla regia per fare altre domande';
  end if;
  return new;
end;
$$;
revoke all on function private.quiz_round_se_aperto() from public;
create trigger quiz_round_se_aperto before insert on public.quiz_round
for each row execute function private.quiz_round_se_aperto();

-- Concludi: ferma le serie, chiude il round scaduto (con uno ancora aperto rifiuta), congela la classifica grezza
-- dei partecipanti, decreta il vincitore (a sorte tra i primi a pari merito) ed estrae il suo gadget.
create or replace function private.quiz_concludi() returns public.quiz_esito
language plpgsql security definer set search_path = '' as $$
declare
  e public.quiz_esito;
  r public.quiz_round;
  v_classifica jsonb;
  v_massimo int;
  v_primi uuid[];
  v_vincitore uuid;
  g public.gadget_assegnati;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select * into e from public.quiz_esito where id = 1 for update;
  if e.concluso then
    return e;  -- doppio tocco: stesso esito
  end if;

  update public.quiz_serie set attiva = false, aggiornato_il = now() where id = 1;
  for r in select * from public.quiz_round where stato = 'aperto' loop
    if now() > r.scade_il then
      perform private.quiz_chiudi(r.id);
    else
      raise exception 'C''è una domanda in corso: aspetta che si chiuda (la serie è già ferma)';
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'profilo_id', q.profilo_id, 'nome', p.nome, 'soprannome', p.soprannome, 'foto_path', p.foto_path,
           'grezzo', q.grezzo, 'posizione', q.posizione) order by q.grezzo desc, p.nome), '[]'::jsonb),
         max(q.grezzo)
    into v_classifica, v_massimo
  from private.quiz_normalizzato() q
  join public.profili p on p.id = q.profilo_id;
  if coalesce(v_massimo, 0) <= 0 then
    raise exception 'Nessuno ha ancora fatto punti nello Squizz';
  end if;

  select array_agg(q.profilo_id) into v_primi from private.quiz_normalizzato() q where q.grezzo = v_massimo;
  v_vincitore := v_primi[1 + floor(random() * cardinality(v_primi))::int];
  g := private.gadget_estrai('quiz', 'squizz:' || (e.conclusioni + 1), v_vincitore);

  update public.quiz_esito set
    concluso = true, vincitore_id = v_vincitore, punti_vincitore = v_massimo,
    sorteggiato = cardinality(v_primi) > 1, pari_merito = cardinality(v_primi),
    gadget_id = g.id, gadget_esaurito = (g.id is null), classifica = v_classifica,
    conclusioni = e.conclusioni + 1, concluso_il = now(), aggiornato_il = now()
  where id = 1
  returning * into e;
  update public.serata set gioco_attivo = 'quiz' where id = 1;
  return e;
end;
$$;

-- Riapri: il gadget torna nella pila, si possono lanciare altri round.
create or replace function private.quiz_riapri() returns public.quiz_esito
language plpgsql security definer set search_path = '' as $$
declare
  e public.quiz_esito;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  select * into e from public.quiz_esito where id = 1 for update;
  if not e.concluso then
    return e;
  end if;
  perform private.gadget_blocca_pila();
  update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
  where id = e.gadget_id and annullato_il is null;
  update public.quiz_esito set concluso = false, vincitore_id = null, punti_vincitore = null, sorteggiato = false,
    pari_merito = 0, gadget_id = null, gadget_esaurito = false, classifica = '[]'::jsonb,
    riaperto_il = now(), aggiornato_il = now()
  where id = 1
  returning * into e;
  return e;
end;
$$;

revoke all on function private.quiz_concludi(), private.quiz_riapri() from public;
grant execute on function private.quiz_concludi(), private.quiz_riapri() to authenticated, service_role;

create function public.quiz_concludi() returns public.quiz_esito
language sql security invoker set search_path = '' as $$ select private.quiz_concludi() $$;
create function public.quiz_riapri() returns public.quiz_esito
language sql security invoker set search_path = '' as $$ select private.quiz_riapri() $$;
revoke all on function public.quiz_concludi(), public.quiz_riapri() from public, anon;
grant execute on function public.quiz_concludi(), public.quiz_riapri() to authenticated, service_role;

alter publication supabase_realtime add table public.quiz_esito;
