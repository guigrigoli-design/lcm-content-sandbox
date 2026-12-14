-- 03G.6E. Body for ONE installer-managed transaction. Disposable rehearsal only.
-- No changes to auth, role membership or recorded migration versions.
set local search_path = pg_catalog;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
do $gate$
begin
 if current_database()<>'lcm_local_increment'
    or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
    or not pg_try_advisory_xact_lock(306,614) then
   raise exception 'preview destination or transaction unavailable';
 end if;
end $gate$;
do $roles$
begin
 if (select count(*) from pg_roles where rolname in ('lcm_nomination_login','lcm_assessment_login')
  and rolcanlogin and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication))<>2
  or exists(select from pg_auth_members where member in ('lcm_nomination_login'::regrole,'lcm_assessment_login'::regrole))
  or not has_schema_privilege('lcm_preview_reader','lcm_review_queue','usage')
 then raise exception 'review prerequisites missing'; end if;
end $roles$;

set local role lcm_preview_owner;
create table lcm_review_queue.mandates(
 id uuid primary key default gen_random_uuid(),
 submission_id uuid not null references lcm_review_queue.submissions(id),
 author_id uuid not null, reviewer_id uuid not null check(author_id<>reviewer_id),
 author_session uuid not null, reviewer_session uuid not null check(author_session<>reviewer_session),
 path text not null check(path in ('data_news.json','data_events.json')),
 evidence text not null, granted_at timestamptz not null, expires_at timestamptz not null,
 revoked_at timestamptz, issued_by name not null default session_user, revoked_by name,
 check(expires_at>granted_at and isfinite(expires_at)),
 check((revoked_at is null)=(revoked_by is null))
);
create unique index one_current_mandate on lcm_review_queue.mandates(submission_id) where revoked_at is null;
alter table lcm_review_queue.mandates enable row level security;
revoke all on lcm_review_queue.mandates from public,anon,authenticated,service_role,
 lcm_preview_reader,lcm_preview_login,lcm_assessment_login,lcm_nomination_login;
reset role;
-- The preview policy depends on a decision. This one only permits the private
-- function owner to validate the two active participants before a decision.
create policy lcm_pending_review_participants on public.lcm_profiles for select to lcm_preview_owner
 using(active and exists(select 1 from lcm_review_queue.mandates m
   where user_id in (m.author_id,m.reviewer_id) and m.revoked_at is null
     and m.granted_at>session_valid_after and m.granted_at<=clock_timestamp()
     and m.expires_at>clock_timestamp()));

