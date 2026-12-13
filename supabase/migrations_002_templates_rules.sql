-- Migracja dla istniejącej bazy: szablony operacji i reguły kategoryzacji (wersja 1.1).
-- Nowa instalacja nie potrzebuje tego pliku – wystarczy schema.sql.
alter table public.records drop constraint if exists records_entity_check;
alter table public.records add constraint records_entity_check
  check (entity in ('accounts','categories','transactions','recurring','budgets','settings','templates','rules'));
