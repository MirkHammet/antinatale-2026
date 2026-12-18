-- Blocco F: punteggi armonizzati tra i giochi (D11 di Mirko).
-- * Squizz: le righe di public.punti con gioco 'quiz' restano i punti grezzi per risposta. In Analità conta la posizione:
--   si ordinano i partecipanti (presenze.partecipa) per punti grezzi e a ogni posizione va il valore della scala fissa;
--   a pari merito la media (arrotondata) dei valori delle posizioni occupate. Nessuna riga scritta: tutto calcolato dal vivo,
--   resta giusto mentre il Squizz va avanti e se un round viene annullato. Finché nessuno ha punti Squizz, tutti 0.
-- * Torneo: gioco 'picchiaduro' in public.punti (già ammesso dal vincolo), top 3 con private.punti_scala('torneo').
-- * Manuali: gioco 'manuale', colonna altro.
-- Scale modificabili in un posto solo: private.punti_scala.

create or replace function private.punti_scala(p_gioco text) returns int[]
language sql immutable set search_path = '' as $$
  select case p_gioco
    when 'quiz' then array[100, 80, 65, 52, 42, 34, 27, 21, 16, 12, 8, 5]
    when 'torneo' then array[70, 45, 25]
    else array[]::int[]
  end;
$$;
comment on function private.punti_scala(text) is 'Punti per posizione (1 = primo) dei giochi a classifica: quiz (Squizz, normalizzato in Analità) e torneo.';
revoke all on function private.punti_scala(text) from public;
grant execute on function private.punti_scala(text) to authenticated, service_role;

-- Per la regia e le pagine: la scala di un gioco.
create or replace function public.punti_scala(p_gioco text) returns int[]
language sql stable security invoker set search_path = '' as $$ select private.punti_scala(p_gioco) $$;
revoke all on function public.punti_scala(text) from public, anon;
grant execute on function public.punti_scala(text) to authenticated, service_role;

-- Classifica del Squizz tra i partecipanti, con il punteggio normalizzato. Security definer perché le presenze
-- degli altri non sono leggibili dagli ospiti; restituisce solo id, grezzo, posizione e punti.
-- Finché nessuno ha punti Squizz (massimo 0) posizione è null e punti 0.
create or replace function private.quiz_normalizzato()
returns table (profilo_id uuid, grezzo int, posizione int, punti int)
language sql stable security definer set search_path = '' as $$
  with grezzi as (
    select pr.profilo_id,
           coalesce((select sum(pt.punti) from public.punti pt
                     where pt.profilo_id = pr.profilo_id and pt.gioco = 'quiz'), 0)::int as grezzo
    from public.presenze pr
    where pr.partecipa and (select private.e_membro())
  ), ordinati as (
    select g.*,
           rank() over (order by g.grezzo desc)::int as pos,
           count(*) over (partition by g.grezzo)::int as pari,
           max(g.grezzo) over () as massimo
    from grezzi g
  )
  select o.profilo_id, o.grezzo, case when o.massimo > 0 then o.pos end,
         case when o.massimo > 0 then
           (select round(avg(coalesce((private.punti_scala('quiz'))[s], 0)))::int
            from generate_series(o.pos, o.pos + o.pari - 1) s)
         else 0 end
  from ordinati o;
$$;
revoke all on function private.quiz_normalizzato() from public;
grant execute on function private.quiz_normalizzato() to authenticated, service_role;

-- Le colonne esistenti restano nello stesso ordine; quelle nuove in fondo.
-- quiz = punteggio normalizzato (conta in totale); quiz_grezzo = punti per risposta; quiz_posizione = posizione nel Squizz
-- (null per chi non partecipa); torneo = picchiaduro; altro = solo punti manuali.
create or replace view public.classifica_generale with (security_invoker = true) as
with somme as (
  select p.id as profilo_id, p.nome, p.soprannome, p.foto_path,
         coalesce(sum(pt.punti) filter (where pt.gioco = 'tombola'), 0)::int as tombola,
         coalesce(sum(pt.punti) filter (where pt.gioco = 'quiz'), 0)::int as quiz_grezzo,
         coalesce(sum(pt.punti) filter (where pt.gioco = 'ruota'), 0)::int as ruota,
         coalesce(sum(pt.punti) filter (where pt.gioco = 'picchiaduro'), 0)::int as torneo,
         coalesce(sum(pt.punti) filter (where pt.gioco = 'manuale'), 0)::int as altro
  from public.profili p
  left join public.punti pt on pt.profilo_id = p.id
  group by p.id
)
select s.profilo_id, s.nome, s.soprannome, s.foto_path,
       (s.tombola + coalesce(q.punti, 0) + s.ruota + s.torneo + s.altro)::int as totale,
       s.tombola,
       coalesce(q.punti, 0)::int as quiz,
       s.ruota,
       s.altro,
       s.quiz_grezzo,
       s.torneo,
       q.posizione as quiz_posizione,
       (q.profilo_id is not null) as partecipa
from somme s
left join private.quiz_normalizzato() q on q.profilo_id = s.profilo_id;
revoke all on public.classifica_generale from anon, authenticated;
grant select on public.classifica_generale to authenticated, service_role;
