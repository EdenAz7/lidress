-- LiDress migration 5: notifications, handover code and photos, return window, reviews, model height,
-- business-day pricing (5 business days, +2 when the renter cleans), bridesmaid dresses, an editable
-- home banner, and profile completion after sign-in with Google.
-- Run after site.sql. Safe to run again.

-- ================================================================ listings: model height
alter table public.listings add column if not exists model_height int;
alter table public.listings drop constraint if exists listings_model_height_check;
alter table public.listings add constraint listings_model_height_check check (model_height is null or model_height between 130 and 200);

-- ================================================================ event types: bridesmaid
alter table public.listings drop constraint if exists listings_category_check;
alter table public.listings add constraint listings_category_check check (category in ('ערב', 'כלה', 'בת מצווה', 'שושבינה'));

-- ================================================================ rentals: handover and return times
alter table public.rentals add column if not exists handed_over_at timestamptz;
alter table public.rentals add column if not exists returned_at timestamptz;

-- Rental days are counted in business days: Friday and Saturday are not counted.
-- The event price covers 5 business days. When the renter returns the dress after dry cleaning,
-- she gets 2 more business days at no cost. A rental may be up to 5 business days longer than that,
-- and never longer than 14 calendar days.
create or replace function public.business_days(p_start date, p_end date) returns int
language sql immutable as $$
  select count(*)::int from generate_series(p_start, p_end, interval '1 day') d where extract(isodow from d) not in (5, 6);
$$;
create or replace function public.included_days(p_cleaning text) returns int
language sql immutable as $$ select case when p_cleaning = 'renter' then 7 else 5 end $$;
create or replace function public.max_days(p_cleaning text) returns int
language sql immutable as $$ select public.included_days(p_cleaning) + 5 $$;

create or replace function public.request_rental(p_listing uuid, p_start date, p_end date, p_message text default null)
returns public.rentals language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  l public.listings;
  img text;
  d int;
  bd int;
  inc int;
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
  bd := public.business_days(p_start, p_end);
  inc := public.included_days(l.cleaning);
  if d > 14 then raise exception 'אפשר להשכיר עד 14 ימים'; end if;
  if bd > public.max_days(l.cleaning) then raise exception 'אפשר להשכיר עד % ימי עסקים', public.max_days(l.cleaning); end if;
  if not public.listing_is_free(p_listing, p_start, p_end) then raise exception 'התאריכים האלה כבר תפוסים'; end if;
  if exists (select 1 from public.rentals x where x.listing_id = p_listing and x.renter_id = uid
             and x.status in ('pending', 'approved')) then
    raise exception 'כבר יש לך בקשה פתוחה לשמלה הזו';
  end if;
  select url into img from public.listing_images where listing_id = p_listing order by position limit 1;
  rent := l.price_event * 100 + greatest(bd - inc, 0) * l.price_extra_day * 100;
  com := round(rent * 0.18);
  insert into public.rentals (listing_id, renter_id, owner_id, start_date, end_date, days, rent_amount, commission,
                              owner_net, deposit, snapshot, message, respond_by, hold)
  values (p_listing, uid, l.owner_id, p_start, p_end, d, rent, com, rent - com, l.deposit * 100,
          jsonb_build_object('title', l.title, 'image', img, 'cleaning', l.cleaning, 'city', l.city,
                             'area_note', l.area_note, 'price_event', l.price_event, 'price_extra_day', l.price_extra_day,
                             'deposit', l.deposit, 'size', l.size, 'buffer_days', l.buffer_days, 'included_days', inc, 'business_days', bd),
          nullif(trim(p_message), ''),
          least(now() + interval '24 hours', (p_start::timestamp at time zone 'Asia/Jerusalem')),
          daterange(p_start - l.buffer_days, p_end + l.buffer_days, '[]'))
  returning * into r;
  return r;
end $$;

