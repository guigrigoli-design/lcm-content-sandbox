-- Disposable browser identity reader. Not a hosted Auth provider.
set local search_path=pg_catalog;
do $gate$ begin
 if current_database()<>'lcm_local_increment' or inet_server_port() is distinct from 5432
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'browser destination unavailable'; end if;
end $gate$;
create role lcm_browser_link_login login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-browser-link';
create role lcm_browser_grant_login login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-browser-grant';
create role lcm_browser_identity_login login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-browser-identity';
grant lcm_link_reader to lcm_browser_link_login;
grant lcm_grant_reader to lcm_browser_grant_login;
create schema lcm_browser_fixture;
revoke all on schema lcm_browser_fixture from public,anon,authenticated,service_role;
create function lcm_browser_fixture.read_identity(p_user uuid,p_session uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(q) from (
 select p.user_id as "userId",s.id as "sessionId",p.role,p.active,p.domain_id as "domainId",
 s.aal::text as aal,floor(extract(epoch from s.created_at)*1000)::float8 as "createdAt",
 case when isfinite(p.session_valid_after) then floor(extract(epoch from p.session_valid_after)*1000)::float8 end as cutoff,
 floor(extract(epoch from s.refreshed_at at time zone 'UTC')*1000)::float8 as "refreshedAt",
 floor(extract(epoch from s.not_after)*1000)::float8 as "notAfter",
 (select count(*)::int from auth.sessions z where z.user_id=p.user_id) as "sessionCount",
 u.deleted_at is not null as deleted,u.is_anonymous as anonymous,
 floor(extract(epoch from u.banned_until)*1000)::float8 as "bannedUntil"
 from public.lcm_profiles p join auth.users u on u.id=p.user_id join auth.sessions s on s.user_id=p.user_id
 where p.user_id=p_user and s.id=p_session and
 ((p_user='00000000-0000-4000-8000-000000000001'::uuid and p_session='00000000-0000-4000-8000-000000000002'::uuid)
 or (p_user='00000000-0000-4000-8000-000000000003'::uuid and p_session='00000000-0000-4000-8000-000000000004'::uuid))
 ) q
$$;
revoke all on function lcm_browser_fixture.read_identity(uuid,uuid) from public,anon,authenticated,service_role;
grant usage on schema lcm_browser_fixture to lcm_browser_identity_login;
grant execute on function lcm_browser_fixture.read_identity(uuid,uuid) to lcm_browser_identity_login;
