-- Candidate only: apply solely to disposable PostgreSQL/Supabase after approval.
-- Requires a separately provisioned lcm_journal_writer role; no hosted migration.
begin;
create schema lcm_ic_admission_execution;
revoke all on schema lcm_ic_admission_execution from public, anon, authenticated, service_role;
grant usage on schema lcm_ic_admission_execution to lcm_journal_writer;
create table lcm_ic_admission_execution.reservations (
 digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
 actor_id uuid not null, session_id uuid not null,
 base_sha text not null check (base_sha ~ '^[a-f0-9]{40}$'),
 file_digests jsonb not null check(jsonb_typeof(file_digests)='object' and file_digests ?& array['data_ic.json','data_researchers.json'] and (file_digests-'data_ic.json'-'data_researchers.json')='{}'::jsonb and file_digests->>'data_ic.json' ~ '^[a-f0-9]{64} -- Branch uniqueness follows from the digest primary key and this equality.
 branch text not null check (branch = 'ic-admission/' || digest),
 created_at timestamptz not null default clock_timestamp()
);
create table lcm_ic_admission_execution.events (
 digest text not null references lcm_ic_admission_execution.reservations(digest),
 seq integer not null check (seq >= 0), state text not null,
 tree_sha text check (tree_sha ~ '^[a-f0-9]{40}$'),
 commit_sha text check (commit_sha ~ '^[a-f0-9]{40}$'),
 ref text, pr_number bigint check (pr_number > 0),
 created_at timestamptz not null default clock_timestamp(),
 primary key(digest,seq),
 check (ref is null or ref = 'refs/heads/ic-admission/' || digest),
 check (commit_sha is null or tree_sha is not null),
 check (ref is null or commit_sha is not null),
 check (pr_number is null or ref is not null)
);
alter table lcm_ic_admission_execution.reservations enable row level security;
alter table lcm_ic_admission_execution.events enable row level security;
revoke all on all tables in schema lcm_ic_admission_execution from public, anon, authenticated, service_role, lcm_journal_writer;
-- Private, narrowly scoped SECURITY DEFINER functions: no direct table grants to caller.
-- Owner must be a trusted non-API migration role; never expose this schema via Data API.
create function lcm_ic_admission_execution.reserve(p_digest text,p_actor uuid,p_session uuid,p_base text,p_branch text,p_student text,p_evidence jsonb,p_files jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Fresh history and execution reservation are committed together, or neither is.
 if not lcm_ic_admission.reserve_history(p_digest,p_base,p_actor,p_session,p_student,p_evidence) then return false; end if;
 insert into lcm_ic_admission_execution.reservations(digest,actor_id,session_id,base_sha,branch,file_digests)
 values(p_digest,p_actor,p_session,p_base,p_branch,p_files);
 insert into lcm_ic_admission_execution.events(digest,seq,state) values(p_digest,0,'reserved');
 return true;
end $$;
create function lcm_ic_admission_execution.record(p_digest text,p_state text,p_tree text default null,p_commit text default null,p_ref text default null,p_pr bigint default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare prev lcm_ic_admission_execution.events%rowtype; expected text; stage text; allowed_stage text;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Serialize all transitions for this digest; reservation and event insert are transactional.
 perform 1 from lcm_ic_admission_execution.reservations where digest=p_digest for update;
 if not found then return false; end if;
 select * into prev from lcm_ic_admission_execution.events where digest=p_digest order by seq desc limit 1;
 if not found then return false; end if;
 expected := case prev.state
 when 'reserved' then 'before_tree' when 'before_tree' then 'after_tree'
 when 'after_tree' then 'before_commit' when 'before_commit' then 'after_commit'
 when 'after_commit' then 'before_ref' when 'before_ref' then 'after_ref'
 when 'after_ref' then 'before_pr' when 'before_pr' then 'after_pr'
 when 'after_pr' then 'completed' else null end;
 if expected is null or p_state is null then return false; end if;
 if p_state <> expected then
   -- A before/after write may have committed without its response reaching the caller.
   stage := case when prev.state='reserved' then 'tree'
     when prev.state in ('before_tree','after_tree') then 'tree'
     when prev.state in ('before_commit','after_commit') then 'commit'
     when prev.state in ('before_ref','after_ref') then 'ref'
     when prev.state in ('before_pr','after_pr') then 'pr' end;
   allowed_stage := case prev.state when 'after_tree' then 'commit' when 'after_commit' then 'ref'
     when 'after_ref' then 'pr' when 'after_pr' then 'complete' else stage end;
   if p_state not in ('reconciliation_required_' || stage,'reconciliation_required_' || allowed_stage) then return false; end if;
 end if;
 -- Known references must never disappear or change; only the current step can add one.
 if (prev.tree_sha is not null and p_tree is distinct from prev.tree_sha)
 or (prev.commit_sha is not null and p_commit is distinct from prev.commit_sha)
 or (prev.ref is not null and p_ref is distinct from prev.ref)
 or (prev.pr_number is not null and p_pr is distinct from prev.pr_number) then return false; end if;
 if (prev.tree_sha is null and p_tree is not null and p_state not in ('after_tree','reconciliation_required_tree'))
 or (prev.commit_sha is null and p_commit is not null and p_state not in ('after_commit','reconciliation_required_commit'))
 or (prev.ref is null and p_ref is not null and p_state not in ('after_ref','reconciliation_required_ref'))
 or (prev.pr_number is null and p_pr is not null and p_state not in ('after_pr','reconciliation_required_pr')) then return false; end if;
 if (p_state='after_tree' and p_tree is null) or (p_state='after_commit' and p_commit is null)
 or (p_state='after_ref' and p_ref is null) or (p_state in ('after_pr','completed') and p_pr is null) then return false; end if;
 insert into lcm_ic_admission_execution.events(digest,seq,state,tree_sha,commit_sha,ref,pr_number)
 values(p_digest,prev.seq+1,p_state,p_tree,p_commit,p_ref,p_pr);
 return true;
end $$;
revoke all on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) from public, anon, authenticated, service_role;
grant execute on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) to lcm_journal_writer;
grant execute on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) to lcm_journal_writer;
commit;
 and file_digests->>'data_researchers.json' ~ '^[a-f0-9]{64} -- Branch uniqueness follows from the digest primary key and this equality.
 branch text not null check (branch = 'ic-admission/' || digest),
 created_at timestamptz not null default clock_timestamp()
);
create table lcm_ic_admission_execution.events (
 digest text not null references lcm_ic_admission_execution.reservations(digest),
 seq integer not null check (seq >= 0), state text not null,
 tree_sha text check (tree_sha ~ '^[a-f0-9]{40}$'),
 commit_sha text check (commit_sha ~ '^[a-f0-9]{40}$'),
 ref text, pr_number bigint check (pr_number > 0),
 created_at timestamptz not null default clock_timestamp(),
 primary key(digest,seq),
 check (ref is null or ref = 'refs/heads/ic-admission/' || digest),
 check (commit_sha is null or tree_sha is not null),
 check (ref is null or commit_sha is not null),
 check (pr_number is null or ref is not null)
);
alter table lcm_ic_admission_execution.reservations enable row level security;
alter table lcm_ic_admission_execution.events enable row level security;
revoke all on all tables in schema lcm_ic_admission_execution from public, anon, authenticated, service_role, lcm_journal_writer;
-- Private, narrowly scoped SECURITY DEFINER functions: no direct table grants to caller.
-- Owner must be a trusted non-API migration role; never expose this schema via Data API.
create function lcm_ic_admission_execution.reserve(p_digest text,p_actor uuid,p_session uuid,p_base text,p_path text,p_branch text,p_manifest text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Lock the rehearsal reservation to serialize against an inspection transition.
 perform 1 from lcm_expanded_intent.reservations
 where digest=p_digest and actor_id=p_actor and session_id=p_session and base_sha=p_base and path=p_path for update;
 if not found then return false; end if;
 if not exists(select 1 from lcm_expanded_intent.events e where e.digest=p_digest
 and e.seq=(select max(seq) from lcm_expanded_intent.events where digest=p_digest)
 and e.state='rehearsed' and e.manifest_digest=p_manifest) then return false; end if;
 insert into lcm_ic_admission_execution.reservations(digest,actor_id,session_id,base_sha,path,branch)
 values(p_digest,p_actor,p_session,p_base,p_path,p_branch)
 on conflict(digest) do nothing;
 if not found then return false; end if;
 insert into lcm_ic_admission_execution.events(digest,seq,state) values(p_digest,0,'reserved');
 return true;
end $$;
create function lcm_ic_admission_execution.record(p_digest text,p_state text,p_tree text default null,p_commit text default null,p_ref text default null,p_pr bigint default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare prev lcm_ic_admission_execution.events%rowtype; expected text; stage text; allowed_stage text;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Serialize all transitions for this digest; reservation and event insert are transactional.
 perform 1 from lcm_ic_admission_execution.reservations where digest=p_digest for update;
 if not found then return false; end if;
 select * into prev from lcm_ic_admission_execution.events where digest=p_digest order by seq desc limit 1;
 if not found then return false; end if;
 expected := case prev.state
 when 'reserved' then 'before_tree' when 'before_tree' then 'after_tree'
 when 'after_tree' then 'before_commit' when 'before_commit' then 'after_commit'
 when 'after_commit' then 'before_ref' when 'before_ref' then 'after_ref'
 when 'after_ref' then 'before_pr' when 'before_pr' then 'after_pr'
 when 'after_pr' then 'completed' else null end;
 if expected is null or p_state is null then return false; end if;
 if p_state <> expected then
   -- A before/after write may have committed without its response reaching the caller.
   stage := case when prev.state='reserved' then 'tree'
     when prev.state in ('before_tree','after_tree') then 'tree'
     when prev.state in ('before_commit','after_commit') then 'commit'
     when prev.state in ('before_ref','after_ref') then 'ref'
     when prev.state in ('before_pr','after_pr') then 'pr' end;
   allowed_stage := case prev.state when 'after_tree' then 'commit' when 'after_commit' then 'ref'
     when 'after_ref' then 'pr' when 'after_pr' then 'complete' else stage end;
   if p_state not in ('reconciliation_required_' || stage,'reconciliation_required_' || allowed_stage) then return false; end if;
 end if;
 -- Known references must never disappear or change; only the current step can add one.
 if (prev.tree_sha is not null and p_tree is distinct from prev.tree_sha)
 or (prev.commit_sha is not null and p_commit is distinct from prev.commit_sha)
 or (prev.ref is not null and p_ref is distinct from prev.ref)
 or (prev.pr_number is not null and p_pr is distinct from prev.pr_number) then return false; end if;
 if (prev.tree_sha is null and p_tree is not null and p_state not in ('after_tree','reconciliation_required_tree'))
 or (prev.commit_sha is null and p_commit is not null and p_state not in ('after_commit','reconciliation_required_commit'))
 or (prev.ref is null and p_ref is not null and p_state not in ('after_ref','reconciliation_required_ref'))
 or (prev.pr_number is null and p_pr is not null and p_state not in ('after_pr','reconciliation_required_pr')) then return false; end if;
 if (p_state='after_tree' and p_tree is null) or (p_state='after_commit' and p_commit is null)
 or (p_state='after_ref' and p_ref is null) or (p_state in ('after_pr','completed') and p_pr is null) then return false; end if;
 insert into lcm_ic_admission_execution.events(digest,seq,state,tree_sha,commit_sha,ref,pr_number)
 values(p_digest,prev.seq+1,p_state,p_tree,p_commit,p_ref,p_pr);
 return true;
end $$;
revoke all on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) from public, anon, authenticated, service_role;
grant execute on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) to lcm_journal_writer;
grant execute on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) to lcm_journal_writer;
commit;
),
 -- Branch uniqueness follows from the digest primary key and this equality.
 branch text not null check (branch = 'ic-admission/' || digest),
 created_at timestamptz not null default clock_timestamp()
);
create table lcm_ic_admission_execution.events (
 digest text not null references lcm_ic_admission_execution.reservations(digest),
 seq integer not null check (seq >= 0), state text not null,
 tree_sha text check (tree_sha ~ '^[a-f0-9]{40}$'),
 commit_sha text check (commit_sha ~ '^[a-f0-9]{40}$'),
 ref text, pr_number bigint check (pr_number > 0),
 created_at timestamptz not null default clock_timestamp(),
 primary key(digest,seq),
 check (ref is null or ref = 'refs/heads/ic-admission/' || digest),
 check (commit_sha is null or tree_sha is not null),
 check (ref is null or commit_sha is not null),
 check (pr_number is null or ref is not null)
);
alter table lcm_ic_admission_execution.reservations enable row level security;
alter table lcm_ic_admission_execution.events enable row level security;
revoke all on all tables in schema lcm_ic_admission_execution from public, anon, authenticated, service_role, lcm_journal_writer;
-- Private, narrowly scoped SECURITY DEFINER functions: no direct table grants to caller.
-- Owner must be a trusted non-API migration role; never expose this schema via Data API.
create function lcm_ic_admission_execution.reserve(p_digest text,p_actor uuid,p_session uuid,p_base text,p_path text,p_branch text,p_manifest text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Lock the rehearsal reservation to serialize against an inspection transition.
 perform 1 from lcm_expanded_intent.reservations
 where digest=p_digest and actor_id=p_actor and session_id=p_session and base_sha=p_base and path=p_path for update;
 if not found then return false; end if;
 if not exists(select 1 from lcm_expanded_intent.events e where e.digest=p_digest
 and e.seq=(select max(seq) from lcm_expanded_intent.events where digest=p_digest)
 and e.state='rehearsed' and e.manifest_digest=p_manifest) then return false; end if;
 insert into lcm_ic_admission_execution.reservations(digest,actor_id,session_id,base_sha,path,branch)
 values(p_digest,p_actor,p_session,p_base,p_path,p_branch)
 on conflict(digest) do nothing;
 if not found then return false; end if;
 insert into lcm_ic_admission_execution.events(digest,seq,state) values(p_digest,0,'reserved');
 return true;
end $$;
create function lcm_ic_admission_execution.record(p_digest text,p_state text,p_tree text default null,p_commit text default null,p_ref text default null,p_pr bigint default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare prev lcm_ic_admission_execution.events%rowtype; expected text; stage text; allowed_stage text;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 -- Serialize all transitions for this digest; reservation and event insert are transactional.
 perform 1 from lcm_ic_admission_execution.reservations where digest=p_digest for update;
 if not found then return false; end if;
 select * into prev from lcm_ic_admission_execution.events where digest=p_digest order by seq desc limit 1;
 if not found then return false; end if;
 expected := case prev.state
 when 'reserved' then 'before_tree' when 'before_tree' then 'after_tree'
 when 'after_tree' then 'before_commit' when 'before_commit' then 'after_commit'
 when 'after_commit' then 'before_ref' when 'before_ref' then 'after_ref'
 when 'after_ref' then 'before_pr' when 'before_pr' then 'after_pr'
 when 'after_pr' then 'completed' else null end;
 if expected is null or p_state is null then return false; end if;
 if p_state <> expected then
   -- A before/after write may have committed without its response reaching the caller.
   stage := case when prev.state='reserved' then 'tree'
     when prev.state in ('before_tree','after_tree') then 'tree'
     when prev.state in ('before_commit','after_commit') then 'commit'
     when prev.state in ('before_ref','after_ref') then 'ref'
     when prev.state in ('before_pr','after_pr') then 'pr' end;
   allowed_stage := case prev.state when 'after_tree' then 'commit' when 'after_commit' then 'ref'
     when 'after_ref' then 'pr' when 'after_pr' then 'complete' else stage end;
   if p_state not in ('reconciliation_required_' || stage,'reconciliation_required_' || allowed_stage) then return false; end if;
 end if;
 -- Known references must never disappear or change; only the current step can add one.
 if (prev.tree_sha is not null and p_tree is distinct from prev.tree_sha)
 or (prev.commit_sha is not null and p_commit is distinct from prev.commit_sha)
 or (prev.ref is not null and p_ref is distinct from prev.ref)
 or (prev.pr_number is not null and p_pr is distinct from prev.pr_number) then return false; end if;
 if (prev.tree_sha is null and p_tree is not null and p_state not in ('after_tree','reconciliation_required_tree'))
 or (prev.commit_sha is null and p_commit is not null and p_state not in ('after_commit','reconciliation_required_commit'))
 or (prev.ref is null and p_ref is not null and p_state not in ('after_ref','reconciliation_required_ref'))
 or (prev.pr_number is null and p_pr is not null and p_state not in ('after_pr','reconciliation_required_pr')) then return false; end if;
 if (p_state='after_tree' and p_tree is null) or (p_state='after_commit' and p_commit is null)
 or (p_state='after_ref' and p_ref is null) or (p_state in ('after_pr','completed') and p_pr is null) then return false; end if;
 insert into lcm_ic_admission_execution.events(digest,seq,state,tree_sha,commit_sha,ref,pr_number)
 values(p_digest,prev.seq+1,p_state,p_tree,p_commit,p_ref,p_pr);
 return true;
end $$;
revoke all on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) from public, anon, authenticated, service_role;
revoke all on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) from public, anon, authenticated, service_role;
grant execute on function lcm_ic_admission_execution.reserve(text,uuid,uuid,text,text,text,jsonb,jsonb) to lcm_journal_writer;
grant execute on function lcm_ic_admission_execution.record(text,text,text,text,text,bigint) to lcm_journal_writer;
commit;
