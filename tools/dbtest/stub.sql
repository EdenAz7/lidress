-- Minimal stand-ins for what Supabase provides (auth, storage, roles, pg_net), for local tests in PGlite.

create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, instance_id uuid, aud text, role text, encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
create publication supabase_realtime;

create role service_role;
create schema extensions;
create schema net;
create table net.calls (id bigserial, url text, body jsonb, at timestamptz default now());
create function net.http_post(url text, body jsonb, headers jsonb default null, timeout_milliseconds int default 1000) returns bigint
  language sql security definer as $$ insert into net.calls (url, body) values (url, body) returning id $$;
grant usage on schema net to anon, authenticated;
grant usage on schema storage to authenticated;
grant all on storage.objects to authenticated;
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(name text, sched text, cmd text) returns bigint language sql as $$
  insert into cron.job values (name, sched, cmd) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
