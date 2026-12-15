-- 03G.7F.4 candidate, DISPOSABLE ONLY. Not a Supabase migration.
set local search_path=pg_catalog;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $gate$ begin
 if current_database()<>'lcm_local_increment' or inet_server_port() is distinct from 5432
 or current_setting('lcm.preview_stage',true) is distinct from 'rehearsal'
 or not pg_try_advisory_xact_lock(306,614) then raise exception 'authority destination unavailable'; end if;
 if to_regnamespace('lcm_identity_registry') is not null or exists(select from pg_roles where rolname in
 ('lcm_registry_owner','lcm_link_reader','lcm_grant_reader')) then raise exception 'authority registry conflict'; end if;
end $gate$;
create role lcm_registry_owner nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role lcm_link_reader nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role lcm_grant_reader nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema lcm_identity_registry authorization lcm_registry_owner;
revoke all on schema lcm_identity_registry from public,anon,authenticated,service_role;
set local role lcm_registry_owner;
create table lcm_identity_registry.links(
 id uuid primary key,
 access_issuer text not null check(access_issuer='https://lcm-access-synthetic.invalid'),
 access_audience text not null check(access_audience=repeat('a',64)),
 auth_issuer text not null check(auth_issuer='https://lcm-synthetic.invalid/auth/v1'),
 access_subject uuid not null,user_id uuid not null,
 policy_revision text not null check(policy_revision ~ '^[0-9a-f]{40}$'),
 valid_from bigint not null check(valid_from>=0),
 valid_until bigint not null check(valid_until>valid_from and valid_until<=9007199254740991),
 revoked_at bigint check(revoked_at>=valid_from and revoked_at<=9007199254740991)
);
-- Expiry does not release a slot. Only explicit irrevocable retirement does.
create unique index link_subject_current on lcm_identity_registry.links(access_issuer,access_audience,auth_issuer,access_subject) where revoked_at is null;
create unique index link_user_current on lcm_identity_registry.links(access_issuer,access_audience,auth_issuer,user_id) where revoked_at is null;
create table lcm_identity_registry.authorities(
 id uuid primary key,kind text not null check(kind='rehearsal-only'),
 policy_revision text not null check(policy_revision ~ '^[0-9a-f]{40}$'),
 valid_from bigint not null check(valid_from>=0),
 valid_until bigint not null check(valid_until>valid_from and valid_until<=9007199254740991),
 revoked_at bigint check(revoked_at>=valid_from and revoked_at<=9007199254740991),
 unique(id,policy_revision)
);
create table lcm_identity_registry.grants(
 id uuid primary key,authority_id uuid not null,policy_revision text not null,
 user_id uuid not null check(user_id<>authority_id),session_id uuid not null,
 profile_role text not null check(profile_role in ('administrator','researcher','coordinator')),
 domain_id integer check(domain_id in (1,2,3)),
 created_at bigint not null check(created_at>=0),cutoff bigint check(cutoff>=0 and cutoff<created_at),
 head text not null check(head ~ '^[0-9a-f]{40}$'),
 role text not null,action text not null,page text not null,proposal uuid,mandate uuid,
 granted_at bigint not null check(granted_at>=created_at),
 expires_at bigint not null check(expires_at>granted_at and expires_at-granted_at<=300000 and expires_at<=9007199254740991),
 revoked_at bigint check(revoked_at>=granted_at and revoked_at<=9007199254740991),
 foreign key(authority_id,policy_revision) references lcm_identity_registry.authorities(id,policy_revision),
 check(profile_role<>'coordinator' or domain_id is not null),
 check((role='author' and profile_role='administrator' and action='list' and page='mine' and proposal is null and mandate is null)
 or (role='reviewer' and profile_role in ('researcher','coordinator') and page='received'
 and ((action='list' and proposal is null and mandate is null)
 or (action in ('open','status','save','write','read') and proposal is not null and mandate is not null))))
);
create unique index grant_scope_current on lcm_identity_registry.grants(user_id,session_id,head,role,action,page,proposal,mandate) nulls not distinct where revoked_at is null;
-- Only a single irreversible retirement may change an existing row.
create function lcm_identity_registry.retire_only() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op<>'UPDATE' then raise exception 'registry history immutable'; end if;
 if old.revoked_at is not null or new.revoked_at is null
 or (to_jsonb(old)-'revoked_at') is distinct from (to_jsonb(new)-'revoked_at')
 then raise exception 'registry history immutable'; end if;
 return new;
