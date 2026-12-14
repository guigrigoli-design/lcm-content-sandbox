-- Disposable PG17 only. The CI service is destroyed after the job.
do $$ begin
 if current_database()<>'lcm_local_preview' or inet_server_port() is distinct from 5432
 then raise exception 'wrong test database'; end if;
end $$;
create role lcm_preview_owner nologin noinherit;
create role lcm_preview_reader nologin noinherit;
create role lcm_preview_login login noinherit password 'synthetic-local-reader-only';
grant lcm_preview_reader to lcm_preview_login;
revoke create,temporary on database lcm_local_preview from public;
grant create on database lcm_local_preview to lcm_preview_owner;
create schema auth;
create type auth.aal_level as enum('aal1','aal2');
create table auth.users(id uuid primary key, deleted_at timestamptz, is_anonymous boolean, banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,aal auth.aal_level,created_at timestamptz,not_after timestamptz,refreshed_at timestamp);
create table public.lcm_profiles(user_id uuid primary key,role text,active boolean,session_valid_after timestamptz);
alter table public.lcm_profiles enable row level security;
create policy preview_test_only on public.lcm_profiles for select to lcm_preview_owner using(true);
grant usage on schema auth to lcm_preview_owner;
grant select(id,deleted_at,is_anonymous,banned_until) on auth.users to lcm_preview_owner;
grant select(id,user_id,aal,created_at,not_after,refreshed_at) on auth.sessions to lcm_preview_owner;
grant select(user_id,role,active,session_valid_after) on public.lcm_profiles to lcm_preview_owner;
