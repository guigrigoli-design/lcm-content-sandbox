-- Suspend only this reader, preserving all evidence.
set local search_path=pg_catalog;
do $gate$
begin
 if current_database()<>'lcm_local_increment'
  or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
  or not pg_try_advisory_xact_lock(306,614) then
  raise exception 'queue destination unavailable';
 end if;
end $gate$;
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.scoped_queue(uuid,uuid,text,text) from lcm_queue_login;
revoke usage on schema lcm_review_queue from lcm_queue_login;
reset role;
