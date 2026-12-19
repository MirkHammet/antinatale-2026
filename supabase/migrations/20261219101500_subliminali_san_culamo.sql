-- Bestemmie subliminali: niente più voci "bestemmia" della Trombola (sono categorie, tipo "Bestemmie in inglese",
-- non bestemmie vere). Al loro posto un elenco di bestemmie prese dai testi dei San Culamo, in una tabella nel DB.
-- Le righe NON stanno nel repository (è pubblico): si caricano a parte (execute_sql o dashboard).
-- Fonte di public.subliminali(): bestemmie preferite dei profili con biglietto + voci attive di questa tabella.

create table public.subliminali_bestemmie (
  id int generated always as identity primary key,
  testo text not null unique check (char_length(testo) between 1 and 120),
  attiva boolean not null default true,
  creato_il timestamptz not null default now()
);
comment on table public.subliminali_bestemmie is 'Bestemmie dai testi dei San Culamo per le righe subliminali della pagina Live.';

alter table public.subliminali_bestemmie enable row level security;
revoke all on public.subliminali_bestemmie from anon, authenticated;
grant select on public.subliminali_bestemmie to authenticated;
grant select, insert, update, delete on public.subliminali_bestemmie to service_role;
create policy "membri leggono le bestemmie subliminali" on public.subliminali_bestemmie for select to authenticated
  using ((select private.e_membro()));

create or replace function private.subliminali()
returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.e_membro() then
    raise exception 'Solo per gli invitati';
  end if;
  return query
  select distinct x.t from (
    select btrim(p.bestemmia_preferita) as t
    from public.profili p
    join public.biglietti b on b.profilo_id = p.id
    union all
    select btrim(s.testo) from public.subliminali_bestemmie s where s.attiva
  ) x
  where x.t is not null and x.t <> ''
  order by x.t;
end $$;
