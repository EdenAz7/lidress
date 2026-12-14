-- LiDress admin layer (migration 2). Run after schema.sql. Safe to run again.
-- Staff roles, suspension of users, hiding of listings, reports, rental history and an audit log.
-- Every permission is checked in the database, not only by hiding buttons.

-- ---------------------------------------------------------------- staff roles and suspension
alter table public.profile_private add column if not exists staff_role text
  check (staff_role in ('manager', 'service', 'finance', 'content'));
alter table public.profile_private add column if not exists suspended_at timestamptz;
alter table public.profile_private add column if not exists suspended_reason text;

drop policy if exists "update own private" on public.profile_private;
create policy "update own private" on public.profile_private for update
  using (id = auth.uid()) with check (id = auth.uid());
alter table public.profile_private drop column if exists is_admin;

-- Role of the signed-in user (null for regular users).
create or replace function public.staff_role() returns text
language sql stable security definer set search_path = public as $$
  select staff_role from public.profile_private where id = auth.uid();
$$;

-- Is the signed-in user staff? With a list, only those roles count.
create or replace function public.is_staff(p_roles text[] default null) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select pp.staff_role is not null and (p_roles is null or pp.staff_role = any (p_roles))
                     from public.profile_private pp where pp.id = auth.uid()), false);
$$;

create or replace function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select suspended_at is not null from public.profile_private where id = p_user), false);
$$;

create or replace function public.require_staff(p_roles text[] default null) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff(p_roles) then raise exception 'אין לך הרשאה לפעולה הזו'; end if;
  return auth.uid();
end $$;

-- Sample listings belong to this hidden account; it is left out of admin counts.
create or replace function public.sample_owner_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct owner_id from public.listings where is_sample;
$$;

-- ---------------------------------------------------------------- audit log (append only)
create table if not exists public.admin_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid not null references public.profiles(id),
  actor_role text,
  action text not null,
  target_type text,
  target_id text,
  reason text,
  before jsonb,
  after jsonb
);
create index if not exists admin_audit_at_idx on public.admin_audit (at desc);
alter table public.admin_audit enable row level security;
drop policy if exists "managers read audit" on public.admin_audit;
create policy "managers read audit" on public.admin_audit for select using (public.is_staff(array['manager']));

create or replace function public.audit_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'יומן הפעולות אינו ניתן לעריכה או למחיקה'; end $$;
drop trigger if exists admin_audit_lock on public.admin_audit;
create trigger admin_audit_lock before update or delete on public.admin_audit
  for each row execute function public.audit_is_append_only();

create or replace function public.audit(p_action text, p_type text, p_id text, p_reason text,
                                        p_before jsonb default null, p_after jsonb default null) returns void
language sql security definer set search_path = public as $$
  insert into public.admin_audit (actor_id, actor_role, action, target_type, target_id, reason, before, after)
  values (auth.uid(), public.staff_role(), p_action, p_type, p_id, p_reason, p_before, p_after);
$$;

-- ---------------------------------------------------------------- hidden listings
alter table public.listings add column if not exists hidden_at timestamptz;
alter table public.listings add column if not exists hidden_reason text;

-- Only staff may hide or restore a listing.
create or replace function public.guard_listing_hidden() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_staff() then return new; end if;
  if tg_op = 'INSERT' then
    new.hidden_at := null; new.hidden_reason := null;
  elsif new.hidden_at is distinct from old.hidden_at or new.hidden_reason is distinct from old.hidden_reason then
    raise exception 'השמלה הוסתרה על ידי הצוות ואי אפשר לשנות זאת';
  end if;
  return new;
end $$;
drop trigger if exists listings_guard_hidden on public.listings;
create trigger listings_guard_hidden before insert or update on public.listings
  for each row execute function public.guard_listing_hidden();

drop policy if exists "see active or own listings" on public.listings;
create policy "see active or own listings" on public.listings for select
  using ((status = 'active' and hidden_at is null and not public.is_suspended(owner_id))
         or owner_id = auth.uid() or public.is_staff());