-- ================================================================ handover code
-- A 4-digit code that only the renter sees. She gives it to the owner at pickup; the owner types it
-- to confirm the handover. It proves the dress was handed over and, later, releases the owner's payout.
create table if not exists public.rental_secrets (
  rental_id uuid primary key references public.rentals(id) on delete cascade,
  handover_code text not null check (handover_code ~ '^[0-9]{4}$'),
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.rental_secrets enable row level security;
drop policy if exists "renter sees the code" on public.rental_secrets;
create policy "renter sees the code" on public.rental_secrets for select
  using (exists (select 1 from public.rentals r where r.id = rental_id and r.renter_id = auth.uid()));
revoke all on public.rental_secrets from anon, authenticated;
grant select (rental_id, handover_code) on public.rental_secrets to authenticated;

create or replace function public.make_handover_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    insert into public.rental_secrets (rental_id, handover_code)
    values (new.id, lpad(floor(random() * 10000)::int::text, 4, '0'))
    on conflict (rental_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists rentals_handover_code on public.rentals;
create trigger rentals_handover_code after insert or update on public.rentals
  for each row execute function public.make_handover_code();

insert into public.rental_secrets (rental_id, handover_code)
select id, lpad(floor(random() * 10000)::int::text, 4, '0') from public.rentals where status = 'paid'
on conflict (rental_id) do nothing;

-- The owner types the code. A wrong code does not raise an error, so the attempt is counted.
create or replace function public.confirm_handover(p_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  s public.rental_secrets;
begin
  select * into r from public.rentals where id = p_id for update;
  if r.id is null or r.owner_id is distinct from uid then raise exception 'אין הרשאה'; end if;
  if r.status <> 'paid' then raise exception 'אפשר לאשר מסירה רק בהזמנה ששולמה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  select * into s from public.rental_secrets where rental_id = p_id for update;
  if s.rental_id is null then raise exception 'לא נמצא קוד מסירה להזמנה'; end if;
  if s.attempts >= 5 then
    raise exception 'היו יותר מדי ניסיונות. השוכרת יכולה לאשר בעצמה שקיבלה את השמלה, או לפנות לשירות';
  end if;
  if trim(coalesce(p_code, '')) <> s.handover_code then
    update public.rental_secrets set attempts = attempts + 1 where rental_id = p_id;
    return jsonb_build_object('ok', false, 'left', 4 - s.attempts);
  end if;
  update public.rentals set status = 'handed_over', handed_over_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ================================================================ rental flow, version 2
-- handover   -> only with the code (confirm_handover), or the renter confirms "received"
-- received   -> renter, after payment: she got the dress
-- returned   -> renter, after handover: she gave the dress back. The owner has 48 hours to confirm
--               or to open a dispute; after that the rental completes on its own.
create or replace function public.expire_stale() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('lidress.actor', 'system', true);
  update public.rentals set status = 'expired'
   where (status = 'pending' and respond_by < now())
      or (status = 'approved' and pay_by < now());
  update public.rentals set status = 'completed'
   where status = 'returned' and returned_at < now() - interval '48 hours';
  perform set_config('lidress.actor', '', true);
end $$;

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
    raise exception 'כדי לאשר מסירה צריך את קוד המסירה מהשוכרת';
  elsif p_action = 'received' then
    if not is_renter or r.status <> 'paid' then raise exception 'אפשר לאשר קבלה רק אחרי תשלום'; end if;
    update public.rentals set status = 'handed_over', handed_over_at = now() where id = p_id returning * into r;
  elsif p_action = 'returned' then
    if not is_renter or r.status <> 'handed_over' then raise exception 'אפשר לסמן החזרה רק אחרי מסירה'; end if;
    update public.rentals set status = 'returned', returned_at = now() where id = p_id returning * into r;
  elsif p_action = 'return_ok' then
    if not is_owner or r.status not in ('handed_over', 'returned') then raise exception 'אפשר לאשר החזרה רק אחרי מסירה'; end if;
    update public.rentals set status = 'completed', returned_at = coalesce(returned_at, now()) where id = p_id returning * into r;
  elsif p_action = 'dispute' then
    if r.status not in ('paid', 'handed_over', 'returned') then raise exception 'אפשר לפתוח בירור רק בהזמנה פעילה'; end if;
    update public.rentals set status = 'disputed' where id = p_id returning * into r;
  else
    raise exception 'פעולה לא מוכרת';
  end if;
  return r;
end $$;

-- History: automatic changes (expiry, auto-complete) are logged as the system.
create or replace function public.log_rental_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  actor text := coalesce(current_setting('lidress.actor', true), '');
  k text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  k := case
         when actor = 'staff' then 'staff'
         when actor = 'system' or uid is null or new.status = 'expired' or new.cancelled_by = 'system' then 'system'
         when uid = new.renter_id then 'renter'
         when uid = new.owner_id then 'owner'
         else 'system' end;
  insert into public.rental_events (rental_id, actor_id, actor_kind, from_status, to_status, note)
  values (new.id, case when k = 'system' then null else uid end, k,
          case when tg_op = 'UPDATE' then old.status end, new.status,
          case when k = 'staff' then nullif(current_setting('lidress.note', true), '') end);
  return new;
end $$;

-- ================================================================ handover and return photos
-- Private photos, readable only by the two sides and the service team. The time is set by the server.
create table if not exists public.rental_photos (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null references public.rentals(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id),
  stage text not null check (stage in ('handover', 'return')),
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists rental_photos_rental_idx on public.rental_photos (rental_id, created_at);
alter table public.rental_photos enable row level security;
drop policy if exists "parties and staff see photos" on public.rental_photos;
create policy "parties and staff see photos" on public.rental_photos for select
  using (public.is_staff(array['manager', 'service'])
         or exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
-- How many photos the signed-in user already added to this stage (at most 12 each).
create or replace function public.rental_photo_count(p_rental uuid, p_stage text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.rental_photos where rental_id = p_rental and author_id = auth.uid() and stage = p_stage;
$$;
drop policy if exists "parties add photos" on public.rental_photos;
create policy "parties add photos" on public.rental_photos for insert
  with check (author_id = auth.uid() and not public.is_suspended(auth.uid())
              and path like rental_id::text || '/' || auth.uid()::text || '/%'
              and exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)
                          and r.status in ('paid', 'handed_over', 'returned', 'disputed'))
              and public.rental_photo_count(rental_id, stage) < 12);
revoke all on public.rental_photos from anon, authenticated;
grant select on public.rental_photos to authenticated;
grant insert (rental_id, author_id, stage, path) on public.rental_photos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rental-photos', 'rental-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Path: <rental id>/<user id>/<file>
drop policy if exists "rental photos: upload" on storage.objects;
create policy "rental photos: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'rental-photos'
              and (storage.foldername(name))[2] = auth.uid()::text
              and exists (select 1 from public.rentals r where r.id::text = (storage.foldername(name))[1]
                          and auth.uid() in (r.renter_id, r.owner_id)
                          and r.status in ('paid', 'handed_over', 'returned', 'disputed')));
drop policy if exists "rental photos: read" on storage.objects;
create policy "rental photos: read" on storage.objects for select to authenticated
  using (bucket_id = 'rental-photos'
         and (public.is_staff(array['manager', 'service'])
              or exists (select 1 from public.rentals r where r.id::text = (storage.foldername(name))[1]
                         and auth.uid() in (r.renter_id, r.owner_id))));

-- ================================================================ notifications (in the site)
create table if not exists public.notifications (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  rental_id uuid references public.rentals(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "own notifications" on public.notifications;
create policy "own notifications" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "mark own notifications read" on public.notifications;
create policy "mark own notifications read" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_rental uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, link, rental_id)
  select p_user, p_kind, p_title, p_body, case when p_rental is not null then '/r/' || p_rental end, p_rental
   where p_user is not null;
$$;
revoke execute on function public.notify(uuid, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.notify_rental() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text := coalesce(new.snapshot->>'title', 'השמלה');
  renter text;
  owner text;
begin
  select first_name into renter from public.profiles where id = new.renter_id;
  select first_name into owner from public.profiles where id = new.owner_id;
  if tg_op = 'INSERT' then
    perform public.notify(new.owner_id, 'request', 'בקשה חדשה: ' || t,
      renter || ' רוצה לשכור את השמלה. יש לך 24 שעות לענות.', new.id);
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  case new.status
    when 'approved' then
      perform public.notify(new.renter_id, 'approved', 'הבקשה אושרה!', owner || ' אישרה את ההשכרה של ' || t || '. אפשר לשלם עכשיו.', new.id);
    when 'declined' then
      perform public.notify(new.renter_id, 'declined', 'הבקשה לא אושרה',
        case when new.cancelled_by = 'system' then 'התאריכים של ' || t || ' נתפסו בהזמנה אחרת.' else owner || ' לא יכולה להשכיר את ' || t || ' בתאריכים האלה.' end, new.id);
    when 'expired' then
      perform public.notify(new.renter_id, 'expired', 'הבקשה פקעה',
        case when old.status = 'pending' then 'לא התקבלה תשובה בזמן על ' || t || '.' else 'התשלום על ' || t || ' לא בוצע בזמן.' end, new.id);
      perform public.notify(new.owner_id, 'expired', 'בקשה פקעה',
        case when old.status = 'pending' then 'הבקשה של ' || renter || ' ל' || t || ' פקעה כי לא נענתה בזמן.' else renter || ' לא שילמה בזמן על ' || t || '.' end, new.id);
    when 'paid' then
      perform public.notify(new.owner_id, 'paid', 'ההזמנה שולמה', renter || ' שילמה על ' || t || '. עכשיו מתאמות מסירה בצ׳אט.', new.id);
      perform public.notify(new.renter_id, 'paid', 'ההזמנה סופית', 'קוד המסירה שלך מחכה בעמוד ההזמנה. נותנים אותו למשכירה כשמקבלים את השמלה.', new.id);
    when 'cancelled' then
      if new.cancelled_by = 'renter' then
        perform public.notify(new.owner_id, 'cancelled', 'הזמנה בוטלה', renter || ' ביטלה את ההזמנה של ' || t || '.', new.id);
      elsif new.cancelled_by = 'owner' then
        perform public.notify(new.renter_id, 'cancelled', 'הזמנה בוטלה', owner || ' ביטלה את ההזמנה של ' || t || '.', new.id);
      else
        perform public.notify(new.renter_id, 'cancelled', 'הזמנה בוטלה', 'צוות LiDress ביטל את ההזמנה של ' || t || '. ההסבר בצ׳אט.', new.id);
        perform public.notify(new.owner_id, 'cancelled', 'הזמנה בוטלה', 'צוות LiDress ביטל את ההזמנה של ' || t || '. ההסבר בצ׳אט.', new.id);
      end if;
    when 'handed_over' then
      perform public.notify(new.renter_id, 'handed_over', 'המסירה נרשמה', 'תהני באירוע! בסוף ההשכרה מסמנים כאן שהחזרת את השמלה.', new.id);
      perform public.notify(new.owner_id, 'handed_over', 'המסירה נרשמה', t || ' אצל ' || renter || '. כדאי לצלם את השמלה כשהיא חוזרת.', new.id);
    when 'returned' then
      perform public.notify(new.owner_id, 'returned', renter || ' החזירה את השמלה',
        'יש לך 48 שעות לבדוק את ' || t || ' ולאשר שהיא תקינה, או לדווח על בעיה. אחרי זה ההשכרה נסגרת.', new.id);
    when 'completed' then
      perform public.notify(new.renter_id, 'completed', 'ההשכרה הושלמה', 'איך היה? אפשר לדרג את ' || owner || ' ואת השמלה.', new.id);
      perform public.notify(new.owner_id, 'completed', 'ההשכרה הושלמה', 'אפשר לדרג את ' || renter || '.', new.id);
    when 'disputed' then
      perform public.notify(new.renter_id, 'disputed', 'נפתח בירור', 'צוות LiDress בודק את ההזמנה של ' || t || ' ויחזור אלייך.', new.id);
      perform public.notify(new.owner_id, 'disputed', 'נפתח בירור', 'צוות LiDress בודק את ההזמנה של ' || t || ' ויחזור אלייך.', new.id);
    else null;
  end case;
  return new;
end $$;
drop trigger if exists rentals_notify on public.rentals;
create trigger rentals_notify after insert or update on public.rentals
  for each row execute function public.notify_rental();

-- A new chat message: one unread notice per conversation, refreshed with the latest message.
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.rentals;
  who text;
  target uuid;
  preview text := left(new.body, 120);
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
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_message();

-- ================================================================ reviews
-- After a completed rental, each side may rate the other once, within 14 days.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  rental_id uuid not null references public.rentals(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete set null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  author_role text not null check (author_role in ('renter', 'owner')),
  stars int not null check (stars between 1 and 5),
  body text check (char_length(body) <= 1000),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  unique (rental_id, author_id)
);
create index if not exists reviews_target_idx on public.reviews (target_id, created_at desc);
create index if not exists reviews_listing_idx on public.reviews (listing_id, created_at desc);
alter table public.reviews enable row level security;
drop policy if exists "reviews are public" on public.reviews;
create policy "reviews are public" on public.reviews for select
  using (hidden_at is null or author_id = auth.uid() or public.is_staff(array['manager', 'service']));
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;

create or replace function public.leave_review(p_rental uuid, p_stars int, p_body text default null)
returns public.reviews language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  done_at timestamptz;
  rv public.reviews;
begin
  select * into r from public.rentals where id = p_rental;
  if r.id is null or uid not in (r.renter_id, r.owner_id) then raise exception 'אין הרשאה'; end if;
  if r.status <> 'completed' then raise exception 'אפשר לדרג רק אחרי שההשכרה הושלמה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  select max(at) into done_at from public.rental_events where rental_id = p_rental and to_status = 'completed';
  if coalesce(done_at, r.updated_at) < now() - interval '14 days' then raise exception 'עברו 14 יום מסיום ההשכרה, ואי אפשר כבר לדרג'; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'בחרי דירוג בין 1 ל-5 כוכבים'; end if;
  if exists (select 1 from public.reviews where rental_id = p_rental and author_id = uid) then raise exception 'כבר דירגת את ההשכרה הזו'; end if;
  insert into public.reviews (rental_id, listing_id, author_id, target_id, author_role, stars, body)
  values (p_rental, r.listing_id, uid, case when uid = r.renter_id then r.owner_id else r.renter_id end,
          case when uid = r.renter_id then 'renter' else 'owner' end, p_stars, nullif(trim(left(p_body, 1000)), ''))
  returning * into rv;
  perform public.notify(rv.target_id, 'review', 'קיבלת דירוג חדש', repeat('★', p_stars) || coalesce(' · ' || left(rv.body, 100), ''), p_rental);
  return rv;
end $$;

-- Average and count of the ratings a user got (as owner, as renter, and together).
create or replace function public.rating_summary(p_user uuid)
returns table (avg_all numeric, count_all int, avg_owner numeric, count_owner int, avg_renter numeric, count_renter int)
language sql stable security definer set search_path = public as $$
  select round(avg(stars), 1), count(*)::int,
         round(avg(stars) filter (where author_role = 'renter'), 1), (count(*) filter (where author_role = 'renter'))::int,
         round(avg(stars) filter (where author_role = 'owner'), 1), (count(*) filter (where author_role = 'owner'))::int
    from public.reviews where target_id = p_user and hidden_at is null;
$$;

-- Staff may hide a review that breaks the rules.
create or replace function public.admin_set_review_hidden(p_review uuid, p_hide boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare rv public.reviews;
begin
  perform public.require_staff(array['manager', 'service']);
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  select * into rv from public.reviews where id = p_review for update;
  if rv.id is null then raise exception 'הדירוג לא נמצא'; end if;
  update public.reviews set hidden_at = case when p_hide then now() end where id = p_review;
  perform public.audit(case when p_hide then 'review.hide' else 'review.show' end, 'review', p_review::text, trim(p_reason),
                       jsonb_build_object('hidden', rv.hidden_at is not null), jsonb_build_object('hidden', p_hide));
end $$;

-- ================================================================ sign-in with Google: names and profile completion
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, first_name, city, avatar_url)
  values (new.id,
          left(coalesce(nullif(m->>'first_name', ''), nullif(m->>'given_name', ''),
                        nullif(split_part(coalesce(m->>'full_name', m->>'name', ''), ' ', 1), ''), ''), 40),
          coalesce(m->>'city', ''),
          nullif(coalesce(m->>'avatar_url', m->>'picture'), ''));
  insert into public.profile_private (id, phone, marketing_opt_in, terms_accepted_at)
  values (new.id,
          nullif(m->>'phone', ''),
          coalesce((m->>'marketing_opt_in')::boolean, false),
          case when coalesce((m->>'terms_accepted')::boolean, false) then now() end);
  return new;
end $$;

-- After sign-in with Google, the site asks for city, mobile and terms once.
create or replace function public.complete_profile(p_first_name text, p_city text, p_phone text, p_marketing boolean)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'צריך להתחבר'; end if;
  if char_length(trim(coalesce(p_first_name, ''))) < 1 then raise exception 'חסר שם פרטי'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'חסרה עיר'; end if;
  if regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g') !~ '^0?5[0-9]{8}$' then
    raise exception 'מספר הנייד צריך להיות ישראלי, למשל 050-1234567';
  end if;
  update public.profiles set first_name = left(trim(p_first_name), 40), city = left(trim(p_city), 40) where id = uid;
  update public.profile_private set phone = regexp_replace(p_phone, '[\s-]', '', 'g'),
         marketing_opt_in = coalesce(p_marketing, false), terms_accepted_at = coalesce(terms_accepted_at, now())
   where id = uid;
end $$;

grant select (terms_accepted_at) on public.profile_private to authenticated;

-- ================================================================ home banner, editable in the admin
-- Recommended image: 1600 x 600 pixels (8:3), JPG, up to 2 MB. Keep faces and text in the middle:
-- on phones the sides are cropped.
alter table public.site_settings add column if not exists banner_url text;
alter table public.site_settings add column if not exists banner_title text;
alter table public.site_settings add column if not exists banner_button text;
alter table public.site_settings add column if not exists banner_link text;

create or replace function public.site_banner() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('url', banner_url, 'title', banner_title, 'button', banner_button, 'link', banner_link)
    from public.site_settings where id = 1;
$$;

create or replace function public.admin_set_banner(p_url text, p_title text, p_button text, p_link text) returns void
language plpgsql security definer set search_path = public as $$
declare prev public.site_settings;
begin
  perform public.require_staff(array['manager', 'content']);
  if p_url is not null and p_url !~ '^https://' then raise exception 'כתובת התמונה לא תקינה'; end if;
  if p_link is not null and p_link !~ '^/' then raise exception 'הקישור צריך להתחיל ב-/ (עמוד באתר), למשל /catalog'; end if;
  select * into prev from public.site_settings where id = 1 for update;
  update public.site_settings set banner_url = nullif(p_url, ''), banner_title = nullif(trim(left(p_title, 90)), ''),
         banner_button = nullif(trim(left(p_button, 30)), ''), banner_link = nullif(trim(p_link), ''), updated_at = now()
   where id = 1;
  perform public.audit('site.banner', 'site', null, null,
                       jsonb_build_object('url', prev.banner_url, 'title', prev.banner_title),
                       jsonb_build_object('url', p_url, 'title', p_title));
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-assets', 'site-assets', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "site assets: staff upload" on storage.objects;
create policy "site assets: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and public.is_staff(array['manager', 'content']));

revoke execute on function public.admin_set_banner(text, text, text, text) from public, anon;
grant execute on function public.admin_set_banner(text, text, text, text) to authenticated;
grant execute on function public.site_banner() to anon, authenticated;

-- ================================================================ permissions and live updates
revoke execute on function public.notify_rental(), public.notify_message(), public.make_handover_code() from public, anon, authenticated;
revoke execute on function public.confirm_handover(uuid, text), public.leave_review(uuid, int, text),
                         public.complete_profile(text, text, text, boolean), public.admin_set_review_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.confirm_handover(uuid, text), public.leave_review(uuid, int, text),
                       public.complete_profile(text, text, text, boolean), public.admin_set_review_hidden(uuid, boolean, text) to authenticated;
grant execute on function public.rating_summary(uuid), public.included_days(text), public.max_days(text), public.business_days(date, date) to anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
