-- Local candidate only. Install after transactional-reservation-candidate.sql.
-- Drafts are NOT execution intents. No journal transitions or GitHub effects.
begin;
create schema lcm_admission_drafts;
revoke all on schema lcm_admission_drafts from public,anon,authenticated,service_role;
grant usage on schema lcm_admission_drafts to lcm_journal_writer;
create table lcm_admission_drafts.drafts(
 actor_id uuid not null, draft_id uuid not null,
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 student_digest text not null check(student_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 archived boolean not null default false,
 lifecycle_revision integer not null default 0 check(lifecycle_revision between 0 and 1000),
 primary key(actor_id,draft_id)
);
create table lcm_admission_drafts.versions(
 actor_id uuid not null,draft_id uuid not null,
 version integer not null check(version between 1 and 100),
 session_id uuid not null,
 content text not null check(octet_length(content) between 1 and 65536),
 content_digest text not null check(content_digest=encode(sha256(convert_to(content,'UTF8')),'hex')),
 saved_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,draft_id,version),
 foreign key(actor_id,draft_id) references lcm_admission_drafts.drafts(actor_id,draft_id)
);
alter table lcm_admission_drafts.drafts enable row level security;
alter table lcm_admission_drafts.versions enable row level security;
revoke all on all tables in schema lcm_admission_drafts from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
-- Trusted server role only. Reuse the existing transactional session lock.
create function lcm_admission_drafts.save(p_actor uuid,p_session uuid,p_id uuid,p_expected integer,p_base text,p_student text,p_content text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d lcm_admission_drafts.drafts%rowtype; v integer; stamp timestamptz;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 if p_id is null or p_expected is null or p_expected not between 0 and 99 or p_base is null or p_base !~ '^[a-f0-9]{40}$' or p_student is null or p_student !~ '^[a-f0-9]{64}$' or p_content is null or octet_length(p_content) not between 1 and 65536 or p_digest is distinct from encode(sha256(convert_to(p_content,'UTF8')),'hex') then return jsonb_build_object('status','invalid'); end if;
 -- Serialize all draft saves for one actor, including quota and first insertion.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-admission-drafts:'||p_actor::text,0));
 select * into d from lcm_admission_drafts.drafts where actor_id=p_actor and draft_id=p_id;
 if not found then
  if p_expected<>0 then return jsonb_build_object('status','conflict'); end if;
  if (select count(*) from lcm_admission_drafts.drafts where actor_id=p_actor)>=50 then return jsonb_build_object('status','limit'); end if;
  insert into lcm_admission_drafts.drafts(actor_id,draft_id,base_sha,student_digest) values(p_actor,p_id,p_base,p_student);
  v:=0;
 else
  if d.archived then return jsonb_build_object('status','archived'); end if;
  if d.base_sha<>p_base or d.student_digest<>p_student then return jsonb_build_object('status','conflict'); end if;
  select max(version) into v from lcm_admission_drafts.versions where actor_id=p_actor and draft_id=p_id;
 end if;
 if v is distinct from p_expected then return jsonb_build_object('status','conflict'); end if;
 insert into lcm_admission_drafts.versions(actor_id,draft_id,version,session_id,content,content_digest)
 values(p_actor,p_id,v+1,p_session,p_content,p_digest) returning saved_at into stamp;
 return jsonb_build_object('status','saved','id',p_id,'version',v+1,'baseSha',p_base,'studentDigest',p_student,'contentDigest',p_digest,'savedAt',stamp);
end $$;
create function lcm_admission_drafts.load(p_actor uuid,p_session uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select jsonb_build_object('status','found','id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'studentDigest',d.student_digest,'contentDigest',v.content_digest,'savedAt',v.saved_at,'content',v.content) into r
 from lcm_admission_drafts.drafts d join lcm_admission_drafts.versions v using(actor_id,draft_id)
 where d.actor_id=p_actor and d.draft_id=p_id and not d.archived order by v.version desc limit 1;
 return coalesce(r,jsonb_build_object('status','not_found'));
end $$;
create function lcm_admission_drafts.list(p_actor uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'studentDigest',d.student_digest,'contentDigest',v.content_digest,'savedAt',v.saved_at) order by v.saved_at desc,d.draft_id),'[]'::jsonb) into r
 from lcm_admission_drafts.drafts d cross join lateral(select version,content_digest,saved_at from lcm_admission_drafts.versions where actor_id=d.actor_id and draft_id=d.draft_id order by version desc limit 1) v where d.actor_id=p_actor and not d.archived;
 return jsonb_build_object('status','listed','drafts',r);
end $$;
revoke all on function lcm_admission_drafts.save(uuid,uuid,uuid,integer,text,text,text,text),lcm_admission_drafts.load(uuid,uuid,uuid),lcm_admission_drafts.list(uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_admission_drafts.save(uuid,uuid,uuid,integer,text,text,text,text),lcm_admission_drafts.load(uuid,uuid,uuid),lcm_admission_drafts.list(uuid,uuid) to lcm_journal_writer;

-- Append-only lifecycle audit; archiving does not release quotas or delete versions.
create table lcm_admission_drafts.lifecycle_events(
 actor_id uuid not null,draft_id uuid not null,revision integer not null check(revision between 1 and 1000),
 session_id uuid not null,version integer not null,archived boolean not null,
 changed_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,draft_id,revision),
 foreign key(actor_id,draft_id,version) references lcm_admission_drafts.versions(actor_id,draft_id,version)
);
alter table lcm_admission_drafts.lifecycle_events enable row level security;
revoke all on lcm_admission_drafts.lifecycle_events from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
create function lcm_admission_drafts.catalog(p_actor uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.draft_id,'baseSha',d.base_sha,'studentDigest',d.student_digest,'version',v.version,'savedAt',v.saved_at,'contentDigest',v.content_digest,'archived',d.archived,'lifecycleRevision',d.lifecycle_revision) order by v.saved_at desc,d.draft_id),'[]'::jsonb) into r
 from lcm_admission_drafts.drafts d cross join lateral(select version,saved_at,content_digest from lcm_admission_drafts.versions where actor_id=d.actor_id and draft_id=d.draft_id order by version desc limit 1) v where d.actor_id=p_actor;
 return jsonb_build_object('status','listed','drafts',r);
