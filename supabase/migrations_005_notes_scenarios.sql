-- Aktualizacja bazy dla wersji z notatkami w kalendarzu i scenariuszami „co jeśli” w prognozie.
-- Uruchom raz w Supabase: SQL Editor → New query → wklej → Run.
-- Bezpieczne do ponownego uruchomienia; nie zmienia istniejących danych.
alter table public.records drop constraint if exists records_entity_check;
alter table public.records add constraint records_entity_check
  check (entity in ('accounts','categories','transactions','recurring','budgets','settings','templates','rules','goals','debts','reports','history','words','notes','scenarios'));
