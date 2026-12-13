-- Local candidate only. Install after transactional-reservation-candidate.sql.
-- Drafts are NOT execution intents. No journal transitions or GitHub effects.
begin;
create schema lcm_admin_drafts;
revoke all on schema lcm_admin_drafts from public,anon,authenticated,service_role;
grant usage on schema lcm_admin_drafts to lcm_journal_writer;
create table lcm_admin_drafts.drafts(
 actor_id uuid not null, draft_id uuid not null,
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 path text not null check(path in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,draft_id)
);
create table lcm_admin_drafts.versions(
 actor_id uuid not null,draft_id uuid not null,
 version integer not null check(version between 1 and 100),
 session_id uuid not null,
 content text not null check(octet_length(content) between 1 and 250000),
 content_digest text not null check(content_digest=encode(sha256(convert_to(content,'UTF8')),'hex')),
 saved_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,draft_id,version),
 foreign key(actor_id,draft_id) references lcm_admin_drafts.drafts(actor_id,draft_id)
);
alter table lcm_admin_drafts.drafts enable row level security;
alter table lcm_admin_drafts.versions enable row level security;
revoke all on all tables in schema lcm_admin_drafts from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
-- Trusted server role only. Reuse the existing transactional session lock.
create function lcm_admin_drafts.save(p_actor uuid,p_session uuid,p_id uuid,p_expected integer,p_base text,p_path text,p_content text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d lcm_admin_drafts.drafts%rowtype; v integer; stamp timestamptz;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 if p_id is null or p_expected is null or p_expected not between 0 and 99 or p_base is null or p_base !~ '^[a-f0-9]{40}$' or p_path is null or p_path not in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json') or p_content is null or octet_length(p_content) not between 1 and 250000 or p_digest is distinct from encode(sha256(convert_to(p_content,'UTF8')),'hex') then return jsonb_build_object('status','invalid'); end if;
 -- Serialize all draft saves for one actor, including quota and first insertion.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-drafts:'||p_actor::text,0));
 select * into d from lcm_admin_drafts.drafts where actor_id=p_actor and draft_id=p_id;
 if not found then
  if p_expected<>0 then return jsonb_build_object('status','conflict'); end if;
  if (select count(*) from lcm_admin_drafts.drafts where actor_id=p_actor)>=50 then return jsonb_build_object('status','limit'); end if;
  insert into lcm_admin_drafts.drafts(actor_id,draft_id,base_sha,path) values(p_actor,p_id,p_base,p_path);
  v:=0;
 else
  if d.base_sha<>p_base or d.path<>p_path then return jsonb_build_object('status','conflict'); end if;
  select max(version) into v from lcm_admin_drafts.versions where actor_id=p_actor and draft_id=p_id;
 end if;
 if v is distinct from p_expected then return jsonb_build_object('status','conflict'); end if;
 insert into lcm_admin_drafts.versions(actor_id,draft_id,version,session_id,content,content_digest)
 values(p_actor,p_id,v+1,p_session,p_content,p_digest) returning saved_at into stamp;
 return jsonb_build_object('status','saved','id',p_id,'version',v+1,'baseSha',p_base,'path',p_path,'contentDigest',p_digest,'savedAt',stamp);
end $$;
create function lcm_admin_drafts.load(p_actor uuid,p_session uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select jsonb_build_object('status','found','id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'path',d.path,'contentDigest',v.content_digest,'savedAt',v.saved_at,'content',v.content) into r
 from lcm_admin_drafts.drafts d join lcm_admin_drafts.versions v using(actor_id,draft_id)
 where d.actor_id=p_actor and d.draft_id=p_id order by v.version desc limit 1;
 return coalesce(r,jsonb_build_object('status','not_found'));
end $$;
create function lcm_admin_drafts.list(p_actor uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'path',d.path,'contentDigest',v.content_digest,'savedAt',v.saved_at) order by v.saved_at desc,d.draft_id),'[]'::jsonb) into r
 from lcm_admin_drafts.drafts d cross join lateral(select version,content_digest,saved_at from lcm_admin_drafts.versions where actor_id=d.actor_id and draft_id=d.draft_id order by version desc limit 1) v where d.actor_id=p_actor;
 return jsonb_build_object('status','listed','drafts',r);
end $$;
revoke all on function lcm_admin_drafts.save(uuid,uuid,uuid,integer,text,text,text,text),lcm_admin_drafts.load(uuid,uuid,uuid),lcm_admin_drafts.list(uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_admin_drafts.save(uuid,uuid,uuid,integer,text,text,text,text),lcm_admin_drafts.load(uuid,uuid,uuid),lcm_admin_drafts.list(uuid,uuid) to lcm_journal_writer;
commit;
