-- LiDress database schema (Supabase / Postgres)
-- Run once in the Supabase SQL editor of a new project.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  city text not null default '',
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.profile_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  phone text,
  marketing_opt_in boolean not null default false,
  terms_accepted_at timestamptz,
  is_admin boolean not null default false
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, first_name, city)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'first_name', ''),
          coalesce(new.raw_user_meta_data->>'city', ''));
  insert into public.profile_private (id, phone, marketing_opt_in, terms_accepted_at)
  values (new.id,
          nullif(new.raw_user_meta_data->>'phone', ''),
          coalesce((new.raw_user_meta_data->>'marketing_opt_in')::boolean, false),
          case when coalesce((new.raw_user_meta_data->>'terms_accepted')::boolean, false) then now() end);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- listings
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '',
  category text not null,
  size text not null,
  color text not null default '',
  length text,
  sleeve text,
  modest boolean not null default false,
  brand text,
  condition text not null default 'כמו חדשה',
  price_event int not null check (price_event between 50 and 5000),
  price_extra_day int not null default 0 check (price_extra_day between 0 and 1000),
  deposit int not null default 0 check (deposit between 0 and 10000),
  cleaning text not null default 'included' check (cleaning in ('included', 'renter')),
  city text not null,
  area_note text,
  buffer_days int not null default 1 check (buffer_days between 0 and 7),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'removed')),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index listings_status_idx on public.listings (status, created_at desc);
create index listings_owner_idx on public.listings (owner_id);

create table public.listing_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  url text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index listing_images_listing_idx on public.listing_images (listing_id, position);

create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  note text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index blocks_listing_idx on public.blocks (listing_id);

-- ---------------------------------------------------------------- rentals
create sequence public.rental_code_seq start 10001;

