-- =====================================================================
-- Finanse osobiste – schemat bazy Supabase (PostgreSQL)
-- Uruchom w: Supabase → SQL Editor → New query → wklej → Run.
-- Skrypt jest idempotentny (można go uruchomić ponownie).
-- =====================================================================

-- Jedna tabela przechowuje wszystkie encje aplikacji w postaci jsonb.
-- Model danych (typy TypeScript w src/db/types.ts) jest wspólny dla IndexedDB i Supabase.
create table if not exists public.records (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  entity            text        not null,
  id                text        not null check (char_length(id) between 1 and 200),
  data              jsonb       not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 32000),
  updated_at        bigint      not null check (updated_at >= 0),
  deleted           boolean     not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, entity, id)
);

-- Dozwolone encje (osobne ograniczenie, aby można je było rozszerzać przy kolejnych wersjach).
alter table public.records drop constraint if exists records_entity_check;
alter table public.records add constraint records_entity_check
  check (entity in ('accounts','categories','transactions','recurring','budgets','settings','templates','rules','goals','debts','reports','history','words','notes','scenarios'));

create index if not exists records_user_server_updated_idx
  on public.records (user_id, server_updated_at);

-- ---------------------------------------------------------------------
-- Row Level Security: użytkownik widzi i zmienia wyłącznie własne wiersze.
-- ---------------------------------------------------------------------
alter table public.records enable row level security;
alter table public.records force row level security;

drop policy if exists "records_select_own" on public.records;
drop policy if exists "records_insert_own" on public.records;
drop policy if exists "records_update_own" on public.records;
drop policy if exists "records_delete_own" on public.records;

create policy "records_select_own" on public.records
  for select to authenticated using (user_id = (select auth.uid()));
create policy "records_insert_own" on public.records
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "records_update_own" on public.records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "records_delete_own" on public.records
  for delete to authenticated using (user_id = (select auth.uid()));

-- Rola anonimowa nie ma żadnego dostępu.
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

-- ---------------------------------------------------------------------
-- sync_push: zapis paczki rekordów z rozstrzyganiem konfliktów
-- "ostatni zapis wygrywa" (zapisywany jest tylko nowszy updated_at).
-- Działa z uprawnieniami wywołującego (security invoker) – RLS obowiązuje.
-- Zwraca aktualny stan wysłanych rekordów na serwerze.
-- ---------------------------------------------------------------------
create or replace function public.sync_push(items jsonb)
returns setof public.records
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(items) <> 'array' then
    raise exception 'items must be an array';
  end if;
  if jsonb_array_length(items) > 500 then
    raise exception 'batch too large';
  end if;

  insert into public.records as r (user_id, entity, id, data, updated_at, deleted, server_updated_at)
  select uid,
         i->>'entity',
         i->>'id',
         i->'data',
         (i->>'updated_at')::bigint,
         coalesce((i->>'deleted')::boolean, false),
         clock_timestamp()
  from jsonb_array_elements(items) as i
  on conflict (user_id, entity, id) do update
    set data              = excluded.data,
        updated_at        = excluded.updated_at,
        deleted           = excluded.deleted,
        server_updated_at = clock_timestamp()
    where r.updated_at < excluded.updated_at;

  return query
    select r.*
    from public.records r
    join jsonb_array_elements(items) as i
      on r.user_id = uid and r.entity = i->>'entity' and r.id = i->>'id';
end;
$$;

revoke all on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- purge_my_data: trwałe usunięcie WSZYSTKICH danych zalogowanego użytkownika
-- z serwera (np. przed usunięciem konta). Inne urządzenia zachowają swoje
-- lokalne kopie, dopóki ich nie wyczyścisz.
-- ---------------------------------------------------------------------
create or replace function public.purge_my_data()
returns void
language sql
security invoker
set search_path = public
as $$
  delete from public.records where user_id = auth.uid();
$$;

revoke all on function public.purge_my_data() from public, anon;
grant execute on function public.purge_my_data() to authenticated;
