-- Local-only candidate, installed after review-queue-candidate.sql.
begin;
create table lcm_review_queue.decisions(
 submission_id uuid primary key references lcm_review_queue.submissions(id),
 decision_id uuid not null unique,
 reviewer_id uuid not null, reviewer_session uuid not null,
 evidence_hash text not null check(evidence_hash ~ '^[a-f0-9]{64}$'),
 decision text not null,
 reason_code text not null,
 decided_at timestamptz not null default clock_timestamp(),
 check((decision='approve' and reason_code='verified_content') or
       (decision='reject' and reason_code in ('invalid_content','policy_conflict')) or
       (decision='return' and reason_code in ('changes_required','missing_evidence')))
);
alter table lcm_review_queue.decisions enable row level security;
revoke all on lcm_review_queue.decisions from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
-- Fixed fields and delimiter; all values are constrained UUID, SHA, integer or enum.
create function lcm_review_queue.evidence(q lcm_review_queue.submissions)
returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(concat_ws('|','lcm-review-decision-v1',q.id,q.kind,q.draft_id,q.version,q.lifecycle_revision,q.base_sha,q.content_digest,q.reviewer_id),'UTF8')),'hex')
$$;
revoke all on function lcm_review_queue.evidence(lcm_review_queue.submissions) from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
create function lcm_review_queue.decision_status(p_actor uuid,p_session uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q lcm_review_queue.submissions%rowtype; d lcm_review_queue.decisions%rowtype;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select * into q from lcm_review_queue.submissions where id=p_id;
 if not found then return jsonb_build_object('status','not_found'); end if;
 if q.author_id<>p_actor then
  if q.reviewer_id<>p_actor then return jsonb_build_object('status','not_found');end if;
  perform 1 from lcm_review_queue.assignments where author_id=q.author_id and reviewer_id=p_actor and active for share;
  if not found then return jsonb_build_object('status','not_found');end if;
 end if;
 select * into d from lcm_review_queue.decisions where submission_id=q.id;
 if not found then return jsonb_build_object('status','pending','id',q.id,'baseSha',q.base_sha,'evidenceHash',lcm_review_queue.evidence(q));end if;
 return jsonb_build_object('status','decided','id',q.id,'baseSha',q.base_sha,'evidenceHash',d.evidence_hash,'decisionId',d.decision_id,'decision',d.decision,'reasonCode',d.reason_code,'reviewerId',d.reviewer_id,'decidedAt',d.decided_at);
end $$;
create function lcm_review_queue.record_decision(p_actor uuid,p_session uuid,p_id uuid,p_decision_id uuid,p_evidence text,p_decision text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q lcm_review_queue.submissions%rowtype; stamp timestamptz;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege;end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden');end if;
 if p_id is null or p_decision_id is null or p_evidence is null or p_evidence !~ '^[a-f0-9]{64}$' or p_decision is null or p_reason is null or not ((p_decision='approve' and p_reason='verified_content') or (p_decision='reject' and p_reason in ('invalid_content','policy_conflict')) or (p_decision='return' and p_reason in ('changes_required','missing_evidence'))) then return jsonb_build_object('status','invalid');end if;
 select * into q from lcm_review_queue.submissions where id=p_id for update;
 if not found then return jsonb_build_object('status','not_found');end if;
 if q.reviewer_id<>p_actor or q.author_id=p_actor then return jsonb_build_object('status','forbidden');end if;
 perform 1 from lcm_review_queue.assignments where author_id=q.author_id and reviewer_id=p_actor and active for share;
 if not found then return jsonb_build_object('status','forbidden');end if;
 if lcm_review_queue.evidence(q) is distinct from p_evidence then return jsonb_build_object('status','conflict');end if;
 -- A single immutable terminal decision per submitted version, even for concurrent calls.
 insert into lcm_review_queue.decisions(submission_id,decision_id,reviewer_id,reviewer_session,evidence_hash,decision,reason_code)
 values(q.id,p_decision_id,p_actor,p_session,p_evidence,p_decision,p_reason)
 on conflict do nothing returning decided_at into stamp;
 if not found then return jsonb_build_object('status','conflict');end if;
 return jsonb_build_object('status','decided','id',q.id,'baseSha',q.base_sha,'evidenceHash',p_evidence,'decisionId',p_decision_id,'decision',p_decision,'reasonCode',p_reason,'reviewerId',p_actor,'decidedAt',stamp);
end $$;
revoke all on function lcm_review_queue.decision_status(uuid,uuid,uuid),lcm_review_queue.record_decision(uuid,uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_review_queue.decision_status(uuid,uuid,uuid),lcm_review_queue.record_decision(uuid,uuid,uuid,uuid,text,text,text) to lcm_journal_writer;
commit;
