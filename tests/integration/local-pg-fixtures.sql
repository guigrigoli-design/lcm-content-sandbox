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
