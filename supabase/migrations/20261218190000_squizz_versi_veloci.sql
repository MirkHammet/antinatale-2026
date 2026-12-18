-- Squizz: i versi candidati di "Completa il verso" si calcolavano a ogni chiamata (3,9 s sul database vero,
-- su 149 testi): rallentavano residui, lancio e quiz_tick, e le richieste andavano in timeout.
-- Ora si calcolano una volta sola in una tabella e si ricostruiscono solo quando cambiano i testi.

create table if not exists private.quiz_versi (
  brano_id text not null,
  titolo text not null,
  testo_id text not null,
  riga text not null,
  dopo text not null
);
create index if not exists quiz_versi_brano_idx on private.quiz_versi (brano_id);
alter table private.quiz_versi enable row level security;

create or replace function private.quiz_ricostruisci_versi()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.quiz_versi where true; -- "where true": via API il modulo safeupdate rifiuta le delete senza where
  insert into private.quiz_versi (brano_id, titolo, testo_id, riga, dopo)
  with candidati as (
    select b.id as brano_id, b.titolo, b.testo_id, l.riga, l.n,
           lead(l.riga) over (partition by b.id order by l.n) as dopo
    from public.brani b
    join public.testi t on t.id = b.testo_id
    cross join lateral (
      select btrim(r) as riga, n
      from unnest(string_to_array(replace(t.testo, E'\r', ''), E'\n')) with ordinality as u(r, n)
    ) l
    where b.tipo = 'canzone' and l.riga <> ''
  ),
  conteggi as (
    select c.brano_id, lower(c.riga) as riga_l, count(*) as volte from candidati c group by 1, 2
  )
  select c.brano_id, c.titolo, c.testo_id, c.riga, c.dopo
  from candidati c
  join conteggi a on a.brano_id = c.brano_id and a.riga_l = lower(c.riga) and a.volte = 1
  join conteggi d on d.brano_id = c.brano_id and d.riga_l = lower(c.dopo) and d.volte = 1
  where char_length(c.riga) between 15 and 90 and char_length(c.dopo) between 15 and 90
    and lower(c.riga) <> lower(c.dopo)
    and c.riga !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]'
    and c.dopo !~* '^[\[(]?\s*(rit|strofa|coro|bridge|special|intro|outro|finale|parlato|x\s*[0-9])[a-z]*\s*[0-9]*\s*[:.)\]-]';
end;
$$;
revoke all on function private.quiz_ricostruisci_versi() from public, anon;
grant execute on function private.quiz_ricostruisci_versi() to authenticated, service_role;

-- Stessa firma di prima: quiz_residui e quiz_lancia continuano a funzionare così come sono.
-- "votabile" si controlla qui, quindi cambiarlo non richiede di ricostruire la tabella.
create or replace function private.quiz_versi_candidati()
returns table (brano_id text, titolo text, testo_id text, riga text, dopo text)
language sql stable security definer set search_path = '' as $$
  select v.brano_id, v.titolo, v.testo_id, v.riga, v.dopo
  from private.quiz_versi v
  join public.brani b on b.id = v.brano_id
  where b.votabile;
$$;

-- Se cambiano i testi, la tabella si ricostruisce da sola (una volta per istruzione).
create or replace function private.quiz_versi_dopo_testi()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.quiz_ricostruisci_versi();
  return null;
end;
$$;
create or replace trigger quiz_versi_dopo_testi
  after insert or update of testo or delete on public.testi
  for each statement execute function private.quiz_versi_dopo_testi();

select private.quiz_ricostruisci_versi();
