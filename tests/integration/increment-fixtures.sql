-- Only in the PG17 disposable service, after preview-pg created the isolated cluster roles.
do $$ begin
 if current_database()<>'lcm_local_increment' or inet_server_port() is distinct from 5432
 then raise exception 'wrong disposable target'; end if;
end $$;
revoke create,temporary on database lcm_local_increment from public;
create schema auth;
create type auth.aal_level as enum ('aal1','aal2');
create table auth.users(id uuid primary key,deleted_at timestamptz,is_anonymous boolean,banned_until timestamptz,unrelated_field text);
create table auth.sessions(id uuid primary key,user_id uuid,aal auth.aal_level,created_at timestamptz,not_after timestamptz,refreshed_at timestamp);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
grant usage on schema auth to lcm_preview_owner;
grant select(id,deleted_at,is_anonymous,banned_until) on auth.users to lcm_preview_owner;
grant select(id,user_id,aal,created_at,not_after,refreshed_at) on auth.sessions to lcm_preview_owner;
