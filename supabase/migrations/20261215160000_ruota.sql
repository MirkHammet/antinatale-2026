-- Ruota della fortuna. La regia abilita un ospite (un turno); lui tira la leva dal telefono e la funzione
-- ruota_gira decide l'esito. Si gira finché non esce un premio: probabilità 25%, 40%, 60%, poi sicuro al quarto giro.
-- Gli altri spicchi sono penitenze o punti in più o in meno (scritti in public.punti, gioco 'ruota'). Un premio a testa.

-- ---------------------------------------------------------------- premi (stampati in 3D)
create table public.ruota_premi (
  id bigint generated always as identity primary key,
  nome text not null check (char_length(nome) between 1 and 60),
  descrizione text check (char_length(descrizione) <= 200),
  emoji text not null default '🎁',
  quantita int not null default 1 check (quantita >= 0),
  attivo boolean not null default true,
  creato_il timestamptz not null default now()
);
comment on table public.ruota_premi is 'Premi di partecipazione stampati in 3D, con quantità. Li gestisce la regia; i rimasti li calcola la vista ruota_premi_stato.';

-- ---------------------------------------------------------------- spicchi della ruota
create table public.ruota_spicchi (
  id bigint generated always as identity primary key,
  ordine int not null unique,
  tipo text not null check (tipo in ('premio', 'penitenza', 'punti')),
  etichetta text not null check (char_length(etichetta) between 1 and 20),
  punti int check ((tipo = 'punti') = (punti is not null)),
  colore text not null default '#13285a',
  attivo boolean not null default true
);
comment on table public.ruota_spicchi is 'Spicchi disegnati sulla ruota (in senso orario, dal primo in alto). Il tipo di esito lo decide la funzione, lo spicchio è scelto a caso tra quelli del tipo.';

-- ---------------------------------------------------------------- penitenze
create table public.ruota_penitenze (
  id bigint generated always as identity primary key,
  testo text not null check (char_length(testo) between 1 and 300),
  attiva boolean not null default true,
  creato_il timestamptz not null default now()
);
comment on table public.ruota_penitenze is 'Penitenze estratte quando la ruota si ferma su PENITENZA; si preferiscono quelle non ancora uscite.';

-- ---------------------------------------------------------------- turni e giri
create table public.ruota_turni (
  id bigint generated always as identity primary key,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  stato text not null default 'in_corso' check (stato in ('in_corso', 'concluso', 'annullato')),
  abilitato_da uuid references public.profili (id) on delete set null,
  creato_il timestamptz not null default now(),
  concluso_il timestamptz
);
comment on table public.ruota_turni is 'Un turno = un ospite abilitato dalla regia, che gira finché non vince un premio. Un solo turno in corso alla volta.';
create unique index ruota_turni_uno_in_corso on public.ruota_turni ((true)) where stato = 'in_corso';
create index ruota_turni_profilo_id_idx on public.ruota_turni (profilo_id);
create index ruota_turni_abilitato_da_idx on public.ruota_turni (abilitato_da);

create table public.ruota_giri (
  id bigint generated always as identity primary key,
  turno_id bigint not null references public.ruota_turni (id) on delete cascade,
  profilo_id uuid not null references public.profili (id) on delete cascade,
  numero int not null check (numero between 1 and 20),
  spicchio_id bigint not null references public.ruota_spicchi (id),
  tipo text not null check (tipo in ('premio', 'penitenza', 'punti')),
  premio_id bigint references public.ruota_premi (id),
  penitenza_id bigint references public.ruota_penitenze (id),
  punti int,
  probabilita_premio numeric not null,
  forza real not null default 0.5,
  creato_il timestamptz not null default now(),
  unique (turno_id, numero)
);
comment on table public.ruota_giri is 'Ogni tiro di leva con il suo esito. La TV anima la ruota fino a spicchio_id; la scrive solo la funzione ruota_gira.';
create index ruota_giri_profilo_id_idx on public.ruota_giri (profilo_id);
create index ruota_giri_spicchio_id_idx on public.ruota_giri (spicchio_id);
create index ruota_giri_premio_id_idx on public.ruota_giri (premio_id);
create index ruota_giri_penitenza_id_idx on public.ruota_giri (penitenza_id);
create unique index ruota_giri_un_premio_a_testa on public.ruota_giri (profilo_id) where tipo = 'premio';

