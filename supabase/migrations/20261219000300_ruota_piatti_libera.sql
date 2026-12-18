-- Rota del Porcoddio, ritocchi finali (blocco C, 19/12):
-- 1. Spicchi premio = piatti di stampa 3D (bianco, marrone, rosa, blu). Spicchio esaurito = penitenza.
--    Layout di 12 spicchi: 4 premio, 4 penitenza, 4 punti (+5, +10, -5, -10), alternati.
-- 1-bis. ruota_premi è l'unica pila consumabile dei 18 gadget per TUTTI i giochi: tabella gadget_assegnati
--    e funzione private.gadget_estrai (Trombola, Torneo, Squizz). La Rota estrae per piatto.
-- 2. Modalità libera: "Tutti possono girare", un giro alla volta (lock atomico), idempotente, sblocco a 20 s.
-- Niente delete/drop di dati: il premio segnaposto e le penitenze eliminate vengono disattivati.

-- ================================================================ premi = gadget dei piatti
alter table public.ruota_premi
  add column piatto text check (piatto in ('bianco', 'marrone', 'rosa', 'blu')),
  add column etichetta text check (char_length(etichetta) between 1 and 24),
  add column slug text unique;
comment on column public.ruota_premi.piatto is 'Piatto di stampa (colore della figura): lo spicchio premio dello stesso piatto lo mette in palio.';
comment on column public.ruota_premi.etichetta is 'Nome corto, per TV e telefono.';

alter table public.ruota_spicchi
  add column piatto text check (piatto in ('bianco', 'marrone', 'rosa', 'blu'));
comment on column public.ruota_spicchi.piatto is 'Solo per gli spicchi premio: quale piatto mette in palio. Se il piatto è esaurito lo spicchio vale penitenza.';

-- il segnaposto del 15/12 esce dalla pila (nessun giro lo ha mai assegnato)
update public.ruota_premi set attivo = false, quantita = 0 where nome = 'Premio stampato in 3D' and slug is null;

insert into public.ruota_premi (slug, nome, etichetta, piatto, emoji, quantita, descrizione) values
  ('bide-volante',        'Il bidè volante di Capitan Farlock',              'Bidè volante',       'bianco',  '⚪', 1, 'Piatto bianco'),
  ('tazza-portale',       'La tazza-portale della dimensione anale',         'Tazza-portale',      'bianco',  '⚪', 1, 'Piatto bianco'),
  ('madonnina-amarena',   'La Madonnina che piange amarena',                 'Madonnina',          'bianco',  '⚪', 1, 'Piatto bianco'),
  ('scoglione',           'Lo scoglione',                                    'Scoglione',          'bianco',  '⚪', 1, 'Piatto bianco'),
  ('presepio-giallo',     'Il presepio giallo',                              'Presepio giallo',    'bianco',  '⚪', 1, 'Piatto bianco'),
  ('noce-di-cocco',       'La noce di cocco di Brenda',                      'Noce di cocco',      'marrone', '🟤', 1, 'Piatto marrone'),
  ('pirlipon',            'Pirlipòn, custode del santuario di San Buceto',   'Pirlipòn',           'marrone', '🟤', 1, 'Piatto marrone'),
  ('stronzo-ping-pong',   'Lo stronzo che gioca a ping pong',                'Stronzo ping pong',  'marrone', '🟤', 1, 'Piatto marrone'),
  ('tronco-cionco',       'Il Tronco cionco',                                'Tronco cionco',      'marrone', '🟤', 1, 'Piatto marrone'),
  ('pass-aula-m',         'La porta "AULA M"',                               'Porta AULA M',       'marrone', '🟤', 1, 'Piatto marrone'),
  ('ceppa-nella-roccia',  'La Ceppa nella roccia di Cazzonia',               'Ceppa nella roccia', 'rosa',    '🩷', 1, 'Piatto rosa'),
  ('culo-parlante',       'Il culo parlante con le zampe',                   'Culo parlante',      'rosa',    '🩷', 1, 'Piatto rosa'),
  ('jingle-cazz',         'Jingle Cazz',                                     'Jingle Cazz',        'rosa',    '🩷', 1, 'Piatto rosa'),
  ('cazzo-con-le-mani',   'Il cazzo con le mani',                            'Cazzo con le mani',  'rosa',    '🩷', 1, 'Piatto rosa'),
  ('mentulatore',         'Il Mentulatore',                                  'Mentulatore',        'blu',     '🔵', 1, 'Piatto blu'),
  ('coglione-di-nettuno', 'Il coglione di Nettuno',                          'Coglione di Nettuno','blu',     '🔵', 1, 'Piatto blu'),
  ('astronave-ano',       'L''astronave del pianeta Ano',                    'Astronave Ano',      'blu',     '🔵', 1, 'Piatto blu'),
  ('zaino-cagatone-joe',  'Lo zaino di Cagatone Joe',                        'Zaino di Joe',       'blu',     '🔵', 1, 'Piatto blu')
