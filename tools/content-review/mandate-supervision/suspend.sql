-- Suspend the added read operation only; preserve all records.
set local search_path=pg_catalog;
do $gate$
begin
 if current_database()<>'lcm_local_increment'
   or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
   or not pg_try_advisory_xact_lock(306,614)
 then raise exception 'supervision destination unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.supervision_page(text,uuid,integer) from lcm_nomination_login;
reset role;
