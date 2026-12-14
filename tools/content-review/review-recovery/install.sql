-- 03G.6F. Body for ONE installer-managed transaction. Disposable rehearsal only.
-- No changes to auth, role membership or recorded migration versions.
set local search_path = pg_catalog;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
do $gate$
begin
 if current_database()<>'lcm_local_increment'
    or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
    or not pg_try_advisory_xact_lock(306,614) then
   raise exception 'preview destination or transaction unavailable';
 end if;
end $gate$;
do $roles$
begin
 if not exists(select from pg_roles where rolname='lcm_receipt_login' and rolcanlogin
  and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication))
  or exists(select from pg_auth_members where member='lcm_receipt_login'::regrole)
  or not has_function_privilege('lcm_assessment_login',
   'lcm_review_queue.assess(uuid,uuid,uuid,uuid,text,text,text,text)','execute')
 then raise exception 'receipt prerequisites missing'; end if;
end $roles$;
set local role lcm_preview_owner;
create table lcm_review_queue.receipts(
 attempt uuid primary key,
 submission_id uuid not null unique references lcm_review_queue.decisions(submission_id),
 decision_id uuid not null unique references lcm_review_queue.decisions(decision_id),
 mandate_id uuid not null unique references lcm_review_queue.mandates(id),
 binding text not null check(binding ~ '^[a-f0-9]{64}$'),
 decision text not null, reason_code text not null,
 recorded_at timestamptz not null default clock_timestamp()
);
alter table lcm_review_queue.receipts enable row level security;
revoke all on lcm_review_queue.receipts from public,anon,authenticated,service_role,
 lcm_preview_login,lcm_preview_reader,lcm_nomination_login,lcm_assessment_login,lcm_receipt_login;

-- The existing function still takes the submission lock and validates the decision.
-- Its only caller after installation is the owner via this wrapper.
create function lcm_review_queue.assess_recorded(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,
 p_head text,p_binding text,p_decision text,p_reason text,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if session_user<>'lcm_assessment_login' then raise exception 'review unavailable'; end if;
 if p_decision is null and p_reason is null and p_binding is null and p_attempt is null then
  return lcm_review_queue.assess(p_id,p_mandate,p_actor,p_session,p_head,null,null,null);
 end if;
 if p_attempt is null or p_attempt::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]' or
    p_decision is null or p_binding is null or p_reason is null then raise exception 'review unavailable'; end if;
 r:=lcm_review_queue.assess(p_id,p_mandate,p_actor,p_session,p_head,p_binding,p_decision,p_reason);
 insert into lcm_review_queue.receipts(attempt,submission_id,decision_id,mandate_id,binding,decision,reason_code)
 values(p_attempt,p_id,(r->>'decisionId')::uuid,p_mandate,p_binding,p_decision,p_reason);
 return r||jsonb_build_object('attempt',p_attempt);
end $$;

-- A single read-only snapshot. Absence cannot establish that a concurrent writer rolled back.
create function lcm_review_queue.recover_receipt(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,
 p_head text,p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare snap jsonb; r jsonb;
begin
 if session_user<>'lcm_receipt_login' or current_setting('transaction_read_only')<>'on' or p_attempt is null
 then raise exception 'receipt unavailable'; end if;
 snap:=lcm_review_queue.review_snapshot(p_id,p_mandate,p_actor,p_session,p_head);
 select jsonb_build_object('state','confirmed','id',p_id,'attempt',p_attempt,
    'decisionId',d.decision_id,'decision',d.decision,'reasonCode',d.reason_code,'decidedAt',d.decided_at)
 into r from lcm_review_queue.receipts c
 join lcm_review_queue.decisions d on d.submission_id=c.submission_id and d.decision_id=c.decision_id
 join lcm_review_queue.mandates m on m.id=c.mandate_id and m.submission_id=c.submission_id
 where c.submission_id=p_id and c.attempt=p_attempt and c.mandate_id=p_mandate
   and c.binding=snap->>'binding' and d.reviewer_id=p_actor and d.reviewer_session=p_session
   and d.evidence_hash=m.evidence and d.decision=c.decision and d.reason_code=c.reason_code
   and d.decided_at>=m.granted_at and d.decided_at<m.expires_at and m.revoked_at is null;
 if found then return r; end if;
 if exists(select from lcm_review_queue.decisions where submission_id=p_id) then
   return jsonb_build_object('state','unmatched');
 end if;
 return jsonb_build_object('state','not_visible');
end $$;

-- History belongs to the technical issuer. No actor IDs, content, decision or session values.
create function lcm_review_queue.mandate_history(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if session_user<>'lcm_nomination_login' or current_setting('transaction_read_only')<>'on'
 then raise exception 'history unavailable'; end if;
 with recent as (
   select id,granted_at,expires_at,revoked_at from lcm_review_queue.mandates
   where submission_id=p_id and issued_by=session_user
   order by granted_at desc,id desc limit 51
 ), page as (select * from recent order by granted_at desc,id desc limit 50)
 select jsonb_build_object('truncated',(select count(*)>50 from recent),
   'items',coalesce(jsonb_agg(jsonb_build_object('mandate',id,'grantedAt',granted_at,
     'expiresAt',expires_at,'revokedAt',revoked_at,
     'state',case when revoked_at is not null then 'revoked'
                  when expires_at<=statement_timestamp() then 'expired' else 'active' end)
     order by granted_at desc,id desc),'[]'::jsonb)) into result from page;
 return result;
end $$;
revoke execute on function lcm_review_queue.assess(uuid,uuid,uuid,uuid,text,text,text,text) from lcm_assessment_login;
revoke all on function lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid),
 lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid),lcm_review_queue.mandate_history(uuid)
 from public,anon,authenticated,service_role,lcm_preview_login,lcm_preview_reader,lcm_assessment_login,lcm_nomination_login,lcm_receipt_login;
grant execute on function lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid) to lcm_assessment_login;
grant usage on schema lcm_review_queue to lcm_receipt_login;
grant execute on function lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid) to lcm_receipt_login;
grant execute on function lcm_review_queue.mandate_history(uuid) to lcm_nomination_login;
reset role;