on conflict (slug) do update set nome = excluded.nome, etichetta = excluded.etichetta, piatto = excluded.piatto,
  emoji = excluded.emoji, descrizione = excluded.descrizione;

-- Layout dei 12 spicchi (D8): premio, penitenza, punti, ripetuto 4 volte. Si aggiornano le righe esistenti (stessi id).
update public.ruota_spicchi s set tipo = v.tipo, etichetta = v.etichetta, punti = v.punti, colore = v.colore,
  piatto = v.piatto, attivo = true
from (values
  (1,  'premio',    'PREMIO',    null::int, '#f4efe4', 'bianco'),
  (2,  'penitenza', 'PENITENZA', null,      '#e0201b', null),
  (3,  'punti',     '+10',       10,        '#1d3a7a', null),
  (4,  'premio',    'PREMIO',    null,      '#7b4a26', 'marrone'),
  (5,  'penitenza', 'PENITENZA', null,      '#e0201b', null),
  (6,  'punti',     '−5',        -5,        '#0b1a3a', null),
  (7,  'premio',    'PREMIO',    null,      '#f2a5a0', 'rosa'),
  (8,  'penitenza', 'PENITENZA', null,      '#e0201b', null),
  (9,  'punti',     '+5',        5,         '#1d3a7a', null),
  (10, 'premio',    'PREMIO',    null,      '#2e6bd1', 'blu'),
  (11, 'penitenza', 'PENITENZA', null,      '#e0201b', null),
  (12, 'punti',     '−10',       -10,       '#0b1a3a', null)
) as v(ordine, tipo, etichetta, punti, colore, piatto)
where s.ordine = v.ordine;

-- ================================================================ penitenze del foglio di revisione (18/12)
alter table public.ruota_penitenze
  add column extra text check (extra in ('ospite', 'san_culamo'));
comment on column public.ruota_penitenze.extra is 'ospite: la Rota sceglie a caso un partecipante; san_culamo: un brano dei San Culamo tra i più votati.';

update public.ruota_penitenze set testo = 'Raglia come l''asinello che muore di coca' where id = 3;
update public.ruota_penitenze set testo = 'Elenca 5 bestemmie diverse di almeno 3 parole in 10 secondi.' where id = 14;
update public.ruota_penitenze set attiva = false
where id in (1, 4, 5, 6, 7, 8, 10, 11, 12, 13, 15, 16, 17, 18, 19, 22, 24, 25, 26, 30);