end $$;
create trigger links_retire before update or delete on lcm_identity_registry.links for each row execute function lcm_identity_registry.retire_only();
create trigger authorities_retire before update or delete on lcm_identity_registry.authorities for each row execute function lcm_identity_registry.retire_only();
create trigger grants_retire before update or delete on lcm_identity_registry.grants for each row execute function lcm_identity_registry.retire_only();
create trigger links_no_truncate before truncate on lcm_identity_registry.links for each statement execute function lcm_identity_registry.retire_only();
create trigger authorities_no_truncate before truncate on lcm_identity_registry.authorities for each statement execute function lcm_identity_registry.retire_only();
create trigger grants_no_truncate before truncate on lcm_identity_registry.grants for each statement execute function lcm_identity_registry.retire_only();
-- RLS with no client policies; only the isolated NOLOGIN owner may read/write.
alter table lcm_identity_registry.links enable row level security;
alter table lcm_identity_registry.authorities enable row level security;
alter table lcm_identity_registry.grants enable row level security;
revoke all on all tables in schema lcm_identity_registry from public,anon,authenticated,service_role,lcm_link_reader,lcm_grant_reader;

-- Narrow server-only lookup. No client RPCs. Both sides of the current mapping.
create function lcm_identity_registry.read_links(p_access uuid,p_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'accessIssuer',access_issuer,'accessAudience',access_audience,
 'authIssuer',auth_issuer,'accessSubject',access_subject,'userId',user_id,'policyRevision',policy_revision,
 'validFrom',valid_from,'validUntil',valid_until,'revokedAt',revoked_at) order by id),'[]'::jsonb)
 from lcm_identity_registry.links where revoked_at is null and (access_subject=p_access or user_id=p_user)
$$;
create function lcm_identity_registry.read_grant(p_authority uuid,p_user uuid,p_session uuid,p_role text,p_head text,
 p_action text,p_page text,p_proposal uuid,p_mandate uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('authority',(select jsonb_build_object('id',id,'kind',kind,'active',revoked_at is null,
 'policyRevision',policy_revision,'validFrom',valid_from,'validUntil',valid_until,'revokedAt',revoked_at)
 from lcm_identity_registry.authorities where id=p_authority),
 'grants',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'authorityId',authority_id,'policyRevision',policy_revision,
 'profileRole',profile_role,'domainId',domain_id,'createdAt',created_at,'cutoff',cutoff,'grantedAt',granted_at,
 'expiresAt',expires_at,'revokedAt',revoked_at,'scope',jsonb_build_object('userId',user_id,'sessionId',session_id,'role',role,
 'head',head,'action',action,'page',page,'proposal',proposal,'mandate',mandate)) order by id),'[]'::jsonb)
 from lcm_identity_registry.grants where authority_id=p_authority and revoked_at is null and user_id=p_user
 and session_id=p_session and role=p_role and head=p_head and action=p_action and page=p_page
 and proposal is not distinct from p_proposal and mandate is not distinct from p_mandate))
$$;
revoke all on all functions in schema lcm_identity_registry from public,anon,authenticated,service_role,lcm_link_reader,lcm_grant_reader;
grant usage on schema lcm_identity_registry to lcm_link_reader,lcm_grant_reader;
grant execute on function lcm_identity_registry.read_links(uuid,uuid) to lcm_link_reader;
grant execute on function lcm_identity_registry.read_grant(uuid,uuid,uuid,text,text,text,text,uuid,uuid) to lcm_grant_reader;
reset role;
