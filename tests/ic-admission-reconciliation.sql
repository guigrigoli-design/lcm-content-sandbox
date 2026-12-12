set session authorization lcm_journal_reader;
do $$ begin
 if not exists(select 1 from lcm_ic_admission_execution.reservations where digest=repeat('4',64) and file_digests ? 'data_ic.json') then raise exception 'reader'; end if;
 begin perform session_id from lcm_ic_admission_execution.reservations; raise exception 'session exposed'; exception when insufficient_privilege then null; end;
 begin perform evidence from lcm_ic_admission.history; raise exception 'history exposed'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
set session authorization lcm_journal_decider;
do $$ begin
 if not lcm_ic_admission_execution.record_human_decision('44444444-4444-4444-8444-444444444444',repeat('4',64),3,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','hold','ambiguous_effect','NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT',repeat('9',64),false,null,null,null) then raise exception 'decision'; end if;
end $$;
reset session authorization;
