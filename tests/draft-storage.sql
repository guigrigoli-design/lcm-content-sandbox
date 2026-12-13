-- Disposable CI: requires transactional reservation fixtures and policy.
update public.lcm_profiles set active=true,session_valid_after=now()-interval '1 day';
update auth.sessions set created_at=now()-interval '1 minute',refreshed_at=null,not_after=now()+interval '10 minutes';
insert into auth.users values('44444444-4444-4444-8444-444444444444',null,false,null);
insert into auth.sessions values('55555555-5555-4555-8555-555555555555','44444444-4444-4444-8444-444444444444','aal2',now()-interval '1 minute',now()+interval '10 minutes',null);
insert into public.lcm_profiles values('44444444-4444-4444-8444-444444444444','administrator',true,now()-interval '1 day');
set session authorization lcm_journal_writer;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111'; s uuid:='22222222-2222-4222-8222-222222222222'; id uuid:='33333333-3333-4333-8333-333333333333'; b uuid:='44444444-4444-4444-8444-444444444444'; t uuid:='55555555-5555-4555-8555-555555555555'; c text:='{"synthetic":true}'; h text:=encode(sha256(convert_to(c,'UTF8')),'hex'); r jsonb;
begin
 r:=lcm_admin_drafts.save(a,s,id,0,repeat('c',40),'data_news.json',c,h);if r->>'status' is distinct from 'saved' then raise exception 'save denied';end if;
 if lcm_admin_drafts.save(a,s,id,0,repeat('c',40),'data_news.json',c,h)->>'status' is distinct from 'conflict' then raise exception 'lost update';end if;
 if lcm_admin_drafts.save(a,s,id,1,repeat('d',40),'data_news.json',c,h)->>'status' is distinct from 'conflict' then raise exception 'base changed';end if;
 if lcm_admin_drafts.save(a,s,id,1,repeat('c',40),'data_news.json',c,h)->>'status' is distinct from 'saved' then raise exception 'second version denied';end if;
 r:=lcm_admin_drafts.load(a,s,id);if r->>'content' is distinct from c or r->>'version' is distinct from '2' then raise exception 'recovery failed';end if;
 r:=lcm_admin_drafts.list(a,s);if jsonb_array_length(r->'drafts')<>1 or (r->'drafts'->0) ? 'content' then raise exception 'list failed';end if;
 if lcm_admin_drafts.load(b,t,id)->>'status' is distinct from 'not_found' then raise exception 'cross actor read';end if;
 if jsonb_array_length(lcm_admin_drafts.list(b,t)->'drafts')<>0 then raise exception 'cross actor list';end if;
 begin perform 1 from lcm_admin_drafts.versions;raise exception 'direct table access';exception when insufficient_privilege then null;end;
end $$;
reset session authorization;
update public.lcm_profiles set active=false where user_id='11111111-1111-4111-8111-111111111111';
set session authorization lcm_journal_writer;
do $$ begin
 if lcm_admin_drafts.load('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'status' is distinct from 'forbidden' then raise exception 'revoked read';end if;
end $$;
reset session authorization;
set session authorization authenticated;
do $$ begin
 begin perform lcm_admin_drafts.list('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');raise exception 'API role allowed';exception when insufficient_privilege then null;end;
end $$;
reset session authorization;
do $$ begin if (select count(*) from lcm_admin_drafts.versions)<>2 then raise exception 'history not retained';end if;end $$;

update public.lcm_profiles set active=false where user_id='44444444-4444-4444-8444-444444444444';
