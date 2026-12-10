-- Candidate only. Requires approved non-login role lcm_content_authorizer.
-- Never apply to hosted Supabase without explicit review/authorization.
begin;
create schema lcm_content_auth;
revoke all on schema lcm_content_auth from public,anon,authenticated,service_role;
grant usage on schema lcm_content_auth to lcm_content_authorizer;
-- Restricted server role, no user JWT context and no arbitrary profile read.
-- Owner must have only the necessary read privileges and must be reviewed in staging.
create function lcm_content_auth.check_session(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select pg_catalog.pg_has_role(session_user,'lcm_content_authorizer','MEMBER')
 and exists(
 select 1 from public.lcm_profiles p
 join auth.users u on u.id=p.user_id
 join auth.sessions s on s.user_id=p.user_id
 where p.user_id=p_user and s.id=p_session and p.active is true
 and p.role='administrator' and s.aal::text='aal2'
 and s.created_at>p.session_valid_after
 and (s.not_after is null or s.not_after>statement_timestamp())
 and u.deleted_at is null and u.is_anonymous is false
 and (u.banned_until is null or u.banned_until<=statement_timestamp())
 );
$$;
revoke all on function lcm_content_auth.check_session(uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider;
grant execute on function lcm_content_auth.check_session(uuid,uuid) to lcm_content_authorizer;
commit;
