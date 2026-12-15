-- 03G.6K: disposable rehearsal only, within installer-managed transaction.
set local search_path=pg_catalog;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $gate$
begin
 if current_database()<>'lcm_local_increment'
   or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
   or not pg_try_advisory_xact_lock(306,614) then
  raise exception 'queue destination unavailable';
 end if;
 if not exists(select from pg_roles where rolname='lcm_queue_login' and rolcanlogin
   and not (rolsuper or rolinherit or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication))
   or exists(select from pg_auth_members where member='lcm_queue_login'::regrole)
   or has_database_privilege('lcm_queue_login',current_database(),'CREATE')
   or has_schema_privilege('lcm_queue_login','public','CREATE')
   or exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname in ('auth','public','lcm_review_queue','lcm_admin_drafts','lcm_content_reservation')
       and c.relkind in ('r','p','v','m','f')
       and (has_any_column_privilege('lcm_queue_login',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
         or has_table_privilege('lcm_queue_login',c.oid,'DELETE,TRUNCATE,TRIGGER')))
   or to_regprocedure('lcm_review_queue.recover_receipt(uuid,uuid,uuid,uuid,text,uuid)') is null
 then raise exception 'queue prerequisites unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
-- Deliberately limited to currently valid editorial mandates. No RLS expansion.
-- Return metadata only, not draft content, evidence, decisions or receipt identifiers.
create function lcm_review_queue.scoped_queue(p_actor uuid,p_session uuid,p_role text,p_head text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; stamp timestamptz:=statement_timestamp();
begin
 if session_user<>'lcm_queue_login' or current_setting('transaction_read_only')<>'on'
   or p_actor is null or p_session is null or p_role is null or p_role not in ('author','reviewer')
   or p_head is null or p_head !~ '^[a-f0-9]{40}$'
 then raise exception 'queue unavailable'; end if;
 select coalesce(jsonb_agg(row_data order by id),'[]'::jsonb) into result
 from (
  select q.id,jsonb_build_object(
   'id',q.id,'authorId',q.author_id,'authorSession',q.author_session,
   'reviewerId',q.reviewer_id,'baseSha',q.base_sha,
   'kind',case d.path when 'data_news.json' then 'news' else 'events' end,
   'version',q.version,'title',case d.path when 'data_news.json' then 'Notícia' else 'Evento' end || ' — versão ' || q.version,
   'decided',exists(select from lcm_review_queue.decisions x where x.submission_id=q.id),
   'mandate',jsonb_build_object('id',m.id,'reviewerId',m.reviewer_id,'reviewerSession',m.reviewer_session,
    'grantedAt',floor(extract(epoch from m.granted_at)*1000)::bigint,
    'expiresAt',floor(extract(epoch from m.expires_at)*1000)::bigint,'revoked',false)
  ) as row_data
  from lcm_review_queue.submissions q
  join lcm_review_queue.mandates m on m.submission_id=q.id
  join lcm_review_queue.assignments a on a.author_id=q.author_id and a.reviewer_id=q.reviewer_id and a.active
  join lcm_admin_drafts.drafts d on d.actor_id=q.author_id and d.draft_id=q.draft_id
  join lcm_admin_drafts.versions v on v.actor_id=d.actor_id and v.draft_id=d.draft_id and v.version=q.version
  cross join lcm_content_reservation.policy p
  where p.singleton and q.kind='editorial' and q.base_sha=p_head and d.base_sha=p_head
   and ((p_role='author' and q.author_id=p_actor and q.author_session=p_session)
     or (p_role='reviewer' and m.reviewer_id=p_actor and m.reviewer_session=p_session))
   and m.author_id=q.author_id and m.author_session=q.author_session and m.reviewer_id=q.reviewer_id
   and m.revoked_at is null and m.granted_at<=stamp and stamp<m.expires_at
   and m.evidence=lcm_review_queue.evidence(q) and m.path=d.path and d.path in ('data_news.json','data_events.json')
   and not d.archived and d.lifecycle_revision=q.lifecycle_revision and v.content_digest=q.content_digest
   and not exists(select from lcm_admin_drafts.versions n where n.actor_id=d.actor_id
     and n.draft_id=d.draft_id and n.version>q.version)
   and lcm_content_reservation.valid_at(q.author_id,m.author_session,p.max_age,p.idle,p.single_session,stamp,true)
   and lcm_content_reservation.valid_at(q.reviewer_id,m.reviewer_session,p.max_age,p.idle,p.single_session,stamp,false)
  order by q.id limit 501
 ) scoped;
 if jsonb_array_length(result)>500 then raise exception 'queue unavailable'; end if;
 return jsonb_build_object('head',p_head,'rows',result);
end $$;
revoke all on function lcm_review_queue.scoped_queue(uuid,uuid,text,text)
 from public,anon,authenticated,service_role,lcm_preview_reader,lcm_preview_login,
 lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login;
grant usage on schema lcm_review_queue to lcm_queue_login;
grant execute on function lcm_review_queue.scoped_queue(uuid,uuid,text,text) to lcm_queue_login;
reset role;
