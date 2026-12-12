-- Candidate only. Apply solely to disposable PostgreSQL after journal-candidate.sql.
-- Requires independently provisioned lcm_journal_reader NOLOGIN role.
begin;
grant usage on schema lcm_ic_admission_execution to lcm_journal_reader;
revoke all on all tables in schema lcm_ic_admission_execution from lcm_journal_reader;
-- No access to actor_id, session_id or historical personal data, timestamps or any mutation capability.
grant select (digest,base_sha,file_digests,branch) on lcm_ic_admission_execution.reservations to lcm_journal_reader;
grant select (digest,seq,state,tree_sha,commit_sha,ref,pr_number) on lcm_ic_admission_execution.events to lcm_journal_reader;
create policy observer_reservations on lcm_ic_admission_execution.reservations for select to lcm_journal_reader using (true);
create policy observer_events on lcm_ic_admission_execution.events for select to lcm_journal_reader using (true);
commit;
