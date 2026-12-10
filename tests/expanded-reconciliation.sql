-- Disposable database only.
set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('6',64); a uuid:='11111111-1111-4111-8111-111111111111'; s uuid:='22222222-2222-4222-8222-222222222222'; b text:=repeat('a',40); m text:=repeat('8',64);
begin
 if not lcm_expanded_intent.reserve(d,a,s,b,'data_intro.json') then raise exception 'intent'; end if;
 if not lcm_expanded_intent.record(d,'rehearsed',m) then raise exception 'rehearsal'; end if;
 if not lcm_expanded_execution.reserve(d,a,s,b,'data_intro.json','expanded-review/'||d,m) then raise exception 'execution'; end if;
 if not lcm_expanded_execution.record(d,'reconciliation_required_tree') then raise exception 'terminal'; end if;
end $$;
reset session authorization;
set session authorization lcm_journal_reader;
do $$ begin
 if not exists(select 1 from lcm_expanded_execution.reservations where digest=repeat('6',64) and actor_id='11111111-1111-4111-8111-111111111111') then raise exception 'reader'; end if;
 begin perform session_id from lcm_expanded_execution.reservations; raise exception 'session exposed'; exception when insufficient_privilege then null; end;
 begin delete from lcm_expanded_execution.events; raise exception 'write allowed'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
set session authorization lcm_journal_decider;
do $$ begin
 if not lcm_expanded_execution.record_human_decision('33333333-3333-4333-8333-333333333333',repeat('6',64),1,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','hold','ambiguous_effect','NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT',repeat('9',64),false,null,null,null) then raise exception 'decision'; end if;
 if lcm_expanded_execution.record_human_decision('33333333-3333-4333-8333-333333333333',repeat('6',64),1,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','hold','ambiguous_effect','NO_VISIBLE_REF_NOT_PROOF_OF_NO_EFFECT',repeat('9',64),false,null,null,null) then raise exception 'duplicate'; end if;
end $$;
reset session authorization;
