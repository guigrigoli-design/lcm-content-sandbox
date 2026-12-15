-- 03G.6M. Disposable rehearsal only; one installer-managed transaction.
set local search_path=pg_catalog;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $gate$
begin
 if current_database()<>'lcm_local_increment'
   or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
   or not pg_try_advisory_xact_lock(306,614)
 then raise exception 'supervision destination unavailable'; end if;
 if not has_function_privilege('lcm_nomination_login','lcm_review_queue.nominate(uuid,uuid,uuid,uuid,text,integer)','EXECUTE')
   or to_regclass('lcm_review_queue.mandate_successions') is null
   or to_regclass('lcm_review_queue.receipts') is null
 then raise exception 'supervision prerequisites unavailable'; end if;
end $gate$;
set local role lcm_preview_owner;
-- Global editorial inventory for the technical issuer only; never a participant route.
-- Metadata only. No content, participant/session identifiers, decision/attempt IDs or tokens.
create function lcm_review_queue.supervision_page(p_head text,p_after uuid,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; more boolean; stamp timestamptz:=statement_timestamp();
begin
 if session_user<>'lcm_nomination_login' or current_setting('transaction_read_only')<>'on'
   or p_head is null or p_head !~ '^[a-f0-9]{40}$'
   or p_limit is null or p_limit not between 1 and 50
 then raise exception 'supervision unavailable'; end if;
 with candidates as (
  select q.* from lcm_review_queue.submissions q
  where q.kind='editorial' and (p_after is null or q.id>p_after)
  order by q.id limit p_limit+1
 ), page as (
  select * from candidates order by id limit p_limit
 ), projected as (
  select q.id,jsonb_build_object(
   'id',q.id,'version',q.version,
   'kind',case d.path when 'data_news.json' then 'news' when 'data_events.json' then 'events' else 'unknown' end,
   'mandate',m.id,
   'mandateState',case when m.id is null then 'unassigned'
     when m.revoked_at is not null then 'revoked'
     when m.expires_at<=stamp then 'expired'
     when m.granted_at>stamp then 'not_yet_valid'
     when not coalesce(
       a.active and m.author_id=q.author_id and m.author_session=q.author_session
       and m.reviewer_id=q.reviewer_id and m.evidence=lcm_review_queue.evidence(q)
       and m.path=d.path and d.path in ('data_news.json','data_events.json')
       and q.base_sha=p_head and d.base_sha=p_head and not d.archived
       and d.lifecycle_revision=q.lifecycle_revision and v.content_digest=q.content_digest
       and not exists(select from lcm_admin_drafts.versions n where n.actor_id=d.actor_id and n.draft_id=d.draft_id and n.version>q.version)
       and lcm_content_reservation.valid_at(q.author_id,m.author_session,p.max_age,p.idle,p.single_session,stamp,true)
       and lcm_content_reservation.valid_at(q.reviewer_id,m.reviewer_session,p.max_age,p.idle,p.single_session,stamp,false),false)
      then 'ineligible'
     when m.expires_at<=stamp+interval '120 seconds' then 'expiring'
     else 'active' end,
   'expiresAt',case when m.id is null then null else floor(extract(epoch from m.expires_at)*1000)::bigint end,
   'editorialState',case when dec.submission_id is null then 'undecided' else 'decided' end,
   'receiptState',case when rec.submission_id is not null then 'recorded'
     when dec.submission_id is not null then 'decision_without_receipt' else 'not_observed' end,
   'renewals',(select count(*)::int from lcm_review_queue.mandate_successions s where s.submission_id=q.id)
  ) as item
  from page q
  left join lateral (select x.* from lcm_review_queue.mandates x where x.submission_id=q.id
   order by (x.revoked_at is null) desc,x.granted_at desc,x.id desc limit 1) m on true
  left join lcm_review_queue.assignments a on a.author_id=q.author_id and a.reviewer_id=q.reviewer_id
  left join lcm_admin_drafts.drafts d on d.actor_id=q.author_id and d.draft_id=q.draft_id
  left join lcm_admin_drafts.versions v on v.actor_id=d.actor_id and v.draft_id=d.draft_id and v.version=q.version
  left join lcm_review_queue.decisions dec on dec.submission_id=q.id
  left join lcm_review_queue.receipts rec on rec.submission_id=q.id and rec.decision_id=dec.decision_id
  left join lcm_content_reservation.policy p on p.singleton
 )
 select coalesce(jsonb_agg(item order by id),'[]'::jsonb),(select count(*)>p_limit from candidates)
 into items,more from projected;
 return jsonb_build_object('asOf',floor(extract(epoch from stamp)*1000)::bigint,'items',items,
   'next',case when more then items->(jsonb_array_length(items)-1)->>'id' else null end,
   'mayRetry',false);
end $$;
revoke all on function lcm_review_queue.supervision_page(text,uuid,integer)
 from public,anon,authenticated,service_role,lcm_preview_login,lcm_preview_reader,
 lcm_nomination_login,lcm_assessment_login,lcm_receipt_login,lcm_queue_login;
grant execute on function lcm_review_queue.supervision_page(text,uuid,integer) to lcm_nomination_login;
reset role;
