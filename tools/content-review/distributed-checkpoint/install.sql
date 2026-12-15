-- 03G.6V. Disposable rehearsal only; one installer-managed transaction.
set local search_path = pg_catalog;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
do $gate$ begin
 if current_database()<>'lcm_local_increment'
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'checkpoint destination unavailable'; end if;
end $gate$;
do $preflight$ begin
 if not has_function_privilege('lcm_assessment_login','lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid)','EXECUTE')
 or not has_function_privilege('lcm_receipt_login','lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid)','EXECUTE')
 or exists(select from pg_auth_members where member in ('lcm_assessment_login'::regrole,'lcm_receipt_login'::regrole))
 then raise exception 'checkpoint prerequisites missing'; end if;
end $preflight$;
set local role lcm_preview_owner;
create table lcm_review_queue.distributed_checkpoints(
 attempt uuid primary key check(attempt::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]'),
 submission_id uuid not null references lcm_review_queue.submissions(id),
 mandate_id uuid not null unique references lcm_review_queue.mandates(id),
 actor_id uuid not null, session_id uuid not null,
 head text not null check(head ~ '^[a-f0-9]{40}$'),
 binding text not null check(binding ~ '^[a-f0-9]{64}$'),
 state text not null default 'reserved' check(state in ('reserved','claimed','recorded')),
 proof_hash text unique check(proof_hash ~ '^[a-f0-9]{64}$'),
 decision text, reason_code text, decision_id uuid unique references lcm_review_queue.decisions(decision_id),
 reserved_at timestamptz not null default clock_timestamp(), claimed_at timestamptz, recorded_at timestamptz,
 check((state='reserved' and proof_hash is null and claimed_at is null and decision is null and reason_code is null and decision_id is null and recorded_at is null)
 or (state in ('claimed','recorded') and proof_hash is not null and claimed_at is not null and decision is not null and reason_code is not null
 and ((state='claimed' and decision_id is null and recorded_at is null) or (state='recorded' and decision_id is not null and recorded_at is not null)))),
 check(decision is null or (decision='approve' and reason_code='verified_content') or
 (decision='return' and reason_code in ('changes_required','missing_evidence')) or (decision='reject' and reason_code in ('invalid_content','policy_conflict')))
);
alter table lcm_review_queue.distributed_checkpoints enable row level security;
revoke all on lcm_review_queue.distributed_checkpoints from public,anon,authenticated,service_role,lcm_preview_reader,lcm_preview_login,lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login;

