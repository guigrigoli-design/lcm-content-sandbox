-- Disposable integration job only. Never run on hosted databases.
do $$ begin
 if current_database() <> 'lcm_local_ci' or inet_server_port() <> 5432 then raise exception 'wrong test database'; end if;
end $$;
create role lcm_login_authorizer login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-password-authorizer';
create role lcm_login_writer login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-password-writer';
create role lcm_login_reader login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-password-reader';
create role lcm_login_decider login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password 'synthetic-password-decider';
grant lcm_content_authorizer to lcm_login_authorizer;
grant lcm_journal_writer to lcm_login_writer;
grant lcm_journal_reader to lcm_login_reader;
grant lcm_journal_decider to lcm_login_decider;
insert into lcm_content_reservation.policy values(true,3600,600,true);

-- Synthetic separate reviewer for review-queue integration; never institutional identity.
insert into auth.users values('44444444-4444-4444-8444-444444444444',null,false,null);
insert into auth.sessions values('55555555-5555-4555-8555-555555555555','44444444-4444-4444-8444-444444444444','aal2',now()-interval '1 minute',now()+interval '10 minutes',null);
insert into public.lcm_profiles values('44444444-4444-4444-8444-444444444444','administrator',true,now()-interval '1 day');
insert into lcm_review_queue.assignments values('11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444',true);

\ir ../../tools/content-review/recovery-history-candidate.sql