drop policy if exists "create own listings" on public.listings;
create policy "create own listings" on public.listings for insert
  with check (owner_id = auth.uid() and is_sample = false and not public.is_suspended(auth.uid()));
drop policy if exists "update own listings" on public.listings;
create policy "update own listings" on public.listings for update using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and is_sample = false and not public.is_suspended(auth.uid()));

-- Images follow the visibility of their listing.
drop policy if exists "see images of visible listings" on public.listing_images;
create policy "see images of visible listings" on public.listing_images for select
  using (exists (select 1 from public.listings l where l.id = listing_id));

create or replace function public.available_listing_ids(p_start date, p_end date)
returns setof uuid language sql stable security definer set search_path = public as $$
  select l.id from public.listings l
   where l.status = 'active' and l.hidden_at is null and not public.is_suspended(l.owner_id)
     and public.listing_is_free(l.id, p_start, p_end);
$$;

-- ---------------------------------------------------------------- rentals: staff access, suspension, history
drop policy if exists "staff see rentals" on public.rentals;
create policy "staff see rentals" on public.rentals for select using (public.is_staff(array['manager', 'service', 'finance']));

drop policy if exists "staff read private" on public.profile_private;
create policy "staff read private" on public.profile_private for select using (public.is_staff(array['manager', 'service']));

-- Suspended users cannot request, approve or pay; hidden dresses cannot be booked.
create or replace function public.guard_rental() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if coalesce(current_setting('lidress.actor', true), '') = 'staff' then return new; end if;
  if tg_op = 'INSERT' then
    if public.is_suspended(new.renter_id) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
    if public.is_suspended(new.owner_id)
       or exists (select 1 from public.listings l where l.id = new.listing_id and l.hidden_at is not null) then
      raise exception 'השמלה לא זמינה כרגע';
    end if;
  elsif new.status is distinct from old.status
        and new.status in ('approved', 'paid', 'handed_over', 'returned', 'completed')
        and uid is not null and public.is_suspended(uid) then
    raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות';
  end if;
  return new;
end $$;
drop trigger if exists rentals_guard on public.rentals;
create trigger rentals_guard before insert or update on public.rentals
  for each row execute function public.guard_rental();

