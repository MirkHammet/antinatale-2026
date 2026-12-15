-- "Confsperma la tua presenza anale": ogni ospite dice se viene, a che ora arriva e cosa beve.
-- Serve a Mirko per la spesa: ognuno vede e cambia solo la propria risposta, la regia le vede tutte.

create table public.presenze (
  profilo_id uuid primary key references public.profili (id) on delete cascade,
  partecipa boolean not null,
  arrivo text check (arrivo in ('inizio', 'prima_cena', 'dopo_cena')),
  bevande text[] not null default '{}' check (bevande <@ array['sbibbo', 'yuno_bianco', 'yuno_rosso']::text[]),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  -- chi viene dice anche quando arriva e almeno una bevanda; chi non viene non deve dire altro
  constraint presenze_complete check (
    (partecipa and arrivo is not null and cardinality(bevande) >= 1)
    or (not partecipa and arrivo is null and cardinality(bevande) = 0)
  )
);
comment on table public.presenze is 'Conferma di presenza: partecipa, orario di arrivo, bevande preferite. Una riga per ospite.';

create trigger presenze_aggiornato_il before update on public.presenze
for each row execute function private.tocca_aggiornato_il();

alter table public.presenze enable row level security;
revoke all on public.presenze from anon, authenticated;
grant select, insert, update (partecipa, arrivo, bevande) on public.presenze to authenticated;
grant select, insert, update, delete on public.presenze to service_role;

create policy "ognuno vede la propria presenza, la regia tutte" on public.presenze for select to authenticated
  using (profilo_id = (select auth.uid()) or (select private.e_staff()));
create policy "ognuno conferma la propria presenza" on public.presenze for insert to authenticated
  with check (profilo_id = (select auth.uid()) and (select private.e_membro()));
create policy "ognuno cambia la propria presenza" on public.presenze for update to authenticated
  using (profilo_id = (select auth.uid())) with check (profilo_id = (select auth.uid()));

-- La regia segue le risposte in diretta.
alter publication supabase_realtime add table public.presenze;
