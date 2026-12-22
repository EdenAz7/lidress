-- LiDress migration 10: getting ready for the launch. A log of errors that happen on the site, a dated
-- record of marketing consent with a personal unsubscribe link, the shortest and longest rental the owner
-- agrees to, small pictures for the lists, and a photo and a booking on a support request.
-- Run after commitments.sql. Safe to run again.

-- ================================================================ errors on the site
-- One row per kind of error, with a counter. No user id is kept, and contact details are hidden.
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  fingerprint text not null unique,
  kind text not null check (kind in ('page', 'script', 'promise')),   -- page = she saw "something went wrong"
  message text not null,
  stack text,
  page text,
  version text,
  user_agent text,
  hits int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  fixed_at timestamptz
);
create index if not exists client_errors_last_idx on public.client_errors (last_at desc);
alter table public.client_errors enable row level security;   -- no policies: only through the functions below
revoke all on public.client_errors from anon, authenticated;

create or replace function public.log_client_error(p_kind text, p_message text, p_stack text default null, p_page text default null,
                                                   p_version text default null, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  msg text := left(public.mask_contact(trim(coalesce(p_message, ''))), 500);
  pg text := left(regexp_replace(split_part(coalesce(p_page, ''), '?', 1), '[0-9a-f]{8}-[0-9a-f-]{27}', ':id', 'gi'), 120);
  k text := case when p_kind in ('page', 'script', 'promise') then p_kind else 'script' end;
  fp text;
begin
  if msg = '' then return; end if;
  fp := md5(k || '|' || msg || '|' || pg);
  update public.client_errors
     set hits = hits + 1, last_at = now(), fixed_at = null, version = left(p_version, 40), user_agent = left(p_user_agent, 300)
   where fingerprint = fp;
  if found then return; end if;
  -- anyone can call this, so new rows are limited: 60 an hour, 2,000 in all
  if (select count(*) from public.client_errors where first_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.client_errors) >= 2000 then return; end if;
  insert into public.client_errors (fingerprint, kind, message, stack, page, version, user_agent)
  values (fp, k, msg, left(public.mask_contact(p_stack), 2000), pg, left(p_version, 40), left(p_user_agent, 300))
  on conflict (fingerprint) do nothing;
end $$;

create or replace function public.admin_errors(p_open boolean default true) returns setof public.client_errors
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'service']);
  return query select * from public.client_errors e
    where (e.fixed_at is null) = coalesce(p_open, true) order by e.last_at desc limit 200;
end $$;

-- An error that was marked as fixed and happens again opens by itself (see log_client_error).
create or replace function public.admin_error_fixed(p_id bigint, p_fixed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'service']);
  update public.client_errors set fixed_at = case when p_fixed then now() end where id = p_id;
end $$;

-- ================================================================ marketing consent
alter table public.profile_private add column if not exists marketing_token uuid not null default gen_random_uuid();
create unique index if not exists profile_private_marketing_token_idx on public.profile_private (marketing_token);

-- Every "yes" and every "no", with its time. Written only by the trigger.
create table if not exists public.marketing_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  opted_in boolean not null,
  source text not null check (source in ('signup', 'site', 'link', 'before')),   -- before = ticked before this log existed
  at timestamptz not null default now()
);
create index if not exists marketing_consents_user_idx on public.marketing_consents (user_id, at desc);
alter table public.marketing_consents enable row level security;
drop policy if exists "read own consents" on public.marketing_consents;
create policy "read own consents" on public.marketing_consents for select
  using (user_id = auth.uid() or public.is_staff(array['manager']));
revoke all on public.marketing_consents from anon, authenticated;
grant select on public.marketing_consents to authenticated;

create or replace function public.log_marketing_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.marketing_opt_in then
      insert into public.marketing_consents (user_id, opted_in, source) values (new.id, true, 'signup');
    end if;
  elsif new.marketing_opt_in is distinct from old.marketing_opt_in then
    insert into public.marketing_consents (user_id, opted_in, source)
    values (new.id, new.marketing_opt_in,
            case when current_setting('lidress.consent_source', true) = 'link' then 'link' else 'site' end);
  end if;
  return new;
end $$;
drop trigger if exists profile_private_log_consent on public.profile_private;
create trigger profile_private_log_consent after insert or update of marketing_opt_in on public.profile_private
  for each row execute function public.log_marketing_consent();

insert into public.marketing_consents (user_id, opted_in, source, at)
select p.id, true, 'before', coalesce(p.terms_accepted_at, now()) from public.profile_private p
 where p.marketing_opt_in and not exists (select 1 from public.marketing_consents c where c.user_id = p.id);

-- The link at the bottom of a marketing message: li-dress.com/#/unsubscribe/<token>. Works without signing in.
create or replace function public.unsubscribe_marketing(p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profile_private where marketing_token = p_token) then return false; end if;
  perform set_config('lidress.consent_source', 'link', true);
  update public.profile_private set marketing_opt_in = false where marketing_token = p_token and marketing_opt_in;
  perform set_config('lidress.consent_source', '', true);
  return true;
end $$;