-- ---------------------------------------------------------------- vista dei premi rimasti
create view public.ruota_premi_stato with (security_invoker = true) as
select p.id, p.nome, p.descrizione, p.emoji, p.quantita, p.attivo,
       count(g.id)::int as assegnati,
       greatest(p.quantita - count(g.id), 0)::int as rimasti
from public.ruota_premi p
left join public.ruota_giri g on g.premio_id = p.id
group by p.id;

-- ---------------------------------------------------------------- permessi
alter table public.ruota_premi enable row level security;
alter table public.ruota_spicchi enable row level security;
alter table public.ruota_penitenze enable row level security;
alter table public.ruota_turni enable row level security;
alter table public.ruota_giri enable row level security;

revoke all on public.ruota_premi, public.ruota_spicchi, public.ruota_penitenze, public.ruota_turni, public.ruota_giri,
  public.ruota_premi_stato from anon, authenticated;
grant select on public.ruota_premi, public.ruota_spicchi, public.ruota_penitenze, public.ruota_turni, public.ruota_giri,
  public.ruota_premi_stato to authenticated;
grant insert, update, delete on public.ruota_premi, public.ruota_penitenze to authenticated;
grant update on public.ruota_spicchi to authenticated;
grant select, insert, update, delete on public.ruota_premi, public.ruota_spicchi, public.ruota_penitenze,
  public.ruota_turni, public.ruota_giri to service_role;
grant select on public.ruota_premi_stato to service_role;

create policy "membri leggono i premi" on public.ruota_premi for select to authenticated using ((select private.e_membro()));
create policy "la regia aggiunge premi" on public.ruota_premi for insert to authenticated with check ((select private.e_staff()));
create policy "la regia modifica i premi" on public.ruota_premi for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia toglie premi" on public.ruota_premi for delete to authenticated using ((select private.e_staff()));

create policy "membri leggono gli spicchi" on public.ruota_spicchi for select to authenticated using ((select private.e_membro()));
create policy "la regia modifica gli spicchi" on public.ruota_spicchi for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));

create policy "membri leggono le penitenze" on public.ruota_penitenze for select to authenticated using ((select private.e_membro()));
create policy "la regia aggiunge penitenze" on public.ruota_penitenze for insert to authenticated with check ((select private.e_staff()));
create policy "la regia modifica le penitenze" on public.ruota_penitenze for update to authenticated
  using ((select private.e_staff())) with check ((select private.e_staff()));
create policy "la regia toglie penitenze" on public.ruota_penitenze for delete to authenticated using ((select private.e_staff()));

create policy "membri leggono i turni" on public.ruota_turni for select to authenticated using ((select private.e_membro()));
create policy "membri leggono i giri" on public.ruota_giri for select to authenticated using ((select private.e_membro()));

-- ---------------------------------------------------------------- funzioni
-- Probabilità del premio al giro n (1, 2, 3, 4+).
create function private.ruota_probabilita(n int) returns numeric
language sql immutable set search_path = '' as $$
  select case when n <= 1 then 0.25 when n = 2 then 0.40 when n = 3 then 0.60 else 1.0 end;
$$;

-- La regia abilita un ospite: apre il suo turno e accende la ruota come gioco attivo.
create function private.ruota_abilita(p_profilo uuid) returns public.ruota_turni
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
begin
  if not private.e_staff() then
    raise exception 'Solo la regia abilita la ruota';
  end if;
  if not exists (select 1 from public.profili where id = p_profilo) then
    raise exception 'Profilo inesistente';
  end if;
  if exists (select 1 from public.ruota_giri where profilo_id = p_profilo and tipo = 'premio') then
    raise exception 'Ha già vinto il suo premio: uno a testa';
  end if;
  if exists (select 1 from public.ruota_turni where stato = 'in_corso') then
    raise exception 'C''è già un turno in corso: concludilo o annullalo';
  end if;
  insert into public.ruota_turni (profilo_id, abilitato_da) values (p_profilo, auth.uid()) returning * into t;
  update public.serata set gioco_attivo = 'ruota' where id = 1;
  return t;
end;
$$;

-- La regia annulla il turno in corso (i giri già fatti restano, punti compresi).
create function private.ruota_annulla() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia annulla il turno';
  end if;
  update public.ruota_turni set stato = 'annullato', concluso_il = now() where stato = 'in_corso';
end;
$$;