insert into public.ruota_penitenze (testo, extra)
select v.testo, v.extra
from (values
  ('Fai il verso del gallo ogni volta che qualcuno nomina Gesù, per il prossimo quarto d''ora.', null),
  ('Imita la voce di un ospite a scelta della regia per due minuti.', 'ospite'),
  ('Recensisci un brano dei San Culamo come se fossi un critico di Sanremo, in un minuto.', 'san_culamo'),
  ('Per cinque minuti parla solo sussurrando, come un prete in confessionale.', null),
  ('Il gruppo ti sceglie un soprannome che usi fino a fine serata.', null),
  ('Mima con le mani il titolo di un film Ceppaflex, senza parlare.', null),
  ('Recita un monologo di tre frasi su cosa non ti piace del Natale, con le lacrime finte.', null),
  ('Fai il segno della croce al contrario ogni volta che qualcuno dice "amen", fino alla fine del prossimo brano.', null),
  ('Recita il Padre Nostro con l''accento di Roma Nord, fino al prossimo "amen".', null),
  ('Leggi il programma della serata come se fosse un''omelia, con pause per il pubblico.', null),
  ('Chiedi perdono a un oggetto della stanza, a voce alta, con il tono di un vescovo.', null),
  ('Per il prossimo quarto d''ora ti chiami San Buceto e tutti ti danno del tu.', null),
  ('Bestemmia sottovoce, ma a tempo con il ritornello di un brano.', null),
  ('Ringrazia Dio per una cosa brutta che ti è successa quest''anno, con sincerità esagerata.', null),
  ('Attraversa la stanza in ginocchio senza cadere: chi cade ricomincia.', null),
  ('Il gruppo ti assegna un miracolo da compiere entro la fine della serata.', null),
  ('Racconta un peccato veniale con il tono della cronaca nera.', null),
  ('Firma con uno scarabocchio tutte le bottiglie del tavolo, come un papa.', null),
  ('Fai la predica di Natale in tre frasi, con l''ultima bestemmia nascosta.', null),
  ('Mima un prete che celebra messa usando il bicchiere come calice.', null),
  ('Scegli un ospite come tuo santo protettore: ogni volta che sbaglia, tu dici "amen".', null),
  ('Parla per dieci secondi in latino maccheronico, con una bestemmia alla fine di ogni frase.', null),
  ('Fai il ritornello con la voce di un santo a scelta della regia.', null),
  ('Confessa a voce alta il peccato più piccolo che hai commesso questa settimana, poi fai penitenza da solo.', null),
  ('Benedici il gruppo con la mano, come un pellegrino stanco, per un intero brano.', null),
  ('Dai la colpa dei tuoi peccati al vicino di tavolo, con documenti in mano.', null),
  ('Recita un Ave Maria con le parole dei titoli dei brani che conosci.', null)
) as v(testo, extra)
where not exists (select 1 from public.ruota_penitenze p where p.testo = v.testo);

-- ================================================================ pila condivisa dei gadget
create table public.gadget_assegnati (
  id bigint generated always as identity primary key,
  gioco text not null check (char_length(gioco) between 1 and 30),
  riferimento text check (char_length(riferimento) <= 120),
  profilo_id uuid references public.profili (id) on delete set null,
  premio_id bigint not null references public.ruota_premi (id),
  creato_il timestamptz not null default now(),
  annullato_il timestamptz,
  annullato_da uuid references public.profili (id) on delete set null
);
comment on table public.gadget_assegnati is 'Gadget della pila condivisa (ruota_premi) vinti negli altri giochi (Trombola, Torneo, Squizz, regia). La Rota usa ruota_giri. Scritta solo da funzioni.';
create index gadget_assegnati_profilo_id_idx on public.gadget_assegnati (profilo_id);
create index gadget_assegnati_premio_id_idx on public.gadget_assegnati (premio_id);
create index gadget_assegnati_annullato_da_idx on public.gadget_assegnati (annullato_da);
-- idempotenza: un solo gadget valido per (gioco, riferimento)
create unique index gadget_assegnati_uno_per_riferimento on public.gadget_assegnati (gioco, riferimento)
  where annullato_il is null and riferimento is not null;

alter table public.gadget_assegnati enable row level security;
revoke all on public.gadget_assegnati from anon, authenticated;
grant select on public.gadget_assegnati to authenticated;
grant select, insert, update, delete on public.gadget_assegnati to service_role;
create policy "membri leggono i gadget assegnati" on public.gadget_assegnati for select to authenticated
  using ((select private.e_membro()));

-- Rimasti = quantità meno giri Rota validi meno assegnazioni valide degli altri giochi.
create or replace view public.ruota_premi_stato with (security_invoker = true) as
select p.id, p.nome, p.descrizione, p.emoji, p.quantita, p.attivo,
       (r.n + a.n)::int as assegnati,
       greatest(p.quantita - r.n - a.n, 0)::int as rimasti,
       p.piatto, p.etichetta, r.n::int as assegnati_ruota, a.n::int as assegnati_altri
from public.ruota_premi p
cross join lateral (select count(*) as n from public.ruota_giri g
                    where g.premio_id = p.id and g.tipo = 'premio' and g.premio_annullato_il is null) r
cross join lateral (select count(*) as n from public.gadget_assegnati x
                    where x.premio_id = p.id and x.annullato_il is null) a;
grant select on public.ruota_premi_stato to authenticated, service_role;

-- Un lock unico per tutta la pila: Rota e altri giochi non possono dare lo stesso pezzo due volte.
create function private.gadget_blocca_pila() returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(7461001);
$$;

