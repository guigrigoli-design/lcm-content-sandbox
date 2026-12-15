-- 03G.7E / review only. NOT a migration; do not run automatically.
-- External gate: operator verifies approved project ref, DEV endpoint, role and
-- read-only authorization before sending this file. DB name alone cannot prove DEV.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '2s';
SET LOCAL idle_in_transaction_session_timeout = '10s';
SELECT current_setting('transaction_read_only') = 'on' AS read_only,
       current_setting('server_version_num')::integer AS postgres_version;

-- Only catalog metadata for the LCM schemas and known public relations.
SELECT n.nspname AS schema_name, c.relname AS relation_name, c.relkind,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
       pg_catalog.has_table_privilege('anon',c.oid,'SELECT') AS anon_read,
       pg_catalog.has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_read,
       pg_catalog.has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') AS authenticated_any_write
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p','v','m')
  AND (n.nspname IN ('lcm_private','lcm_content_reservation','lcm_review_queue','lcm_admin_drafts')
       OR (n.nspname='public' AND left(c.relname,4)='lcm_'))
ORDER BY 1,2;

-- Fingerprints, not function bodies or policy expressions.
SELECT n.nspname AS schema_name, p.proname AS routine,
       pg_catalog.pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer,
       EXISTS(SELECT 1 FROM unnest(p.proconfig) AS cfg(v) WHERE cfg.v LIKE 'search_path=%') AS explicit_search_path,
       encode(sha256(convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256,
       pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') AS service_role_execute
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
WHERE p.prokind IN ('f','p')
  AND (n.nspname IN ('lcm_private','lcm_content_reservation','lcm_review_queue','lcm_admin_drafts')
       OR (n.nspname='public' AND left(p.proname,4)='lcm_'))
ORDER BY 1,2,3;

SELECT n.nspname AS schema_name,c.relname AS relation_name,p.polname AS policy,
       p.polcmd,p.polpermissive,
       encode(sha256(convert_to(coalesce(pg_catalog.pg_get_expr(p.polqual,p.polrelid),'') || E'\\n' ||
        coalesce(pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid),''),'UTF8')),'hex') AS expression_sha256,
       0=ANY(p.polroles) AS applies_to_public,
       (SELECT oid FROM pg_catalog.pg_roles WHERE rolname='anon')=ANY(p.polroles) AS applies_to_anon,
       (SELECT oid FROM pg_catalog.pg_roles WHERE rolname='authenticated')=ANY(p.polroles) AS applies_to_authenticated
FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid=p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('lcm_private','lcm_content_reservation','lcm_review_queue','lcm_admin_drafts')
   OR (n.nspname='public' AND left(c.relname,4)='lcm_')
ORDER BY 1,2,3;

SELECT c.relname AS index_name,i.indisunique,i.indisvalid,i.indisready,
       encode(sha256(convert_to(pg_catalog.pg_get_indexdef(i.indexrelid),'UTF8')),'hex') AS definition_sha256
FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
WHERE i.indrelid=pg_catalog.to_regclass('public.lcm_profiles')
  AND c.relname='lcm_single_administrator';

SELECT t.tgname AS trigger_name,t.tgenabled,
       encode(sha256(convert_to(pg_catalog.pg_get_triggerdef(t.oid),'UTF8')),'hex') AS definition_sha256
FROM pg_catalog.pg_trigger t
WHERE t.tgrelid=pg_catalog.to_regclass('public.lcm_profiles') AND NOT t.tgisinternal
ORDER BY 1;

-- Required Auth columns only: do not query auth.users/auth.sessions rows.
SELECT c.table_name,c.column_name,c.data_type,c.udt_name
FROM information_schema.columns c
WHERE c.table_schema='auth' AND
 ((c.table_name='users' AND c.column_name IN ('id','deleted_at','is_anonymous','banned_until'))
 OR (c.table_name='sessions' AND c.column_name IN ('id','user_id','aal','created_at','not_after','refreshed_at')))
ORDER BY 1,2;

SELECT r.rolname,r.rolcanlogin,r.rolsuper,r.rolinherit,r.rolbypassrls,r.rolcreatedb,r.rolcreaterole,r.rolreplication,
       EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS has_memberships
FROM pg_catalog.pg_roles r
WHERE r.rolname IN ('lcm_preview_owner','lcm_preview_login','lcm_nomination_login',
 'lcm_assessment_login','lcm_queue_login','lcm_receipt_login')
ORDER BY 1;

-- Only boolean aggregate; no individual profile, invitation, session or audit row.
SELECT count(*) FILTER (WHERE role='administrator')<=1 AS at_most_one_admin,
       count(*) FILTER (WHERE role='administrator' AND active)=1 AS one_active_admin
FROM public.lcm_profiles;
ROLLBACK;
