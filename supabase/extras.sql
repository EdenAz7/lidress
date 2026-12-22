-- LiDress migration 8: a handover and return appointment agreed on the booking page, a reason for a
-- cancellation, a problem report with details, hourly reminders, more emails, notification choices,
-- body measurements, popular dresses, ratings that can be reported, ticket priority, two more
-- dashboard numbers, and stricter hiding of contact details before payment.
-- Run after more.sql. Safe to run again.

create extension if not exists pg_cron;

-- ================================================================ contact details before payment
-- Emails, links, social addresses, @names and phone numbers.
create or replace function public.mask_contact(p_text text) returns text
language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_text,
    '[[:alnum:]._%+-]+@[[:alnum:]-]+(\.[[:alnum:]-]+)+', '[מייל מוסתר עד התשלום]', 'g'),
    '(https?://\S+|www\.\S+|(wa\.me|t\.me|instagram\.com|facebook\.com|fb\.com|tiktok\.com)(/\S*)?)', '[קישור מוסתר עד התשלום]', 'gi'),
    '\+?\d[\d\s\-]{7,}\d', '[מספר מוסתר עד התשלום]', 'g'),
    '(^|\s)@[A-Za-z0-9._]{3,}', '\1[שם משתמש מוסתר עד התשלום]', 'g');
$$;

create or replace function public.mask_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if new.kind = 'staff' then return new; end if;
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'שלחת הרבה הודעות ברצף. אפשר להמשיך בעוד דקה';
  end if;
  select status into st from public.rentals where id = new.rental_id;
  if st not in ('paid', 'handed_over', 'returned', 'completed', 'disputed') then
    new.body := public.mask_contact(new.body);
  end if;
  return new;
end $$;

