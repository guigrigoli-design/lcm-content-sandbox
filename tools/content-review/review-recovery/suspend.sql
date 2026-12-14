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
-- Drain the three services first. Run together with 03G.6E and 03G.6D suspension.
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.assess_recorded(uuid,uuid,uuid,uuid,text,text,text,text,uuid) from lcm_assessment_login;
revoke execute on function lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid) from lcm_receipt_login;
revoke execute on function lcm_review_queue.mandate_history(uuid) from lcm_nomination_login;
revoke usage on schema lcm_review_queue from lcm_receipt_login;
reset role;
