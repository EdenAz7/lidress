-- LiDress migration 7: the user's language, a list of chats with unread counts, photos in chat,
-- push notifications to phones and computers, support requests with a tracking number,
-- and permanent deletion of a dress by a manager (with a reason sent to its owner).
-- Run after email.sql. Safe to run again.

-- ================================================================ language (he / en / fr)
alter table public.profile_private add column if not exists lang text not null default 'he';
alter table public.profile_private drop constraint if exists profile_private_lang_check;
alter table public.profile_private add constraint profile_private_lang_check check (lang in ('he', 'en', 'fr'));

create or replace function public.set_my_lang(p_lang text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_lang is null or p_lang not in ('he', 'en', 'fr') then raise exception 'שפה לא נתמכת'; end if;
  update public.profile_private set lang = p_lang where id = auth.uid();
end $$;

-- ================================================================ notifications: details for other languages
-- The site shows notices in the user's language from these details (the dress, the other side, her role).
alter table public.notifications add column if not exists meta jsonb;
alter table public.notifications add column if not exists pushed_at timestamptz;

create or replace function public.notification_meta() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.rentals;
  owner_name text;
  renter_name text;
begin
  if new.rental_id is not null then
    select * into r from public.rentals where id = new.rental_id;
    if r.id is not null then
      select first_name into owner_name from public.profiles where id = r.owner_id;
      select first_name into renter_name from public.profiles where id = r.renter_id;
      new.meta := coalesce(new.meta, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
        'dress', r.snapshot->>'title',
        'role', case when new.user_id = r.owner_id then 'owner' else 'renter' end,
        'other', case when new.user_id = r.owner_id then renter_name else owner_name end,
        'status', r.status,
        'by', r.cancelled_by));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists notifications_meta on public.notifications;
create trigger notifications_meta before insert on public.notifications
  for each row execute function public.notification_meta();

-- ================================================================ chat: photos
alter table public.messages add column if not exists image_path text;
alter table public.messages alter column body drop not null;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check ((body is null or char_length(body) between 1 and 2000) and (body is not null or image_path is not null));
alter table public.messages drop constraint if exists messages_image_path_check;
alter table public.messages add constraint messages_image_path_check
  check (image_path is null or (image_path like rental_id::text || '/' || sender_id::text || '/%' and char_length(image_path) <= 300));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Path: <rental id>/<user id>/<file>. Only the two sides of an open rental can upload.
drop policy if exists "chat images: upload" on storage.objects;
create policy "chat images: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-images'
              and (storage.foldername(name))[2] = auth.uid()::text
              and not public.is_suspended(auth.uid())
              and exists (select 1 from public.rentals r where r.id::text = (storage.foldername(name))[1]
                          and auth.uid() in (r.renter_id, r.owner_id)
                          and r.status in ('pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed')));
drop policy if exists "chat images: read" on storage.objects;
create policy "chat images: read" on storage.objects for select to authenticated
  using (bucket_id = 'chat-images'
         and (public.is_staff(array['manager', 'service'])
              or exists (select 1 from public.rentals r where r.id::text = (storage.foldername(name))[1]
                         and auth.uid() in (r.renter_id, r.owner_id))));

-- A photo message has no text: the notice says "photo".
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.rentals;
  who text;
  target uuid;
  preview text := coalesce(left(new.body, 120), '📷 תמונה');
begin
  select * into r from public.rentals where id = new.rental_id;
  if new.kind = 'staff' then
    perform public.notify(r.renter_id, 'staff', 'הודעה מצוות LiDress', preview, r.id);
    perform public.notify(r.owner_id, 'staff', 'הודעה מצוות LiDress', preview, r.id);
    return new;
  end if;
  target := case when new.sender_id = r.owner_id then r.renter_id else r.owner_id end;
  select first_name into who from public.profiles where id = new.sender_id;
  update public.notifications set body = preview, created_at = now()
   where user_id = target and rental_id = r.id and kind = 'chat' and read_at is null;
  if not found then
    perform public.notify(target, 'chat', 'הודעה חדשה מ' || coalesce(who, 'משתמשת'), preview, r.id);
  end if;
  return new;
end $$;

-- ================================================================ chat: list of conversations, unread
create table if not exists public.chat_reads (
  rental_id uuid not null references public.rentals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (rental_id, user_id)
);
alter table public.chat_reads enable row level security;   -- no policies: only through the functions below
revoke all on public.chat_reads from anon, authenticated;

