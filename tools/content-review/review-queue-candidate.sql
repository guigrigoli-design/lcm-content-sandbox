-- Local-only candidate. Apply after both draft lifecycle schemas.
begin;
create schema lcm_review_queue;
revoke all on schema lcm_review_queue from public,anon,authenticated,service_role;
grant usage on schema lcm_review_queue to lcm_journal_writer;
-- Reviewer assignments are provisioned by the trusted migration owner, not the author.
create table lcm_review_queue.assignments(
 author_id uuid primary key, reviewer_id uuid not null check(author_id<>reviewer_id),
 active boolean not null default true
);
create table lcm_review_queue.submissions(
 id uuid primary key, kind text not null check(kind in ('editorial','admission')),
 author_id uuid not null, reviewer_id uuid not null check(author_id<>reviewer_id),
 author_session uuid not null, draft_id uuid not null,
 version integer not null check(version between 1 and 100),
 lifecycle_revision integer not null check(lifecycle_revision between 0 and 1000),
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 content_digest text not null check(content_digest ~ '^[a-f0-9]{64}$'),
 submitted_at timestamptz not null default clock_timestamp(),
 unique(kind,author_id,draft_id,version)
);
alter table lcm_review_queue.assignments enable row level security;
alter table lcm_review_queue.submissions enable row level security;
revoke all on all tables in schema lcm_review_queue from public,anon,authenticated,service_role,lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
create function lcm_review_queue.submit(p_actor uuid,p_session uuid,p_id uuid,p_kind text,p_draft uuid,p_version integer,p_revision integer,p_base text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare reviewer uuid; d record; v integer; h text; stamp timestamptz;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden');end if;
 if p_id is null or p_draft is null or p_kind is null or p_kind not in ('editorial','admission') or p_version is null or p_version not between 1 and 100 or p_revision is null or p_revision not between 0 and 1000 or p_base is null or p_base !~ '^[a-f0-9]{40}$' or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalid');end if;
 select reviewer_id into reviewer from lcm_review_queue.assignments where author_id=p_actor and active for share;
 if reviewer is null or reviewer=p_actor then return jsonb_build_object('status','reviewer_required');end if;
 if p_kind='editorial' then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-drafts:'||p_actor::text,0));
  select archived,lifecycle_revision,base_sha into d from lcm_admin_drafts.drafts where actor_id=p_actor and draft_id=p_draft;
  if not found then return jsonb_build_object('status','not_found');end if;
  select version,content_digest into v,h from lcm_admin_drafts.versions where actor_id=p_actor and draft_id=p_draft order by version desc limit 1;
 else
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-admission-drafts:'||p_actor::text,0));
  select archived,lifecycle_revision,base_sha into d from lcm_admission_drafts.drafts where actor_id=p_actor and draft_id=p_draft;
  if not found then return jsonb_build_object('status','not_found');end if;
  select version,content_digest into v,h from lcm_admission_drafts.versions where actor_id=p_actor and draft_id=p_draft order by version desc limit 1;
 end if;
 if d.archived or d.lifecycle_revision<>p_revision or d.base_sha<>p_base or v is distinct from p_version or h is distinct from p_digest then return jsonb_build_object('status','conflict');end if;
 -- No execution reservation, no external effects. Never silently replace a submitted version.
 insert into lcm_review_queue.submissions(id,kind,author_id,reviewer_id,author_session,draft_id,version,lifecycle_revision,base_sha,content_digest)
 values(p_id,p_kind,p_actor,reviewer,p_session,p_draft,p_version,p_revision,p_base,p_digest)
 on conflict do nothing returning submitted_at into stamp;
 if not found then return jsonb_build_object('status','duplicate');end if;
 return jsonb_build_object('status','submitted','id',p_id,'kind',p_kind,'draftId',p_draft,'version',p_version,'lifecycleRevision',p_revision,'baseSha',p_base,'contentDigest',p_digest,'reviewerId',reviewer,'submittedAt',stamp);
end $$;
create function lcm_review_queue.list(p_actor uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege;end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden');end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'kind',s.kind,'draftId',s.draft_id,'version',s.version,'lifecycleRevision',s.lifecycle_revision,'baseSha',s.base_sha,'contentDigest',s.content_digest,'reviewerId',s.reviewer_id,'submittedAt',s.submitted_at,'relationship',case when s.author_id=p_actor then 'author' else 'reviewer' end) order by s.submitted_at desc,s.id),'[]'::jsonb) into r
 from (select q.* from lcm_review_queue.submissions q where q.author_id=p_actor or (q.reviewer_id=p_actor and exists(select 1 from lcm_review_queue.assignments a where a.author_id=q.author_id and a.reviewer_id=p_actor and a.active)) order by q.submitted_at desc,q.id limit 100) s;
 return jsonb_build_object('status','listed','submissions',r);
end $$;
create function lcm_review_queue.inspect(p_actor uuid,p_session uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q lcm_review_queue.submissions%rowtype; payload jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege;end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden');end if;
 select * into q from lcm_review_queue.submissions where id=p_id;
 if not found then return jsonb_build_object('status','not_found');end if;
 if q.author_id<>p_actor then
  if q.reviewer_id<>p_actor then return jsonb_build_object('status','not_found');end if;
  perform 1 from lcm_review_queue.assignments where author_id=q.author_id and reviewer_id=p_actor and active for share;
  if not found then return jsonb_build_object('status','not_found');end if;
 end if;
 if q.kind='editorial' then
  select jsonb_build_object('status','found','id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'path',d.path,'contentDigest',v.content_digest,'savedAt',v.saved_at,'content',v.content) into payload from lcm_admin_drafts.drafts d join lcm_admin_drafts.versions v using(actor_id,draft_id)
  where d.actor_id=q.author_id and d.draft_id=q.draft_id and v.version=q.version and d.base_sha=q.base_sha and v.content_digest=q.content_digest;
 else
  select jsonb_build_object('status','found','id',d.draft_id,'version',v.version,'baseSha',d.base_sha,'studentDigest',d.student_digest,'contentDigest',v.content_digest,'savedAt',v.saved_at,'content',v.content) into payload from lcm_admission_drafts.drafts d join lcm_admission_drafts.versions v using(actor_id,draft_id)
  where d.actor_id=q.author_id and d.draft_id=q.draft_id and v.version=q.version and d.base_sha=q.base_sha and v.content_digest=q.content_digest;
 end if;
 if payload is null then return jsonb_build_object('status','unconfirmed');end if;
 return jsonb_build_object('status','found','id',q.id,'kind',q.kind,'draftId',q.draft_id,'version',q.version,'lifecycleRevision',q.lifecycle_revision,'baseSha',q.base_sha,'contentDigest',q.content_digest,'reviewerId',q.reviewer_id,'submittedAt',q.submitted_at,'relationship',case when q.author_id=p_actor then 'author' else 'reviewer' end,'payload',payload);
end $$;
revoke all on function lcm_review_queue.submit(uuid,uuid,uuid,text,uuid,integer,integer,text,text),lcm_review_queue.list(uuid,uuid),lcm_review_queue.inspect(uuid,uuid,uuid) from public,anon,authenticated,service_role,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_review_queue.submit(uuid,uuid,uuid,text,uuid,integer,integer,text,text),lcm_review_queue.list(uuid,uuid),lcm_review_queue.inspect(uuid,uuid,uuid) to lcm_journal_writer;
commit;