-- Estrae a caso un gadget rimasto (qualunque piatto) e lo assegna. Idempotente per (gioco, riferimento).
-- null se la pila è vuota. La chiamano le funzioni dei giochi (security definer), non i client.
create function private.gadget_estrai(p_gioco text, p_riferimento text, p_profilo uuid)
returns public.gadget_assegnati
language plpgsql security definer set search_path = '' as $$
declare
  a public.gadget_assegnati;
  v_premio bigint;
begin
  perform private.gadget_blocca_pila();
  perform 1 from public.ruota_premi for update;
  if p_riferimento is not null then
    select * into a from public.gadget_assegnati
    where gioco = p_gioco and riferimento = p_riferimento and annullato_il is null;
    if found then
      return a;
    end if;
  end if;
  -- ogni pezzo rimasto ha la stessa probabilità
  select s.id into v_premio from public.ruota_premi_stato s
  where s.attivo and s.rimasti > 0
  order by -ln(1 - random()) / s.rimasti
  limit 1;
  if v_premio is null then
    return null;
  end if;
  insert into public.gadget_assegnati (gioco, riferimento, profilo_id, premio_id)
  values (p_gioco, p_riferimento, p_profilo, v_premio)
  returning * into a;
  return a;
end;
$$;

-- La regia annulla un'assegnazione: il pezzo torna nella pila.
create function private.gadget_annulla(p_id bigint) returns public.gadget_assegnati
language plpgsql security definer set search_path = '' as $$
declare
  a public.gadget_assegnati;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia annulla i gadget';
  end if;
  perform private.gadget_blocca_pila();
  update public.gadget_assegnati set annullato_il = now(), annullato_da = auth.uid()
  where id = p_id and annullato_il is null
  returning * into a;
  if not found then
    raise exception 'Gadget inesistente o già annullato';
  end if;
  return a;
end;
$$;

-- La regia dà a mano un gadget a caso dalla pila (riserva, per giochi senza funzione propria).
create function private.gadget_assegna(p_gioco text, p_riferimento text, p_profilo uuid)
returns public.gadget_assegnati
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia assegna i gadget';
  end if;
  return private.gadget_estrai(p_gioco, p_riferimento, p_profilo);
end;
$$;

revoke all on function private.gadget_blocca_pila(), private.gadget_estrai(text, text, uuid),
  private.gadget_annulla(bigint), private.gadget_assegna(text, text, uuid) from public;
grant execute on function private.gadget_blocca_pila(), private.gadget_estrai(text, text, uuid) to service_role;
grant execute on function private.gadget_annulla(bigint), private.gadget_assegna(text, text, uuid) to authenticated, service_role;

create function public.gadget_annulla(p_id bigint) returns public.gadget_assegnati
language sql security invoker set search_path = '' as $$ select private.gadget_annulla(p_id); $$;
create function public.gadget_assegna(p_gioco text, p_riferimento text, p_profilo uuid) returns public.gadget_assegnati
language sql security invoker set search_path = '' as $$ select private.gadget_assegna(p_gioco, p_riferimento, p_profilo); $$;
revoke all on function public.gadget_annulla(bigint), public.gadget_assegna(text, text, uuid) from public, anon;
grant execute on function public.gadget_annulla(bigint), public.gadget_assegna(text, text, uuid) to authenticated, service_role;

-- ================================================================ stato della modalità libera
create table public.ruota_stato (
  id int primary key default 1 check (id = 1),
  libera boolean not null default false,
  giro_id bigint references public.ruota_giri (id) on delete set null,
  girato_il timestamptz,
  finito_il timestamptz,
  aggiornato_il timestamptz not null default now()
);
comment on table public.ruota_stato is 'Riga unica. libera = tutti i partecipanti possono girare. giro_id/girato_il/finito_il: il giro che occupa la ruota finché la TV non lo conferma finito (min 9 s, max 20 s).';
create index ruota_stato_giro_id_idx on public.ruota_stato (giro_id);
insert into public.ruota_stato (id) values (1) on conflict do nothing;

alter table public.ruota_stato enable row level security;
revoke all on public.ruota_stato from anon, authenticated;
grant select on public.ruota_stato to authenticated;
grant select, insert, update, delete on public.ruota_stato to service_role;
create policy "membri leggono lo stato della ruota" on public.ruota_stato for select to authenticated
  using ((select private.e_membro()));

alter table public.ruota_turni add column libero boolean not null default false;
comment on column public.ruota_turni.libero is 'Turno di un solo giro creato in modalità libera.';

