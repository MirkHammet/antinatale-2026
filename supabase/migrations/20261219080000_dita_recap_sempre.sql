-- Dita: il recap ha tre modi (richiesta di Mirko 19/12): chiedi (pop-up di 10 s), sempre (recap senza chiedere),
-- mai (solo il nuovo Dito). Sostituisce chiedi_recap, che resta solo per compatibilità e non si usa più.
alter table public.dita_stato
  add column if not exists recap text not null default 'chiedi';
alter table public.dita_stato
  add constraint dita_stato_recap_check check (recap in ('chiedi', 'sempre', 'mai'));
update public.dita_stato set recap = case when chiedi_recap then 'chiedi' else 'mai' end where id = 1;
comment on column public.dita_stato.recap is 'chiedi = pop-up Sì/No di 10 s in regia; sempre = recap senza chiedere; mai = solo il nuovo Dito.';
comment on column public.dita_stato.chiedi_recap is 'Non più usata: vedi recap.';
