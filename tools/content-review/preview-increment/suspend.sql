-- 03G.6D. Body for ONE installer-managed transaction. Disposable rehearsal only.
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

-- Suspend access without deleting any decision, grant record or historical audit.
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.approved_preview(uuid,uuid,uuid,uuid,uuid,text) from lcm_preview_reader;
revoke usage on schema lcm_review_queue from lcm_preview_reader;
reset role;
drop policy lcm_preview_active_participants on public.lcm_profiles;
revoke select(user_id,role,active,session_valid_after) on public.lcm_profiles from lcm_preview_owner;