-- Same lock order as nomination, revocation and decision.
create function lcm_review_queue.distributed_view(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if session_user<>'lcm_assessment_login' then raise exception 'checkpoint unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 if exists(select from lcm_review_queue.decisions where submission_id=p_id) then raise exception 'checkpoint unavailable'; end if;
 return lcm_review_queue.review_snapshot(p_id,p_mandate,p_actor,p_session,p_head);
end $$;

create function lcm_review_queue.reserve_distributed(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text,p_binding text,p_attempt uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare snap jsonb;
begin
 snap:=lcm_review_queue.distributed_view(p_id,p_mandate,p_actor,p_session,p_head);
 if p_binding is distinct from snap->>'binding' or p_attempt is null then raise exception 'checkpoint unavailable'; end if;
 insert into lcm_review_queue.distributed_checkpoints(attempt,submission_id,mandate_id,actor_id,session_id,head,binding)
 values(p_attempt,p_id,p_mandate,p_actor,p_session,p_head,p_binding);
 return true;
end $$;

-- Claim must commit separately before the trusted process sends the decision.
-- A 256-bit ephemeral proof remains server-side; only its digest is stored.
create function lcm_review_queue.claim_distributed(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text,p_attempt uuid,p_hash text,p_decision text,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare snap jsonb;
begin
 snap:=lcm_review_queue.distributed_view(p_id,p_mandate,p_actor,p_session,p_head);
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or p_decision is null or p_reason is null then raise exception 'checkpoint unavailable'; end if;
 update lcm_review_queue.distributed_checkpoints set state='claimed',proof_hash=p_hash,decision=p_decision,reason_code=p_reason,claimed_at=clock_timestamp()
 where attempt=p_attempt and submission_id=p_id and mandate_id=p_mandate and actor_id=p_actor and session_id=p_session
 and head=p_head and binding=snap->>'binding' and state='reserved';
 if not found then raise exception 'checkpoint unavailable'; end if;
 return true;
end $$;

create function lcm_review_queue.record_distributed(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text,p_attempt uuid,p_proof text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; c lcm_review_queue.distributed_checkpoints%rowtype; r jsonb;
begin
 snap:=lcm_review_queue.distributed_view(p_id,p_mandate,p_actor,p_session,p_head);
 if p_proof is null or p_proof !~ '^[a-f0-9]{64}$' then raise exception 'checkpoint unavailable'; end if;
 select * into c from lcm_review_queue.distributed_checkpoints
 where attempt=p_attempt and submission_id=p_id and mandate_id=p_mandate and actor_id=p_actor and session_id=p_session
 and head=p_head and binding=snap->>'binding' and state='claimed'
 and proof_hash=encode(sha256(convert_to(p_proof,'UTF8')),'hex') for update;
 if not found then raise exception 'checkpoint unavailable'; end if;
 r:=lcm_review_queue.assess_recorded(p_id,p_mandate,p_actor,p_session,p_head,c.binding,c.decision,c.reason_code,p_attempt);
 update lcm_review_queue.distributed_checkpoints set state='recorded',decision_id=(r->>'decisionId')::uuid,recorded_at=clock_timestamp()
 where attempt=p_attempt;
 return r;
end $$;

create function lcm_review_queue.distributed_status(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; r jsonb;
begin
 if session_user<>'lcm_receipt_login' or current_setting('transaction_read_only')<>'on' then raise exception 'checkpoint unavailable'; end if;
 snap:=lcm_review_queue.review_snapshot(p_id,p_mandate,p_actor,p_session,p_head);
 select jsonb_build_object('state',c.state,'attempt',c.attempt,'mayRetry',false)
 into r from lcm_review_queue.distributed_checkpoints c
 where c.submission_id=p_id and c.mandate_id=p_mandate and c.actor_id=p_actor and c.session_id=p_session
 and c.head=p_head and c.binding=snap->>'binding';
 return coalesce(r,jsonb_build_object('state','not_observed','mayRetry',false));
end $$;
-- Prevent bypass of durable reservation through the legacy assessor entry point.
revoke execute on function lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid) from lcm_assessment_login;
revoke all on function lcm_review_queue.distributed_view(uuid,uuid,uuid,uuid,text),
 lcm_review_queue.reserve_distributed(uuid,uuid,uuid,uuid,text,text,uuid),
 lcm_review_queue.claim_distributed(uuid,uuid,uuid,uuid,text,uuid,text,text,text),
 lcm_review_queue.record_distributed(uuid,uuid,uuid,uuid,text,uuid,text),
 lcm_review_queue.distributed_status(uuid,uuid,uuid,uuid,text)
 from public,anon,authenticated,service_role,lcm_preview_reader,lcm_preview_login,lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login;
grant execute on function lcm_review_queue.distributed_view(uuid,uuid,uuid,uuid,text),
 lcm_review_queue.reserve_distributed(uuid,uuid,uuid,uuid,text,text,uuid),
 lcm_review_queue.claim_distributed(uuid,uuid,uuid,uuid,text,uuid,text,text,text),
 lcm_review_queue.record_distributed(uuid,uuid,uuid,uuid,text,uuid,text) to lcm_assessment_login;
grant execute on function lcm_review_queue.distributed_status(uuid,uuid,uuid,uuid,text) to lcm_receipt_login;
reset role;
