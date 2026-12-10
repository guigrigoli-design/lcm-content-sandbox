-- Candidate only, disposable database. No public or API access.
begin;
create schema lcm_ic_admission;
revoke all on schema lcm_ic_admission from public,anon,authenticated,service_role;
grant usage on schema lcm_ic_admission to lcm_journal_writer;
create table lcm_ic_admission.history(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 actor_id uuid not null, session_id uuid not null,
 student_digest text not null check(student_digest ~ '^[a-f0-9]{64}$'),
 evidence jsonb not null check(jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=65536),
 created_at timestamptz not null default clock_timestamp(),
 check(evidence ?& array['student','sourceIndex','studentDigest','admittedResearcher']),
 check(evidence->>'studentDigest'=student_digest),
 check(jsonb_typeof(evidence->'student')='object' and not (evidence->'student' ? 'domain_id')),
 check(jsonb_typeof(evidence->'admittedResearcher')='object' and (evidence->'admittedResearcher'->'domain_id') in ('1'::jsonb,'2'::jsonb,'3'::jsonb)),
 check((evidence->'student'->>'name')=(evidence->'admittedResearcher'->>'name'))
);
alter table lcm_ic_admission.history enable row level security;
revoke all on lcm_ic_admission.history from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider;
-- Records proposals, NOT evidence that an admission has taken effect.
create function lcm_ic_admission.reserve_history(p_digest text,p_base text,p_actor uuid,p_session uuid,p_student text,p_evidence jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 insert into lcm_ic_admission.history(digest,base_sha,actor_id,session_id,student_digest,evidence)
 values(p_digest,p_base,p_actor,p_session,p_student,p_evidence) on conflict(digest) do nothing;
 return found;
end $$;
revoke all on function lcm_ic_admission.reserve_history(text,text,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function lcm_ic_admission.reserve_history(text,text,uuid,uuid,text,jsonb) to lcm_journal_writer;
commit;
