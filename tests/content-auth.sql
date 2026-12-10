-- Run only after synthetic fixtures and candidate SQL.
set session authorization lcm_content_authorizer;
do $$ begin
 if not lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222') then raise exception 'valid session denied'; end if;
 if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333') then raise exception 'missing session allowed'; end if;
 begin perform * from public.lcm_profiles; raise exception 'direct profile access'; exception when insufficient_privilege then null; end;
end $$;
reset session authorization;
update public.lcm_profiles set session_valid_after=now();
set session authorization lcm_content_authorizer;
do $$ begin if lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222') then raise exception 'revoked session allowed'; end if; end $$;
reset session authorization;
set session authorization authenticated;
do $$ begin begin perform lcm_content_auth.check_session('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'); raise exception 'api role access'; exception when insufficient_privilege then null; end; end $$;
reset session authorization;
