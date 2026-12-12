-- Disposable CI only. Restore the fixture revoked in tests/content-auth.sql.
update public.lcm_profiles set session_valid_after=now()-interval '1 day';
update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_content_reservation.reserve_intent(repeat('a',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('c',40),'data_intro.json') is distinct from false then raise exception 'missing policy allowed'; end if;
 begin perform lcm_expanded_intent.reserve(repeat('a',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('c',40),'data_intro.json'); raise exception 'legacy bypass'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
set session authorization lcm_content_authorizer;
do $$ begin
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222') is distinct from false then raise exception 'missing policy allowed in lookup'; end if;
 begin perform lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',86400,86400,false); raise exception 'legacy policy override'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
insert into lcm_content_reservation.policy values(true,3600,600,true);
set session authorization lcm_content_authorizer;
do $$ begin
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222') is distinct from true then raise exception 'valid lookup denied'; end if;
end $$;
reset session authorization;
set session authorization lcm_journal_writer;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111'; u uuid:='22222222-2222-4222-8222-222222222222'; d text:=repeat('a',64); b text:=repeat('c',40); m text:=repeat('b',64);
begin
 if lcm_content_reservation.reserve_intent(d,a,u,b,'data_intro.json') is distinct from true then raise exception 'valid intent denied'; end if;
 if lcm_content_reservation.reserve_intent(d,a,u,b,'data_intro.json') is distinct from false then raise exception 'duplicate accepted'; end if;
 if lcm_expanded_intent.record(d,'rehearsed',m) is distinct from true then raise exception 'rehearsal failed'; end if;
 if lcm_content_reservation.reserve_editorial(d,a,u,b,'data_intro.json','expanded-review/'||d,m) is distinct from true then raise exception 'valid editorial denied'; end if;
 if lcm_content_reservation.reserve_admission(repeat('9',64),a,u,b,'ic-admission/'||repeat('9',64),m,jsonb_build_object('student',jsonb_build_object('name','Synthetic'),'sourceIndex',0,'studentDigest',m,'admittedResearcher',jsonb_build_object('name','Synthetic','domain_id',2)),jsonb_build_object('data_ic.json',m,'data_researchers.json',m)) is distinct from true then raise exception 'valid admission denied'; end if;
 begin perform lcm_ic_admission.reserve_history(d,b,a,u,m,'{}'); raise exception 'history bypass'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
update public.lcm_profiles set active=false;
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_content_reservation.reserve_intent(repeat('8',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('c',40),'data_intro.json') is distinct from false then raise exception 'revocation ignored'; end if;
 if lcm_content_reservation.reserve_admission(repeat('8',64),'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',repeat('c',40),'ic-admission/'||repeat('8',64),repeat('b',64),'{}','{}') is distinct from false then raise exception 'revoked admission allowed'; end if;
end $$;
reset session authorization;
do $$ begin
 if exists(select 1 from lcm_ic_admission.history where digest=repeat('8',64)) then raise exception 'unauthorized history'; end if;
end $$;
