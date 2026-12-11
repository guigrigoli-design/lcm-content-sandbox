-- Run only after synthetic fixtures and candidate SQL.
set session authorization lcm_content_authorizer;
do $$ begin
 if not lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true) then raise exception 'valid session denied'; end if;
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333',3600,600,true) then raise exception 'missing session allowed'; end if;
 begin perform * from public.lcm_profiles; raise exception 'direct profile access'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
-- Age, idle timeout, refresh timestamp, single-session conservative exclusion.
update auth.sessions set created_at=now()-interval '2 hours',refreshed_at=(now()-interval '1 minute') at time zone 'UTC';
set session authorization lcm_content_authorizer;
do $$ begin if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true) is distinct from false then raise exception 'aged session allowed'; end if; end $$;
reset session authorization;
update auth.sessions set created_at=now()-interval '20 minutes',refreshed_at=null;
set session authorization lcm_content_authorizer;
do $$ begin if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true) is distinct from false then raise exception 'idle session allowed'; end if; end $$;
reset session authorization;
update auth.sessions set refreshed_at=(now()-interval '1 minute') at time zone 'UTC';
insert into auth.sessions values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aal1',now(),now()+interval '10 minutes',null);
set session authorization lcm_content_authorizer;
do $$ begin
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true) is distinct from false then raise exception 'competing session allowed'; end if;
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,false) is distinct from true then raise exception 'refreshed session denied'; end if;
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',0,600,false) is distinct from false then raise exception 'invalid policy allowed'; end if;
end $$;
reset session authorization;
delete from auth.sessions where id='33333333-3333-4333-8333-333333333333';
update public.lcm_profiles set session_valid_after=now();
set session authorization lcm_content_authorizer;
do $$ begin if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true) then raise exception 'revoked session allowed'; end if; end $$;
reset session authorization;
set session authorization authenticated;
do $$ begin begin perform lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',3600,600,true); raise exception 'api role access'; exception when insufficient_privilege then null; end; end $$;
reset session authorization;
