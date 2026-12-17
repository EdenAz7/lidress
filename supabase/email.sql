-- LiDress migration 6: email notifications from support@li-dress.com, with templates edited in the admin.
-- When a notification of a kind that has an active template is created (a new rental request to the
-- owner, a cancellation to the other side), the database calls the Edge Function "send-email", which
-- fills in the template and sends it through Resend.
-- Run after features.sql. Safe to run again.
--
-- The call carries only the notification's id. The function loads everything itself with the service
-- key and sends each notification at most once (emailed_at), so a forged call cannot send anything new.

create extension if not exists pg_net with schema extensions;

alter table public.notifications add column if not exists emailed_at timestamptz;
alter table public.notifications add column if not exists email_error text;

-- ---------------------------------------------------------------- templates
-- Placeholders in subject and body: {שם} the recipient's first name, {שמלה} the dress, {תאריכים} the
-- rental dates, {שם הצד השני} the other side's first name, {קוד הזמנה} the rental code.
create table if not exists public.email_templates (
  kind text primary key,
  label text not null,
  subject text not null check (char_length(subject) between 1 and 150),
  body text not null check (char_length(body) between 1 and 2000),
  button text not null default 'לאתר' check (char_length(button) between 1 and 40),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.email_templates enable row level security;   -- no policies: only through the admin functions
revoke all on public.email_templates from anon, authenticated;

insert into public.email_templates (kind, label, subject, body, button) values
  ('request', 'בקשה חדשה להשכרה (נשלח לבעלת השמלה)',
   'בקשה חדשה להשכרת {שמלה}',
   'היי {שם}, יש בקשה בנוגע להשכרת השמלה שלך: "{שמלה}" בתאריכים: {תאריכים}.' || chr(10) || 'כנסי כדי לאשר.',
   'כניסה לאישור הבקשה'),
  ('cancelled', 'הזמנה בוטלה (נשלח לצד השני)',
   'ההזמנה של {שמלה} בוטלה',
   'היי {שם}, ההזמנה של השמלה "{שמלה}" בתאריכים: {תאריכים} בוטלה.' || chr(10) || 'אפשר לראות את הפרטים באתר.',
   'לפרטי ההזמנה')
on conflict (kind) do nothing;

-- ---------------------------------------------------------------- the call to the email function
create or replace function public.email_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if exists (select 1 from public.email_templates t where t.kind = new.kind and t.enabled) then
    perform net.http_post(
      url := 'https://tbqlrlnftwwufwmdmybt.supabase.co/functions/v1/send-email',
      body := jsonb_build_object('id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  end if;
  return new;
exception when others then
  -- an email problem never blocks the rental itself
  return new;
end $$;
revoke execute on function public.email_notification() from public, anon, authenticated;

drop trigger if exists notifications_email on public.notifications;
create trigger notifications_email after insert on public.notifications
  for each row execute function public.email_notification();

drop function if exists public.email_kinds();

-- ---------------------------------------------------------------- admin
create or replace function public.admin_email_templates() returns setof public.email_templates
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content']);
  return query select * from public.email_templates order by kind = 'request' desc, kind;
end $$;

create or replace function public.admin_set_email_template(p_kind text, p_subject text, p_body text, p_button text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
declare prev public.email_templates;
begin
  perform public.require_staff(array['manager', 'content']);
  select * into prev from public.email_templates where kind = p_kind for update;
  if prev.kind is null then raise exception 'התבנית לא נמצאה'; end if;
  if char_length(trim(coalesce(p_subject, ''))) < 1 then raise exception 'חסרה שורת נושא'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 1 then raise exception 'חסר תוכן למייל'; end if;
  update public.email_templates
     set subject = left(trim(p_subject), 150), body = left(trim(p_body), 2000),
         button = left(coalesce(nullif(trim(p_button), ''), 'לאתר'), 40), enabled = coalesce(p_enabled, true), updated_at = now()
   where kind = p_kind;
  perform public.audit('email.template', 'site', p_kind, null,
                       jsonb_build_object('subject', prev.subject, 'enabled', prev.enabled),
                       jsonb_build_object('subject', p_subject, 'enabled', p_enabled));
end $$;

-- What emails went out lately, for the admin (when, to whom, and errors).
create or replace function public.admin_email_log(p_limit int default 30)
returns table (id bigint, kind text, title text, created_at timestamptz, emailed_at timestamptz, email_error text, first_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content', 'service']);
  return query
    select n.id, n.kind, n.title, n.created_at, n.emailed_at, n.email_error, p.first_name
      from public.notifications n join public.profiles p on p.id = n.user_id
     where n.kind in (select kind from public.email_templates)
     order by n.created_at desc limit least(coalesce(p_limit, 30), 100);
end $$;

revoke execute on function public.admin_email_templates(), public.admin_set_email_template(text, text, text, text, boolean),
                         public.admin_email_log(int) from public, anon;
grant execute on function public.admin_email_templates(), public.admin_set_email_template(text, text, text, text, boolean),
                       public.admin_email_log(int) to authenticated;

-- The email function works with the project's secret key (role service_role). New tables on this
-- project get no API grants by themselves, so it gets exactly what it reads and writes.
grant usage on schema public to service_role;
grant select, update (emailed_at, email_error) on public.notifications to service_role;
grant select on public.email_templates, public.rentals, public.profiles to service_role;
