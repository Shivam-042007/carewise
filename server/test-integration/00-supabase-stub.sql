-- Minimal stand-in for the parts of Supabase that supabase/schema.sql depends on.
-- (Only used by the optional integration test; on real Supabase these already exist.)
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator noinherit login password 'pw';
grant anon, authenticated, service_role to authenticator;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);

create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false);

grant usage on schema public to anon, authenticated, service_role;
-- Supabase grants everything on new public tables to these roles by default (RLS is what protects them).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
