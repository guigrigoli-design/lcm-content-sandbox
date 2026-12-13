-- Run after review-queue.sql in disposable CI only.
update public.lcm_profiles set active=true,session_valid_after=now()-interval '1 day';
update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';
update lcm_review_queue.assignments set active=true;
set session authorization lcm_journal_writer;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111';s uuid:='22222222-2222-4222-8222-222222222222';b uuid:='44444444-4444-4444-8444-444444444444';t uuid:='55555555-5555-4555-8555-555555555555';q uuid:='88888888-8888-4888-8888-888888888888';did uuid:='99999999-9999-4999-8999-999999999999';h text; r jsonb;
begin
 r:=lcm_review_queue.decision_status(b,t,q);if r->>'status' is distinct from 'pending' then raise exception 'pending missing';end if;h:=r->>'evidenceHash';
 if lcm_review_queue.record_decision(a,s,q,did,h,'approve','verified_content')->>'status' is distinct from 'forbidden' then raise exception 'author approved';end if;
 if lcm_review_queue.record_decision(b,t,q,did,repeat('0',64),'reject','invalid_content')->>'status' is distinct from 'conflict' then raise exception 'unbound evidence';end if;
 if lcm_review_queue.record_decision(b,t,q,did,h,'approve','invalid_content')->>'status' is distinct from 'invalid' then raise exception 'wrong reason';end if;
 if lcm_review_queue.record_decision(b,t,q,did,h,'reject','invalid_content')->>'status' is distinct from 'decided' then raise exception 'reject failed';end if;
 if lcm_review_queue.record_decision(b,t,q,did,h,'approve','verified_content')->>'status' is distinct from 'conflict' then raise exception 'decision overwritten';end if;
 if lcm_review_queue.decision_status(a,s,q)->>'decision' is distinct from 'reject' then raise exception 'author cannot consult decision';end if;
 begin perform 1 from lcm_review_queue.decisions;raise exception 'direct access';exception when insufficient_privilege then null;end;
end $$;
reset session authorization;
update lcm_review_queue.assignments set active=false;
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_review_queue.decision_status('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555','88888888-8888-4888-8888-888888888888')->>'status' is distinct from 'not_found' then raise exception 'withdrawn assignment';end if;
 if lcm_review_queue.record_decision('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555','88888888-8888-4888-8888-888888888888','99999999-9999-4999-8999-999999999999',repeat('0',64),'approve','verified_content')->>'status' is distinct from 'forbidden' then raise exception 'withdrawn reviewer can decide';end if;
end $$;
reset session authorization;
update public.lcm_profiles set active=false;