-- L'ospite abilitato tira la leva. p_forza (0..1) serve solo all'animazione.
create function private.ruota_gira(p_forza real default 0.5) returns public.ruota_giri
language plpgsql security definer set search_path = '' as $$
declare
  t public.ruota_turni;
  g public.ruota_giri;
  n int;
  prob numeric;
  premi_rimasti int;
  v_tipo text;
  v_spicchio bigint;
  v_premio bigint;
  v_penitenza bigint;
  v_punti int;
  ultimo timestamptz;
begin
  select * into t from public.ruota_turni where stato = 'in_corso' for update;
  if not found or t.profilo_id is distinct from auth.uid() then
    raise exception 'Non è il tuo turno: aspetta che la regia ti chiami';
  end if;

  select max(creato_il), count(*) + 1 into ultimo, n from public.ruota_giri where turno_id = t.id;
  if ultimo is not null and now() - ultimo < interval '9 seconds' then
    raise exception 'La ruota sta ancora girando, calma';
  end if;

  select coalesce(sum(rimasti), 0) into premi_rimasti from public.ruota_premi_stato where attivo;
  prob := private.ruota_probabilita(n);
  if premi_rimasti = 0 then
    prob := 0;
  end if;

  if random() < prob then
    v_tipo := 'premio';
    -- premio a caso, pesato sulle quantità rimaste
    select s.id into v_premio
    from public.ruota_premi_stato s
    where s.attivo and s.rimasti > 0
    order by -ln(1 - random()) / s.rimasti
    limit 1;
  else
    select tipo into v_tipo from public.ruota_spicchi where attivo and tipo <> 'premio' order by random() limit 1;
    v_tipo := coalesce(v_tipo, 'penitenza');
  end if;

  select id, punti into v_spicchio, v_punti
  from public.ruota_spicchi where attivo and tipo = v_tipo order by random() limit 1;
  if v_spicchio is null then
    raise exception 'La ruota non ha spicchi di tipo %', v_tipo;
  end if;

  if v_tipo = 'penitenza' then
    -- preferisce le penitenze non ancora uscite stasera
    select p.id into v_penitenza
    from public.ruota_penitenze p
    where p.attiva
    order by (select count(*) from public.ruota_giri x where x.penitenza_id = p.id), random()
    limit 1;
  end if;

  insert into public.ruota_giri
    (turno_id, profilo_id, numero, spicchio_id, tipo, premio_id, penitenza_id, punti, probabilita_premio, forza)
  values
    (t.id, t.profilo_id, n, v_spicchio, v_tipo, v_premio, v_penitenza, v_punti, prob,
     least(greatest(coalesce(p_forza, 0.5), 0), 1))
  returning * into g;

  if v_tipo = 'punti' then
    insert into public.punti (profilo_id, punti, gioco, motivo, riferimento)
    values (t.profilo_id, v_punti, 'ruota',
            case when v_punti >= 0 then 'Ruota della fortuna: +' || v_punti else 'Ruota della fortuna: ' || v_punti end,
            'ruota_giro:' || g.id);
  end if;

  -- si chiude il turno quando esce il premio (o quando i premi sono finiti: un giro e via)
  if v_tipo = 'premio' or premi_rimasti = 0 then
    update public.ruota_turni set stato = 'concluso', concluso_il = now() where id = t.id;
  end if;
  return g;
end;
$$;

revoke all on function private.ruota_probabilita(int), private.ruota_abilita(uuid), private.ruota_annulla(),
  private.ruota_gira(real) from public;
grant execute on function private.ruota_probabilita(int), private.ruota_abilita(uuid), private.ruota_annulla(),
  private.ruota_gira(real) to authenticated, service_role;

-- Ingressi RPC esposti (security invoker): i controlli stanno nelle funzioni private.
create function public.ruota_abilita(p_profilo uuid) returns public.ruota_turni
language sql security invoker set search_path = '' as $$ select private.ruota_abilita(p_profilo); $$;
create function public.ruota_annulla() returns void
language sql security invoker set search_path = '' as $$ select private.ruota_annulla(); $$;
create function public.ruota_gira(p_forza real default 0.5) returns public.ruota_giri
language sql security invoker set search_path = '' as $$ select private.ruota_gira(p_forza); $$;
revoke all on function public.ruota_abilita(uuid), public.ruota_annulla(), public.ruota_gira(real) from public, anon;
grant execute on function public.ruota_abilita(uuid), public.ruota_annulla(), public.ruota_gira(real) to authenticated, service_role;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.ruota_turni, public.ruota_giri, public.ruota_premi;

