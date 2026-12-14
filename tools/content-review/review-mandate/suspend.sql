-- 03G.6E. Body for ONE installer-managed transaction. Disposable rehearsal only.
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
-- Run in the same transaction as 03G.6D suspension after draining both server pools.
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.nominate(uuid,uuid,uuid,uuid,text,integer),
 lcm_review_queue.release_preview(uuid,uuid,uuid,text),lcm_review_queue.withdraw(uuid,uuid) from lcm_nomination_login;
revoke execute on function lcm_review_queue.assess(uuid,uuid,uuid,uuid,text,text,text,text) from lcm_assessment_login;
revoke usage on schema lcm_review_queue from lcm_nomination_login,lcm_assessment_login;
reset role;
drop policy lcm_pending_review_participants on public.lcm_profiles;
