-- Nella classifica generale (l'"Analità") entrano tutti, anche lo staff: Mirko gioca come gli altri.
create or replace view public.classifica_generale with (security_invoker = true) as
select p.id as profilo_id, p.nome, p.soprannome, p.foto_path,
       coalesce(sum(pt.punti), 0)::int as totale,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'tombola'), 0)::int as tombola,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'quiz'), 0)::int as quiz,
       coalesce(sum(pt.punti) filter (where pt.gioco = 'ruota'), 0)::int as ruota,
       coalesce(sum(pt.punti) filter (where pt.gioco in ('picchiaduro', 'manuale')), 0)::int as altro
from public.profili p
left join public.punti pt on pt.profilo_id = p.id
group by p.id;
