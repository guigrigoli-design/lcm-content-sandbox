-- Disposable local integration candidate only. Requires review-decisions-candidate.sql.
begin;
create table lcm_admin_drafts.recoveries(
 actor_id uuid not null,
 source_id uuid not null, source_version integer not null,
 source_revision integer not null, source_status text not null check(source_status in ('draft','pending','returned')),
 target_id uuid not null, target_version integer not null default 1 check(target_version=1),
 target_base text not null, target_digest text not null,
 comparison text not null check(comparison ~ '^[0-9a-f]{64}$'),
 selections jsonb not null,
 primary key(actor_id,target_id),
 foreign key(actor_id,source_id,source_version) references lcm_admin_drafts.versions(actor_id,draft_id,version),
 foreign key(actor_id,target_id,target_version) references lcm_admin_drafts.versions(actor_id,draft_id,version),
 unique(actor_id,source_id,source_version,target_base,target_digest),
 check(source_id<>target_id)
);
alter table lcm_admin_drafts.recoveries enable row level security;
revoke all on lcm_admin_drafts.recoveries from public,anon,authenticated,service_role,
 lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;

-- Only the trusted server computes the comparison, field choices and canonical output.
create function lcm_admin_drafts.recover(p_actor uuid,p_session uuid,p_id uuid,p_expected integer,
 p_base text,p_path text,p_content text,p_digest text,p_origin jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare src record; q lcm_review_queue.submissions%rowtype; d lcm_review_queue.decisions%rowtype;
 current_status text:='draft'; result jsonb; selected boolean:=false; item jsonb; parts text[];
 invalid constant jsonb:='{"status":"invalid"}'; conflict constant jsonb:='{"status":"conflict"}';
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 if p_expected is distinct from 0 or p_path not in ('data_ic.json','data_researchers.json')
    or jsonb_typeof(p_origin) is distinct from 'object'
    or jsonb_typeof(p_origin->'selections') is distinct from 'array'
    or (p_origin->>'comparison' ~ '^[0-9a-f]{64}$') is not true then return invalid; end if;
 for item in select value from jsonb_array_elements(p_origin->'selections') loop
   if jsonb_typeof(item)<>'string' then return invalid; end if;
   parts:=string_to_array(item #>> '{}','|');
   if cardinality(parts)<>6 or parts[1] not in ('ic.students','ic.coords','ic.docs','researchers')
      or (parts[1]='researchers')<>(p_path='data_researchers.json') or parts[2] !~ '^[1-9][0-9]{0,5}$'
      or parts[3] not in ('addition','name','title','year','date','link','join_date','role','bio','lattes','photo','domain_id')
      or parts[4] not in ('pt','en','es','-')
      or parts[5] not in ('compatible','conflict','identical','linked','duplicate','photo','identity','missing','ambiguous')
      or parts[6] not in ('apply','keep') then return invalid; end if;
   if parts[6]='apply' then
     if parts[5] not in ('compatible','conflict') then return invalid; end if;
     selected:=true;
   end if;
 end loop;
 if not selected then return invalid; end if;

 -- Same order as save, archive and submit. Lock any existing submission before reading its decision.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lcm-drafts:'||p_actor::text,0));
 select a.draft_id,a.lifecycle_revision,a.base_sha,v.version,v.content_digest into src
 from lcm_admin_drafts.drafts a join lcm_admin_drafts.versions v using(actor_id,draft_id)
 where a.actor_id=p_actor and a.draft_id::text=p_origin->>'id' and not a.archived
   and a.path=p_path and a.base_sha<>p_base order by v.version desc limit 1;
 if not found then return conflict; end if;
 select * into q from lcm_review_queue.submissions
 where kind='editorial' and author_id=p_actor and draft_id=src.draft_id and version=src.version for update;
 if found then
   if q.base_sha<>src.base_sha or q.content_digest<>src.content_digest or q.lifecycle_revision<>src.lifecycle_revision then return conflict; end if;
   select * into d from lcm_review_queue.decisions where submission_id=q.id;
   if found then
     if d.decision<>'return' or d.evidence_hash<>lcm_review_queue.evidence(q) then return conflict; end if;
     current_status:='returned';
   else current_status:='pending';
   end if;
 end if;
 if p_origin is distinct from jsonb_build_object('id',src.draft_id,'version',src.version,'baseSha',src.base_sha,
     'contentDigest',src.content_digest,'lifecycleRevision',src.lifecycle_revision,'status',current_status,
     'comparison',p_origin->>'comparison','selections',p_origin->'selections') then return conflict; end if;
 if exists(select 1 from lcm_admin_drafts.recoveries where actor_id=p_actor and source_id=src.draft_id
     and source_version=src.version and target_base=p_base and target_digest=p_digest)
 then return jsonb_build_object('status','duplicate'); end if;
 result:=lcm_admin_drafts.save(p_actor,p_session,p_id,0,p_base,p_path,p_content,p_digest);
 if result->>'status'='saved' then
   insert into lcm_admin_drafts.recoveries(actor_id,source_id,source_version,source_revision,source_status,
     target_id,target_base,target_digest,comparison,selections)
   values(p_actor,src.draft_id,src.version,src.lifecycle_revision,current_status,p_id,p_base,p_digest,
     p_origin->>'comparison',p_origin->'selections');
 end if;
 return result;
end $$;

-- Stable numbers for this author's append-only drafts. Never return IDs, session data or content.
create function lcm_admin_drafts.recovery_history(p_actor uuid,p_session uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not pg_catalog.pg_has_role(session_user,'lcm_journal_writer','MEMBER') then raise insufficient_privilege; end if;
 if lcm_content_reservation.lock_authorized(p_actor,p_session) is distinct from true then return jsonb_build_object('status','forbidden'); end if;
 with numbered as (
   select a.*,row_number() over(order by created_at,draft_id) as num
   from lcm_admin_drafts.drafts a where a.actor_id=p_actor
 ), timelines as (
   select n.draft_id,n.num,n.path,n.created_at,jsonb_agg(jsonb_build_object(
     'version',v.version,'saved',v.saved_at,'reason',d.reason_code,'decided',d.decided_at,
     'status',case when q.id is null then 'draft'
       when q.content_digest<>v.content_digest or q.base_sha<>n.base_sha then 'unverified'
       when d.submission_id is null then 'pending'
       when d.evidence_hash<>lcm_review_queue.evidence(q) or d.reviewer_id<>q.reviewer_id then 'unverified'
       when d.decision='approve' then 'approved' when d.decision='return' then 'returned' else 'rejected' end)
     order by v.version) as versions
   from numbered n join lcm_admin_drafts.versions v using(actor_id,draft_id)
   left join lcm_review_queue.submissions q on q.kind='editorial' and q.author_id=n.actor_id and q.draft_id=n.draft_id and q.version=v.version
   left join lcm_review_queue.decisions d on d.submission_id=q.id
   group by n.draft_id,n.num,n.path,n.created_at
 )
 select coalesce(jsonb_agg(jsonb_build_object('path',s.path,'source',s.num,'version',r.source_version,
   'prior',r.source_status,'target',t.num,'created',t.created_at,'selections',r.selections,
   'sourceVersions',s.versions,'targetVersions',t.versions) order by t.num),'[]'::jsonb) into result
 from lcm_admin_drafts.recoveries r join timelines s on s.draft_id=r.source_id join timelines t on t.draft_id=r.target_id
 where r.actor_id=p_actor;
 return jsonb_build_object('status','listed','links',result);
end $$;
revoke all on function lcm_admin_drafts.recover(uuid,uuid,uuid,integer,text,text,text,text,jsonb),
 lcm_admin_drafts.recovery_history(uuid,uuid) from public,anon,authenticated,service_role,
 lcm_journal_writer,lcm_journal_reader,lcm_journal_decider,lcm_content_authorizer;
grant execute on function lcm_admin_drafts.recover(uuid,uuid,uuid,integer,text,text,text,text,jsonb),
 lcm_admin_drafts.recovery_history(uuid,uuid) to lcm_journal_writer;
commit;
