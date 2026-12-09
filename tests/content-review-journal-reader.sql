\set ON_ERROR_STOP on
-- Run after existing journal SQL test has seeded two reservations.
do $$
begin
 if has_schema_privilege('anon','lcm_review_journal','USAGE')
 or has_schema_privilege('authenticated','lcm_review_journal','USAGE')
 or has_schema_privilege('service_role','lcm_review_journal','USAGE')
 or has_column_privilege('lcm_journal_reader','lcm_review_journal.reservations','actor_id','SELECT')
 or has_column_privilege('lcm_journal_reader','lcm_review_journal.reservations','session_id','SELECT')
 or has_table_privilege('lcm_journal_reader','lcm_review_journal.events','INSERT')
 or has_table_privilege('lcm_journal_reader','lcm_review_journal.events','UPDATE')
 or has_table_privilege('lcm_journal_reader','lcm_review_journal.events','DELETE')
 or has_function_privilege('lcm_journal_reader','lcm_review_journal.reserve(text,uuid,uuid,text,text,text)','EXECUTE')
 or has_function_privilege('lcm_journal_reader','lcm_review_journal.record(text,text,text,text,text,bigint)','EXECUTE')
 then raise exception 'Excess observer privilege'; end if;
end $$;
set session authorization lcm_journal_reader;
do $$
declare latest_state text; latest_pr bigint; n integer;
begin
 select e.state,e.pr_number into latest_state,latest_pr
 from lcm_review_journal.reservations r cross join lateral
 (select seq,state,tree_sha,commit_sha,ref,pr_number from lcm_review_journal.events where digest=r.digest order by seq desc limit 1) e
 where r.digest=repeat('a',64);
 if latest_state is distinct from 'completed' or latest_pr is distinct from 42 then raise exception 'Reader snapshot mismatch'; end if;
 select count(digest) into n from lcm_review_journal.reservations where digest=repeat('f',64);
 if n<>0 then raise exception 'Unknown digest returned'; end if;
 begin
  perform actor_id from lcm_review_journal.reservations;
  raise exception 'Identity readable';
 exception when insufficient_privilege then null; end;
 begin
  update lcm_review_journal.events set state='completed' where digest=repeat('b',64);
  raise exception 'Observer mutation allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
