\set ON_ERROR_STOP on
do $$
begin
 if has_table_privilege('lcm_journal_decider','lcm_review_journal.human_decisions','INSERT')
 or has_table_privilege('lcm_journal_decider','lcm_review_journal.human_decisions','UPDATE')
 or has_table_privilege('lcm_journal_decider','lcm_review_journal.human_decisions','DELETE')
 or has_table_privilege('lcm_journal_reader','lcm_review_journal.human_decisions','SELECT')
 or has_function_privilege('authenticated','lcm_review_journal.record_human_decision(uuid,text,integer,uuid,uuid,text,text,text,text,boolean,text,text,bigint)','EXECUTE')
 or has_function_privilege('lcm_journal_writer','lcm_review_journal.record_human_decision(uuid,text,integer,uuid,uuid,text,text,text,text,boolean,text,text,bigint)','EXECUTE')
 then raise exception 'Excess decision privileges'; end if;
end $$;
set session authorization lcm_journal_decider;
do $$
declare d text:=repeat('a',64); h text:=repeat('f',64); a uuid:='11111111-1111-4111-8111-111111111111'; s uuid:='22222222-2222-4222-8222-222222222222'; i uuid:='33333333-3333-4333-8333-333333333333';
begin
 if lcm_review_journal.record_human_decision(i,d,8,a,s,'refer_for_review','verified_draft','MATCHING_DRAFT_PR',h,false,repeat('d',40),repeat('c',40),42) is not false then raise exception 'stale seq accepted'; end if;
 if lcm_review_journal.record_human_decision(i,d,9,a,s,'refer_for_review','verified_draft','MATCHING_DRAFT_PR',h,false,repeat('d',40),repeat('c',40),42) is not true then raise exception 'decision not recorded'; end if;
 if lcm_review_journal.record_human_decision(i,d,9,a,s,'refer_for_review','verified_draft','MATCHING_DRAFT_PR',h,false,repeat('d',40),repeat('c',40),42) is not false then raise exception 'duplicate accepted'; end if;
 begin
  perform lcm_review_journal.record_human_decision('44444444-4444-4444-8444-444444444444',d,9,a,s,'refer_for_review','verified_draft','MATCHING_DRAFT_PR',h,true,repeat('d',40),repeat('c',40),42);
  raise exception 'drift accepted';
 exception when check_violation then null; end;
 begin
  update lcm_review_journal.human_decisions set decision='hold';
  raise exception 'history mutation allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
do $$
begin
 if (select count(*) from lcm_review_journal.human_decisions)<>1 or (select count(*) from lcm_review_journal.events where digest=repeat('a',64))<>10 then raise exception 'unexpected history'; end if;
end $$;
