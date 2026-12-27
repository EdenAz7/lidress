-- LiDress migration 15: a price for each late day, asking for a delay, and two business days between bookings
-- (Eden, 12/2026). Nothing here charges money: that waits for a payment provider and for the lawyer.
--   * listings.late_fee: the price the owner sets for each business day of a return she didn't approve. 0 is allowed.
--     null = she hasn't set it yet. A booking keeps the price it was made with, in its snapshot.
--   * rental_delays: while the renter has the dress she asks to return it later. If the owner approves, the return
--     date of the booking moves and those days aren't late. No answer = not approved.
--   * Two business days (Friday and Saturday don't count) stay free between one booking of a dress and the next, for
--     every dress. It replaces listings.buffer_days, which the owner used to choose and nothing reads any more.
-- Run after start_day.sql. Safe to run again.

-- ================================================================ two business days between bookings
create or replace function public.gap_days() returns int language sql immutable as $$ select 2 $$;

-- The last day that stays free after a dress comes back, and the first one that stays free before it goes out.
create or replace function public.gap_end(p_back date) returns date
language sql immutable set search_path = public as $$
  select max(x.day) from (
    select d::date as day from generate_series(p_back + 1, p_back + 4 + 2 * public.gap_days(), interval '1 day') d
     where extract(isodow from d) not in (5, 6) order by d limit public.gap_days()) x;
$$;
create or replace function public.gap_start(p_start date) returns date
language sql immutable set search_path = public as $$
  select min(x.day) from (
    select d::date as day from generate_series(p_start - 4 - 2 * public.gap_days(), p_start - 1, interval '1 day') d
     where extract(isodow from d) not in (5, 6) order by d desc limit public.gap_days()) x;
$$;

-- The day the dress is back with its owner, as far as we know: a dress that is still out after its date comes back
-- today at the earliest, and one that came back early or late counts from the day it really did.
create or replace function public.rental_back_day(r public.rentals) returns date
language sql stable set search_path = public as $$
  select case
    when r.status = 'completed' then coalesce((r.returned_at at time zone 'Asia/Jerusalem')::date, r.end_date)
    when r.returned_at is not null then greatest(r.end_date, (r.returned_at at time zone 'Asia/Jerusalem')::date)
    when r.status in ('handed_over', 'disputed') and r.handed_over_at is not null then greatest(r.end_date, public.il_today())
    else r.end_date end;
$$;

-- rentals.hold is now the rental itself and the free days after it, and no longer days before it. Two bookings are far
-- enough from each other exactly when these ranges don't touch.
create or replace function public.listing_is_free(p_listing uuid, p_start date, p_end date, p_ignore uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
      select 1 from public.rentals r
       where r.listing_id = p_listing and (p_ignore is null or r.id <> p_ignore)
         and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed', 'completed')
         and daterange(least(r.start_date, public.rental_back_day(r)), public.gap_end(public.rental_back_day(r)), '[]')
             && daterange(p_start, public.gap_end(p_end), '[]'))
    -- days the owner blocked by herself are exactly the days she chose, without days around them
    and not exists (
      select 1 from public.blocks k
       where k.listing_id = p_listing and daterange(k.start_date, k.end_date, '[]') && daterange(p_start, p_end, '[]'));
$$;

-- For the calendar. A rental fits when none of its days is in one of these ranges.
create or replace function public.busy_ranges(p_listing uuid)
returns table (start_date date, end_date date, kind text)
language sql stable security definer set search_path = public as $$
  with x as (
    select r.start_date as s, public.rental_back_day(r) as b, r.status = 'completed' as done from public.rentals r
     where r.listing_id = p_listing and r.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed', 'completed'))
  select x.s, x.b, 'booked' from x where not x.done
  union all
  select public.gap_start(x.s), x.s - 1, 'prep' from x where not x.done
  union all
  select x.b + 1, public.gap_end(x.b), 'prep' from x where not x.done or public.gap_end(x.b) >= public.il_today()
  union all
  select k.start_date, k.end_date, 'blocked' from public.blocks k where k.listing_id = p_listing;
$$;

-- Bookings that are open now move to the new rule, the latest first. Two that are already closer than that stay as they are.
do $$
declare x record;
begin
  for x in select r.id, daterange(r.start_date, public.gap_end(r.end_date), '[]') as h from public.rentals r
            where r.status in ('pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed')
              and r.hold is distinct from daterange(r.start_date, public.gap_end(r.end_date), '[]')
            order by r.start_date desc
  loop
    begin
      update public.rentals set hold = x.h where id = x.id;
    exception when exclusion_violation then null;
    end;
  end loop;
end $$;

-- ================================================================ the price of a late day
alter table public.listings add column if not exists late_fee int;   -- shekels for each late business day
alter table public.listings drop constraint if exists listings_late_fee_check;
alter table public.listings add constraint listings_late_fee_check check (late_fee is null or late_fee between 0 and 1000);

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
                             'deposit', l.deposit, 'size', l.size, 'late_fee', l.late_fee, 'gap_days', public.gap_days(),
                             'included_days', inc, 'business_days', bd),
          nullif(trim(p_message), ''),
          least(now() + interval '24 hours', (p_start::timestamp at time zone 'Asia/Jerusalem')),
          daterange(p_start, public.gap_end(p_end), '[]'))
  returning * into r;
  return r;