-- The note sent with a request was not checked before. Also limits how many requests one user sends.
create or replace function public.check_new_rental() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.message := public.mask_contact(new.message);
  if (select count(*) from public.rentals r where r.renter_id = new.renter_id and r.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'שלחת הרבה בקשות בשעה האחרונה. אפשר לנסות שוב מאוחר יותר';
  end if;
  return new;
end $$;
drop trigger if exists rentals_check_new on public.rentals;
create trigger rentals_check_new before insert on public.rentals
  for each row execute function public.check_new_rental();

-- ================================================================ listings: measurements of the dress (cm)
alter table public.listings add column if not exists bust int;
alter table public.listings add column if not exists waist int;
alter table public.listings add column if not exists hips int;
alter table public.listings drop constraint if exists listings_measurements_check;
alter table public.listings add constraint listings_measurements_check check (
  (bust is null or bust between 40 and 200) and (waist is null or waist between 40 and 200) and (hips is null or hips between 40 and 200));

-- Dresses that were saved or rented most, for the home page. Only ids; the site reads them as usual.
create or replace function public.popular_listing_ids(p_limit int default 8) returns setof uuid
language sql stable security definer set search_path = public as $$
  select x.id from (
    select l.id, l.created_at,
           (select count(*) from public.favorites f where f.listing_id = l.id)
           + 3 * (select count(*) from public.rentals r where r.listing_id = l.id
                   and r.status in ('paid', 'handed_over', 'returned', 'completed')) as score
      from public.listings l
     where l.status = 'active' and l.hidden_at is null and not l.is_sample and not public.is_suspended(l.owner_id)) x
   where x.score > 0
   order by x.score desc, x.created_at desc
   limit greatest(least(coalesce(p_limit, 8), 24), 1);
$$;

-- ================================================================ cancellation with a reason
alter table public.rentals add column if not exists cancel_reason text;
alter table public.rentals drop constraint if exists rentals_cancel_reason_check;
alter table public.rentals add constraint rentals_cancel_reason_check check (char_length(cancel_reason) <= 300);

create or replace function public.cancel_rental(p_id uuid, p_reason text) returns public.rentals
language plpgsql security definer set search_path = public as $$
declare
  r public.rentals;
  before_status text;
  why text := left(trim(coalesce(p_reason, '')), 300);
begin
  if char_length(why) < 2 then raise exception 'צריך לבחור סיבה לביטול'; end if;
  select status into before_status from public.rentals where id = p_id;
  r := public.rental_action(p_id, 'cancel');   -- checks who may cancel, and when
  update public.rentals
     set cancel_reason = left(case when before_status = 'paid' then why else public.mask_contact(why) end, 300)
   where id = p_id returning * into r;
  return r;
end $$;

-- ================================================================ handover and return appointments
create table if not exists public.rental_meetings (
  rental_id uuid not null references public.rentals(id) on delete cascade,
  stage text not null check (stage in ('handover', 'return')),
  at timestamptz not null,
  place text not null check (char_length(place) between 2 and 200),
  proposed_by uuid not null references public.profiles(id),
  confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (rental_id, stage)
);
alter table public.rental_meetings enable row level security;
drop policy if exists "parties and staff see meetings" on public.rental_meetings;
create policy "parties and staff see meetings" on public.rental_meetings for select
  using (public.is_staff(array['manager', 'service'])
         or exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
revoke all on public.rental_meetings from anon, authenticated;
grant select on public.rental_meetings to authenticated;

create or replace function public.notify_meeting(p_m public.rental_meetings, p_event text, p_to uuid, p_from uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  who text;
  local_at timestamp := p_m.at at time zone 'Asia/Jerusalem';
  what text := case when p_m.stage = 'handover' then 'המסירה' else 'ההחזרה' end;
begin
  select first_name into who from public.profiles where id = p_from;
  insert into public.notifications (user_id, kind, title, body, link, rental_id, meta)
  values (p_to, 'meeting',
          case when p_event = 'confirmed' then 'מועד ' || what || ' נקבע' else 'הצעה למועד ' || what end,
          who || case when p_event = 'confirmed' then ' אישרה: ' else ' מציעה: ' end
            || to_char(local_at, 'FMDD.FMMM') || ' בשעה ' || to_char(local_at, 'HH24:MI') || ', ' || p_m.place,
          '/r/' || p_m.rental_id, p_m.rental_id,
          jsonb_build_object('event', p_event, 'stage', p_m.stage, 'place', p_m.place,
                             'when', to_char(local_at, 'FMDD/FMMM HH24:MI')));
end $$;

-- Either side proposes a time and a place; the other side confirms or proposes something else.
create or replace function public.propose_meeting(p_rental uuid, p_stage text, p_at timestamptz, p_place text)
returns public.rental_meetings language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  m public.rental_meetings;
  d date := (p_at at time zone 'Asia/Jerusalem')::date;
begin
  select * into r from public.rentals where id = p_rental for update;
  if uid is null or r.id is null or uid not in (r.renter_id, r.owner_id) then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  if p_stage is null or p_stage not in ('handover', 'return') then raise exception 'פעולה לא מוכרת'; end if;
  if (p_stage = 'handover' and r.status <> 'paid') or (p_stage = 'return' and r.status not in ('paid', 'handed_over')) then
    raise exception 'אי אפשר לתאם מועד בשלב הזה';
  end if;
  if p_at is null or p_at < now() then raise exception 'צריך לבחור מועד עתידי'; end if;
  if p_stage = 'handover' and d not between r.start_date - 1 and r.end_date then
    raise exception 'המסירה צריכה להיות בתאריכי ההשכרה, או יום לפני';
  end if;
  if p_stage = 'return' and d not between r.start_date and greatest(r.end_date, public.il_today()) + 7 then
    raise exception 'ההחזרה צריכה להיות אחרי תחילת ההשכרה, ועד שבוע מסופה';
  end if;
  if char_length(trim(coalesce(p_place, ''))) < 2 then raise exception 'צריך לכתוב איפה נפגשות'; end if;
  insert into public.rental_meetings as x (rental_id, stage, at, place, proposed_by)
  values (p_rental, p_stage, p_at, left(trim(p_place), 200), uid)
  on conflict (rental_id, stage) do update
     set at = excluded.at, place = excluded.place, proposed_by = excluded.proposed_by, confirmed_at = null, updated_at = now()
  returning * into m;
  perform public.notify_meeting(m, 'proposed', case when uid = r.owner_id then r.renter_id else r.owner_id end, uid);
  return m;
end $$;

-- p_seen is the updated_at the user saw, so she can't confirm a proposal that changed meanwhile.
create or replace function public.confirm_meeting(p_rental uuid, p_stage text, p_seen timestamptz)
returns public.rental_meetings language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  m public.rental_meetings;
begin
  select * into r from public.rentals where id = p_rental;
  if uid is null or r.id is null or uid not in (r.renter_id, r.owner_id) then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  select * into m from public.rental_meetings where rental_id = p_rental and stage = p_stage for update;
  if m.rental_id is null or m.proposed_by = uid then raise exception 'אין הצעה שמחכה לאישור שלך'; end if;
  if r.status not in ('paid', 'handed_over') then raise exception 'אי אפשר לתאם מועד בשלב הזה'; end if;
  if m.updated_at is distinct from p_seen then raise exception 'ההצעה השתנתה. כדאי לבדוק אותה שוב'; end if;
  if m.confirmed_at is not null then return m; end if;
  update public.rental_meetings set confirmed_at = now() where rental_id = p_rental and stage = p_stage returning * into m;
  perform public.notify_meeting(m, 'confirmed', m.proposed_by, uid);
  return m;
end $$;

-- ================================================================ problem report on a rental
create table if not exists public.rental_disputes (
  rental_id uuid primary key references public.rentals(id) on delete cascade,
  opened_by uuid not null references public.profiles(id),
  kind text not null check (kind in ('damage', 'dirty', 'not_as_described', 'not_received', 'not_returned', 'late', 'other')),
  details text not null check (char_length(details) between 10 and 2000),
  created_at timestamptz not null default now()
);
alter table public.rental_disputes enable row level security;
drop policy if exists "parties and staff see disputes" on public.rental_disputes;
create policy "parties and staff see disputes" on public.rental_disputes for select
  using (public.is_staff(array['manager', 'service'])
         or exists (select 1 from public.rentals r where r.id = rental_id and auth.uid() in (r.renter_id, r.owner_id)));
revoke all on public.rental_disputes from anon, authenticated;
grant select on public.rental_disputes to authenticated;

create or replace function public.open_dispute(p_id uuid, p_kind text, p_details text) returns public.rentals
language plpgsql security definer set search_path = public as $$
declare r public.rentals;
begin
  if p_kind is null or p_kind not in ('damage', 'dirty', 'not_as_described', 'not_received', 'not_returned', 'late', 'other') then
    raise exception 'צריך לבחור מה הבעיה';
  end if;
  if char_length(trim(coalesce(p_details, ''))) < 10 then raise exception 'צריך לתאר מה קרה, לפחות במשפט אחד'; end if;
  r := public.rental_action(p_id, 'dispute');   -- checks who may open it, and when
  insert into public.rental_disputes (rental_id, opened_by, kind, details)
  values (p_id, auth.uid(), p_kind, left(trim(p_details), 2000));
  return r;
end $$;

-- ================================================================ notification choices
-- Which emails and phone notices a user turned off, by group. Notices inside the site always appear.
-- Cancellations, late returns, disputes and messages from the team have no group: they are always sent.
alter table public.profile_private add column if not exists email_off text[] not null default '{}';
alter table public.profile_private add column if not exists push_off text[] not null default '{}';
alter table public.profile_private drop constraint if exists profile_private_notif_off_check;
alter table public.profile_private add constraint profile_private_notif_off_check check (
  email_off <@ array['requests', 'rentals', 'chat', 'reminders', 'reviews'] and
  push_off <@ array['requests', 'rentals', 'chat', 'reminders', 'reviews']);

create or replace function public.notif_group(p_kind text) returns text
language sql immutable as $$
  select case
    when p_kind in ('request', 'approved', 'declined', 'expired') then 'requests'
    when p_kind in ('paid', 'handed_over', 'returned', 'completed', 'meeting') then 'rentals'
    when p_kind = 'chat' then 'chat'
    when p_kind like 'reminder%' then 'reminders'
    when p_kind = 'review' then 'reviews' end;
$$;

create or replace function public.set_my_notif_prefs(p_email_off text[], p_push_off text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'צריך להתחבר'; end if;
  update public.profile_private set email_off = coalesce(p_email_off, '{}'), push_off = coalesce(p_push_off, '{}') where id = auth.uid();
end $$;

create or replace function public.email_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if exists (select 1 from public.email_templates t where t.kind = new.kind and t.enabled)
     and not exists (select 1 from public.profile_private pp where pp.id = new.user_id and public.notif_group(new.kind) = any (pp.email_off)) then
    perform net.http_post(
      url := 'https://tbqlrlnftwwufwmdmybt.supabase.co/functions/v1/send-email',
      body := jsonb_build_object('id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  end if;
  return new;
exception when others then
  return new;   -- an email problem never blocks the rental itself
end $$;

create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'UPDATE' and not (new.kind = 'chat' and new.read_at is null
                               and new.created_at > coalesce(old.pushed_at, old.created_at) + interval '2 minutes') then
    return new;
  end if;
  if exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id)
     and not exists (select 1 from public.profile_private pp where pp.id = new.user_id and public.notif_group(new.kind) = any (pp.push_off)) then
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

-- ================================================================ reminders, once an hour
create table if not exists public.rental_reminders (
  rental_id uuid not null references public.rentals(id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (rental_id, kind)
);
alter table public.rental_reminders enable row level security;   -- no policies, no grants: only the job below
revoke all on public.rental_reminders from anon, authenticated;

create or replace function public.send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare
  x record;
  t text;
  today date := public.il_today();
  n int := 0;
begin
  for x in
    select r.*, k.kind as reminder from public.rentals r
      cross join lateral (values
        ('reminder_reply',  r.status = 'pending' and r.respond_by between now() and now() + interval '4 hours' and r.created_at < now() - interval '4 hours'),
        ('reminder_pay',    r.status = 'approved' and r.pay_by between now() and now() + interval '3 hours'),
        ('reminder_pickup', r.status = 'paid' and r.start_date between today and today + 1),
        ('reminder_return', r.status = 'handed_over' and r.end_date = today),
        ('late',            r.status = 'handed_over' and r.end_date < today)) as k(kind, due)
     where k.due and not exists (select 1 from public.rental_reminders s where s.rental_id = r.id and s.kind = k.kind)
  loop
    insert into public.rental_reminders (rental_id, kind) values (x.id, x.reminder) on conflict do nothing;
    if not found then continue; end if;
    n := n + 1;
    t := coalesce(x.snapshot->>'title', 'השמלה');
    if x.reminder = 'reminder_reply' then
      perform public.notify(x.owner_id, x.reminder, 'בקשה מחכה לתשובה שלך', 'הבקשה ל' || t || ' תפקע בקרוב אם לא תעני.', x.id);
    elsif x.reminder = 'reminder_pay' then
      perform public.notify(x.renter_id, x.reminder, 'נשאר מעט זמן לשלם', 'אם לא תשלמי בזמן, ההזמנה של ' || t || ' תפקע.', x.id);
    elsif x.reminder = 'reminder_pickup' then
      perform public.notify(x.renter_id, x.reminder, 'ההשכרה מתחילה', 'האיסוף של ' || t || ' מתקרב. כדאי לוודא שקבעתן שעה ומקום.', x.id);
      perform public.notify(x.owner_id, x.reminder, 'ההשכרה מתחילה', 'המסירה של ' || t || ' מתקרבת. כדאי לוודא שקבעתן שעה ומקום.', x.id);
    elsif x.reminder = 'reminder_return' then
      perform public.notify(x.renter_id, x.reminder, 'היום מחזירים את השמלה', 'היום הוא היום האחרון להשכרה של ' || t || '. אחרי ההחזרה מסמנים זאת בעמוד ההזמנה.', x.id);
    else
      perform public.notify(x.renter_id, x.reminder, 'ההחזרה באיחור', 'תאריך ההחזרה של ' || t || ' עבר. כדאי לתאם החזרה בהקדם.', x.id);
      perform public.notify(x.owner_id, x.reminder, 'ההחזרה באיחור', t || ' עוד לא סומנה כמוחזרת. אפשר לכתוב לשוכרת בצ׳אט או לדווח על בעיה.', x.id);
    end if;
  end loop;
  return n;
end $$;

-- Requests expire on time even when nobody opens the site. Reminders go out between 9:00 and 21:00.
create or replace function public.run_hourly() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.expire_stale();
  if extract(hour from now() at time zone 'Asia/Jerusalem') between 9 and 20 then perform public.send_reminders(); end if;
end $$;
revoke execute on function public.send_reminders(), public.run_hourly() from public, anon, authenticated;
select cron.schedule('lidress-hourly', '7 * * * *', 'select public.run_hourly()');

-- ================================================================ more emails (editable in the admin)
insert into public.email_templates (kind, label, subject, body, button, subject_en, body_en, button_en, subject_fr, body_fr, button_fr) values
  ('approved', 'הבקשה אושרה (נשלח לשוכרת)',
   'הבקשה לשכור את {שמלה} אושרה',
   'היי {שם}, {שם הצד השני} אישרה את ההשכרה של "{שמלה}" בתאריכים: {תאריכים}.' || chr(10) || 'ההזמנה סופית רק אחרי תשלום. המועד האחרון לתשלום מופיע בעמוד ההזמנה.', 'לעמוד ההזמנה',
   'Your request for {שמלה} was approved',
   'Hi {שם}, {שם הצד השני} approved the rental of "{שמלה}" for {תאריכים}.' || chr(10) || 'The booking is final only after payment. The payment deadline is on the booking page.', 'Booking page',
   'Votre demande pour {שמלה} est acceptée',
   'Bonjour {שם}, {שם הצד השני} a accepté la location de « {שמלה} » du {תאריכים}.' || chr(10) || 'La réservation est définitive après le paiement. La date limite figure sur la page de la réservation.', 'Voir la réservation'),
  ('paid', 'ההזמנה סופית (נשלח לשני הצדדים)',
   'ההזמנה של {שמלה} סופית',
   'היי {שם}, ההזמנה של "{שמלה}" בתאריכים: {תאריכים} סופית. מספר ההזמנה: {קוד הזמנה}.' || chr(10) || 'עכשיו קובעות עם {שם הצד השני} שעה ומקום למסירה, בעמוד ההזמנה.', 'לתיאום המסירה',
   'The booking of {שמלה} is confirmed',
   'Hi {שם}, the booking of "{שמלה}" for {תאריכים} is confirmed. Booking number: {קוד הזמנה}.' || chr(10) || 'Now set a time and place for the handover with {שם הצד השני} on the booking page.', 'Arrange the handover',
   'La réservation de {שמלה} est confirmée',
   'Bonjour {שם}, la réservation de « {שמלה} » du {תאריכים} est confirmée. Numéro : {קוד הזמנה}.' || chr(10) || 'Fixez maintenant l''heure et le lieu de la remise avec {שם הצד השני} sur la page de la réservation.', 'Organiser la remise'),
  ('returned', 'השמלה הוחזרה (נשלח למשכירה)',
   'השמלה {שמלה} סומנה כמוחזרת',
   'היי {שם}, {שם הצד השני} סימנה שהחזירה את "{שמלה}".' || chr(10) || 'יש לך 48 שעות לבדוק אותה ולאשר שהיא תקינה, או לדווח על בעיה. אחרי זה ההשכרה נסגרת.', 'לבדיקה ולאישור',
   '{שמלה} was marked as returned',
   'Hi {שם}, {שם הצד השני} marked "{שמלה}" as returned.' || chr(10) || 'You have 48 hours to check it and confirm it is fine, or report a problem. After that the rental closes.', 'Check and confirm',
   '{שמלה} est indiquée comme rendue',
   'Bonjour {שם}, {שם הצד השני} a indiqué avoir rendu « {שמלה} ».' || chr(10) || 'Vous avez 48 heures pour la vérifier et confirmer son bon état, ou signaler un problème. Ensuite, la location est clôturée.', 'Vérifier et confirmer'),
  ('reminder_pickup', 'תזכורת לפני מסירה (נשלח לשני הצדדים)',
   'תזכורת: ההשכרה של {שמלה} מתחילה',
   'היי {שם}, ההשכרה של "{שמלה}" בתאריכים {תאריכים} מתחילה בקרוב.' || chr(10) || 'כדאי לוודא עם {שם הצד השני} שקבעתן שעה ומקום. במסירה מצלמות את השמלה ומשתמשות בקוד המסירה.', 'לעמוד ההזמנה',
   'Reminder: the rental of {שמלה} is starting',
   'Hi {שם}, the rental of "{שמלה}" for {תאריכים} starts soon.' || chr(10) || 'Make sure you agreed on a time and place with {שם הצד השני}. At the handover, take photos and use the handover code.', 'Booking page',
   'Rappel : la location de {שמלה} commence',
   'Bonjour {שם}, la location de « {שמלה} » du {תאריכים} commence bientôt.' || chr(10) || 'Vérifiez avec {שם הצד השני} l''heure et le lieu. Lors de la remise, prenez des photos et utilisez le code de remise.', 'Voir la réservation'),
  ('reminder_return', 'תזכורת ביום ההחזרה (נשלח לשוכרת)',
   'היום מחזירים את {שמלה}',
   'היי {שם}, היום הוא היום האחרון להשכרה של "{שמלה}".' || chr(10) || 'לפני ההחזרה כדאי לצלם את השמלה, ואחריה לסמן בעמוד ההזמנה שהחזרת אותה.', 'לעמוד ההזמנה',
   '{שמלה} is due back today',
   'Hi {שם}, today is the last day of your rental of "{שמלה}".' || chr(10) || 'Take photos of the dress before you return it, then mark it as returned on the booking page.', 'Booking page',
   '{שמלה} est à rendre aujourd''hui',
   'Bonjour {שם}, c''est le dernier jour de location de « {שמלה} ».' || chr(10) || 'Prenez des photos de la robe avant de la rendre, puis indiquez son retour sur la page de la réservation.', 'Voir la réservation'),
  ('late', 'ההחזרה באיחור (נשלח לשני הצדדים)',
   'ההחזרה של {שמלה} באיחור',
   'היי {שם}, תאריך ההחזרה של "{שמלה}" עבר, והשמלה עוד לא סומנה כמוחזרת.' || chr(10) || 'אם היא כבר הוחזרה, צריך לסמן זאת בעמוד ההזמנה. אם לא, כדאי לתאם עכשיו עם {שם הצד השני}.', 'לעמוד ההזמנה',
   'The return of {שמלה} is late',
   'Hi {שם}, the return date of "{שמלה}" has passed and the dress is not marked as returned yet.' || chr(10) || 'If it was already returned, mark it on the booking page. If not, please arrange the return with {שם הצד השני} now.', 'Booking page',
   'Le retour de {שמלה} est en retard',
   'Bonjour {שם}, la date de retour de « {שמלה} » est passée et la robe n''est pas encore indiquée comme rendue.' || chr(10) || 'Si elle a été rendue, indiquez-le sur la page de la réservation. Sinon, organisez le retour avec {שם הצד השני} dès maintenant.', 'Voir la réservation')
on conflict (kind) do nothing;

-- ================================================================ reports on ratings
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type in ('listing', 'user', 'rental', 'review'));

-- ================================================================ admin: tickets and dashboard
alter table public.support_tickets add column if not exists priority text not null default 'normal';
alter table public.support_tickets drop constraint if exists support_tickets_priority_check;
alter table public.support_tickets add constraint support_tickets_priority_check check (priority in ('high', 'normal'));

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
     order by t.status = 'closed', t.priority = 'high' desc, t.created_at desc
     limit 200;
end $$;

create or replace function public.admin_service_staff() returns table (id uuid, first_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'service']);
  return query select p.id, p.first_name from public.profiles p join public.profile_private pp on pp.id = p.id
                where pp.staff_role in ('manager', 'service') order by p.first_name;
end $$;

create or replace function public.admin_assign_ticket(p_id bigint, p_priority text, p_assigned_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare prev public.support_tickets;
begin
  perform public.require_staff(array['manager', 'service']);
  if p_priority is null or p_priority not in ('high', 'normal') then raise exception 'עדיפות לא מוכרת'; end if;
  if p_assigned_to is not null and not exists (select 1 from public.profile_private where id = p_assigned_to and staff_role in ('manager', 'service')) then
    raise exception 'אפשר לשייך רק למנהלת או לנציגת שירות';
  end if;
  select * into prev from public.support_tickets where id = p_id for update;
  if prev.id is null then raise exception 'הפנייה לא נמצאה'; end if;
  update public.support_tickets set priority = p_priority, assigned_to = p_assigned_to, updated_at = now() where id = p_id;
  perform public.audit('ticket.assign', 'ticket', prev.code, null,
                       jsonb_build_object('priority', prev.priority, 'assigned_to', prev.assigned_to),
                       jsonb_build_object('priority', p_priority, 'assigned_to', p_assigned_to));
end $$;

-- For the requests made in the range: how fast owners answer, and how many ended in a payment.
create or replace function public.admin_stats_flow(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return (
    with rq as (
      select r.id, r.created_at, r.paid_at, r.status from public.rentals r
       where (r.created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
    ), answered as (
      select extract(epoch from min(e.at) - rq.created_at) / 60 as minutes
        from rq join public.rental_events e on e.rental_id = rq.id
       where e.actor_kind = 'owner' and e.to_status in ('approved', 'declined')
       group by rq.id, rq.created_at
    )
    select jsonb_build_object(
      'answered', (select count(*) from answered),
      'avg_answer_minutes', (select round(avg(minutes)) from answered),
      'closed', (select count(*) from rq where paid_at is not null or status not in ('pending', 'approved')),
      'paid', (select count(*) from rq where paid_at is not null)));
end $$;

-- ================================================================ permissions
revoke execute on function public.check_new_rental(), public.mask_message(), public.email_notification(), public.push_notification(),
                         public.notify_meeting(public.rental_meetings, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.cancel_rental(uuid, text), public.propose_meeting(uuid, text, timestamptz, text),
                         public.confirm_meeting(uuid, text, timestamptz), public.open_dispute(uuid, text, text),
                         public.set_my_notif_prefs(text[], text[]), public.admin_service_staff(),
                         public.admin_assign_ticket(bigint, text, uuid), public.admin_stats_flow(date, date) from public, anon;
grant execute on function public.cancel_rental(uuid, text), public.propose_meeting(uuid, text, timestamptz, text),
                       public.confirm_meeting(uuid, text, timestamptz), public.open_dispute(uuid, text, text),
                       public.set_my_notif_prefs(text[], text[]), public.admin_service_staff(),
                       public.admin_assign_ticket(bigint, text, uuid), public.admin_stats_flow(date, date) to authenticated;
revoke execute on function public.popular_listing_ids(int) from public;
grant execute on function public.popular_listing_ids(int) to anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rental_meetings') then
    alter publication supabase_realtime add table public.rental_meetings;
  end if;
end $$;
