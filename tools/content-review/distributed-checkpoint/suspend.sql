-- 03G.6V. Disposable rehearsal only; one installer-managed transaction.
set local search_path = pg_catalog;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
do $gate$ begin
 if current_database()<>'lcm_local_increment'
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'checkpoint destination unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.distributed_view(uuid,uuid,uuid,uuid,text),
 lcm_review_queue.reserve_distributed(uuid,uuid,uuid,uuid,text,text,uuid),
 lcm_review_queue.claim_distributed(uuid,uuid,uuid,uuid,text,uuid,text,text,text),
 lcm_review_queue.record_distributed(uuid,uuid,uuid,uuid,text,uuid,text) from lcm_assessment_login;
revoke execute on function lcm_review_queue.distributed_status(uuid,uuid,uuid,uuid,text) from lcm_receipt_login;
-- Do not restore the legacy assessor grant. Evidence and claim fences remain.
reset role;