set local role lcm_preview_owner;
-- Internal only. Lock in a single order for issue, review, decision, release and revocation.
create function lcm_review_queue.lock_review(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare q lcm_review_queue.submissions%rowtype;
begin
 select * into strict q from lcm_review_queue.submissions where id=p_id for update;
 perform 1 from lcm_review_queue.mandates where submission_id=p_id and revoked_at is null for update;
 perform 1 from lcm_review_queue.assignments where author_id=q.author_id for share;
 perform 1 from lcm_admin_drafts.drafts where actor_id=q.author_id and draft_id=q.draft_id for update;
 perform 1 from lcm_admin_drafts.versions where actor_id=q.author_id and draft_id=q.draft_id and version=q.version for share;
 perform 1 from lcm_content_reservation.policy where singleton for share;
end $$;

-- Private check, evaluated AFTER lock acquisition, including after waits.
create function lcm_review_queue.review_snapshot(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text)
returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; stamp timestamptz:=clock_timestamp();
begin
 select jsonb_build_object('id',q.id,'path',m.path,'baseSha',q.base_sha,'version',q.version,
   'content',v.content,'contentDigest',v.content_digest,
   'binding',encode(sha256(convert_to(concat_ws('|','lcm-review-view-v1','guigrigoli-design/lcm-content-sandbox',
      m.id,m.evidence,m.path,m.author_id,m.author_session,m.reviewer_id,m.reviewer_session),'UTF8')),'hex'))
 into r from lcm_review_queue.submissions q
 join lcm_review_queue.mandates m on m.submission_id=q.id and m.id=p_mandate
 join lcm_review_queue.assignments a on a.author_id=q.author_id and a.reviewer_id=q.reviewer_id and a.active
 join lcm_admin_drafts.drafts d on d.actor_id=q.author_id and d.draft_id=q.draft_id
 join lcm_admin_drafts.versions v on v.actor_id=d.actor_id and v.draft_id=d.draft_id and v.version=q.version
 cross join lcm_content_reservation.policy p
 where q.id=p_id and q.kind='editorial' and p.singleton and m.revoked_at is null
   and m.granted_at<=stamp and stamp<m.expires_at
   and m.author_id=q.author_id and m.author_session=q.author_session
   and m.reviewer_id=q.reviewer_id and m.reviewer_id=p_actor and m.reviewer_session=p_session
   and q.author_id<>p_actor and m.evidence=lcm_review_queue.evidence(q)
   and q.base_sha=p_head and d.base_sha=p_head and m.path=d.path and not d.archived
   and d.lifecycle_revision=q.lifecycle_revision and q.content_digest=v.content_digest
   and not exists(select from lcm_admin_drafts.versions n
    where n.actor_id=d.actor_id and n.draft_id=d.draft_id and n.version>q.version)
   and lcm_content_reservation.valid_at(q.author_id,m.author_session,p.max_age,p.idle,p.single_session,stamp,true)
   and lcm_content_reservation.valid_at(p_actor,p_session,p.max_age,p.idle,p.single_session,stamp,false);
 if r is null then raise exception 'review unavailable'; end if;
 return r;
end $$;

create function lcm_review_queue.nominate(p_id uuid,p_author uuid,p_reviewer uuid,p_session uuid,p_head text,p_seconds integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare key_id uuid; stamp timestamptz;
begin
 if session_user<>'lcm_nomination_login' or p_seconds is null or p_seconds not between 1 and 3600
   or p_author=p_reviewer then raise exception 'review unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 stamp:=clock_timestamp();
 if exists(select from lcm_review_queue.decisions where submission_id=p_id)
   or exists(select from lcm_review_queue.mandates where submission_id=p_id and revoked_at is null)
   then raise exception 'review unavailable'; end if;
 insert into lcm_review_queue.mandates(submission_id,author_id,reviewer_id,author_session,reviewer_session,
    path,evidence,granted_at,expires_at)
 select q.id,q.author_id,q.reviewer_id,q.author_session,p_session,d.path,lcm_review_queue.evidence(q),
    stamp,stamp+make_interval(secs=>p_seconds)
 from lcm_review_queue.submissions q join lcm_admin_drafts.drafts d on d.actor_id=q.author_id and d.draft_id=q.draft_id
 where q.id=p_id and q.author_id=p_author and q.reviewer_id=p_reviewer returning id into key_id;
 perform lcm_review_queue.review_snapshot(p_id,key_id,p_reviewer,p_session,p_head);
 return key_id;
end $$;

create function lcm_review_queue.assess(p_id uuid,p_mandate uuid,p_actor uuid,p_session uuid,p_head text,
 p_binding text,p_decision text,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; did uuid:=gen_random_uuid();
begin
 if session_user<>'lcm_assessment_login' then raise exception 'review unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 if exists(select from lcm_review_queue.decisions where submission_id=p_id)
   then raise exception 'review unavailable'; end if;
 snapshot:=lcm_review_queue.review_snapshot(p_id,p_mandate,p_actor,p_session,p_head);
 if p_decision is null and p_reason is null and p_binding is null then return snapshot; end if;
 if p_binding is distinct from (snapshot->>'binding') or p_decision is null or p_reason is null or not (
    (p_decision='approve' and p_reason='verified_content') or
    (p_decision='return' and p_reason in ('changes_required','missing_evidence')) or
    (p_decision='reject' and p_reason in ('invalid_content','policy_conflict')))
   then raise exception 'review unavailable'; end if;
 insert into lcm_review_queue.decisions(submission_id,decision_id,reviewer_id,reviewer_session,evidence_hash,decision,reason_code)
 select p_id,did,p_actor,p_session,m.evidence,p_decision,p_reason from lcm_review_queue.mandates m
 where m.id=p_mandate and m.revoked_at is null and m.expires_at>clock_timestamp();
 if not found then raise exception 'review unavailable'; end if;
 return jsonb_build_object('id',p_id,'decisionId',did,'decision',p_decision,'reasonCode',p_reason);
end $$;

-- The independent issuer must explicitly release an approved preview.
create function lcm_review_queue.release_preview(p_id uuid,p_mandate uuid,p_decision uuid,p_head text)
returns boolean language plpgsql security definer set search_path='' as $$
declare m lcm_review_queue.mandates%rowtype;
begin
 if session_user<>'lcm_nomination_login' then raise exception 'review unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 select * into strict m from lcm_review_queue.mandates where id=p_mandate and submission_id=p_id;
 perform lcm_review_queue.review_snapshot(p_id,m.id,m.reviewer_id,m.reviewer_session,p_head);
 insert into lcm_review_queue.preview_permissions(submission_id,author_id,reviewer_id,decision_id,path,base_sha,granted_at,expires_at)
 select p_id,m.author_id,m.reviewer_id,d.decision_id,m.path,p_head,clock_timestamp(),m.expires_at
 from lcm_review_queue.decisions d where d.submission_id=p_id and d.decision_id=p_decision
  and d.reviewer_id=m.reviewer_id and d.reviewer_session=m.reviewer_session
  and d.evidence_hash=m.evidence and d.decision='approve' and d.reason_code='verified_content'
  and d.decided_at>=m.granted_at and m.expires_at>clock_timestamp();
 if not found then raise exception 'review unavailable'; end if;
 return true;
end $$;

create function lcm_review_queue.withdraw(p_id uuid,p_mandate uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;
begin
 if session_user<>'lcm_nomination_login' then raise exception 'review unavailable'; end if;
 perform lcm_review_queue.lock_review(p_id);
 stamp:=clock_timestamp();
 update lcm_review_queue.mandates set revoked_at=stamp,revoked_by=session_user
 where id=p_mandate and submission_id=p_id and revoked_at is null;
 if not found then raise exception 'review unavailable'; end if;
 update lcm_review_queue.preview_permissions set revoked_at=stamp where submission_id=p_id and revoked_at is null;
 return true;
end $$;

revoke all on function lcm_review_queue.lock_review(uuid),
 lcm_review_queue.review_snapshot(uuid,uuid,uuid,uuid,text),
 lcm_review_queue.nominate(uuid,uuid,uuid,uuid,text,integer),
 lcm_review_queue.assess(uuid,uuid,uuid,uuid,text,text,text,text),
 lcm_review_queue.release_preview(uuid,uuid,uuid,text),lcm_review_queue.withdraw(uuid,uuid)
 from public,anon,authenticated,service_role,lcm_preview_reader,lcm_preview_login,lcm_assessment_login,lcm_nomination_login;
grant usage on schema lcm_review_queue to lcm_nomination_login,lcm_assessment_login;
grant execute on function lcm_review_queue.nominate(uuid,uuid,uuid,uuid,text,integer),
 lcm_review_queue.release_preview(uuid,uuid,uuid,text),lcm_review_queue.withdraw(uuid,uuid) to lcm_nomination_login;
grant execute on function lcm_review_queue.assess(uuid,uuid,uuid,uuid,text,text,text,text) to lcm_assessment_login;
reset role;