create or replace function public.mark_chat_read(p_rental uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.chat_reads (rental_id, user_id, read_at)
  select r.id, auth.uid(), now() from public.rentals r
   where r.id = p_rental and auth.uid() in (r.renter_id, r.owner_id)
  on conflict (rental_id, user_id) do update set read_at = excluded.read_at;
$$;

-- All the signed-in user's conversations, newest first: each rental with messages, or still open.
create or replace function public.my_chats()
returns table (rental_id uuid, code text, status text, title text, image text, role text,
               other_id uuid, other_name text, last_body text, last_kind text, last_image boolean,
               last_mine boolean, last_at timestamptz, unread int)
language sql stable security definer set search_path = public as $$
  select r.id, r.code, r.status, r.snapshot->>'title', r.snapshot->>'image',
         case when r.owner_id = auth.uid() then 'owner' else 'renter' end,
         o.id, o.first_name,
         m.body, m.kind, m.image_path is not null, m.sender_id = auth.uid(),
         coalesce(m.created_at, r.created_at),
         (select count(*)::int from public.messages x
           where x.rental_id = r.id and x.sender_id <> auth.uid()
             and x.created_at > coalesce((select cr.read_at from public.chat_reads cr
                                           where cr.rental_id = r.id and cr.user_id = auth.uid()), '-infinity'::timestamptz))
    from public.rentals r
    join public.profiles o on o.id = case when r.owner_id = auth.uid() then r.renter_id else r.owner_id end
    left join lateral (select mm.* from public.messages mm where mm.rental_id = r.id
                        order by mm.created_at desc limit 1) m on true
   where auth.uid() in (r.renter_id, r.owner_id)
     and (m.id is not null or r.status in ('pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed'))
   order by coalesce(m.created_at, r.created_at) desc
   limit 200;
$$;

-- ================================================================ push notifications
-- Each browser or phone that allowed notifications. The keys come from the browser (Web Push).
create table if not exists public.push_subscriptions (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;   -- no policies: only through the functions below
revoke all on public.push_subscriptions from anon, authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'צריך להתחבר'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, created_at = now();
  -- at most 10 devices for each user
  delete from public.push_subscriptions s where s.user_id = auth.uid() and s.id not in
    (select x.id from public.push_subscriptions x where x.user_id = auth.uid() order by x.created_at desc limit 10);
end $$;

create or replace function public.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.has_push(p_endpoint text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid());
$$;

-- The server's key pair for Web Push (VAPID). The Edge Function "send-push" creates it on first use.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  keys jsonb not null,
  public_key text not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;   -- no policies, no grants: only the function's service key
revoke all on public.push_keys from anon, authenticated;

-- A new notice (or a new chat message on an unread notice, at most every 2 minutes) is pushed
-- to the user's devices by the Edge Function "send-push". The call carries only the notice's id.
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'UPDATE' and not (new.kind = 'chat' and new.read_at is null
                               and new.created_at > coalesce(old.pushed_at, old.created_at) + interval '2 minutes') then
    return new;
  end if;
  if exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
    perform net.http_post(
      url := 'https://tbqlrlnftwwufwmdmybt.supabase.co/functions/v1/send-push',
      body := jsonb_build_object('id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  end if;
  return new;
exception when others then
  return new;   -- a push problem never blocks the rental itself
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert or update of created_at on public.notifications
  for each row execute function public.push_notification();

-- ================================================================ support requests
create sequence if not exists public.ticket_code_seq start 1001;
create table if not exists public.support_tickets (
  id bigserial primary key,
  code text not null unique default ('S-' || nextval('public.ticket_code_seq')),
  user_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (char_length(email) <= 200),
  category text not null check (category in ('technical', 'account', 'rental', 'payment', 'other')),
  subject text not null check (char_length(subject) between 2 and 150),
  body text not null check (char_length(body) between 5 and 4000),
  page text,
  user_agent text,
  lang text not null default 'he' check (lang in ('he', 'en', 'fr')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  assigned_to uuid references public.profiles(id),
  resolution text check (char_length(resolution) <= 2000),
  emailed_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists support_tickets_status_idx on public.support_tickets (status, created_at desc);
alter table public.support_tickets enable row level security;   -- no policies: only through the functions below
revoke all on public.support_tickets from anon, authenticated;

-- Anyone can send a request (also before signing in). Returns the tracking number.
-- The Edge Function "send-email" sends it to support@li-dress.com and a confirmation to the sender.
create or replace function public.submit_support_ticket(p_name text, p_email text, p_category text, p_subject text, p_body text,
                                                        p_page text default null, p_user_agent text default null, p_lang text default 'he')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  t public.support_tickets;
  mail text := lower(trim(coalesce(p_email, '')));
  recent int;
begin
  if char_length(trim(coalesce(p_name, ''))) < 1 then raise exception 'חסר שם'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(mail) > 200 then raise exception 'כתובת המייל לא תקינה'; end if;
  if char_length(trim(coalesce(p_subject, ''))) < 2 then raise exception 'חסר נושא לפנייה'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 5 then raise exception 'צריך לכתוב מה קרה'; end if;
  select count(*) into recent from public.support_tickets
   where created_at > now() - interval '1 hour' and (email = mail or (auth.uid() is not null and user_id = auth.uid()));
  if recent >= 5 then raise exception 'נשלחו הרבה פניות בשעה האחרונה. אפשר לנסות שוב מאוחר יותר'; end if;
  if auth.uid() is null then
    select count(*) into recent from public.support_tickets where created_at > now() - interval '10 minutes' and user_id is null;
    if recent >= 30 then raise exception 'יש עומס בפניות כרגע. אפשר לנסות שוב בעוד כמה דקות'; end if;
  end if;
  insert into public.support_tickets (user_id, name, email, category, subject, body, page, user_agent, lang)
  values (auth.uid(), left(trim(p_name), 80), mail,
          case when p_category in ('technical', 'account', 'rental', 'payment', 'other') then p_category else 'other' end,
          left(trim(p_subject), 150), left(trim(p_body), 4000), left(p_page, 300), left(p_user_agent, 300),
          case when p_lang in ('he', 'en', 'fr') then p_lang else 'he' end)
  returning * into t;
  begin
    perform net.http_post(
      url := 'https://tbqlrlnftwwufwmdmybt.supabase.co/functions/v1/send-email',
      body := jsonb_build_object('ticket', t.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  exception when others then null;
  end;
  return t.code;
end $$;

create or replace function public.admin_tickets(p_status text default null, p_q text default null)
returns setof public.support_tickets
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(coalesce(p_q, '')), '');
begin
  perform public.require_staff(array['manager', 'service']);
  return query
    select * from public.support_tickets t
     where (p_status is null or t.status = p_status)
       and (q is null or t.code ilike '%' || q || '%' or t.email ilike '%' || q || '%' or t.subject ilike '%' || q || '%' or t.name ilike '%' || q || '%')
     order by t.status = 'closed', t.created_at desc
     limit 200;
end $$;

create or replace function public.admin_update_ticket(p_id bigint, p_status text, p_resolution text default null)
returns void language plpgsql security definer set search_path = public as $$
declare prev public.support_tickets;
begin
  perform public.require_staff(array['manager', 'service']);
  if p_status not in ('open', 'in_progress', 'closed') then raise exception 'סטטוס לא מוכר'; end if;
  select * into prev from public.support_tickets where id = p_id for update;
  if prev.id is null then raise exception 'הפנייה לא נמצאה'; end if;
  if p_status = 'closed' and char_length(trim(coalesce(p_resolution, prev.resolution, ''))) < 2 then
    raise exception 'כדי לסגור פנייה צריך לכתוב סיכום קצר';
  end if;
  update public.support_tickets
     set status = p_status,
         resolution = coalesce(nullif(left(trim(p_resolution), 2000), ''), resolution),
         assigned_to = case when p_status <> 'open' then coalesce(assigned_to, auth.uid()) else assigned_to end,
         closed_at = case when p_status = 'closed' then now() else null end,
         updated_at = now()
   where id = p_id;
  perform public.audit('ticket.' || p_status, 'ticket', prev.code, nullif(trim(coalesce(p_resolution, '')), ''),
                       jsonb_build_object('status', prev.status), jsonb_build_object('status', p_status));
end $$;

-- ================================================================ permanent deletion of a dress
-- Past rentals stay (their terms are kept in rentals.snapshot); they just lose the link to the dress.
alter table public.rentals alter column listing_id drop not null;
alter table public.rentals drop constraint if exists rentals_listing_id_fkey;
alter table public.rentals add constraint rentals_listing_id_fkey
  foreign key (listing_id) references public.listings(id) on delete set null;

-- A dress with an open or active rental can't be deleted (by its owner or anyone else).
create or replace function public.listing_delete_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.rentals where listing_id = old.id
              and status in ('pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed')) then
    raise exception 'אי אפשר למחוק שמלה שיש לה הזמנות פתוחות. אפשר להשהות אותה.';
  end if;
  return old;
end $$;
revoke execute on function public.listing_delete_guard() from public, anon, authenticated;
drop trigger if exists listings_delete_guard on public.listings;
create trigger listings_delete_guard before delete on public.listings
  for each row execute function public.listing_delete_guard();

-- Managers may remove the dress's photo files after the deletion.
drop policy if exists "listing photos: managers read" on storage.objects;
create policy "listing photos: managers read" on storage.objects for select to authenticated
  using (bucket_id = 'listing-images' and public.is_staff(array['manager']));
drop policy if exists "listing photos: managers delete" on storage.objects;
create policy "listing photos: managers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and public.is_staff(array['manager']));

-- Blocked while the dress has an approved or paid rental. Open requests are cancelled with a
-- message to the renter. The owner gets a notice (and an email) with the reason. Returns the photo
-- paths so the admin screen can delete the files.
create or replace function public.admin_delete_listing(p_listing uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  active int;
  pend record;
  paths text[];
  n int := 0;
  why text := trim(coalesce(p_reason, ''));
begin
  perform public.require_staff(array['manager']);
  if char_length(why) < 3 then raise exception 'צריך לכתוב סיבה. היא נשלחת לבעלת השמלה'; end if;
  select * into l from public.listings where id = p_listing for update;
  if l.id is null then raise exception 'השמלה לא נמצאה'; end if;
  select count(*) into active from public.rentals
   where listing_id = p_listing and status in ('approved', 'paid', 'handed_over', 'returned', 'disputed');
  if active > 0 then
    raise exception 'לשמלה יש % הזמנות מאושרות או ששולמו. אפשר למחוק אותה רק אחרי שהן נסגרות. בינתיים אפשר להסתיר אותה', active;
  end if;
  for pend in select id from public.rentals where listing_id = p_listing and status = 'pending' loop
    insert into public.messages (rental_id, sender_id, body, kind)
    values (pend.id, auth.uid(), 'הבקשה בוטלה כי השמלה הוסרה מהאתר על ידי צוות LiDress.', 'staff');
    update public.rentals set status = 'cancelled', cancelled_by = 'admin' where id = pend.id;
    n := n + 1;
  end loop;
  select coalesce(array_agg(regexp_replace(url, '^.*/listing-images/', '') order by position), '{}')
    into paths from public.listing_images where listing_id = p_listing;
  insert into public.notifications (user_id, kind, title, body, link, meta)
  values (l.owner_id, 'listing_deleted', 'השמלה "' || l.title || '" הוסרה מהאתר', left(why, 1000), '/closet',
          jsonb_build_object('dress', l.title, 'reason', left(why, 1000)));
  perform public.audit('listing.delete', 'listing', p_listing::text, why,
                       jsonb_build_object('title', l.title, 'owner_id', l.owner_id, 'status', l.status,
                                          'photos', to_jsonb(paths), 'cancelled_requests', n), null);
  delete from public.listings where id = p_listing;
  return jsonb_build_object('photos', to_jsonb(paths), 'cancelled', n);
end $$;

-- ================================================================ emails: new kind, and English and French
insert into public.email_templates (kind, label, subject, body, button) values
  ('listing_deleted', 'שמלה הוסרה על ידי הצוות (נשלח לבעלת השמלה)',
   'השמלה {שמלה} הוסרה מ-LiDress',
   'היי {שם}, השמלה "{שמלה}" הוסרה מהאתר על ידי צוות LiDress.' || chr(10) || 'הסיבה: {סיבה}' || chr(10) || 'אם יש שאלות, אפשר להשיב למייל הזה.',
   'לארון שלי')
on conflict (kind) do nothing;

alter table public.email_templates add column if not exists subject_en text check (char_length(subject_en) <= 150);
alter table public.email_templates add column if not exists body_en text check (char_length(body_en) <= 2000);
alter table public.email_templates add column if not exists button_en text check (char_length(button_en) <= 40);
alter table public.email_templates add column if not exists subject_fr text check (char_length(subject_fr) <= 150);
alter table public.email_templates add column if not exists body_fr text check (char_length(body_fr) <= 2000);
alter table public.email_templates add column if not exists button_fr text check (char_length(button_fr) <= 40);

update public.email_templates set
  subject_en = coalesce(subject_en, 'New rental request for {שמלה}'),
  body_en = coalesce(body_en, 'Hi {שם}, you have a new request to rent your dress "{שמלה}" for {תאריכים}.' || chr(10) || 'Sign in to approve it.'),
  button_en = coalesce(button_en, 'Review the request'),
  subject_fr = coalesce(subject_fr, 'Nouvelle demande de location pour {שמלה}'),
  body_fr = coalesce(body_fr, 'Bonjour {שם}, vous avez une nouvelle demande de location pour votre robe « {שמלה} » du {תאריכים}.' || chr(10) || 'Connectez-vous pour l''accepter.'),
  button_fr = coalesce(button_fr, 'Voir la demande')
 where kind = 'request';
update public.email_templates set
  subject_en = coalesce(subject_en, 'The booking for {שמלה} was cancelled'),
  body_en = coalesce(body_en, 'Hi {שם}, the booking of the dress "{שמלה}" for {תאריכים} was cancelled.' || chr(10) || 'You can see the details on the site.'),
  button_en = coalesce(button_en, 'Booking details'),
  subject_fr = coalesce(subject_fr, 'La réservation de {שמלה} a été annulée'),
  body_fr = coalesce(body_fr, 'Bonjour {שם}, la réservation de la robe « {שמלה} » du {תאריכים} a été annulée.' || chr(10) || 'Les détails sont disponibles sur le site.'),
  button_fr = coalesce(button_fr, 'Détails de la réservation')
 where kind = 'cancelled';
update public.email_templates set
  subject_en = coalesce(subject_en, 'Your dress {שמלה} was removed from LiDress'),
  body_en = coalesce(body_en, 'Hi {שם}, your dress "{שמלה}" was removed from the site by the LiDress team.' || chr(10) || 'Reason: {סיבה}' || chr(10) || 'If you have questions, just reply to this email.'),
  button_en = coalesce(button_en, 'My closet'),
  subject_fr = coalesce(subject_fr, 'Votre robe {שמלה} a été retirée de LiDress'),
  body_fr = coalesce(body_fr, 'Bonjour {שם}, votre robe « {שמלה} » a été retirée du site par l''équipe LiDress.' || chr(10) || 'Motif : {סיבה}' || chr(10) || 'Pour toute question, répondez simplement à cet e-mail.'),
  button_fr = coalesce(button_fr, 'Mon dressing')
 where kind = 'listing_deleted';

create or replace function public.admin_set_email_template_lang(p_kind text, p_lang text, p_subject text, p_body text, p_button text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content']);
  if p_lang not in ('en', 'fr') then raise exception 'שפה לא נתמכת'; end if;
  if not exists (select 1 from public.email_templates where kind = p_kind) then raise exception 'התבנית לא נמצאה'; end if;
  if p_lang = 'en' then
    update public.email_templates set subject_en = nullif(left(trim(p_subject), 150), ''), body_en = nullif(left(trim(p_body), 2000), ''),
           button_en = nullif(left(trim(p_button), 40), ''), updated_at = now() where kind = p_kind;
  else
    update public.email_templates set subject_fr = nullif(left(trim(p_subject), 150), ''), body_fr = nullif(left(trim(p_body), 2000), ''),
           button_fr = nullif(left(trim(p_button), 40), ''), updated_at = now() where kind = p_kind;
  end if;
  perform public.audit('email.template.' || p_lang, 'site', p_kind, null, null, jsonb_build_object('subject', p_subject));
end $$;

-- ================================================================ permissions
revoke execute on function public.notification_meta(), public.push_notification() from public, anon, authenticated;
revoke execute on function public.set_my_lang(text), public.mark_chat_read(uuid), public.my_chats(),
                         public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
                         public.has_push(text), public.admin_tickets(text, text), public.admin_update_ticket(bigint, text, text),
                         public.admin_delete_listing(uuid, text),
                         public.admin_set_email_template_lang(text, text, text, text, text) from public, anon;
grant execute on function public.set_my_lang(text), public.mark_chat_read(uuid), public.my_chats(),
                       public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
                       public.has_push(text), public.admin_tickets(text, text), public.admin_update_ticket(bigint, text, text),
                       public.admin_delete_listing(uuid, text),
                       public.admin_set_email_template_lang(text, text, text, text, text) to authenticated;
revoke execute on function public.submit_support_ticket(text, text, text, text, text, text, text, text) from public;
grant execute on function public.submit_support_ticket(text, text, text, text, text, text, text, text) to anon, authenticated;

-- What the Edge Functions (service key) read and write.
grant select, update (pushed_at) on public.notifications to service_role;
grant select, update (last_used_at), delete on public.push_subscriptions to service_role;
grant select, insert on public.push_keys to service_role;
grant select (id, lang) on public.profile_private to service_role;
grant select, update (emailed_at, email_error) on public.support_tickets to service_role;
grant select on public.email_templates to service_role;
