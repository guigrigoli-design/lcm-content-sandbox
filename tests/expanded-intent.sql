-- Disposable DB only.
set session authorization lcm_journal_writer;
do $$
declare d text:=repeat('d',64);
begin
 if not lcm_expanded_intent.reserve(d,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('a',40),'data_publications.json') then raise exception 'reserve'; end if;
 if lcm_expanded_intent.reserve(d,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('a',40),'data_publications.json') then raise exception 'duplicate'; end if;
 if not lcm_expanded_intent.record(d,'rehearsed',repeat('b',64)) then raise exception 'record'; end if;
 if lcm_expanded_intent.record(d,'rehearsed',repeat('c',64)) then raise exception 'duplicate event'; end if;
 if not lcm_expanded_intent.record(d,'inspection_required') then raise exception 'inspection'; end if;
 if lcm_expanded_intent.record(d,'rehearsed',repeat('b',64)) then raise exception 'terminal'; end if;
 begin
  perform lcm_expanded_intent.reserve(repeat('e',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('a',40),'package.json');
  raise exception 'allowlist failed';
 exception when check_violation then null; end;
 begin
  perform 1 from lcm_expanded_intent.reservations;
  raise exception 'direct access failed';
 exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
set session authorization authenticated;
do $$ begin
 begin
  perform lcm_expanded_intent.reserve(repeat('f',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('a',40),'data_intro.json');
  raise exception 'unauthorized';
 exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
