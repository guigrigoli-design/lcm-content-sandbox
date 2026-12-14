begin;
-- Restrict the role itself, including an inactive administrator.
create unique index lcm_single_administrator on public.lcm_profiles ((1)) where role = 'administrator';
create table public.lcm_invite_attempts (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 subject_id uuid,
 occurred_at timestamptz not null default now(),
 completed_at timestamptz,
 status text not null default 'reserved' check (status in ('reserved','completed','failed','reconciliation'))
);
create index lcm_invite_actor_time on public.lcm_invite_attempts(actor_id,occurred_at desc);
alter table public.lcm_invite_attempts enable row level security;
revoke all on public.lcm_invite_attempts from public,anon,authenticated,service_role;
grant select on public.lcm_invite_attempts to authenticated;
grant select,insert,update on public.lcm_invite_attempts to service_role;
create policy lcm_invite_audit_read on public.lcm_invite_attempts for select to authenticated using ((select lcm_private.is_admin()));
-- Service-only entrypoints, no browser access, no elevated definer.
-- A transaction lock serializes reservations, including concurrent requests.
create function public.lcm_reserve_invite(p_actor uuid) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(823611,1);
 if not exists(select 1 from public.lcm_profiles where user_id=p_actor and role='administrator' and active) then
   raise exception 'actor not authorized' using errcode='42501';
 end if;
 if (select count(*) from public.lcm_invite_attempts where actor_id=p_actor and occurred_at>now()-interval '1 minute')>=5
 or (select count(*) from public.lcm_invite_attempts where actor_id=p_actor and occurred_at>now()-interval '24 hours')>=20 then
   return null;
 end if;
 insert into public.lcm_invite_attempts(actor_id) values(p_actor) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.lcm_reserve_invite(uuid) from public,anon,authenticated;
grant execute on function public.lcm_reserve_invite(uuid) to service_role;
create function public.lcm_complete_invite(p_attempt uuid,p_actor uuid,p_subject uuid,p_name text,p_role text,p_domain smallint) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
 if p_role not in ('researcher','coordinator') or p_domain not between 1 and 3 or p_domain is null then
   raise exception 'invalid role/domain' using errcode='22023';
 end if;
 if not exists(select 1 from public.lcm_profiles where user_id=p_actor and role='administrator' and active) then
   raise exception 'actor not authorized' using errcode='42501';
 end if;
 update public.lcm_invite_attempts set subject_id=p_subject,status='completed',completed_at=now()
 where id=p_attempt and actor_id=p_actor and status='reserved';
 if not found then raise exception 'invalid attempt' using errcode='22023'; end if;
 insert into public.lcm_profiles(user_id,display_name,role,domain_id,active)
 values(p_subject,p_name,p_role,p_domain,true);
end; $$;
revoke all on function public.lcm_complete_invite(uuid,uuid,uuid,text,text,smallint) from public,anon,authenticated;
grant execute on function public.lcm_complete_invite(uuid,uuid,uuid,text,text,smallint) to service_role;
create function public.lcm_fail_invite(p_attempt uuid,p_actor uuid,p_subject uuid,p_status text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
 if p_status not in ('failed','reconciliation') then raise exception 'invalid status' using errcode='22023'; end if;
 update public.lcm_invite_attempts set status=p_status,subject_id=p_subject,completed_at=now()
 where id=p_attempt and actor_id=p_actor and status='reserved';
 if not found then raise exception 'invalid attempt' using errcode='22023'; end if;
end; $$;
revoke all on function public.lcm_fail_invite(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.lcm_fail_invite(uuid,uuid,uuid,text) to service_role;
commit;