alter table public.ruota_giri
  add column richiesta_id uuid,
  add column extra text check (char_length(extra) <= 160);
create unique index ruota_giri_richiesta_id_key on public.ruota_giri (richiesta_id) where richiesta_id is not null;
comment on column public.ruota_giri.richiesta_id is 'Id generato dal telefono: lo stesso tocco ripetuto (rete lenta, doppio tocco) non crea due giri.';
comment on column public.ruota_giri.extra is 'Dettaglio della penitenza scelto dalla Rota (ospite da imitare, brano da recensire).';

-- La ruota è occupata da un giro? Almeno 9 s dopo il giro, poi finché la TV non conferma, al massimo 20 s.
create function private.ruota_occupata() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.giro_id is not null and (
      now() - s.girato_il < interval '9 seconds'
      or (s.finito_il is null and now() - s.girato_il < interval '20 seconds'))
    from public.ruota_stato s where s.id = 1), false);
$$;

-- Il piatto ha ancora pezzi? (spicchio senza piatto: basta un pezzo qualsiasi)
create function private.ruota_piatto_disponibile(p_piatto text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ruota_premi_stato s
                 where s.attivo and s.rimasti > 0 and (p_piatto is null or s.piatto = p_piatto));
$$;

-- Cuore di un giro, uguale per modalità singola e libera: esito, spicchio, premio del piatto, penitenza, punti.
create function private.ruota_esegui(p_turno public.ruota_turni, p_numero int, p_n int, p_forza real, p_richiesta uuid)
returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  g public.ruota_giri;
  prob numeric;
  ha_vinto boolean;
  premi_rimasti int;
  v_tipo text;
  v_spicchio bigint;
  v_piatto text;
  v_premio bigint;
  v_penitenza bigint;
  v_extra_tipo text;
  v_extra text;
  v_punti int;
