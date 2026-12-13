-- Disposable tests after both draft-storage tests. No real data.
update public.lcm_profiles set active=true,session_valid_after=now()-interval '1 day';
update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';
set session authorization lcm_journal_writer;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111'; s uuid:='22222222-2222-4222-8222-222222222222'; id uuid:='33333333-3333-4333-8333-333333333333'; b uuid:='44444444-4444-4444-8444-444444444444'; t uuid:='55555555-5555-4555-8555-555555555555'; k text; r jsonb;
begin
 foreach k in array array['lcm_admin_drafts','lcm_admission_drafts'] loop
  execute format('select %I.history($1,$2,$3)',k) into r using b,t,id;if r->>'status' is distinct from 'not_found' then raise exception 'cross actor history';end if;
  execute format('select %I.load_version($1,$2,$3,1)',k) into r using b,t,id;if r->>'status' is distinct from 'not_found' then raise exception 'cross actor historical read';end if;
  execute format('select %I.set_archived($1,$2,$3,2,0,true)',k) into r using b,t,id;if r->>'status' is distinct from 'not_found' then raise exception 'cross actor archive';end if;
  execute format('select %I.set_archived($1,$2,$3,2,0,true)',k) into r using a,s,id;if r->>'status' is distinct from 'changed' then raise exception 'archive failed';end if;
  execute format('select %I.list($1,$2)',k) into r using a,s;if jsonb_array_length(r->'drafts')<>0 then raise exception 'archived visible in active list';end if;
  execute format('select %I.history($1,$2,$3)',k) into r using a,s,id;if jsonb_array_length(r->'versions')<>2 or jsonb_array_length(r->'events')<>1 then raise exception 'lost history';end if;
  execute format('select %I.set_archived($1,$2,$3,2,1,false)',k) into r using a,s,id;if r->>'status' is distinct from 'changed' then raise exception 'reactivate failed';end if;
  execute format('select %I.set_archived($1,$2,$3,2,0,true)',k) into r using a,s,id;if r->>'status' is distinct from 'conflict' then raise exception 'stale archive accepted';end if;
  begin execute format('select 1 from %I.lifecycle_events',k);raise exception 'direct audit read';exception when insufficient_privilege then null;end;
 end loop;
end $$;
reset session authorization;
update public.lcm_profiles set active=false;
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_admin_drafts.history('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'status' is distinct from 'forbidden' then raise exception 'revoked history';end if;
end $$;
reset session authorization;
