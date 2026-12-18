-- Squizz: pausa tra una domanda e l'altra regolabile dalla regia (anche 0 per il gioco veloce),
-- modificabile anche a serie in corso. Solo aggiunte: nessuna funzione esistente cambia.

create function private.quiz_imposta_pausa(p_pausa_s int)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.e_staff() then
    raise exception 'Solo la regia';
  end if;
  update public.quiz_serie
     set pausa_s = least(greatest(coalesce(p_pausa_s, 12), 0), 120), aggiornato_il = now()
   where id = 1;
end;
$$;
revoke all on function private.quiz_imposta_pausa(int) from public, anon;
grant execute on function private.quiz_imposta_pausa(int) to authenticated, service_role;

create function public.quiz_imposta_pausa(pausa_s int)
returns void language sql security invoker set search_path = '' as $$ select private.quiz_imposta_pausa(pausa_s) $$;
revoke all on function public.quiz_imposta_pausa(int) from public, anon;
grant execute on function public.quiz_imposta_pausa(int) to authenticated, service_role;
