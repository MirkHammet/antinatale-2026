-- Spettacoli in TV pilotati dalla regia: pagelle dei profili, dashboard executive, foto dell'Ultima Cena
-- (e poi il torneo). La TV mostra lo spettacolo quando serata.gioco_attivo vale 'pagelle', 'dashboard',
-- 'ultima_cena' (o 'torneo'); lo stato dello spettacolo sta nella riga unica public.spettacolo.

-- ---------------------------------------------------------------- stato (riga unica)
create table public.spettacolo (
  id smallint primary key default 1 check (id = 1),
  tipo text,                                  -- ultimo spettacolo avviato (informativo)
  passo integer not null default 0,           -- slide / profilo / fase corrente
  dati jsonb not null default '{}'::jsonb,    -- dettagli dello spettacolo (es. {"fase": "posa", "conto": 5})
  aggiornato_il timestamptz not null default now()
);
comment on table public.spettacolo is 'Stato dello spettacolo a tutto schermo sulla TV (riga unica): tipo, passo, dati. Scritto dalla regia.';
insert into public.spettacolo (id) values (1);

create trigger spettacolo_aggiornato_il before update on public.spettacolo
for each row execute function private.tocca_aggiornato_il();

alter table public.spettacolo enable row level security;
revoke all on public.spettacolo from anon, authenticated;
grant select, update (tipo, passo, dati) on public.spettacolo to authenticated;
grant select, insert, update, delete on public.spettacolo to service_role;
create policy "la regia legge lo spettacolo" on public.spettacolo for select to authenticated
  using ((select private.e_staff()));
create policy "la regia cambia lo spettacolo" on public.spettacolo for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

-- ---------------------------------------------------------------- pagelle (scritte da Claude, riviste da Mirko)
create table public.profili_pagelle (
  profilo_id uuid primary key references public.profili (id) on delete cascade,
  voto text not null,                         -- come si legge: "6 politico", "10 e lode anale"
  voto_numero numeric(4, 1),                  -- per colore ed effetto (null = fuori scala)
  commento text not null,
  generato_il timestamptz not null default now()
);
comment on table public.profili_pagelle is 'Pagelle dei partecipanti proiettate in TV. Solo regia e TV (staff), mai gli ospiti.';

alter table public.profili_pagelle enable row level security;
revoke all on public.profili_pagelle from anon, authenticated;
grant select, insert, update, delete on public.profili_pagelle to authenticated;
grant select, insert, update, delete on public.profili_pagelle to service_role;
create policy "la regia legge le pagelle" on public.profili_pagelle for select to authenticated
  using ((select private.e_staff()));
create policy "la regia scrive le pagelle" on public.profili_pagelle for insert to authenticated
  with check ((select private.e_staff()));
create policy "la regia corregge le pagelle" on public.profili_pagelle for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia toglie le pagelle" on public.profili_pagelle for delete to authenticated
  using ((select private.e_staff()));

-- ---------------------------------------------------------------- testi degli spettacoli (insight della dashboard)
create table public.spettacolo_testi (
  chiave text primary key,                    -- es. 'dashboard.artisti'
  titolo text,
  testo text not null,
  aggiornato_il timestamptz not null default now()
);
comment on table public.spettacolo_testi is 'Testi ironici degli spettacoli (insight e raccomandazioni della dashboard). Solo staff.';
create trigger spettacolo_testi_aggiornato_il before update on public.spettacolo_testi
for each row execute function private.tocca_aggiornato_il();

alter table public.spettacolo_testi enable row level security;
revoke all on public.spettacolo_testi from anon, authenticated;
grant select, insert, update, delete on public.spettacolo_testi to authenticated;
grant select, insert, update, delete on public.spettacolo_testi to service_role;
create policy "la regia legge i testi" on public.spettacolo_testi for select to authenticated
  using ((select private.e_staff()));
create policy "la regia scrive i testi" on public.spettacolo_testi for insert to authenticated
  with check ((select private.e_staff()));
create policy "la regia corregge i testi" on public.spettacolo_testi for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia toglie i testi" on public.spettacolo_testi for delete to authenticated
  using ((select private.e_staff()));

