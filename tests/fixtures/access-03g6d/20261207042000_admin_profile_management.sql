begin;
-- Private, narrowly scoped definer: authenticated identity and session must match.
create function lcm_private.admin_session_valid() returns boolean
language sql stable security definer set search_path=''
as $$
 select (select lcm_private.is_admin()) and exists (
   select 1 from auth.sessions s
   where s.user_id=(select auth.uid())
   and s.id::text=(select auth.jwt()->>'session_id')
   and (s.not_after is null or s.not_after>now())
 );
$$;
revoke all on function lcm_private.admin_session_valid() from public,anon,authenticated;
grant execute on function lcm_private.admin_session_valid() to authenticated;
create function public.lcm_admin_session_valid() returns boolean
language sql stable security invoker set search_path=''
as $$ select lcm_private.admin_session_valid(); $$;
revoke all on function public.lcm_admin_session_valid() from public,anon,authenticated;
grant execute on function public.lcm_admin_session_valid() to authenticated;
-- No general client UPDATE grant. Only this guarded operation may change active.
create function lcm_private.set_profile_active(p_subject uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path=''
as $$
declare changed boolean;
begin
 if not lcm_private.admin_session_valid() then
   raise exception 'administrator session required' using errcode='42501';
 end if;
 if p_subject is null or p_active is null or p_subject=(select auth.uid()) then
   raise exception 'invalid target' using errcode='22023';
 end if;
 update public.lcm_profiles set active=p_active
 where user_id=p_subject and role in ('researcher','coordinator') and active is distinct from p_active
 returning true into changed;
 -- Existing AFTER UPDATE trigger records auth.uid() in the same transaction.
 return coalesce(changed,false);
end;
$$;
revoke all on function lcm_private.set_profile_active(uuid,boolean) from public,anon,authenticated;
grant execute on function lcm_private.set_profile_active(uuid,boolean) to authenticated;
create function public.lcm_set_profile_active(p_subject uuid,p_active boolean) returns boolean
language sql volatile security invoker set search_path=''
as $$ select lcm_private.set_profile_active(p_subject,p_active); $$;
revoke all on function public.lcm_set_profile_active(uuid,boolean) from public,anon,authenticated;
grant execute on function public.lcm_set_profile_active(uuid,boolean) to authenticated;
commit;