-- ---------------------------------------------------------------- contenuti iniziali (bozza in contenuti/ruota.md)
insert into public.ruota_spicchi (ordine, tipo, etichetta, punti, colore) values
  (1,  'premio',    'PREMIO',    null, '#f5c542'),
  (2,  'penitenza', 'PENITENZA', null, '#e0201b'),
  (3,  'punti',     '+10',       10,   '#1d3a7a'),
  (4,  'penitenza', 'PENITENZA', null, '#e0201b'),
  (5,  'punti',     '−5',        -5,   '#0b1a3a'),
  (6,  'premio',    'PREMIO',    null, '#f5c542'),
  (7,  'penitenza', 'PENITENZA', null, '#e0201b'),
  (8,  'punti',     '+5',        5,    '#1d3a7a'),
  (9,  'punti',     '−10',       -10,  '#0b1a3a'),
  (10, 'premio',    'PREMIO',    null, '#f5c542'),
  (11, 'punti',     '+20',       20,   '#1d3a7a'),
  (12, 'penitenza', 'PENITENZA', null, '#e0201b');

insert into public.ruota_premi (nome, descrizione, emoji, quantita) values
  ('Premio stampato in 3D', 'Segnaposto: la regia mette nomi e quantità veri quando arrivano i premi', '🎁', 15);

insert into public.ruota_penitenze (testo) values
  ('Canta il ritornello di un brano dei Prophilax scelto dalla regia, in piedi sulla sedia.'),
  ('Bestemmia in rima: quattro versi, a tema natalizio.'),
  ('Fai il presepe vivente: tu sei il bue, scegli chi fa l''asinello. Trenta secondi di muggiti.'),
  ('Leggi ad alta voce l''ultimo messaggio vocale che hai mandato (o fallo ascoltare a tutti).'),
  ('Racconta la tua figura di merda più grossa con una donna. Il pubblico vota se è abbastanza grave.'),
  ('Shot a scelta della casa.'),
  ('Dichiara amore eterno a San Culamo in ginocchio davanti alla TV.'),
  ('Per il prossimo brano canti solo tu, con il microfono immaginario e gli occhi chiusi.'),
  ('Fai l''imitazione di un prete in omelia per un minuto, argomento scelto dal gruppo.'),
  ('Manda "Ti penso sempre 🍆" all''ultimo contatto WhatsApp con cui hai scritto. Niente spiegazioni per 10 minuti.'),
  ('Balla la lambada con la persona alla tua destra per tutto il prossimo ritornello.'),
  ('Scegli qualcuno: per il prossimo giro di ruota decide lui una penitenza per te (entro i limiti della decenza... quasi).'),
  ('Rutto libero: se non ti viene, bevi finché non ti viene.'),
  ('Elenca 5 bestemmie diverse in 10 secondi. Ogni ripetizione, un sorso.'),
  ('Fai da cameriere per 15 minuti: chi chiede, tu porti.'),
  ('Racconta una barzelletta sporca. Se nessuno ride, ne racconti un''altra.'),
  ('Telefona a tua madre e falle gli auguri di Antinatale. In vivavoce.'),
  ('Mettiti un capo d''abbigliamento di un altro ospite (sceglie lui) e tienilo fino al prossimo gioco.'),
  ('Recita la prima strofa di un brano a scelta della regia con voce da annunciatore del telegiornale.'),
  ('Per i prossimi 15 minuti chiami tutti "fratello in Cristo".'),
  ('Fai il verso dell''animale che ti assomiglia di più. Decide il gruppo quale.'),
  ('Interpreta una scena di un film Ceppaflex a scelta della regia, doppiandola dal vivo.'),
  ('Confessione pubblica: dì il peccato più grande che hai commesso quest''anno.'),
  ('Bevi un sorso da ogni bicchiere in un raggio di un metro (se il proprietario acconsente).'),
  ('Fai un complimento sincero e uno insultante a ciascuno dei presenti, in un minuto.'),
  ('Stai in piedi su una gamba sola per tutto il prossimo brano.'),
  ('Fatti fare una foto "faccia brutta" nuova e mettila come foto profilo fino a fine serata.'),
  ('Mima il titolo di un brano dei Prophilax: chi indovina per primo prende +5 punti dalla regia.'),
  ('Salvato dal Signore: niente penitenza. Bestemmia di ringraziamento obbligatoria.'),
  ('Scambia di posto con chi vuoi e ruba la sua bevanda.');