create table public.rentals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('LD-' || nextval('public.rental_code_seq')),
  listing_id uuid not null references public.listings(id) on delete restrict,
  renter_id uuid not null references public.profiles(id),
  owner_id uuid not null references public.profiles(id),
  start_date date not null,
  end_date date not null,
  days int not null,
  rent_amount int not null,      -- agorot, paid by the renter
  commission int not null,       -- agorot, 18% of rent_amount
  owner_net int not null,        -- agorot
  deposit int not null,          -- agorot, held separately
  snapshot jsonb not null,       -- listing terms at request time
  message text,
  status text not null default 'pending' check (status in
    ('pending', 'approved', 'declined', 'expired', 'cancelled', 'paid', 'handed_over', 'returned', 'completed', 'disputed')),
  cancelled_by text,
  respond_by timestamptz not null,
  pay_by timestamptz,
  paid_at timestamptz,
  hold daterange not null,       -- dates incl. preparation days before and after
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  constraint rentals_no_overlap exclude using gist (listing_id with =, hold with &&)
    where (status in ('approved', 'paid', 'handed_over', 'returned', 'disputed'))
);
create index rentals_renter_idx on public.rentals (renter_id, created_at desc);
create index rentals_owner_idx on public.rentals (owner_id, created_at desc);
create index rentals_listing_idx on public.rentals (listing_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null references public.rentals(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_rental_idx on public.messages (rental_id, created_at);

-- ---------------------------------------------------------------- helpers
create or replace function public.il_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Jerusalem')::date $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger listings_touch before update on public.listings for each row execute function public.touch_updated_at();
create trigger rentals_touch before update on public.rentals for each row execute function public.touch_updated_at();

-- Requests that were not answered, and approvals that were not paid, expire.
create or replace function public.expire_stale() returns void
language sql security definer set search_path = public as $$
  update public.rentals set status = 'expired'
   where (status = 'pending' and respond_by < now())
      or (status = 'approved' and pay_by < now());
$$;

-- Is the listing free on [p_start, p_end], counting preparation days? Ignores one rental (for re-checks).
create or replace function public.listing_is_free(p_listing uuid, p_start date, p_end date, p_ignore uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare b int;
begin
  select buffer_days into b from public.listings where id = p_listing;
  if exists (
    select 1 from public.rentals r
     where r.listing_id = p_listing and (p_ignore is null or r.id <> p_ignore)
       and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed')
       and r.hold && daterange(p_start - b, p_end + b, '[]')) then
    return false;
  end if;
  if exists (
    select 1 from public.blocks k
     where k.listing_id = p_listing
       and daterange(k.start_date, k.end_date, '[]') && daterange(p_start - b, p_end + b, '[]')) then
    return false;
  end if;
  return true;
end $$;

-- Busy days of a listing, without any personal details. kind: booked | prep | blocked
create or replace function public.busy_ranges(p_listing uuid)
returns table (start_date date, end_date date, kind text)
language sql stable security definer set search_path = public as $$
  select r.start_date, r.end_date, 'booked' from public.rentals r
   where r.listing_id = p_listing and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed')
  union all
  select lower(r.hold), r.start_date - 1, 'prep' from public.rentals r
   where r.listing_id = p_listing and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed')
     and lower(r.hold) < r.start_date
  union all
  select r.end_date + 1, upper(r.hold) - 1, 'prep' from public.rentals r
   where r.listing_id = p_listing and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed')
     and upper(r.hold) - 1 > r.end_date
  union all
  select k.start_date, k.end_date, 'blocked' from public.blocks k where k.listing_id = p_listing;
$$;

-- Active listings that are free on the given dates (for the date filter).
create or replace function public.available_listing_ids(p_start date, p_end date)
returns setof uuid language sql stable security definer set search_path = public as $$
  select l.id from public.listings l
   where l.status = 'active' and public.listing_is_free(l.id, p_start, p_end);
$$;

-- ---------------------------------------------------------------- rental flow
create or replace function public.request_rental(p_listing uuid, p_start date, p_end date, p_message text default null)
returns public.rentals language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  l public.listings;
  img text;
  d int;
  rent int;
  com int;
  r public.rentals;
begin
  if uid is null then raise exception 'צריך להתחבר כדי לשלוח בקשה'; end if;
  perform public.expire_stale();
  select * into l from public.listings where id = p_listing;
  if l.id is null or l.status <> 'active' then raise exception 'השמלה לא זמינה כרגע'; end if;
  if l.is_sample then raise exception 'זו שמלה לדוגמה ואי אפשר להזמין אותה'; end if;
  if l.owner_id = uid then raise exception 'אי אפשר להזמין שמלה שלך'; end if;
  if p_end < p_start then raise exception 'תאריך ההחזרה לפני תאריך ההתחלה'; end if;
  if p_start < public.il_today() + 2 then raise exception 'אפשר להזמין החל מיומיים מהיום'; end if;
  d := p_end - p_start + 1;
  if d > 7 then raise exception 'אפשר להשכיר עד 7 ימים'; end if;
  if not public.listing_is_free(p_listing, p_start, p_end) then raise exception 'התאריכים האלה כבר תפוסים'; end if;
  if exists (select 1 from public.rentals x where x.listing_id = p_listing and x.renter_id = uid
             and x.status in ('pending', 'approved')) then
    raise exception 'כבר יש לך בקשה פתוחה לשמלה הזו';
  end if;
  select url into img from public.listing_images where listing_id = p_listing order by position limit 1;
  rent := l.price_event * 100 + greatest(d - 3, 0) * l.price_extra_day * 100;
  com := round(rent * 0.18);
  insert into public.rentals (listing_id, renter_id, owner_id, start_date, end_date, days, rent_amount, commission,
                              owner_net, deposit, snapshot, message, respond_by, hold)
  values (p_listing, uid, l.owner_id, p_start, p_end, d, rent, com, rent - com, l.deposit * 100,
          jsonb_build_object('title', l.title, 'image', img, 'cleaning', l.cleaning, 'city', l.city,
                             'area_note', l.area_note, 'price_event', l.price_event, 'price_extra_day', l.price_extra_day,
                             'deposit', l.deposit, 'size', l.size, 'buffer_days', l.buffer_days),
          nullif(trim(p_message), ''),
          least(now() + interval '24 hours', (p_start::timestamp at time zone 'Asia/Jerusalem')),
          daterange(p_start - l.buffer_days, p_end + l.buffer_days, '[]'))
  returning * into r;
  return r;
end $$;

-- One entry point for every change of state, with checks of who may do what.
-- actions: approve, decline, pay, cancel, handover, return_ok, dispute
create or replace function public.rental_action(p_id uuid, p_action text)
returns public.rentals language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  is_owner boolean;
  is_renter boolean;
begin
  if uid is null then raise exception 'צריך להתחבר'; end if;
  perform public.expire_stale();
  select * into r from public.rentals where id = p_id for update;
  if r.id is null then raise exception 'ההזמנה לא נמצאה'; end if;
  is_owner := r.owner_id = uid;
  is_renter := r.renter_id = uid;
  if not (is_owner or is_renter) then raise exception 'אין הרשאה'; end if;

  if p_action = 'approve' then
    if not is_owner or r.status <> 'pending' then raise exception 'אי אפשר לאשר את הבקשה הזו'; end if;
    if not public.listing_is_free(r.listing_id, r.start_date, r.end_date, r.id) then
      raise exception 'התאריכים כבר תפוסים בהזמנה אחרת';
    end if;
    update public.rentals set status = 'approved',
      pay_by = least(now() + interval '12 hours', (r.start_date::timestamp at time zone 'Asia/Jerusalem'))
     where id = p_id returning * into r;
  elsif p_action = 'decline' then
    if not is_owner or r.status <> 'pending' then raise exception 'אי אפשר לדחות את הבקשה הזו'; end if;
    update public.rentals set status = 'declined' where id = p_id returning * into r;
  elsif p_action = 'pay' then
    -- test payment only: no card is charged until a payment provider is connected
    if not is_renter or r.status <> 'approved' then raise exception 'אי אפשר לשלם על ההזמנה הזו'; end if;
    update public.rentals set status = 'paid', paid_at = now() where id = p_id returning * into r;
    update public.rentals set status = 'declined', cancelled_by = 'system'
     where listing_id = r.listing_id and id <> r.id and status = 'pending' and hold && r.hold;
  elsif p_action = 'cancel' then
    if is_renter and r.status in ('pending', 'approved', 'paid') then
      update public.rentals set status = 'cancelled', cancelled_by = 'renter' where id = p_id returning * into r;
    elsif is_owner and r.status in ('approved', 'paid') then
      update public.rentals set status = 'cancelled', cancelled_by = 'owner' where id = p_id returning * into r;
    else
      raise exception 'אי אפשר לבטל בשלב הזה';
    end if;
  elsif p_action = 'handover' then
    if not is_owner or r.status <> 'paid' then raise exception 'אפשר לסמן מסירה רק אחרי תשלום'; end if;
    update public.rentals set status = 'handed_over' where id = p_id returning * into r;
  elsif p_action = 'return_ok' then
    if not is_owner or r.status <> 'handed_over' then raise exception 'אפשר לאשר החזרה רק אחרי מסירה'; end if;
    update public.rentals set status = 'completed' where id = p_id returning * into r;
  elsif p_action = 'dispute' then
    if r.status not in ('paid', 'handed_over', 'returned') then raise exception 'אפשר לפתוח בירור רק בהזמנה פעילה'; end if;
    update public.rentals set status = 'disputed' where id = p_id returning * into r;
  else
    raise exception 'פעולה לא מוכרת';
  end if;
  return r;
end $$;

-- Phone of the other side, only after payment.
create or replace function public.rental_contact(p_id uuid)
returns table (first_name text, phone text)
language sql stable security definer set search_path = public as $$
  select p.first_name, pp.phone
    from public.rentals r
    join public.profiles p on p.id = case when r.owner_id = auth.uid() then r.renter_id else r.owner_id end
    join public.profile_private pp on pp.id = p.id
   where r.id = p_id and auth.uid() in (r.owner_id, r.renter_id)
     and r.status in ('paid', 'handed_over', 'returned', 'completed', 'disputed');
$$;

-- Hide phone numbers and links in chat until the rental is paid.
create or replace function public.mask_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  select status into st from public.rentals where id = new.rental_id;
  if st not in ('paid', 'handed_over', 'returned', 'completed', 'disputed') then
    new.body := regexp_replace(new.body, '\+?\d[\d\s\-]{7,}\d', '[מספר מוסתר עד התשלום]', 'g');
    new.body := regexp_replace(new.body, '(https?://\S+|www\.\S+)', '[קישור מוסתר עד התשלום]', 'gi');
  end if;
  return new;
end $$;
create trigger messages_mask before insert on public.messages for each row execute function public.mask_message();

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.listings enable row level security;
alter table public.listing_images enable row level security;
alter table public.favorites enable row level security;
alter table public.blocks enable row level security;
alter table public.rentals enable row level security;
alter table public.messages enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy "read own private" on public.profile_private for select using (id = auth.uid());
create policy "update own private" on public.profile_private for update using (id = auth.uid()) with check (id = auth.uid() and is_admin = false);

create policy "see active or own listings" on public.listings for select
  using (status = 'active' or owner_id = auth.uid());
create policy "create own listings" on public.listings for insert with check (owner_id = auth.uid() and is_sample = false);
create policy "update own listings" on public.listings for update using (owner_id = auth.uid()) with check (owner_id = auth.uid() and is_sample = false);
create policy "delete own listings" on public.listings for delete using (owner_id = auth.uid());

create policy "see images of visible listings" on public.listing_images for select
  using (exists (select 1 from public.listings l where l.id = listing_id and (l.status = 'active' or l.owner_id = auth.uid())));
create policy "manage own images" on public.listing_images for all
  using (exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()));

create policy "own favorites" on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "see own blocks" on public.blocks for select
  using (exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()));
create policy "manage own blocks" on public.blocks for all
  using (exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()));

create policy "parties see rentals" on public.rentals for select using (auth.uid() in (renter_id, owner_id));

create policy "parties read messages" on public.messages for select
  using (exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
create policy "parties send messages" on public.messages for insert
  with check (sender_id = auth.uid() and exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));

revoke execute on function public.expire_stale() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.expire_stale() to authenticated;


-- ---------------------------------------------------------------- API access (explicit, since new tables are not exposed automatically)
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.listings, public.listing_images to anon, authenticated;
grant update (first_name, city, bio, avatar_url) on public.profiles to authenticated;
grant select on public.profile_private to authenticated;
grant update (phone, marketing_opt_in) on public.profile_private to authenticated;
grant insert, update, delete on public.listings, public.listing_images to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;
grant select on public.rentals to authenticated;
grant select, insert on public.messages to authenticated;

-- ---------------------------------------------------------------- storage for photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- live chat
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.rentals;
