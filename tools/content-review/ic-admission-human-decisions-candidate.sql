-- Candidate only; do not apply to hosted databases. Requires journal and dedicated NOLOGIN lcm_journal_decider.
begin;
grant usage on schema lcm_ic_admission_execution to lcm_journal_decider;
create table lcm_ic_admission_execution.human_decisions (
 decision_id uuid primary key,
 digest text not null references lcm_ic_admission_execution.reservations(digest),
 journal_seq integer not null,
 actor_id uuid not null, session_id uuid not null,
 decision text not null check (decision in ('hold','escalate','refer_for_review')),
 reason_code text not null check (reason_code in ('ambiguous_effect','verified_draft','base_drift','security_concern','investigation_required')),
 evidence_status text not null check (evidence_status in ('MATCHING_DRAFT_PR','MATCHING_REF_NO_VISIBLE_PR','NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT','CONFLICTING_REF','CONFLICTING_PR','CONFLICT_OR_REMOVED_REF','AMBIGUOUS_PRS','PR_CHANGED_REQUIRES_REVIEW')),
 base_drift boolean not null,
 evidence_commit_sha text check (evidence_commit_sha ~ '^[a-f0-9]{40}$'),
 evidence_tree_sha text check (evidence_tree_sha ~ '^[a-f0-9]{40}$'),
 evidence_pr_number bigint check (evidence_pr_number > 0),
 evidence_hash text not null check (evidence_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(digest,journal_seq) references lcm_ic_admission_execution.events(digest,seq),
 check (evidence_status <> 'MATCHING_DRAFT_PR' or (evidence_commit_sha is not null and evidence_tree_sha is not null and evidence_pr_number is not null)),
 check (decision <> 'refer_for_review' or (evidence_status='MATCHING_DRAFT_PR' and reason_code='verified_draft' and not base_drift))
);
alter table lcm_ic_admission_execution.human_decisions enable row level security;
revoke all on lcm_ic_admission_execution.human_decisions from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider;
create function lcm_ic_admission_execution.record_human_decision(p_id uuid,p_digest text,p_seq integer,p_actor uuid,p_session uuid,p_decision text,p_reason text,p_status text,p_hash text,p_drift boolean,p_commit text,p_tree text,p_pr bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare latest lcm_ic_admission_execution.events%rowtype;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_decider','MEMBER') then raise insufficient_privilege; end if;
 perform 1 from lcm_ic_admission_execution.reservations where digest=p_digest for update;
 if not found then return false; end if;
 select * into latest from lcm_ic_admission_execution.events where digest=p_digest order by seq desc limit 1;
 if not found or latest.seq is distinct from p_seq or latest.state not in ('reconciliation_required_tree','reconciliation_required_commit','reconciliation_required_ref','reconciliation_required_pr','reconciliation_required_complete','completed') then return false; end if;
 insert into lcm_ic_admission_execution.human_decisions(decision_id,digest,journal_seq,actor_id,session_id,decision,reason_code,evidence_status,evidence_hash,base_drift,evidence_commit_sha,evidence_tree_sha,evidence_pr_number)
 values(p_id,p_digest,p_seq,p_actor,p_session,p_decision,p_reason,p_status,p_hash,p_drift,p_commit,p_tree,p_pr)
 on conflict(decision_id) do nothing;
 return found;
end $$;
revoke all on function lcm_ic_admission_execution.record_human_decision(uuid,text,integer,uuid,uuid,text,text,text,text,boolean,text,text,bigint) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader;
grant execute on function lcm_ic_admission_execution.record_human_decision(uuid,text,integer,uuid,uuid,text,text,text,text,boolean,text,text,bigint) to lcm_journal_decider;
commit;