end $$;

-- ================================================================ asking to return the dress later
-- replaced = she asked for another date instead. unanswered = the date passed or the dress came back with no answer.
create table if not exists public.rental_delays (
  id bigint generated always as identity primary key,
  rental_id uuid not null references public.rentals(id) on delete cascade,
  old_end date not null,
  new_end date not null,
  note text check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'replaced', 'unanswered')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check (new_end > old_end)
);
create index if not exists rental_delays_rental_idx on public.rental_delays (rental_id, id);
create unique index if not exists rental_delays_one_open on public.rental_delays (rental_id) where status = 'pending';
alter table public.rental_delays enable row level security;
drop policy if exists "parties and staff see delays" on public.rental_delays;
create policy "parties and staff see delays" on public.rental_delays for select
  using (public.is_staff(array['manager', 'service'])
         or exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
revoke all on public.rental_delays from anon, authenticated;
grant select on public.rental_delays to authenticated;

-- The dates she may ask for: from the day after the return date (or today, when it has passed) and up to a week, but
-- never into the next booking of the dress or the free days before it. No row: there is no such date.
create or replace function public.delay_range(r public.rentals)
returns table (first_day date, last_day date, booked boolean)
language sql stable security definer set search_path = public as $$
  with cap as (
    select greatest(r.end_date + 1, public.il_today()) as a, greatest(r.end_date, public.il_today()) + 7 as z,
           (select public.gap_start(min(n.start_date)) - 1 from public.rentals n
             where n.listing_id = r.listing_id and n.id <> r.id and n.start_date > r.start_date
               and n.status in ('approved', 'paid', 'handed_over', 'returned', 'disputed')) as nxt)
  select cap.a, least(cap.z, cap.nxt), cap.nxt is not null and cap.nxt < cap.z from cap;
$$;

create or replace function public.delay_dates(p_rental uuid)
returns table (first_day date, last_day date, booked boolean)
language sql stable security definer set search_path = public as $$
  select x.first_day, x.last_day, x.booked from public.rentals r cross join lateral public.delay_range(r) x
   where r.id = p_rental and r.status = 'handed_over' and auth.uid() in (r.renter_id, r.owner_id);
$$;

create or replace function public.request_delay(p_rental uuid, p_new_end date, p_note text default null)
returns public.rental_delays language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  d public.rental_delays;
  lim record;
  who text;
begin
  select * into r from public.rentals where id = p_rental for update;
  if uid is null or r.id is null or r.renter_id <> uid then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  if r.status <> 'handed_over' then raise exception 'אפשר לבקש איחור רק כשהשמלה אצלך'; end if;
  if (select count(*) from public.rental_delays x where x.rental_id = p_rental) >= 5 then
    raise exception 'כבר שלחת 5 בקשות איחור בהזמנה הזו. אפשר לכתוב למשכירה בצ׳אט';
  end if;
  select * into lim from public.delay_range(r);
  if p_new_end is null or p_new_end < lim.first_day then raise exception 'צריך לבחור תאריך אחרי מועד ההחזרה'; end if;
  if p_new_end > lim.last_day then
    if lim.booked then raise exception 'השמלה כבר מוזמנת אחרי ההשכרה שלך. צריך לבחור תאריך מוקדם יותר'; end if;
    raise exception 'אפשר לבקש איחור של עד שבוע';
  end if;
  update public.rental_delays set status = 'replaced', answered_at = now() where rental_id = p_rental and status = 'pending';
  insert into public.rental_delays (rental_id, old_end, new_end, note)
  values (p_rental, r.end_date, p_new_end, nullif(left(trim(coalesce(p_note, '')), 300), '')) returning * into d;
  select first_name into who from public.profiles where id = uid;
  insert into public.notifications (user_id, kind, title, body, link, rental_id, meta)
  values (r.owner_id, 'delay_request', 'בקשה להחזיר באיחור',
          who || ' מבקשת להחזיר את ' || coalesce(r.snapshot->>'title', 'השמלה') || ' ב-' || to_char(d.new_end, 'FMDD.FMMM')
            || ' במקום ב-' || to_char(d.old_end, 'FMDD.FMMM') || '. בלי תשובה שלך, האיחור לא מאושר.',
          '/r/' || r.id, r.id, jsonb_build_object('new', to_char(d.new_end, 'FMDD/FMMM'), 'old', to_char(d.old_end, 'FMDD/FMMM')));
  return d;
end $$;

-- p_id is the request the owner saw, so she can't approve another date than the one on her screen.
create or replace function public.answer_delay(p_id bigint, p_approve boolean)
returns public.rental_delays language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  d public.rental_delays;
  lim record;
  who text;
  dress text;
begin
  select x.* into r from public.rentals x where x.id = (select rental_id from public.rental_delays where id = p_id) for update;
  if uid is null or r.id is null or r.owner_id <> uid then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  select * into d from public.rental_delays where id = p_id for update;
  if d.status <> 'pending' or p_approve is null then raise exception 'הבקשה הזו כבר לא מחכה לתשובה. כדאי לרענן את העמוד'; end if;
  if r.status <> 'handed_over' then raise exception 'השמלה כבר סומנה כמוחזרת, ולכן אי אפשר לענות על הבקשה'; end if;
  dress := coalesce(r.snapshot->>'title', 'השמלה');
  select first_name into who from public.profiles where id = uid;

  if p_approve then
    if d.new_end < public.il_today() then raise exception 'התאריך שהיא ביקשה כבר עבר'; end if;
    select * into lim from public.delay_range(r);
    if lim.booked and d.new_end > lim.last_day then
      raise exception 'השמלה כבר מוזמנת לשוכרת אחרת סמוך לתאריך הזה, ולכן אי אפשר לאשר את האיחור';
    end if;
    begin
      update public.rentals set end_date = d.new_end, days = d.new_end - start_date + 1,
             hold = daterange(start_date, public.gap_end(d.new_end), '[]')
       where id = r.id returning * into r;
    exception when exclusion_violation then
      raise exception 'השמלה כבר מוזמנת לשוכרת אחרת סמוך לתאריך הזה, ולכן אי אפשר לאשר את האיחור';
    end;
    -- requests that no longer fit are closed, as when a booking is paid
    update public.rentals set status = 'declined', cancelled_by = 'system'
     where listing_id = r.listing_id and id <> r.id and status = 'pending' and hold && r.hold;
    -- the reminders of the return day go out again, for the new date
    update public.rental_reminders set kind = kind || ' ' || d.old_end where rental_id = r.id and kind in ('reminder_return', 'late');
  end if;

  update public.rental_delays set status = case when p_approve then 'approved' else 'declined' end, answered_at = now()
   where id = p_id returning * into d;
  insert into public.notifications (user_id, kind, title, body, link, rental_id, meta)
  values (r.renter_id, case when p_approve then 'delay_approved' else 'delay_declined' end,
          case when p_approve then 'האיחור אושר' else 'האיחור לא אושר' end,
          case when p_approve
            then who || ' אישרה להחזיר את ' || dress || ' עד ' || to_char(d.new_end, 'FMDD.FMMM') || '. עד אז זה לא נחשב איחור.'
            else who || ' לא אישרה את האיחור. מועד ההחזרה של ' || dress || ' נשאר ' || to_char(d.old_end, 'FMDD.FMMM') || '.' end,
          '/r/' || r.id, r.id, jsonb_build_object('new', to_char(d.new_end, 'FMDD/FMMM'), 'old', to_char(d.old_end, 'FMDD/FMMM')));
  return d;
end $$;

-- A request nobody answered closes when its date passes or the dress is back.
create or replace function public.expire_stale() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('lidress.actor', 'system', true);
  update public.rentals set status = 'expired'
   where (status = 'pending' and respond_by < now())
      or (status = 'approved' and pay_by < now());
  update public.rentals set status = 'completed'
   where status = 'returned' and returned_at < now() - interval '48 hours';
  update public.rental_delays d set status = 'unanswered'
    from public.rentals r
   where r.id = d.rental_id and d.status = 'pending' and (r.status <> 'handed_over' or d.new_end < public.il_today());
  perform set_config('lidress.actor', '', true);
end $$;

-- ================================================================ emails (editable in the admin)
-- No group in notif_group: like the notices on lateness they are always sent, because no answer means "not approved".
insert into public.email_templates (kind, label, subject, body, button, subject_en, body_en, button_en, subject_fr, body_fr, button_fr) values
  ('delay_request', 'בקשה להחזיר באיחור (נשלח למשכירה)',
   '{שם הצד השני} מבקשת להחזיר את {שמלה} מאוחר יותר',
   'היי {שם}, {שם הצד השני} מבקשת להחזיר את "{שמלה}" מאוחר יותר. התאריך שהיא ביקשה מופיע בעמוד ההזמנה.' || chr(10) || 'בלי תשובה שלך האיחור לא מאושר, ומועד ההחזרה נשאר כמו שהוא.', 'לבקשה',
   '{שם הצד השני} asks to return {שמלה} later',
   'Hi {שם}, {שם הצד השני} asks to return "{שמלה}" later. The date she asked for is on the booking page.' || chr(10) || 'Without your answer the delay is not approved and the return date stays as it is.', 'See the request',
   '{שם הצד השני} demande à rendre {שמלה} plus tard',
   'Bonjour {שם}, {שם הצד השני} demande à rendre « {שמלה} » plus tard. La date demandée figure sur la page de la réservation.' || chr(10) || 'Sans réponse de votre part, le retard n''est pas accepté et la date de retour ne change pas.', 'Voir la demande'),
  ('delay_approved', 'האיחור אושר (נשלח לשוכרת)',
   'האיחור בהחזרה של {שמלה} אושר',
   'היי {שם}, {שם הצד השני} אישרה לך להחזיר את "{שמלה}" מאוחר יותר.' || chr(10) || 'התאריכים המעודכנים של ההשכרה: {תאריכים}. אם כבר קבעתן מועד להחזרה, כדאי לעדכן אותו.', 'לעמוד ההזמנה',
   'Your later return of {שמלה} was approved',
   'Hi {שם}, {שם הצד השני} approved returning "{שמלה}" later.' || chr(10) || 'The updated rental dates: {תאריכים}. If you already set a return time, please update it.', 'Booking page',
   'Votre retour plus tardif de {שמלה} est accepté',
   'Bonjour {שם}, {שם הצד השני} accepte que vous rendiez « {שמלה} » plus tard.' || chr(10) || 'Nouvelles dates de location : {תאריכים}. Si un rendez-vous de retour est déjà fixé, pensez à le modifier.', 'Voir la réservation'),
  ('delay_declined', 'האיחור לא אושר (נשלח לשוכרת)',
   'האיחור בהחזרה של {שמלה} לא אושר',
   'היי {שם}, {שם הצד השני} לא אישרה להחזיר את "{שמלה}" מאוחר יותר.' || chr(10) || 'תאריכי ההשכרה לא השתנו: {תאריכים}.', 'לעמוד ההזמנה',
   'Your later return of {שמלה} was not approved',
   'Hi {שם}, {שם הצד השני} did not approve returning "{שמלה}" later.' || chr(10) || 'The rental dates have not changed: {תאריכים}.', 'Booking page',
   'Votre retour plus tardif de {שמלה} n''est pas accepté',
   'Bonjour {שם}, {שם הצד השני} n''a pas accepté que vous rendiez « {שמלה} » plus tard.' || chr(10) || 'Les dates de location n''ont pas changé : {תאריכים}.', 'Voir la réservation')
on conflict (kind) do nothing;

-- ================================================================ permissions
revoke execute on function public.gap_days(), public.gap_end(date), public.gap_start(date), public.rental_back_day(public.rentals),
                           public.delay_range(public.rentals) from public, anon, authenticated;
revoke execute on function public.delay_dates(uuid), public.request_delay(uuid, date, text), public.answer_delay(bigint, boolean) from public, anon;
grant execute on function public.delay_dates(uuid), public.request_delay(uuid, date, text), public.answer_delay(bigint, boolean) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rental_delays') then
    alter publication supabase_realtime add table public.rental_delays;
  end if;
end $$;
