-- Disposable only, after draft lifecycle tests.
update public.lcm_profiles set active=true,session_valid_after=now()-interval '1 day';
update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';
insert into lcm_review_queue.assignments values('11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444',true);
set session authorization lcm_journal_writer;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111';s uuid:='22222222-2222-4222-8222-222222222222';b uuid:='44444444-4444-4444-8444-444444444444';t uuid:='55555555-5555-4555-8555-555555555555';d uuid:='33333333-3333-4333-8333-333333333333';q uuid:='88888888-8888-4888-8888-888888888888';h text:=encode(sha256(convert_to('{"synthetic":true}','UTF8')),'hex');r jsonb;
begin
 if lcm_review_queue.submit(a,s,q,'editorial',d,2,0,repeat('c',40),h)->>'status' is distinct from 'conflict' then raise exception 'stale lifecycle';end if;
 if lcm_review_queue.submit(a,s,q,'editorial',d,2,2,repeat('c',40),h)->>'status' is distinct from 'submitted' then raise exception 'submission failed';end if;
 if lcm_review_queue.submit(a,s,q,'editorial',d,2,2,repeat('c',40),h)->>'status' is distinct from 'duplicate' then raise exception 'duplicate';end if;
 r:=lcm_review_queue.inspect(b,t,q);if r->>'relationship' is distinct from 'reviewer' or r->'payload'->>'content' is distinct from '{"synthetic":true}' then raise exception 'review denied';end if;
 if lcm_review_queue.submit(b,t,q,'editorial',d,2,2,repeat('c',40),h)->>'status' is distinct from 'reviewer_required' then raise exception 'unassigned author';end if;
 begin perform 1 from lcm_review_queue.submissions;raise exception 'direct access';exception when insufficient_privilege then null;end;
end $$;
reset session authorization;
update lcm_review_queue.assignments set active=false;
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_review_queue.inspect('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555','88888888-8888-4888-8888-888888888888')->>'status' is distinct from 'not_found' then raise exception 'withdrawn assignment still readable';end if;
end $$;
reset session authorization;
update public.lcm_profiles set active=false;