-- Who agreed, since when, and her personal unsubscribe link: for whoever sends the message.
create or replace function public.admin_marketing_list()
returns table (first_name text, email text, lang text, agreed_at timestamptz, unsubscribe text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager']);
  perform public.audit('export.marketing', 'site', null, null, null, null);
  return query
    select p.first_name, u.email::text, pp.lang,
           (select max(c.at) from public.marketing_consents c where c.user_id = pp.id and c.opted_in),
           'https://li-dress.com/#/unsubscribe/' || pp.marketing_token
      from public.profile_private pp
      join public.profiles p on p.id = pp.id
      join auth.users u on u.id = pp.id
     where pp.marketing_opt_in and pp.suspended_at is null
     order by 4;
end $$;

-- ================================================================ shortest and longest rental, in business days
alter table public.listings add column if not exists min_days int;
alter table public.listings add column if not exists max_days int;
alter table public.listings drop constraint if exists listings_days_check;
alter table public.listings add constraint listings_days_check check (
  (min_days is null or min_days between 1 and 10) and (max_days is null or max_days between 1 and 12)
  and (min_days is null or max_days is null or min_days <= max_days));

create or replace function public.guard_rental_length() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  bd int := public.business_days(new.start_date, new.end_date);
begin
  select * into l from public.listings where id = new.listing_id;
  if bd < coalesce(l.min_days, 0) or bd > coalesce(l.max_days, 1000) then
    raise exception 'משך ההשכרה לא מתאים למה שהמשכירה קבעה לשמלה הזו';
  end if;
  return new;
end $$;
drop trigger if exists rentals_guard_length on public.rentals;
create trigger rentals_guard_length before insert on public.rentals
  for each row execute function public.guard_rental_length();

-- ================================================================ a small picture next to every photo, for the lists
alter table public.listing_images add column if not exists thumb_url text;

-- Deleting a dress returns the small pictures too, so their files are deleted with the others.
create or replace function public.admin_delete_listing(p_listing uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  pend record;
  n int := 0;
  active int;
  paths text[];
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
  select coalesce(array_agg(regexp_replace(x.url, '^.*/listing-images/', '') order by i.position, x.o), '{}')
    into paths from public.listing_images i cross join lateral (values (i.url, 1), (i.thumb_url, 2)) as x(url, o)
   where i.listing_id = p_listing and x.url is not null;
  insert into public.notifications (user_id, kind, title, body, link, meta)
  values (l.owner_id, 'listing_deleted', 'השמלה "' || l.title || '" הוסרה מהאתר', left(why, 1000), '/closet',
          jsonb_build_object('dress', l.title, 'reason', left(why, 1000)));
  perform public.audit('listing.delete', 'listing', p_listing::text, why,
                       jsonb_build_object('title', l.title, 'owner_id', l.owner_id, 'status', l.status,
                                          'photos', to_jsonb(paths), 'cancelled_requests', n), null);
  delete from public.listings where id = p_listing;
  return jsonb_build_object('photos', to_jsonb(paths), 'cancelled', n);
end $$;

-- ================================================================ a photo and a booking on a support request
alter table public.support_tickets add column if not exists image_path text;
alter table public.support_tickets add column if not exists rental_id uuid references public.rentals(id) on delete set null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-images', 'support-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
-- Path: <user id>/<file>. Only signed-in users can attach, and only the team reads.
drop policy if exists "support images: upload" on storage.objects;
create policy "support images: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'support-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "support images: team reads" on storage.objects;
create policy "support images: team reads" on storage.objects for select to authenticated
  using (bucket_id = 'support-images' and public.is_staff(array['manager', 'service']));

-- Right after sending the request: the sender adds the photo and the booking it is about.
create or replace function public.attach_to_ticket(p_code text, p_image text default null, p_rental uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t public.support_tickets;
begin
  select * into t from public.support_tickets where code = p_code for update;
  if uid is null or t.id is null or t.user_id is distinct from uid or t.created_at < now() - interval '1 hour' then
    raise exception 'אין הרשאה לפעולה הזו.';
  end if;
  if p_image is not null and (p_image !~ ('^' || uid || '/[A-Za-z0-9._-]+$') or t.image_path is not null) then
    raise exception 'אין הרשאה לפעולה הזו.';
  end if;
  if p_rental is not null and not exists (select 1 from public.rentals r where r.id = p_rental and uid in (r.renter_id, r.owner_id)) then
    raise exception 'אין הרשאה לפעולה הזו.';
  end if;
  update public.support_tickets set image_path = coalesce(p_image, image_path), rental_id = coalesce(p_rental, rental_id) where id = t.id;
end $$;

-- ================================================================ permissions
revoke execute on function public.log_marketing_consent(), public.guard_rental_length() from public, anon, authenticated;
revoke execute on function public.log_client_error(text, text, text, text, text, text), public.unsubscribe_marketing(uuid),
                           public.admin_errors(boolean), public.admin_error_fixed(bigint, boolean), public.admin_marketing_list(),
                           public.attach_to_ticket(text, text, uuid), public.admin_delete_listing(uuid, text) from public, anon;
grant execute on function public.log_client_error(text, text, text, text, text, text), public.unsubscribe_marketing(uuid) to anon, authenticated;
grant execute on function public.admin_errors(boolean), public.admin_error_fixed(bigint, boolean), public.admin_marketing_list(),
                          public.attach_to_ticket(text, text, uuid), public.admin_delete_listing(uuid, text) to authenticated;