create table if not exists public.rental_events (
  id bigserial primary key,
  rental_id uuid not null references public.rentals(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  actor_kind text not null check (actor_kind in ('renter', 'owner', 'staff', 'system')),
  from_status text,
  to_status text not null,
  note text
);
create index if not exists rental_events_rental_idx on public.rental_events (rental_id, at);
alter table public.rental_events enable row level security;
drop policy if exists "parties and staff see history" on public.rental_events;
create policy "parties and staff see history" on public.rental_events for select
  using (exists (select 1 from public.rentals r where r.id = rental_id));

create or replace function public.log_rental_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  k text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  k := case
         when coalesce(current_setting('lidress.actor', true), '') = 'staff' then 'staff'
         when uid is null or new.status = 'expired' or new.cancelled_by = 'system' then 'system'
         when uid = new.renter_id then 'renter'
         when uid = new.owner_id then 'owner'
         else 'system' end;
  insert into public.rental_events (rental_id, actor_id, actor_kind, from_status, to_status, note)
  values (new.id, case when k = 'system' then null else uid end, k,
          case when tg_op = 'UPDATE' then old.status end, new.status,
          case when k = 'staff' then nullif(current_setting('lidress.note', true), '') end);
  return new;
end $$;
drop trigger if exists rentals_log on public.rentals;
create trigger rentals_log after insert or update on public.rentals
  for each row execute function public.log_rental_event();

insert into public.rental_events (rental_id, at, actor_kind, to_status)
select r.id, r.created_at, 'system', r.status from public.rentals r
 where not exists (select 1 from public.rental_events e where e.rental_id = r.id);

-- ---------------------------------------------------------------- chat: staff notes, suspension
alter table public.messages add column if not exists kind text not null default 'user'
  check (kind in ('user', 'staff'));

create or replace function public.mask_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if new.kind = 'staff' then return new; end if;
  select status into st from public.rentals where id = new.rental_id;
  if st not in ('paid', 'handed_over', 'returned', 'completed', 'disputed') then
    new.body := regexp_replace(new.body, '\+?\d[\d\s\-]{7,}\d', '[מספר מוסתר עד התשלום]', 'g');
    new.body := regexp_replace(new.body, '(https?://\S+|www\.\S+)', '[קישור מוסתר עד התשלום]', 'gi');
  end if;
  return new;
end $$;

drop policy if exists "parties send messages" on public.messages;
create policy "parties send messages" on public.messages for insert
  with check (sender_id = auth.uid() and kind = 'user' and not public.is_suspended(auth.uid())
              and exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
drop policy if exists "staff read messages" on public.messages;
create policy "staff read messages" on public.messages for select using (public.is_staff(array['manager', 'service']));

-- ---------------------------------------------------------------- reports from users
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('listing', 'user', 'rental')),
  target_id uuid not null,
  reason text not null check (reason in ('inappropriate', 'misleading', 'fraud', 'behavior', 'damage', 'other')),
  details text check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  assigned_to uuid references public.profiles(id),
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_target_idx on public.reports (target_type, target_id);
alter table public.reports enable row level security;
drop trigger if exists reports_touch on public.reports;
create trigger reports_touch before update on public.reports for each row execute function public.touch_updated_at();
drop policy if exists "file a report" on public.reports;
create policy "file a report" on public.reports for insert
  with check (reporter_id = auth.uid()
              and (select count(*) from public.reports x
                    where x.reporter_id = auth.uid() and x.created_at > now() - interval '1 hour') < 10);
drop policy if exists "see own reports or staff" on public.reports;
create policy "see own reports or staff" on public.reports for select
  using (reporter_id = auth.uid() or public.is_staff(array['manager', 'service']));

-- ---------------------------------------------------------------- admin functions
-- Dashboard numbers for a date range (Israel time).
create or replace function public.admin_stats(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  perform public.require_staff();
  if p_to < p_from or p_to - p_from > 366 then raise exception 'טווח תאריכים לא תקין (עד שנה)'; end if;
  with paid as (
    select * from public.rentals
     where paid_at is not null and (paid_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
       and status in ('paid', 'handed_over', 'returned', 'completed', 'disputed')
  ), days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  )
  select jsonb_build_object(
    'users_total', (select count(*) from public.profiles where id not in (select public.sample_owner_ids())),
    'users_new', (select count(*) from public.profiles where id not in (select public.sample_owner_ids())
                    and (created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to),
    'users_suspended', (select count(*) from public.profile_private where suspended_at is not null),
    'listings_active', (select count(*) from public.listings where status = 'active' and hidden_at is null and not is_sample),
    'listings_new', (select count(*) from public.listings where not is_sample
                       and (created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to),
    'listings_hidden', (select count(*) from public.listings where hidden_at is not null),
    'requests', (select count(*) from public.rentals where (created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to),
    'pending_now', (select count(*) from public.rentals where status = 'pending' and respond_by > now()),
    'deals', (select count(*) from paid),
    'gmv', (select coalesce(sum(rent_amount), 0) from paid),
    'commission', (select coalesce(sum(commission), 0) from paid),
    'cancelled', (select count(*) from public.rental_events where to_status = 'cancelled'
                    and (at at time zone 'Asia/Jerusalem')::date between p_from and p_to),
    'disputes_open', (select count(*) from public.rentals where status = 'disputed'),
    'reports_open', (select count(*) from public.reports where status <> 'closed'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object(
                'day', d.day,
                'requests', (select count(*) from public.rentals r where (r.created_at at time zone 'Asia/Jerusalem')::date = d.day),
                'gmv', (select coalesce(sum(p.rent_amount), 0) from paid p where (p.paid_at at time zone 'Asia/Jerusalem')::date = d.day)
              ) order by d.day), '[]'::jsonb) from days d)
  ) into res;
  return res;
end $$;

-- Users with search and filter. p_filter: all | suspended | staff
create or replace function public.admin_users(p_search text default null, p_filter text default 'all',
                                              p_limit int default 25, p_offset int default 0)
returns table (id uuid, email text, first_name text, city text, phone text, created_at timestamptz,
               last_sign_in_at timestamptz, staff_role text, suspended_at timestamptz, suspended_reason text,
               listings int, rentals_as_renter int, rentals_as_owner int, reports_against int, total bigint)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(coalesce(p_search, '')), '');
begin
  perform public.require_staff(array['manager', 'service']);
  return query
  select p.id, u.email::text, p.first_name, p.city, pp.phone, p.created_at, u.last_sign_in_at,
         pp.staff_role, pp.suspended_at, pp.suspended_reason,
         (select count(*)::int from public.listings l where l.owner_id = p.id and l.status <> 'removed'),
         (select count(*)::int from public.rentals r where r.renter_id = p.id),
         (select count(*)::int from public.rentals r where r.owner_id = p.id),
         (select count(*)::int from public.reports x
           where (x.target_type = 'user' and x.target_id = p.id)
              or (x.target_type = 'listing' and x.target_id in (select l.id from public.listings l where l.owner_id = p.id))),
         count(*) over ()
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.profile_private pp on pp.id = p.id
   where p.id not in (select public.sample_owner_ids())
     and (p_filter = 'all' or (p_filter = 'suspended' and pp.suspended_at is not null)
          or (p_filter = 'staff' and pp.staff_role is not null))
     and (q is null or p.first_name ilike '%' || q || '%' or u.email ilike '%' || q || '%'
          or replace(coalesce(pp.phone, ''), '-', '') like '%' || replace(q, '-', '') || '%' or p.id::text = q)
   order by p.created_at desc
   limit greatest(least(p_limit, 100), 1) offset greatest(p_offset, 0);
end $$;

create or replace function public.admin_set_suspension(p_user uuid, p_suspend boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff(array['manager', 'service']);
  prev public.profile_private;
begin
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  if p_user = me then raise exception 'אי אפשר להשעות את עצמך'; end if;
  select * into prev from public.profile_private where id = p_user for update;
  if prev.id is null then raise exception 'המשתמשת לא נמצאה'; end if;
  if p_suspend and prev.staff_role is not null then raise exception 'קודם צריך להסיר את תפקיד הצוות שלה'; end if;
  update public.profile_private
     set suspended_at = case when p_suspend then now() end,
         suspended_reason = case when p_suspend then trim(p_reason) end
   where id = p_user;
  perform public.audit(case when p_suspend then 'user.suspend' else 'user.restore' end, 'user', p_user::text, trim(p_reason),
                       jsonb_build_object('suspended_at', prev.suspended_at, 'reason', prev.suspended_reason),
                       jsonb_build_object('suspended', p_suspend));
end $$;

create or replace function public.admin_set_listing_hidden(p_listing uuid, p_hide boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
begin
  perform public.require_staff(array['manager', 'service', 'content']);
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  select * into l from public.listings where id = p_listing for update;
  if l.id is null then raise exception 'השמלה לא נמצאה'; end if;
  update public.listings
     set hidden_at = case when p_hide then now() end,
         hidden_reason = case when p_hide then trim(p_reason) end
   where id = p_listing;
  perform public.audit(case when p_hide then 'listing.hide' else 'listing.restore' end, 'listing', p_listing::text, trim(p_reason),
                       jsonb_build_object('hidden_at', l.hidden_at, 'status', l.status, 'title', l.title),
                       jsonb_build_object('hidden', p_hide));
end $$;

-- Staff actions on a rental: cancel | dispute | resolve_complete | resolve_cancel | note
-- The reason is sent to both sides in the rental chat. Payments are test payments: no money moves.
create or replace function public.admin_rental_action(p_id uuid, p_action text, p_reason text)
returns public.rentals language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff(array['manager', 'service']);
  r public.rentals;
  before_status text;
  new_status text;
begin
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  select * into r from public.rentals where id = p_id for update;
  if r.id is null then raise exception 'ההזמנה לא נמצאה'; end if;
  before_status := r.status;
  new_status := case p_action
    when 'cancel' then case when r.status in ('pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed') then 'cancelled' end
    when 'dispute' then case when r.status in ('paid', 'handed_over', 'returned') then 'disputed' end
    when 'resolve_complete' then case when r.status = 'disputed' then 'completed' end
    when 'resolve_cancel' then case when r.status = 'disputed' then 'cancelled' end
    when 'note' then r.status
  end;
  if new_status is null then raise exception 'הפעולה לא אפשרית בסטטוס הנוכחי'; end if;
  perform set_config('lidress.actor', 'staff', true);
  perform set_config('lidress.note', trim(p_reason), true);
  if new_status <> r.status then
    update public.rentals set status = new_status,
           cancelled_by = case when new_status = 'cancelled' then 'admin' else cancelled_by end
     where id = p_id returning * into r;
  end if;
  insert into public.messages (rental_id, sender_id, body, kind) values (p_id, me, trim(p_reason), 'staff');
  perform set_config('lidress.actor', '', true);
  perform public.audit('rental.' || p_action, 'rental', r.code, trim(p_reason),
                       jsonb_build_object('status', before_status), jsonb_build_object('status', r.status));
  return r;
end $$;

-- Names, emails and phones of both sides of a rental.
create or replace function public.admin_rental_parties(p_id uuid)
returns table (side text, id uuid, first_name text, email text, phone text, suspended boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'service']);
  return query
  select s.side, p.id, p.first_name, u.email::text, pp.phone, pp.suspended_at is not null
    from public.rentals r
    cross join lateral (values ('renter', r.renter_id), ('owner', r.owner_id)) as s(side, uid)
    join public.profiles p on p.id = s.uid
    join auth.users u on u.id = p.id
    left join public.profile_private pp on pp.id = p.id
   where r.id = p_id;
end $$;

create or replace function public.admin_update_report(p_id uuid, p_status text, p_resolution text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff(array['manager', 'service']);
  prev public.reports;
begin
  if p_status not in ('open', 'in_progress', 'closed') then raise exception 'סטטוס לא מוכר'; end if;
  if p_status = 'closed' and char_length(trim(coalesce(p_resolution, ''))) < 3 then raise exception 'צריך לכתוב איך הטיפול הסתיים'; end if;
  select * into prev from public.reports where id = p_id for update;
  if prev.id is null then raise exception 'הדיווח לא נמצא'; end if;
  update public.reports
     set status = p_status,
         assigned_to = case when p_status = 'in_progress' then me else assigned_to end,
         resolution = coalesce(nullif(trim(coalesce(p_resolution, '')), ''), resolution)
   where id = p_id;
  perform public.audit('report.' || p_status, 'report', p_id::text, nullif(trim(coalesce(p_resolution, '')), ''),
                       jsonb_build_object('status', prev.status), jsonb_build_object('status', p_status));
end $$;

-- Give or remove a staff role by email (managers only). p_role null removes it.
create or replace function public.admin_set_staff_role(p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  prev_role text;
begin
  perform public.require_staff(array['manager']);
  if p_role is not null and p_role not in ('manager', 'service', 'finance', 'content') then raise exception 'תפקיד לא מוכר'; end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  if uid is null then raise exception 'אין משתמשת רשומה עם המייל הזה. היא צריכה להירשם לאתר קודם'; end if;
  select staff_role into prev_role from public.profile_private where id = uid for update;
  if prev_role = 'manager' and p_role is distinct from 'manager'
     and (select count(*) from public.profile_private where staff_role = 'manager') <= 1 then
    raise exception 'חייבת להישאר לפחות מנהלת אחת';
  end if;
  update public.profile_private set staff_role = p_role, suspended_at = null, suspended_reason = null where id = uid;
  perform public.audit('staff.role', 'user', uid::text, null, jsonb_build_object('role', prev_role), jsonb_build_object('role', p_role));
  return uid;
end $$;

-- Totals per owner for paid rentals in a date range (what each owner should receive).
create or replace function public.admin_finance(p_from date, p_to date)
returns table (owner_id uuid, first_name text, email text, deals int, gross bigint, commission bigint, net bigint, deposits bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'finance']);
  return query
  select r.owner_id, p.first_name, u.email::text, count(*)::int, sum(r.rent_amount)::bigint,
         sum(r.commission)::bigint, sum(r.owner_net)::bigint, sum(r.deposit)::bigint
    from public.rentals r
    join public.profiles p on p.id = r.owner_id
    join auth.users u on u.id = r.owner_id
   where r.paid_at is not null and (r.paid_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
     and r.status in ('paid', 'handed_over', 'returned', 'completed', 'disputed')
   group by r.owner_id, p.first_name, u.email
   order by sum(r.owner_net) desc;
end $$;

-- Flat list of rentals for CSV export. Logged in the audit log.
create or replace function public.admin_export_rentals(p_from date, p_to date)
returns table (code text, status text, created_at timestamptz, paid_at timestamptz, start_date date, end_date date, days int,
               dress text, renter text, renter_email text, owner text, owner_email text,
               rent_amount int, commission int, owner_net int, deposit int, cancelled_by text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'finance']);
  perform public.audit('export.rentals', 'report', null, null, null, jsonb_build_object('from', p_from, 'to', p_to));
  return query
  select r.code, r.status, r.created_at, r.paid_at, r.start_date, r.end_date, r.days,
         r.snapshot->>'title', rp.first_name, ru.email::text, op.first_name, ou.email::text,
         r.rent_amount, r.commission, r.owner_net, r.deposit, r.cancelled_by
    from public.rentals r
    join public.profiles rp on rp.id = r.renter_id join auth.users ru on ru.id = r.renter_id
    join public.profiles op on op.id = r.owner_id join auth.users ou on ou.id = r.owner_id
   where (r.created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
   order by r.created_at;
end $$;

-- ---------------------------------------------------------------- API access
grant select on public.rental_events to authenticated;
grant select on public.admin_audit to authenticated;
grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details) on public.reports to authenticated;

revoke execute on function public.audit(text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.require_staff(text[]) from public, anon;
revoke execute on function public.admin_stats(date, date) from public, anon;
revoke execute on function public.admin_users(text, text, int, int) from public, anon;
revoke execute on function public.admin_set_suspension(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_set_listing_hidden(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_rental_action(uuid, text, text) from public, anon;
revoke execute on function public.admin_rental_parties(uuid) from public, anon;
revoke execute on function public.admin_update_report(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_staff_role(text, text) from public, anon;
revoke execute on function public.admin_finance(date, date) from public, anon;
revoke execute on function public.admin_export_rentals(date, date) from public, anon;
grant execute on function public.staff_role(), public.is_staff(text[]), public.require_staff(text[]),
  public.admin_stats(date, date), public.admin_users(text, text, int, int), public.admin_set_suspension(uuid, boolean, text),
  public.admin_set_listing_hidden(uuid, boolean, text), public.admin_rental_action(uuid, text, text),
  public.admin_rental_parties(uuid), public.admin_update_report(uuid, text, text), public.admin_set_staff_role(text, text),
  public.admin_finance(date, date), public.admin_export_rentals(date, date) to authenticated;

