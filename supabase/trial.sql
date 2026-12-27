-- LiDress migration: Eden's decisions before the trial with test customers (12/2026).
-- 1. A booking may start on the same day, as long as the owner approves it in time.
-- 2. The owner has 48 hours to answer (it was 24), and never later than the day the rental starts.
-- 3. The highest price for an event is 1,500 (it was 5,000).
-- Run after questions.sql. Safe to run again.

-- ================================================================ the last moment to answer or to pay
create or replace function public.start_day_end(p_start date) returns timestamptz
language sql stable set search_path = public as $$ select (p_start + time '23:59') at time zone 'Asia/Jerusalem' $$;
revoke execute on function public.start_day_end(date) from public, anon, authenticated;

-- The same as in lateness.sql, with the two new rules.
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
  if p_start < public.il_today() then raise exception 'יום האיסוף כבר עבר'; end if;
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
                             'deposit', l.deposit, 'size', l.size, 'late_fee', l.late_fee, 'gap_days', public.gap_days(),
                             'included_days', inc, 'business_days', bd),
          nullif(trim(p_message), ''),
          least(now() + interval '48 hours', public.start_day_end(p_start)),
          daterange(p_start, public.gap_end(p_end), '[]'))
  returning * into r;
  return r;
end $$;

-- The same as in features.sql, but a booking for today can still be paid today.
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
      pay_by = least(now() + interval '12 hours', public.start_day_end(r.start_date))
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

-- ================================================================ the notice to the owner names the exact time
create or replace function public.notify_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  renter text;
  local_at timestamp := new.respond_by at time zone 'Asia/Jerusalem';
begin
  select first_name into renter from public.profiles where id = new.renter_id;
  insert into public.notifications (user_id, kind, title, body, link, rental_id, meta)
  values (new.owner_id, 'request', 'בקשה חדשה: ' || coalesce(new.snapshot->>'title', 'השמלה'),
          renter || ' רוצה לשכור את השמלה. אפשר לענות עד ' || to_char(local_at, 'FMDD.FMMM') || ' בשעה ' || to_char(local_at, 'HH24:MI') || '.',
          '/r/' || new.id, new.id, jsonb_build_object('until', to_char(local_at, 'FMDD/FMMM HH24:MI')));
  return new;
end $$;
revoke execute on function public.notify_request() from public, anon, authenticated;

drop trigger if exists rentals_notify on public.rentals;
create trigger rentals_notify after update on public.rentals for each row execute function public.notify_rental();
drop trigger if exists rentals_notify_request on public.rentals;
create trigger rentals_notify_request after insert on public.rentals for each row execute function public.notify_request();

-- ================================================================ the price
alter table public.listings drop constraint if exists listings_price_event_check;
alter table public.listings add constraint listings_price_event_check check (price_event between 50 and 1500);