-- ---------------------------------------------------------------- numeri della dashboard, calcolati dal vivo
-- Solo aggregati sui partecipanti (presenze.partecipa). Il voto è segreto: si contano voti e votanti, e la top 5
-- dei brani compare solo a voto chiuso.
create function private.spettacolo_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ris jsonb;
begin
  if not private.e_staff() then
    raise exception 'solo la regia';
  end if;

  with part as (
    select p.*, pr.arrivo, pr.bevande
    from public.profili p join public.presenze pr on pr.profilo_id = p.id
    where pr.partecipa
  ),
  anni as (select nome, soprannome, anni_odio_gesu as anni from part where anni_odio_gesu is not null)
  select jsonb_build_object(
    'partecipanti', (select count(*) from part),
    'iscritti', (select count(*) from public.profili),
    'disertori', (select count(*) from public.presenze where not partecipa),
    'con_foto', (select count(*) from part where foto_path is not null),
    'profili_completi', (select count(*) from part where bestemmia_preferita is not null and gruppo_preferito is not null
                          and anni_odio_gesu is not null and perche_odi_padre_pio is not null),
    'artisti', (select coalesce(jsonb_agg(jsonb_build_object('nome', a, 'n', n) order by n desc, a), '[]')
                from (select coalesce(gruppo_preferito, 'Non pervenuto') a, count(*) n from part group by 1) x),
    'anni', (select coalesce(jsonb_agg(jsonb_build_object('nome', coalesce(soprannome, nome), 'anni', anni) order by anni), '[]') from anni),
    'anni_media', (select round(avg(anni)) from anni),
    'anni_mediana', (select percentile_cont(0.5) within group (order by anni) from anni),
    'anni_media_umani', (select round(avg(anni)) from anni where anni <= 120),
    'anni_max', (select max(anni) from anni),
    'anni_min', (select min(anni) from anni),
    'bersagli', (select jsonb_agg(jsonb_build_object('nome', b.nome, 'n', b.n) order by b.n desc) from (
       select 'Madonna' nome, count(*) filter (where bestemmia_preferita ~* 'madonna') n from part
       union all select 'Cristo / Gesù', count(*) filter (where bestemmia_preferita ~* 'crist|ges[uù]') from part
       union all select 'Dio', count(*) filter (where bestemmia_preferita ~* '\mdio|iddio|dio\M') from part
       union all select 'Altri santi e reliquie', count(*) filter (where bestemmia_preferita ~* 'volto santo|sandal|santo|pio') from part
       union all select 'Non pervenuto', count(*) filter (where bestemmia_preferita is null) from part
     ) b where b.n > 0),
    'bestemmie_lunghezza_media', (select round(avg(length(bestemmia_preferita))) from part where bestemmia_preferita is not null),
    'bestemmia_piu_lunga', (select coalesce(soprannome, nome) from part where bestemmia_preferita is not null
                            order by length(bestemmia_preferita) desc limit 1),
    'mannaggia', (select count(*) from part where bestemmia_preferita ~* 'mannaggia'),
    'padre_pio', (select jsonb_agg(jsonb_build_object('nome', m.nome, 'n', m.n) order by m.n desc) from (
       select nome, count(*) n from (
         select case
           when perche_odi_padre_pio is null then 'Non pervenuto'
           when perche_odi_padre_pio ~* 'sborr|caga|puzz|lebbr|pipp|segh' then 'Igiene e fluidi'
           when perche_odi_padre_pio ~* 'man[io]|bucat|buchi|soldi' then 'Mani bucate'
           when perche_odi_padre_pio ~* 'chi (cazzo )?[eè]|chi sia|instagram' then 'Chi cazzo è?'
           when perche_odi_padre_pio ~* 'truff|impostor|lestofant|pirat|verme|mentecatt' then 'Truffatore seriale'
           else 'Amico di Gesù' end nome
         from part) c group by nome
     ) m),
    'arrivi', jsonb_build_object(
       'inizio', (select count(*) from part where arrivo = 'inizio'),
       'prima_cena', (select count(*) from part where arrivo = 'prima_cena'),
       'dopo_cena', (select count(*) from part where arrivo = 'dopo_cena')),
    'bevande', jsonb_build_object(
       'sbibbo', (select count(*) from part where 'sbibbo' = any (bevande)),
       'yuno_bianco', (select count(*) from part where 'yuno_bianco' = any (bevande)),
       'yuno_rosso', (select count(*) from part where 'yuno_rosso' = any (bevande)),
       'onnivori', (select count(*) from part where cardinality(bevande) = 3)),
    'voto_palese', (select count(*) from part where voto_palese),
    'voto_segreto', (select count(*) from part where not voto_palese),
    'voto_aperto', private.voto_aperto(),
    'voti', (select count(*) from public.voti),
    'votanti', (select count(distinct profilo_id) from public.voti),
    'ori', (select count(*) from public.voti where peso = 5),
    'top_brani', case when private.voto_aperto() then null else (
       select coalesce(jsonb_agg(jsonb_build_object('titolo', b.titolo, 'punti', c.punti) order by c.punti desc), '[]')
       from (select * from public.classifica_brani order by punti desc, voti desc limit 5) c
       join public.brani b on b.id = c.brano_id) end
  ) into ris;
  return ris;
end;
$$;
revoke all on function private.spettacolo_dashboard() from public, anon;
grant execute on function private.spettacolo_dashboard() to authenticated, service_role;

create function public.spettacolo_dashboard() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.spettacolo_dashboard(); $$;
revoke all on function public.spettacolo_dashboard() from public, anon;
grant execute on function public.spettacolo_dashboard() to authenticated, service_role;

-- ---------------------------------------------------------------- realtime: TV e regia seguono lo spettacolo
alter publication supabase_realtime add table public.spettacolo;
