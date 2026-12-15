-- 03G.6L. Disposable rehearsal, one installer-managed transaction.
set local search_path=pg_catalog;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $gate$
begin
 if current_database()<>'lcm_local_increment'
   or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
   or not pg_try_advisory_xact_lock(306,614)
 then raise exception 'continuity destination unavailable'; end if;
 if not has_function_privilege('lcm_nomination_login','lcm_review_queue.nominate(uuid,uuid,uuid,uuid,text,integer)','EXECUTE')
   or to_regprocedure('lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid)') is null
 then raise exception 'continuity prerequisites unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
create table lcm_review_queue.mandate_successions(
 prior_id uuid primary key references lcm_review_queue.mandates(id),
 next_id uuid not null unique references lcm_review_queue.mandates(id),
 submission_id uuid not null references lcm_review_queue.submissions(id),
 reason text not null check(reason in ('expired','session_replaced','interrupted')),
 recorded_at timestamptz not null default clock_timestamp(),
 issued_by name not null default session_user,
 check(prior_id<>next_id)
);
alter table lcm_review_queue.mandate_successions enable row level security;
revoke all on lcm_review_queue.mandate_successions from public,anon,authenticated,service_role,
 lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login,lcm_preview_reader,lcm_preview_login;
-- Explicit issuer action, not replay. The same submission lock serializes assess,
-- withdraw, nominate and renewal. If a decision committed first, renewal fails.
create function lcm_review_queue.renew_mandate(p_id uuid,p_prior uuid,p_session uuid,p_head text,
 p_seconds integer,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare m lcm_review_queue.mandates%rowtype; next_id uuid; stamp timestamptz;
begin
 if session_user<>'lcm_nomination_login' or p_id is null or p_prior is null or p_session is null
   or p_head is null or p_head !~ '^[a-f0-9]{40}$' or p_seconds is null or p_seconds not between 1 and 3600
   or p_reason is null or p_reason not in ('expired','session_replaced','interrupted')
 then raise exception 'continuity unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 stamp:=clock_timestamp();
 select * into m from lcm_review_queue.mandates where id=p_prior and submission_id=p_id
   and revoked_at is null;
 if not found or exists(select from lcm_review_queue.decisions where submission_id=p_id)
   or exists(select from lcm_review_queue.mandate_successions where prior_id=p_prior)
 then raise exception 'continuity unavailable'; end if;
 if (p_reason='expired' and m.expires_at>stamp)
   or (p_reason='session_replaced' and p_session=m.reviewer_session)
   or (p_reason='interrupted' and p_session<>m.reviewer_session)
 then raise exception 'continuity unavailable'; end if;
 -- Fence old authority before issuing new. Any failure in nomination rolls
 -- back withdrawal and linkage as part of the same transaction.
 perform lcm_review_queue.withdraw(p_id,p_prior);
 next_id:=lcm_review_queue.nominate(p_id,m.author_id,m.reviewer_id,p_session,p_head,p_seconds);
 insert into lcm_review_queue.mandate_successions(prior_id,next_id,submission_id,reason)
 values(p_prior,next_id,p_id,p_reason);
 return next_id;
end $$;
-- Read-only issuer reconciliation of an ambiguous renewal response.
-- Absence is not authority to retry; no session, author, content or decision data.
create function lcm_review_queue.renewal_status(p_id uuid,p_prior uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 if session_user<>'lcm_nomination_login' or current_setting('transaction_read_only')<>'on'
   or p_id is null or p_prior is null then raise exception 'continuity unavailable'; end if;
 select jsonb_build_object('state','recorded','prior',s.prior_id,'next',s.next_id,
   'reason',s.reason,'recordedAt',s.recorded_at,'mayRetry',false)
 into r from lcm_review_queue.mandate_successions s
 where s.submission_id=p_id and s.prior_id=p_prior and s.issued_by=session_user;
 return coalesce(r,jsonb_build_object('state','not_visible','mayRetry',false));
end $$;
revoke all on function lcm_review_queue.renew_mandate(uuid,uuid,uuid,text,integer,text),
 lcm_review_queue.renewal_status(uuid,uuid) from public,anon,authenticated,service_role,
 lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login,lcm_preview_reader,lcm_preview_login;
grant execute on function lcm_review_queue.renew_mandate(uuid,uuid,uuid,text,integer,text),
 lcm_review_queue.renewal_status(uuid,uuid) to lcm_nomination_login;
reset role;
