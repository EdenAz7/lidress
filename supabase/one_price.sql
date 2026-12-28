-- LiDress migration: one price for an extra day and for a late day, and the owner may give up the late price (Eden, 28.12.2026).
--   * A business day of a return the owner didn't approve costs the same as an extra business day (listings.price_extra_day).
--     0 = lateness costs nothing. listings.late_fee isn't read any more; the prices saved in it stay there.
--   * A booking keeps the price it was made with (snapshot.late_fee), also the bookings from before this file.
--   * When a dress comes back late, its owner chooses while she confirms the return: to ask for the late price or to give
--     it up (rentals.late_waived; null = there was nothing to choose. When she doesn't choose: late_default.sql).
-- Nothing here charges money. Run after categories.sql. Safe to run again.

-- The same as in trial.sql, with the late price taken from the price of an extra day.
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
                             'deposit', l.deposit, 'size', l.size, 'late_fee', l.price_extra_day, 'gap_days', public.gap_days(),
                             'included_days', inc, 'business_days', bd),
          nullif(trim(p_message), ''),
          least(now() + interval '48 hours', public.start_day_end(p_start)),
          daterange(p_start, public.gap_end(p_end), '[]'))
  returning * into r;
  return r;
end $$;

-- ================================================================ the owner's choice when the dress comes back late
alter table public.rentals add column if not exists late_waived boolean;

-- What a late return comes to by the booking's own price, in agorot: business days after the return date, up to the deposit.
create or replace function public.late_owed(r public.rentals) returns int
language sql stable set search_path = public as $$
  select case when x.back <= r.end_date then 0
              else least(public.business_days(r.end_date + 1, x.back) * coalesce((r.snapshot->>'late_fee')::int, 0) * 100, r.deposit) end
    from (select coalesce((r.returned_at at time zone 'Asia/Jerusalem')::date, public.il_today()) as back) x;
$$;

-- The owner confirms that the dress is back and fine, as rental_action('return_ok'), with her choice when it was late.
create or replace function public.confirm_return(p_id uuid, p_waive boolean default null)
returns public.rentals language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  owed int;
begin
  select * into r from public.rentals where id = p_id for update;
  if uid is null or r.id is null or r.owner_id <> uid then raise exception 'אין הרשאה'; end if;
  owed := public.late_owed(r);
  if owed > 0 and p_waive is null then raise exception 'השמלה חזרה באיחור. צריך לבחור אם לבקש תשלום על האיחור או לוותר'; end if;
  r := public.rental_action(p_id, 'return_ok');
  update public.rentals set late_waived = case when owed > 0 then p_waive end where id = p_id returning * into r;
  return r;
end $$;

-- ================================================================ permissions
revoke execute on function public.late_owed(public.rentals) from public, anon, authenticated;
revoke execute on function public.confirm_return(uuid, boolean) from public, anon;
grant execute on function public.confirm_return(uuid, boolean) to authenticated;
