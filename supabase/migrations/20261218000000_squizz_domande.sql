-- Squizz, terza fase: "domande da veri fan" sulla lore Prophilax e Ceppaflex (richiesta di Mirko, 18/12).
-- Le domande stanno SOLO nel database (il repository è pubblico): si caricano dal pannello regia
-- incollando il file contenuti/squizz-quiz.md dei file del progetto. Ogni domanda ha la giusta e tre sbagliate
-- (plausibile, da ignoranti, goliardica); sull'app escono in ordine casuale.
-- Punti, chiusura e annullamento restano quelli del quiz (quiz_chiudi, quiz_annulla).

alter table public.quiz_round drop constraint quiz_round_tipo_check;
alter table public.quiz_round add constraint quiz_round_tipo_check check (tipo in ('brano', 'verso', 'lore'));

create table public.quiz_domande (
  numero int primary key,
  filone text not null,
  difficolta smallint not null default 1 check (difficolta between 1 and 3),
  domanda text not null,
  giusta text not null,
  plausibile text not null,
  ignorante text not null,
  goliardica text not null,
  attiva boolean not null default true,
  aggiornato_il timestamptz not null default now()
);
comment on table public.quiz_domande is 'Domande scritte dello Squizz con giusta e tre sbagliate. Le legge solo la regia; i telefoni vedono solo il round lanciato.';

alter table public.quiz_domande enable row level security;
revoke all on public.quiz_domande from anon, authenticated;
grant select on public.quiz_domande to authenticated;
grant select, insert, update, delete on public.quiz_domande to service_role;
create policy "la regia legge le domande" on public.quiz_domande for select to authenticated
  using ((select private.e_staff()));

alter table public.quiz_soluzioni add column domanda_numero int references public.quiz_domande (numero) on delete set null;
create index quiz_soluzioni_domanda_numero_idx on public.quiz_soluzioni (domanda_numero);

-- ---------------------------------------------------------------- caricamento dal pannello regia
-- p_domande: [{numero, filone, difficolta, domanda, giusta, plausibile, ignorante, goliardica}, ...]
-- Aggiorna quelle presenti e disattiva quelle sparite dal file (non le cancella: i round passati le citano).
create function private.quiz_importa_domande(p_domande jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  if jsonb_typeof(p_domande) <> 'array' or jsonb_array_length(p_domande) = 0 then
    raise exception 'Nessuna domanda da caricare';
  end if;

  insert into public.quiz_domande as q (numero, filone, difficolta, domanda, giusta, plausibile, ignorante, goliardica, attiva, aggiornato_il)
  select d.numero, d.filone, least(greatest(coalesce(d.difficolta, 1), 1), 3), btrim(d.domanda), btrim(d.giusta),
         btrim(d.plausibile), btrim(d.ignorante), btrim(d.goliardica), true, now()
  from jsonb_to_recordset(p_domande) as d(numero int, filone text, difficolta int, domanda text, giusta text,
                                          plausibile text, ignorante text, goliardica text)
  where d.numero is not null and coalesce(btrim(d.domanda), '') <> '' and coalesce(btrim(d.giusta), '') <> ''
    and coalesce(btrim(d.plausibile), '') <> '' and coalesce(btrim(d.ignorante), '') <> '' and coalesce(btrim(d.goliardica), '') <> ''
  on conflict (numero) do update
    set filone = excluded.filone, difficolta = excluded.difficolta, domanda = excluded.domanda, giusta = excluded.giusta,
        plausibile = excluded.plausibile, ignorante = excluded.ignorante, goliardica = excluded.goliardica,
        attiva = true, aggiornato_il = now();
  get diagnostics n = row_count;

  update public.quiz_domande set attiva = false, aggiornato_il = now()
  where attiva and numero not in (select (e ->> 'numero')::int from jsonb_array_elements(p_domande) e where e ? 'numero');
  return n;
end;
$$;

-- ---------------------------------------------------------------- lancio di una domanda
-- p_filone: lettera del filone (A-H) o null per pescare da tutti; prima le domande mai uscite.
create function private.quiz_lancia_lore(p_filone text, p_tempo_s int)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  d public.quiz_domande;
  v_opzioni text[];
  v_corretta int;
  v_numero int;
  v_round bigint;
  v_tempo int := least(greatest(coalesce(p_tempo_s, 25), 5), 120);
begin
  if not private.e_staff() then
    raise exception 'Solo la regia lancia lo Squizz';
  end if;
  if exists (select 1 from public.quiz_round where stato = 'aperto') then
    raise exception 'C''e gia un round aperto: chiudilo o annullalo';
  end if;

  select q.* into d
  from public.quiz_domande q
  where q.attiva and (p_filone is null or q.filone = p_filone)
  order by (q.numero in (select s.domanda_numero from public.quiz_soluzioni s
                         join public.quiz_round r on r.id = s.round_id
                         where s.domanda_numero is not null and r.stato <> 'annullato')),
           random()
  limit 1;
  if d.numero is null then
    raise exception 'Nessuna domanda caricata%', case when p_filone is null then '' else ' per il filone ' || p_filone end;
  end if;

  select array_agg(o order by random()) into v_opzioni
  from unnest(array[d.giusta, d.plausibile, d.ignorante, d.goliardica]) as o;
  v_corretta := array_position(v_opzioni, d.giusta) - 1;

  select coalesce(max(numero), 0) + 1 into v_numero from public.quiz_round where stato <> 'annullato';

  insert into public.quiz_round (numero, tipo, domanda, opzioni, scade_il, creato_da)
  values (v_numero, 'lore', d.domanda, to_jsonb(v_opzioni), now() + make_interval(secs => v_tempo), (select auth.uid()))
  returning id into v_round;

  insert into public.quiz_soluzioni (round_id, corretta, domanda_numero)
  values (v_round, v_corretta, d.numero);

  update public.serata set gioco_attivo = 'quiz' where id = 1 and gioco_attivo is distinct from 'quiz';
  return v_round;
end;
$$;

revoke all on function private.quiz_importa_domande(jsonb), private.quiz_lancia_lore(text, int) from public, anon;
grant execute on function private.quiz_importa_domande(jsonb), private.quiz_lancia_lore(text, int) to authenticated, service_role;

create function public.quiz_importa_domande(domande jsonb)
returns int language sql security invoker set search_path = '' as $$ select private.quiz_importa_domande(domande) $$;
create function public.quiz_lancia_lore(filone text default null, tempo_s int default 25)
returns bigint language sql security invoker set search_path = '' as $$ select private.quiz_lancia_lore(filone, tempo_s) $$;

revoke all on function public.quiz_importa_domande(jsonb), public.quiz_lancia_lore(text, int) from public, anon;
grant execute on function public.quiz_importa_domande(jsonb), public.quiz_lancia_lore(text, int) to authenticated, service_role;
