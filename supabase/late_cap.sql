-- LiDress migration: a late day costs at most 30% of the rental price (Eden, 28.12.2026).
--   * A business day of a return the owner didn't approve still costs the same as an extra business day, but never more than
--     30% of the price for an event, in whole shekels. An extra day that is booked in advance has no such limit.
--   * The price for an event is the base, also when extra days were booked: the dress page shows the late price before there
--     are dates, and it never comes to more than 30% of what the whole rental costs.
--   * A booking keeps the price it was made with (snapshot.late_fee), also the bookings from before this file.
-- Nothing here charges money. Run after one_price.sql. Safe to run again.

create or replace function public.late_day_price(p_event int, p_extra int) returns int
language sql immutable set search_path = public as $$
  select least(coalesce(p_extra, 0), coalesce(p_event, 0) * 30 / 100);
$$;

-- The same as in one_price.sql, with the limit on the late price.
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
                             'deposit', l.deposit, 'size', l.size, 'late_fee', public.late_day_price(l.price_event, l.price_extra_day), 'gap_days', public.gap_days(),
                             'included_days', inc, 'business_days', bd),
          nullif(trim(p_message), ''),
          least(now() + interval '48 hours', public.start_day_end(p_start)),
          daterange(p_start, public.gap_end(p_end), '[]'))
  returning * into r;
  return r;
end $$;

-- ================================================================ permissions
revoke execute on function public.late_day_price(int, int) from public, anon, authenticated;
