-- "Da quanti anni odi Gesù?": niente piu' tetto a 120, la gente spara cifre grosse (richiesta di Mirko).
-- bigint e solo il vincolo di non essere negativo; l'app accetta fino a 15 cifre (oltre il telefono
-- non riesce a mostrare il numero esatto).
alter table public.profili drop constraint profili_anni_odio_gesu_check;
alter table public.profili alter column anni_odio_gesu type bigint;
alter table public.profili add constraint profili_anni_odio_gesu_check check (anni_odio_gesu >= 0);
