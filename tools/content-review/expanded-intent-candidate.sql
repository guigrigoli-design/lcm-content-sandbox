-- Candidate only: disposable PostgreSQL, never hosted deployment.
begin;
create schema lcm_expanded_intent;
revoke all on schema lcm_expanded_intent from public,anon,authenticated,service_role;
grant usage on schema lcm_expanded_intent to lcm_journal_writer;
create table lcm_expanded_intent.reservations(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 actor_id uuid not null, session_id uuid not null,
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 path text not null check(path in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json')),
 created_at timestamptz not null default clock_timestamp()
);
create table lcm_expanded_intent.events(
 digest text not null references lcm_expanded_intent.reservations(digest),
 seq integer not null, state text not null check(state in ('reserved','rehearsed','inspection_required')),
 manifest_digest text check(manifest_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 primary key(digest,seq),
 check((state='rehearsed')=(manifest_digest is not null))
);
alter table lcm_expanded_intent.reservations enable row level security;
alter table lcm_expanded_intent.events enable row level security;
revoke all on all tables in schema lcm_expanded_intent from public,anon,authenticated,service_role,lcm_journal_writer;
create function lcm_expanded_intent.reserve(p_digest text,p_actor uuid,p_session uuid,p_base text,p_path text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 insert into lcm_expanded_intent.reservations(digest,actor_id,session_id,base_sha,path) values(p_digest,p_actor,p_session,p_base,p_path) on conflict(digest) do nothing;
 if not found then return false; end if;
 insert into lcm_expanded_intent.events(digest,seq,state) values(p_digest,0,'reserved');
 return true;
end $$;
create function lcm_expanded_intent.record(p_digest text,p_state text,p_manifest text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare prev lcm_expanded_intent.events%rowtype;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 perform 1 from lcm_expanded_intent.reservations where digest=p_digest for update;
 if not found then return false; end if;
 select * into prev from lcm_expanded_intent.events where digest=p_digest order by seq desc limit 1;
 if not found or p_state is null then return false; end if;
 if not ((prev.state='reserved' and p_state in ('rehearsed','inspection_required')) or (prev.state='rehearsed' and p_state='inspection_required')) then return false; end if;
 insert into lcm_expanded_intent.events(digest,seq,state,manifest_digest) values(p_digest,prev.seq+1,p_state,p_manifest);
 return true;
end $$;
revoke all on function lcm_expanded_intent.reserve(text,uuid,uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function lcm_expanded_intent.record(text,text,text) from public,anon,authenticated,service_role;
grant execute on function lcm_expanded_intent.reserve(text,uuid,uuid,text,text) to lcm_journal_writer;
grant execute on function lcm_expanded_intent.record(text,text,text) to lcm_journal_writer;
commit;
