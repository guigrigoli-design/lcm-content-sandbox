set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('7',64); a uuid:='11111111-1111-4111-8111-111111111111'; s uuid:='22222222-2222-4222-8222-222222222222'; b text:=repeat('a',40); m text:=repeat('8',64);
begin
 if lcm_expanded_execution.reserve(d,a,s,b,'data_intro.json','expanded-review/'||d,m) then raise exception 'missing rehearsal'; end if;
 if not lcm_expanded_intent.reserve(d,a,s,b,'data_intro.json') then raise exception 'intent reserve'; end if;
 if not lcm_expanded_intent.record(d,'rehearsed',m) then raise exception 'intent record'; end if;
 if lcm_expanded_execution.reserve(d,a,s,b,'data_intro.json','expanded-review/'||d,repeat('9',64)) then raise exception 'wrong manifest'; end if;
 if lcm_expanded_execution.reserve(d,a,'33333333-3333-4333-8333-333333333333',b,'data_intro.json','expanded-review/'||d,m) then raise exception 'wrong session'; end if;
 if not lcm_expanded_execution.reserve(d,a,s,b,'data_intro.json','expanded-review/'||d,m) then raise exception 'reserve'; end if;
 if lcm_expanded_execution.reserve(d,a,s,b,'data_intro.json','expanded-review/'||d,m) then raise exception 'duplicate'; end if;
 if not lcm_expanded_execution.record(d,'before_tree') then raise exception 'before tree'; end if;
 if not lcm_expanded_execution.record(d,'after_tree',repeat('b',40)) then raise exception 'after tree'; end if;
 if not lcm_expanded_execution.record(d,'reconciliation_required_commit',repeat('b',40)) then raise exception 'reconciliation'; end if;
 if lcm_expanded_execution.record(d,'before_commit',repeat('b',40)) then raise exception 'terminal'; end if;
end $$;
reset session authorization;
