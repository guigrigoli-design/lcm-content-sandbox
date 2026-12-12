-- Disposable CI only; mock the inspected institutional column shapes.
create role lcm_content_authorizer nologin noinherit;
create schema auth;
create table auth.users(id uuid primary key,deleted_at timestamptz,is_anonymous boolean,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,aal text,created_at timestamptz,not_after timestamptz,refreshed_at timestamp without time zone);
create table public.lcm_profiles(user_id uuid primary key,role text,active boolean,session_valid_after timestamptz);
alter table public.lcm_profiles enable row level security;
insert into auth.users values('11111111-1111-4111-8111-111111111111',null,false,null);
insert into auth.sessions values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','aal2',now()-interval '1 minute',now()+interval '10 minutes',null);
insert into public.lcm_profiles values('11111111-1111-4111-8111-111111111111','administrator',true,now()-interval '1 day');
