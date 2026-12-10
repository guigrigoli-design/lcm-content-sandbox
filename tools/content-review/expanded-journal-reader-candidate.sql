-- Candidate only. Apply solely to disposable PostgreSQL after journal-candidate.sql.
-- Requires independently provisioned lcm_journal_reader NOLOGIN role.
begin;
grant usage on schema lcm_expanded_execution to lcm_journal_reader;
revoke all on all tables in schema lcm_expanded_execution from lcm_journal_reader;
-- Actor ID required for candidate digest verification; no access to session_id, timestamps or any mutation capability.
grant select (digest,actor_id,base_sha,path,branch) on lcm_expanded_execution.reservations to lcm_journal_reader;
grant select (digest,seq,state,tree_sha,commit_sha,ref,pr_number) on lcm_expanded_execution.events to lcm_journal_reader;
create policy observer_reservations on lcm_expanded_execution.reservations for select to lcm_journal_reader using (true);
create policy observer_events on lcm_expanded_execution.events for select to lcm_journal_reader using (true);
commit;
