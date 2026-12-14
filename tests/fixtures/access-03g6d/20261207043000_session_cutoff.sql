begin;
-- Application-level session revocation. Never mutate Supabase-managed auth tables.
alter table public.lcm_profiles add column session_valid_after timestamptz not null default '-infinity';
create function lcm_private.profile_session_valid() returns boolean
language sql stable security definer set search_path=''
as $$
 select exists (
   select 1 from public.lcm_profiles p
   join auth.sessions s on s.user_id=p.user_id
   where p.user_id=(select auth.uid()) and p.active
   and s.id::text=(select auth.jwt()->>'session_id')
   and s.created_at>p.session_valid_after
   and (s.not_after is null or s.not_after>now())
 );
$$;
revoke all on function lcm_private.profile_session_valid() from public,anon,authenticated;
grant execute on function lcm_private.profile_session_valid() to authenticated;
create or replace function lcm_private.is_admin() returns boolean
language sql stable security definer set search_path=''
as $$
 select coalesce((select p.active and p.role='administrator' from public.lcm_profiles p where p.user_id=(select auth.uid())),false)
 and coalesce((select auth.jwt()->>'aal')='aal2',false)
 and (select lcm_private.profile_session_valid());
$$;
-- Same helper used for own-profile and admin-only policies, including audit.
alter policy lcm_profile_read on public.lcm_profiles
using ((active and user_id=(select auth.uid()) and (select lcm_private.profile_session_valid())) or (select lcm_private.is_admin()));
create function lcm_private.invalidate_profile_sessions() returns trigger
language plpgsql security invoker set search_path=''
as $$
begin
 if new.active is distinct from old.active or new.role is distinct from old.role or new.domain_id is distinct from old.domain_id then
   new.session_valid_after=clock_timestamp();
 end if;
 return new;
end; $$;
revoke all on function lcm_private.invalidate_profile_sessions() from public,anon,authenticated;
create trigger lcm_profile_session_cutoff before update on public.lcm_profiles
for each row execute function lcm_private.invalidate_profile_sessions();
commit;