end $$;
create function lcm_admission_drafts.history(p_actor uuid,p_session uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select jsonb_build_object('status','found','id',d.draft_id,'baseSha',d.base_sha,'studentDigest',d.student_digest,'archived',d.archived,'lifecycleRevision',d.lifecycle_revision,
 'versions',(select jsonb_agg(jsonb_build_object('version',v.version,'savedAt',v.saved_at,'contentDigest',v.content_digest) order by v.version desc) from lcm_admission_drafts.versions v where v.actor_id=d.actor_id and v.draft_id=d.draft_id),
 'events',(select coalesce(jsonb_agg(jsonb_build_object('revision',e.revision,'version',e.version,'archived',e.archived,'changedAt',e.changed_at) order by e.revision desc),'[]'::jsonb) from lcm_admission_drafts.lifecycle_events e where e.actor_id=d.actor_id and e.draft_id=d.draft_id)) into r
 from lcm_admission_drafts.drafts d where d.actor_id=p_actor and d.draft_id=p_id;
 return coalesce(r,jsonb_build_object('status','not_found'));
end $$;
create function lcm_admission_drafts.load_version(p_actor uuid,p_session uuid,p_id uuid,p_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 select jsonb_build_object('status','found','id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'studentDigest',d.student_digest,'contentDigest',v.content_digest,'savedAt',v.saved_at,'content',v.content) into r
 from lcm_admission_drafts.drafts d join lcm_admission_drafts.versions v using(actor_id,draft_id) where d.actor_id=p_actor and d.draft_id=p_id and v.version=p_version;
 return coalesce(r,jsonb_build_object('status','not_found'));
end $$;
create function lcm_admission_drafts.set_archived(p_actor uuid,p_session uuid,p_id uuid,p_version integer,p_revision integer,p_archived boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d lcm_admission_drafts.drafts%rowtype; v integer; n integer;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 if p_id is null or p_version is null or p_version not between 1 and 100 or p_revision is null or p_revision not between 0 and 1000 or p_archived is null then return jsonb_build_object('status','invalid'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-admission-drafts:'||p_actor::text,0));
 select * into d from lcm_admission_drafts.drafts where actor_id=p_actor and draft_id=p_id;
 if not found then return jsonb_build_object('status','not_found'); end if;
 select max(version) into v from lcm_admission_drafts.versions where actor_id=p_actor and draft_id=p_id;
 if v is distinct from p_version or d.lifecycle_revision<>p_revision then return jsonb_build_object('status','conflict'); end if;
 if d.archived=p_archived then return jsonb_build_object('status','unchanged','id',p_id,'version',v,'lifecycleRevision',d.lifecycle_revision,'archived',d.archived); end if;
 if d.lifecycle_revision>=1000 then return jsonb_build_object('status','limit'); end if;
 n:=d.lifecycle_revision+1;
 update lcm_admission_drafts.drafts set archived=p_archived,lifecycle_revision=n where actor_id=p_actor and draft_id=p_id;
 insert into lcm_admission_drafts.lifecycle_events(actor_id,draft_id,revision,session_id,version,archived) values(p_actor,p_id,n,p_session,v,p_archived);
 return jsonb_build_object('status','changed','id',p_id,'version',v,'lifecycleRevision',n,'archived',p_archived);
end $$;
revoke all on function lcm_admission_drafts.catalog(uuid,uuid),lcm_admission_drafts.history(uuid,uuid,uuid),lcm_admission_drafts.load_version(uuid,uuid,uuid,integer),lcm_admission_drafts.set_archived(uuid,uuid,uuid,integer,integer,boolean) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_admission_drafts.catalog(uuid,uuid),lcm_admission_drafts.history(uuid,uuid,uuid),lcm_admission_drafts.load_version(uuid,uuid,uuid,integer),lcm_admission_drafts.set_archived(uuid,uuid,uuid,integer,integer,boolean) to lcm_journal_writer;
commit;
