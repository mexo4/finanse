-- =====================================================================
-- Test izolacji danych (Row Level Security) i logiki sync_push.
-- Uruchom w Supabase → SQL Editor PO wykonaniu schema.sql.
-- Cały test działa w transakcji zakończonej ROLLBACK – nie zostawia danych.
-- Wynik: ostatni wiersz "RLS OK". Każdy błąd przerywa skrypt komunikatem "RLS FAIL".
-- =====================================================================
begin;

insert into auth.users (id, email, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'rls-a@test.local', 'authenticated', 'authenticated'),
       ('22222222-2222-2222-2222-222222222222', 'rls-b@test.local', 'authenticated', 'authenticated');

set local role authenticated;

-- Użytkownik A zapisuje rekord
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select public.sync_push('[{"id":"acc_x","entity":"accounts","data":{"id":"acc_x","name":"A"},"updated_at":10,"deleted":false}]'::jsonb);

-- LWW: starsza wersja nie nadpisuje nowszej
select public.sync_push('[{"id":"acc_x","entity":"accounts","data":{"id":"acc_x","name":"stara"},"updated_at":5,"deleted":false}]'::jsonb);
do $$ begin
  if (select data->>'name' from public.records where id = 'acc_x') <> 'A' then raise exception 'RLS FAIL: starsza wersja nadpisała nowszą'; end if;
end $$;

-- Użytkownik B nie widzi danych A
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.records) <> 0 then raise exception 'RLS FAIL: B widzi dane A'; end if;
end $$;

-- B nie może zapisać wiersza w imieniu A
do $$ begin
  begin
    insert into public.records (user_id, entity, id, data, updated_at)
    values ('11111111-1111-1111-1111-111111111111', 'accounts', 'hack', '{}'::jsonb, 1);
    raise exception 'RLS FAIL: B zapisał wiersz należący do A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B nie może zmienić ani usunąć danych A (0 wierszy)
update public.records set data = '{"name":"hack"}'::jsonb where id = 'acc_x';
delete from public.records where id = 'acc_x';

-- B wysyła rekord o tym samym id – powstaje JEGO własny wiersz, dane A nietknięte
select public.sync_push('[{"id":"acc_x","entity":"accounts","data":{"id":"acc_x","name":"B"},"updated_at":99,"deleted":false}]'::jsonb);
do $$ begin
  if (select count(*) from public.records) <> 1 then raise exception 'RLS FAIL: B widzi nieoczekiwane wiersze'; end if;
end $$;

-- Powrót do A: dane bez zmian
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
do $$ begin
  if (select data->>'name' from public.records where id = 'acc_x') <> 'A' then raise exception 'RLS FAIL: dane A zostały zmienione przez B'; end if;
  if (select count(*) from public.records) <> 1 then raise exception 'RLS FAIL: A widzi dane B'; end if;
end $$;

-- Rola anonimowa nie ma dostępu
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.records;
    raise exception 'RLS FAIL: rola anon ma dostęp do tabeli';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'RLS OK' as wynik;
rollback;
