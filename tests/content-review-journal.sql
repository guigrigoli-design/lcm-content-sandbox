\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. Execute as the test owner; exercise the restricted role.
do $$
begin
 if has_schema_privilege('anon','lcm_review_journal','USAGE')
 or has_schema_privilege('authenticated','lcm_review_journal','USAGE')
 or has_schema_privilege('service_role','lcm_review_journal','USAGE')
 or has_table_privilege('lcm_journal_writer','lcm_review_journal.events','INSERT')
 or has_table_privilege('lcm_journal_writer','lcm_review_journal.events','UPDATE')
 or has_table_privilege('lcm_journal_writer','lcm_review_journal.events','DELETE')
 or has_function_privilege('authenticated','lcm_review_journal.record(text,text,text,text,text,bigint)','EXECUTE')
 then raise exception 'Excess privilege'; end if;
end $$;
set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('a',64); d2 text:=repeat('b',64); t text:=repeat('c',40); c text:=repeat('d',40);
 r text:='refs/heads/content-review/'||d; u uuid:='11111111-1111-4111-8111-111111111111';
 s uuid:='22222222-2222-4222-8222-222222222222';
begin
 if lcm_review_journal.reserve(d,u,s,t,'data_news.json','content-review/'||d) is not true then raise exception 'reserve'; end if;
 if lcm_review_journal.reserve(d,u,s,t,'data_news.json','content-review/'||d) is not false then raise exception 'duplicate'; end if;
 if lcm_review_journal.record(d,'completed') is not false then raise exception 'skip'; end if;
 if lcm_review_journal.record(d,'before_tree') is not true then raise exception 'before tree'; end if;
 if lcm_review_journal.record(d,'after_tree') is not false then raise exception 'missing tree'; end if;
 if lcm_review_journal.record(d,'after_tree',t) is not true then raise exception 'tree'; end if;
 if lcm_review_journal.record(d,'before_commit',c) is not false then raise exception 'mutated tree'; end if;
 if lcm_review_journal.record(d,'before_commit',t) is not true then raise exception 'before commit'; end if;
 if lcm_review_journal.record(d,'after_commit',t,c) is not true then raise exception 'commit'; end if;
 if lcm_review_journal.record(d,'before_ref',t,c) is not true then raise exception 'before ref'; end if;
 if lcm_review_journal.record(d,'after_ref',t,c,r) is not true then raise exception 'ref'; end if;
 if lcm_review_journal.record(d,'before_pr',t,c,r) is not true then raise exception 'before pr'; end if;
 if lcm_review_journal.record(d,'after_pr',t,c,r,42) is not true then raise exception 'pr'; end if;
 if lcm_review_journal.record(d,'completed',t,c,r,42) is not true then raise exception 'complete'; end if;
 if lcm_review_journal.record(d,'reconciliation_required_complete',t,c,r,42) is not false then raise exception 'terminal'; end if;
 if lcm_review_journal.reserve(d2,u,s,t,'data_events.json','content-review/'||d2) is not true then raise exception 'reserve 2'; end if;
 if lcm_review_journal.record(d2,'before_tree') is not true then raise exception 'before tree 2'; end if;
 if lcm_review_journal.record(d2,'reconciliation_required_tree',t) is not true then raise exception 'reconcile'; end if;
 if lcm_review_journal.record(d2,'after_tree',t) is not false then raise exception 'reconcile terminal'; end if;
end $$;
reset session authorization;
do $$
begin
 if (select count(*) from lcm_review_journal.events where digest=repeat('a',64))<>10
 or (select count(*) from lcm_review_journal.events where digest=repeat('b',64))<>3
 then raise exception 'Unexpected journal length'; end if;
end $$;