begin
  perform private.gadget_blocca_pila();
  ha_vinto := private.ruota_ha_vinto(p_turno.profilo_id);
  select coalesce(sum(rimasti), 0) into premi_rimasti from public.ruota_premi_stato where attivo;
  prob := private.ruota_probabilita(p_n);
  if premi_rimasti = 0 or ha_vinto then
    prob := 0;
  end if;

  if random() < prob then
    -- uno spicchio premio a caso tra quelli col piatto non esaurito (nessun ribilanciamento)
    select s.id, s.piatto into v_spicchio, v_piatto
    from public.ruota_spicchi s
    where s.attivo and s.tipo = 'premio' and private.ruota_piatto_disponibile(s.piatto)
    order by random() limit 1;
    if v_spicchio is not null then
      v_tipo := 'premio';
      select s.id into v_premio
      from public.ruota_premi_stato s
      where s.attivo and s.rimasti > 0 and (v_piatto is null or s.piatto = v_piatto)
      order by -ln(1 - random()) / s.rimasti
      limit 1;
    end if;
  end if;

  if v_tipo is null then
    -- penitenza o punti; gli spicchi premio col piatto esaurito valgono penitenza
    select s.id, case when s.tipo = 'premio' then 'penitenza' else s.tipo end, s.punti
      into v_spicchio, v_tipo, v_punti
    from public.ruota_spicchi s
    where s.attivo and (s.tipo <> 'premio' or not private.ruota_piatto_disponibile(s.piatto))
    order by random() limit 1;
    if v_spicchio is null then
      raise exception 'La Rota non ha spicchi senza premio';
    end if;
  end if;

  if v_tipo = 'penitenza' then
    -- preferisce le penitenze non ancora uscite stasera
    select p.id, p.extra into v_penitenza, v_extra_tipo
    from public.ruota_penitenze p
    where p.attiva
    order by (select count(*) from public.ruota_giri x where x.penitenza_id = p.id), random()
    limit 1;
    if v_extra_tipo = 'ospite' then
      select 'Da imitare: ' || coalesce(nullif(pr.soprannome, ''), pr.nome) into v_extra
      from public.presenze pz join public.profili pr on pr.id = pz.profilo_id
      where pz.partecipa and pz.profilo_id <> p_turno.profilo_id
      order by random() limit 1;
    elsif v_extra_tipo = 'san_culamo' then
      -- tra i 5 San Culamo più votati in scaletta (se la scaletta non c'è ancora, tra i più votati)
      select 'Brano da recensire: ' || b.titolo into v_extra
      from (select b.titolo, coalesce(c.punti, 0) as punti
            from public.brani b
            left join public.classifica_brani c on c.brano_id = b.id
            where b.gruppo = 'San Culamo' and b.votabile
              and (exists (select 1 from public.scaletta sc where sc.brano_id = b.id)
                   or not exists (select 1 from public.scaletta sc join public.brani bb on bb.id = sc.brano_id
                                  where bb.gruppo = 'San Culamo'))
            order by coalesce(c.punti, 0) desc, random()
            limit 5) b
      order by random() limit 1;
    end if;
  end if;

  insert into public.ruota_giri
    (turno_id, profilo_id, numero, spicchio_id, tipo, premio_id, penitenza_id, punti, probabilita_premio, forza,
     richiesta_id, extra)
  values
    (p_turno.id, p_turno.profilo_id, p_numero, v_spicchio, v_tipo, v_premio, v_penitenza, v_punti, prob,
     least(greatest(coalesce(p_forza, 0.5), 0), 1), p_richiesta, v_extra)
  returning * into g;

  if v_tipo = 'punti' then
    insert into public.punti (profilo_id, punti, gioco, motivo, riferimento)
    values (p_turno.profilo_id, v_punti, 'ruota',
            case when v_punti >= 0 then 'Rota del Porcoddio: +' || v_punti else 'Rota del Porcoddio: ' || v_punti end,
            'ruota_giro:' || g.id);
  end if;

  update public.ruota_stato set giro_id = g.id, girato_il = now(), finito_il = null, aggiornato_il = now() where id = 1;
  return g;
end;
$$;

-- Modalità singola (la regia abilita un ospite): come prima, col cuore nuovo.
create or replace function private.ruota_gira(p_forza real default 0.5) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
  g public.ruota_giri;
  n int;
  ultimo timestamptz;
  premi_rimasti int;
begin
  select * into t from public.ruota_turni where stato = 'in_corso' for update;
  if not found or t.profilo_id is distinct from auth.uid() then
    raise exception 'Non è il tuo turno: aspetta che la regia ti chiami';
  end if;

  select max(creato_il), count(*) + 1 into ultimo, n from public.ruota_giri where turno_id = t.id;
  if ultimo is not null and now() - ultimo < interval '9 seconds' then
    raise exception 'La Rota sta ancora girando, calma';
  end if;

  g := private.ruota_esegui(t, n, n, p_forza, null);

  select coalesce(sum(rimasti), 0) into premi_rimasti from public.ruota_premi_stato where attivo;
  -- il turno finisce col premio; chi ha già vinto (o se i premi sono finiti) fa un giro solo
  if g.tipo = 'premio' or g.probabilita_premio = 0 or premi_rimasti = 0 then
    update public.ruota_turni set stato = 'concluso', concluso_il = now() where id = t.id;
  end if;
  return g;
end;
$$;

-- Con la modalità libera accesa la regia non abilita singoli ospiti.
create or replace function private.ruota_abilita(p_profilo uuid) returns public.ruota_turni
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia abilita la Rota';
  end if;
  if not exists (select 1 from public.profili where id = p_profilo) then
    raise exception 'Profilo inesistente';
  end if;
  if (select libera from public.ruota_stato where id = 1) then
    raise exception 'È accesa "Tutti possono girare": spegnila per chiamare un ospite';
  end if;
  if exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'C''è già un turno in corso: concludilo o annullalo';
  end if;
  insert into public.ruota_turni (profilo_id, abilitato_da) values (p_profilo, auth.uid()) returning * into t;
  update public.serata set gioco_attivo = 'ruota' where id = 1;
  return t;
end;
$$;

-- Modalità libera: un partecipante senza premio tira la leva. Un solo giro alla volta per tutta la ruota.
create function private.ruota_gira_libera(p_richiesta uuid, p_forza real default 0.5) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  s public.ruota_stato;
  t public.ruota_turni;
  g public.ruota_giri;
  io uuid := auth.uid();
  n int;
begin
  if io is null or not exists (select 1 from public.presenze where profilo_id = io and partecipa) then
    raise exception 'La Rota è solo per chi partecipa alla festa';
  end if;
  -- lock atomico: chi arriva per secondo aspetta qui e poi trova la ruota occupata
  select * into s from public.ruota_stato where id = 1 for update;
  if p_richiesta is not null then
    select * into g from public.ruota_giri where richiesta_id = p_richiesta;
    if found then
      if g.profilo_id is distinct from io then
        raise exception 'Richiesta non valida';
      end if;
      return g; -- doppio tocco o nuovo tentativo dopo un errore di rete: stesso giro
    end if;
  end if;
  if not s.libera then
    raise exception 'La regia ha spento la Rota libera';
  end if;
  if exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'La regia ha chiamato qualcuno: aspetta';
  end if;
  if private.ruota_occupata() then
    raise exception 'Qualcuno sta girando, aspetta';
  end if;
  if private.ruota_ha_vinto(io) then
    raise exception 'Il tuo premio l''hai già vinto';
  end if;

  -- probabilità crescente coi giri senza premio di questo ospite (25/40/60/100%)
  select count(*) + 1 into n from public.ruota_giri where profilo_id = io and tipo <> 'premio';
  insert into public.ruota_turni (profilo_id, stato, libero, concluso_il)
  values (io, 'concluso', true, now()) returning * into t;
  g := private.ruota_esegui(t, least(n, 20), n, p_forza, p_richiesta);
  update public.serata set gioco_attivo = 'ruota' where id = 1 and gioco_attivo is distinct from 'ruota';
  return g;
end;
$$;

-- La TV conferma che il giro è finito sullo schermo: la leva torna disponibile (dopo i 9 s minimi).
create function private.ruota_giro_finito(p_giro bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    return; -- solo la TV (account della regia); per gli altri non fa niente
  end if;
  update public.ruota_stato set finito_il = now(), aggiornato_il = now()
  where id = 1 and giro_id = p_giro and finito_il is null;
end;
$$;

-- La regia sblocca la ruota a mano.
create function private.ruota_sblocca() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia sblocca la Rota';
  end if;
  update public.ruota_stato set giro_id = null, finito_il = now(), aggiornato_il = now() where id = 1;
end;
$$;

-- La regia accende o spegne "Tutti possono girare".
create function private.ruota_libera(p_accesa boolean) returns public.ruota_stato
language plpgsql security definer set search_path = '' as $$
declare
  s public.ruota_stato;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia cambia la modalità della Rota';
  end if;
  if p_accesa and exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'C''è un turno in corso: concludilo o annullalo prima';
  end if;
  update public.ruota_stato set libera = coalesce(p_accesa, false), aggiornato_il = now() where id = 1 returning * into s;
  if p_accesa then
    update public.serata set gioco_attivo = 'ruota' where id = 1;
  end if;
  return s;
end;
$$;

revoke all on function private.ruota_occupata(), private.ruota_piatto_disponibile(text),
  private.ruota_esegui(public.ruota_turni, int, int, real, uuid), private.ruota_gira_libera(uuid, real),
  private.ruota_giro_finito(bigint), private.ruota_sblocca(), private.ruota_libera(boolean) from public;
grant execute on function private.ruota_occupata(), private.ruota_piatto_disponibile(text),
  private.ruota_esegui(public.ruota_turni, int, int, real, uuid) to service_role;
grant execute on function private.ruota_gira_libera(uuid, real), private.ruota_giro_finito(bigint),
  private.ruota_sblocca(), private.ruota_libera(boolean) to authenticated, service_role;

create function public.ruota_gira_libera(p_richiesta uuid, p_forza real default 0.5) returns public.ruota_giri
language sql security invoker set search_path = '' as $$ select private.ruota_gira_libera(p_richiesta, p_forza); $$;
create function public.ruota_giro_finito(p_giro bigint) returns void
language sql security invoker set search_path = '' as $$ select private.ruota_giro_finito(p_giro); $$;
create function public.ruota_sblocca() returns void
language sql security invoker set search_path = '' as $$ select private.ruota_sblocca(); $$;
create function public.ruota_libera(p_accesa boolean) returns public.ruota_stato
language sql security invoker set search_path = '' as $$ select private.ruota_libera(p_accesa); $$;
revoke all on function public.ruota_gira_libera(uuid, real), public.ruota_giro_finito(bigint), public.ruota_sblocca(),
  public.ruota_libera(boolean) from public, anon;
grant execute on function public.ruota_gira_libera(uuid, real), public.ruota_giro_finito(bigint), public.ruota_sblocca(),
  public.ruota_libera(boolean) to authenticated, service_role;

-- ================================================================ realtime
alter publication supabase_realtime add table public.ruota_stato, public.gadget_assegnati, public.ruota_penitenze;
