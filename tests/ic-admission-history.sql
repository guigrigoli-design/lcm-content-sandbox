set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('a',64); s text:=repeat('b',64); e jsonb:=jsonb_build_object('student',jsonb_build_object('name','Aluno fictício'),'sourceIndex',0,'studentDigest',s,'admittedResearcher',jsonb_build_object('name','Aluno fictício','domain_id',2));
begin
 if not lcm_ic_admission.reserve_history(d,repeat('c',40),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',s,e) then raise exception 'reserve'; end if;
 if lcm_ic_admission.reserve_history(d,repeat('c',40),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',s,e) then raise exception 'duplicate'; end if;
 begin perform evidence from lcm_ic_admission.history; raise exception 'direct read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
set session authorization authenticated;
do $$ begin
 begin perform evidence from lcm_ic_admission.history; raise exception 'public read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
