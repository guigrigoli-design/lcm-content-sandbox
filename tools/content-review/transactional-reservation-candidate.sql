-- Candidate only. Install after all journal schemas and content-auth candidate.
begin;
create schema lcm_content_reservation;
revoke all on schema lcm_content_reservation from public,anon,authenticated,service_role;
grant usage on schema lcm_content_reservation to lcm_journal_writer;
create table lcm_content_reservation.policy(
 singleton boolean primary key check(singleton is true),
 max_age integer not null check(max_age between 60 and 86400),
 idle integer not null check(idle between 60 and max_age),
 single_session boolean not null
);
alter table lcm_content_reservation.policy enable row level security;
revoke all on lcm_content_reservation.policy from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
-- No default policy. Provision explicitly using trusted migration owner.
-- Shared private predicate. Caller chooses only identity; time and policy remain server controlled.
create function lcm_content_reservation.valid_at(p_user uuid,p_session uuid,p_max_age integer,p_idle integer,p_single_session boolean,v_now timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
 select (p_max_age between 60 and 86400 and p_idle between 60 and p_max_age and p_single_session is not null
 and exists(
 select 1 from public.lcm_profiles p
 join auth.users u on u.id=p.user_id
 join auth.sessions s on s.user_id=p.user_id
 where p.user_id=p_user and s.id=p_session and p.active is true
 and p.role='administrator' and s.aal::text='aal2'
 and s.created_at>p.session_valid_after
 and s.created_at<=v_now
 and s.created_at>v_now-pg_catalog.make_interval(secs=>p_max_age)
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)>=s.created_at
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)<=v_now
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)>v_now-pg_catalog.make_interval(secs=>p_idle)
 and (not p_single_session or not exists(
  select 1 from auth.sessions other where other.user_id=p_user and other.id<>p_session
 ))
 and (s.not_after is null or s.not_after>v_now)
 and u.deleted_at is null and u.is_anonymous is false
 and (u.banned_until is null or u.banned_until<=v_now)
 )) is true;
$$;
revoke all on function lcm_content_reservation.valid_at(uuid,uuid,integer,integer,boolean,timestamptz) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
create function lcm_content_reservation.lock_authorized(p_user uuid,p_session uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare p_max_age integer; p_idle integer; p_single_session boolean; v_now timestamptz;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 select max_age,idle,single_session into p_max_age,p_idle,p_single_session from lcm_content_reservation.policy where singleton is true for share;
 if not found then return false; end if;
 -- Consistent lock order; blocks profile revocation, user updates and session revocation.
 perform 1 from public.lcm_profiles where user_id=p_user for share;
 if not found then return false; end if;
 perform 1 from auth.users where id=p_user for share;
 if not found then return false; end if;
 perform 1 from auth.sessions where id=p_session and user_id=p_user for share;
 if not found then return false; end if;
 v_now:=clock_timestamp();
 return lcm_content_reservation.valid_at(p_user,p_session,p_max_age,p_idle,p_single_session,v_now);
end $$;
revoke all on function lcm_content_reservation.lock_authorized(uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
create function lcm_content_reservation.reserve_intent(p_digest text,p_actor uuid,p_session uuid,p_base text,p_path text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return false; end if;
 return lcm_expanded_intent.reserve(p_digest,p_actor,p_session,p_base,p_path);
end $$;
revoke all on function lcm_content_reservation.reserve_intent(text,uuid,uuid,text,text) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_content_reservation.reserve_intent(text,uuid,uuid,text,text) to lcm_journal_writer;
revoke execute on function lcm_expanded_intent.reserve(text,uuid,uuid,text,text) from lcm_journal_writer;

create function lcm_content_reservation.reserve_editorial(p_digest text,p_actor uuid,p_session uuid,p_base text,p_path text,p_branch text,p_manifest text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return false; end if;
 return lcm_expanded_execution.reserve(p_digest,p_actor,p_session,p_base,p_path,p_branch,p_manifest);
end $$;
revoke all on function lcm_content_reservation.reserve_editorial(text,uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_content_reservation.reserve_editorial(text,uuid,uuid,text,text,text,text) to lcm_journal_writer;
revoke execute on function lcm_expanded_execution.reserve(text,uuid,uuid,text,text,text,text) from lcm_journal_writer;

create function lcm_content_reservation.reserve_admission(p_digest text,p_actor uuid,p_session uuid,p_base text,p_branch text,p_student text,p_evidence jsonb,p_files jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return false; end if;
 return lcm_ic_admission_execution.reserve(p_digest,p_actor,p_session,p_base,p_branch,p_student,p_evidence,p_files);
end $$;
revoke all on function lcm_content_reservation.reserve_admission(text,uuid,uuid,text,text,text,jsonb,jsonb) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_content_reservation.reserve_admission(text,uuid,uuid,text,text,text,jsonb,jsonb) to lcm_journal_writer;
revoke execute on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) from lcm_journal_writer;
revoke execute on function lcm_ic_admission.reserve_history(text,text,uuid,uuid,text,jsonb) from lcm_journal_writer;
-- Replace the prior parameterized authorization entrypoint; both paths read one private policy.
create function lcm_content_auth.check_session(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select pg_catalog.pg_has_role(session_user,'lcm_content_authorizer','MEMBER') and coalesce((
 select lcm_content_reservation.valid_at(p_user,p_session,max_age,idle,single_session,statement_timestamp())
 from lcm_content_reservation.policy where singleton is true
 ),false);
$$;
revoke all on function lcm_content_auth.check_session(uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider;
grant execute on function lcm_content_auth.check_session(uuid,uuid) to lcm_content_authorizer;
revoke execute on function lcm_content_auth.check_session(uuid,uuid,integer,integer,boolean) from lcm_content_authorizer;
commit;
