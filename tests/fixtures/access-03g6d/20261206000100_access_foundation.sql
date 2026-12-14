-- Pacote 02-A: fundamentos de autorização. Sem credenciais ou dados reais.
begin;
create schema if not exists lcm_private;
revoke all on schema lcm_private from public, anon, authenticated;
grant usage on schema lcm_private to authenticated;
create table public.lcm_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  role text not null default 'researcher' check (role in ('researcher','coordinator','administrator')),
  domain_id smallint check (domain_id between 1 and 3),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  check (role <> 'coordinator' or domain_id is not null)
);
alter table public.lcm_profiles enable row level security;
revoke all on public.lcm_profiles from public, anon, authenticated;
grant select on public.lcm_profiles to authenticated;
grant select, insert, update, delete on public.lcm_profiles to service_role;
-- Database-authoritative role and revocation, not editable user metadata.
create function lcm_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.active and p.role = 'administrator'
    from public.lcm_profiles p where p.user_id = (select auth.uid())), false)
    and coalesce((select auth.jwt()->>'aal') = 'aal2', false);
$$;
revoke all on function lcm_private.is_admin() from public, anon, authenticated;
grant execute on function lcm_private.is_admin() to authenticated;
create policy lcm_profile_read on public.lcm_profiles for select to authenticated
using ((active and user_id = (select auth.uid())) or (select lcm_private.is_admin()));
-- An admin at AAL1 can discover their own profile for MFA enrollment,
-- but cannot see other accounts, logs or administer the service.
create function public.lcm_access_context()
returns table (user_id uuid, display_name text, role text, domain_id smallint, mfa_required boolean, access_granted boolean)
language sql stable security invoker set search_path = ''
as $$
  select p.user_id,p.display_name,p.role,p.domain_id,
    p.role = 'administrator' and not coalesce((select auth.jwt()->>'aal') = 'aal2',false),
    p.role <> 'administrator' or coalesce((select auth.jwt()->>'aal') = 'aal2',false)
  from public.lcm_profiles p
  where p.active and p.user_id = (select auth.uid());
$$;
revoke all on function public.lcm_access_context() from public, anon, authenticated;
grant execute on function public.lcm_access_context() to authenticated;
create table public.lcm_access_audit (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  subject_id uuid not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  previous_role text,
  new_role text,
  previous_active boolean,
  new_active boolean
);
alter table public.lcm_access_audit enable row level security;
revoke all on public.lcm_access_audit from public, anon, authenticated, service_role;
grant select on public.lcm_access_audit to authenticated;
create policy lcm_audit_admin_read on public.lcm_access_audit for select to authenticated
using ((select lcm_private.is_admin()));
create function lcm_private.audit_profile_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.lcm_access_audit(actor_id,subject_id,action,new_role,new_active)
    values (auth.uid(),NEW.user_id,TG_OP,NEW.role,NEW.active);
  elsif TG_OP = 'UPDATE' then
    insert into public.lcm_access_audit(actor_id,subject_id,action,previous_role,new_role,previous_active,new_active)
    values (auth.uid(),NEW.user_id,TG_OP,OLD.role,NEW.role,OLD.active,NEW.active);
  else
    insert into public.lcm_access_audit(actor_id,subject_id,action,previous_role,previous_active)
    values (auth.uid(),OLD.user_id,TG_OP,OLD.role,OLD.active);
  end if;
  return null;
end;
$$;
revoke all on function lcm_private.audit_profile_change() from public, anon, authenticated;
create trigger lcm_audit_profile after insert or update or delete on public.lcm_profiles
for each row execute function lcm_private.audit_profile_change();
commit;
