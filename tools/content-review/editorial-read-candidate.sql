-- 03G.6C. Candidate for a NEW disposable database only. Not an automatic migration.
-- Pre-provisioned private owner and reader. No fixture, login, secret or Auth change.
begin;
set local role lcm_preview_owner;
set local search_path = pg_catalog;

create schema lcm_content_reservation;
revoke all on schema lcm_content_reservation from public;
create table lcm_content_reservation.policy(
 singleton boolean primary key check(singleton is true),
 max_age integer not null check(max_age between 60 and 86400),
 idle integer not null check(idle between 60 and max_age),
 single_session boolean not null
);
alter table lcm_content_reservation.policy enable row level security;
revoke all on all tables in schema lcm_content_reservation from public, lcm_preview_reader;

create schema lcm_admin_drafts;
revoke all on schema lcm_admin_drafts from public;
create table lcm_admin_drafts.drafts(
 actor_id uuid not null, draft_id uuid not null,
 base_sha text not null check(base_sha ~ '^[a-f0-9]{40}$'),
 path text not null check(path in ('data_intro.json','data_news.json','data_events.json','data_domains.json','data_researchers.json','data_coordinators.json','data_emeriti.json','data_publications.json','data_theses.json','data_ic.json')),
 created_at timestamptz not null default clock_timestamp(),
 archived boolean not null default false,
 lifecycle_revision integer not null default 0 check(lifecycle_revision between 0 and 1000),
 primary key(actor_id,draft_id)
);
alter table lcm_admin_drafts.drafts enable row level security;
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
alter table lcm_admin_drafts.versions enable row level security;
revoke all on all tables in schema lcm_admin_drafts from public, lcm_preview_reader;

create schema lcm_review_queue;
revoke all on schema lcm_review_queue from public;
create table lcm_review_queue.assignments(
 author_id uuid primary key, reviewer_id uuid not null check(author_id<>reviewer_id),
 active boolean not null default true
);
alter table lcm_review_queue.assignments enable row level security;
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
alter table lcm_review_queue.submissions enable row level security;
create table lcm_review_queue.decisions(
 submission_id uuid primary key references lcm_review_queue.submissions(id),
 decision_id uuid not null unique,
 reviewer_id uuid not null, reviewer_session uuid not null,
 evidence_hash text not null check(evidence_hash ~ '^[a-f0-9]{64}$'),
 decision text not null,
 reason_code text not null,
 decided_at timestamptz not null default clock_timestamp(),
 check((decision='approve' and reason_code='verified_content') or
       (decision='reject' and reason_code in ('invalid_content','policy_conflict')) or
       (decision='return' and reason_code in ('changes_required','missing_evidence')))
);
alter table lcm_review_queue.decisions enable row level security;
revoke all on all tables in schema lcm_review_queue from public, lcm_preview_reader;

create function lcm_content_reservation.valid_at(p_user uuid,p_session uuid,p_max_age integer,p_idle integer,p_single_session boolean,v_now timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
 select (p_max_age between 60 and 86400 and p_idle between 60 and p_max_age and p_single_session is not null
 and exists(
 select 1 from public.lcm_profiles p
 join auth.users u on u.id=p.user_id
 join auth.sessions s on s.user_id=p.user_id
 where p.user_id=p_user and s.id=p_session and p.active is true
 and p.role='administrator' and s.aal::text='aal2'
 and s.created_at>p.session_valid_after
 and s.created_at<=v_now
 and s.created_at>v_now-pg_catalog.make_interval(secs=>p_max_age)
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)>=s.created_at
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)<=v_now
 and coalesce(s.refreshed_at at time zone 'UTC',s.created_at)>v_now-pg_catalog.make_interval(secs=>p_idle)
 and (not p_single_session or not exists(
  select 1 from auth.sessions other where other.user_id=p_user and other.id<>p_session
 ))
 and (s.not_after is null or s.not_after>v_now)
 and u.deleted_at is null and u.is_anonymous is false
 and (u.banned_until is null or u.banned_until<=v_now)
 )) is true;
$$;

create function lcm_review_queue.evidence(q lcm_review_queue.submissions)
returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(concat_ws('|','lcm-review-decision-v1',q.id,q.kind,q.draft_id,q.version,q.lifecycle_revision,q.base_sha,q.content_digest,q.reviewer_id),'UTF8')),'hex')
$$;

-- One snapshot replaces three writer-only reads. No locks, reservations or side effects.
create function lcm_review_queue.approved_preview(
  p_author uuid,p_author_session uuid,p_reviewer uuid,p_reviewer_session uuid,
  p_submission uuid,p_head text
) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'id',q.id,'authorId',q.author_id,'reviewerId',q.reviewer_id,'decisionId',d.decision_id,
   'path',r.path,'baseSha',q.base_sha,'content',v.content,
   'review',jsonb_build_object('kind',q.kind,'draftId',q.draft_id,'version',q.version,
     'lifecycleRevision',q.lifecycle_revision,'contentDigest',q.content_digest,
     'evidenceHash',d.evidence_hash,'reasonCode',d.reason_code))
 from lcm_review_queue.submissions q
 join lcm_review_queue.assignments a using(author_id,reviewer_id)
 join lcm_review_queue.decisions d on d.submission_id=q.id and d.reviewer_id=q.reviewer_id
 join lcm_admin_drafts.drafts r on r.actor_id=q.author_id and r.draft_id=q.draft_id
 join lcm_admin_drafts.versions v on v.actor_id=r.actor_id and v.draft_id=r.draft_id and v.version=q.version
 cross join lcm_content_reservation.policy p
 where pg_catalog.pg_has_role(session_user,'lcm_preview_reader','MEMBER')
   and current_setting('transaction_read_only')='on'
   and q.id=p_submission and q.author_id=p_author and q.reviewer_id=p_reviewer
   and p_author_session<>p_reviewer_session and a.active and p.singleton
   and q.kind='editorial' and r.path in ('data_news.json','data_events.json')
   and q.base_sha=p_head and r.base_sha=p_head and not r.archived
   and r.lifecycle_revision=q.lifecycle_revision and v.content_digest=q.content_digest
   and not exists(select 1 from lcm_admin_drafts.versions newer
     where newer.actor_id=r.actor_id and newer.draft_id=r.draft_id and newer.version>q.version)
   and d.decision='approve' and d.reason_code='verified_content'
   and d.evidence_hash=lcm_review_queue.evidence(q)
   and lcm_content_reservation.valid_at(p_author,p_author_session,p.max_age,p.idle,p.single_session,statement_timestamp())
   and lcm_content_reservation.valid_at(p_reviewer,p_reviewer_session,p.max_age,p.idle,p.single_session,statement_timestamp())
$$;
revoke all on all functions in schema lcm_content_reservation,lcm_review_queue from public,lcm_preview_reader;
grant usage on schema lcm_review_queue to lcm_preview_reader;
grant execute on function lcm_review_queue.approved_preview(uuid,uuid,uuid,uuid,uuid,text) to lcm_preview_reader;
commit;
