-- Suspend only the added issuer operations, preserve lineage.
set local search_path=pg_catalog;
do $gate$
begin
 if current_database()<>'lcm_local_increment'
   or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
   or not pg_try_advisory_xact_lock(306,614)
 then raise exception 'continuity destination unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
revoke execute on function lcm_review_queue.renew_mandate(uuid,uuid,uuid,text,integer,text),
 lcm_review_queue.renewal_status(uuid,uuid) from lcm_nomination_login;
reset role;
