set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('4',64); s text:=repeat('b',64); a uuid:='11111111-1111-4111-8111-111111111111'; u uuid:='22222222-2222-4222-8222-222222222222'; b text:=repeat('c',40); e jsonb:=jsonb_build_object('student',jsonb_build_object('name','Aluno fictício'),'sourceIndex',0,'studentDigest',s,'admittedResearcher',jsonb_build_object('name','Aluno fictício','domain_id',2)); f jsonb:=jsonb_build_object('data_ic.json',repeat('d',64),'data_researchers.json',repeat('e',64));
begin
 begin
  perform lcm_ic_admission_execution.reserve(d,a,u,b,'ic-admission/'||d,s,e,'{}'::jsonb);
  raise exception 'invalid files accepted';
 exception when check_violation then null; end;
 if not lcm_ic_admission_execution.reserve(d,a,u,b,'ic-admission/'||d,s,e,f) then raise exception 'history rollback or reservation failed'; end if;
 if lcm_ic_admission_execution.reserve(d,a,u,b,'ic-admission/'||d,s,e,f) then raise exception 'duplicate'; end if;
 if not lcm_ic_admission_execution.record(d,'before_tree') then raise exception 'before tree'; end if;
 if not lcm_ic_admission_execution.record(d,'after_tree',repeat('a',40)) then raise exception 'after tree'; end if;
 if not lcm_ic_admission_execution.record(d,'reconciliation_required_commit',repeat('a',40)) then raise exception 'reconcile'; end if;
 if lcm_ic_admission_execution.record(d,'before_commit',repeat('a',40)) then raise exception 'retry'; end if;
end $$;
reset session authorization;
do $$ begin
 if not exists(select 1 from lcm_ic_admission.history where digest=repeat('4',64)) then raise exception 'history absent'; end if;
 if not exists(select 1 from lcm_ic_admission_execution.reservations where digest=repeat('4',64)) then raise exception 'reservation absent'; end if;
end $$;
