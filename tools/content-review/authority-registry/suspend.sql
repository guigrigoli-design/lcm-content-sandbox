-- Disposable-only suspension: keep every record and revoke both technical entrypoints.
set local search_path=pg_catalog;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $gate$ begin
 if current_database()<>'lcm_local_increment' or inet_server_port() is distinct from 5432
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'authority destination unavailable'; end if;
end $gate$;
set local role lcm_registry_owner;
revoke execute on function lcm_identity_registry.read_links(uuid,uuid) from lcm_link_reader;
revoke execute on function lcm_identity_registry.read_grant(uuid,uuid,uuid,text,text,text,text,uuid,uuid) from lcm_grant_reader;
revoke usage on schema lcm_identity_registry from lcm_link_reader,lcm_grant_reader;
reset role;
