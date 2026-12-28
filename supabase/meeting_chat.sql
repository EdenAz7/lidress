-- LiDress migration: the two sides set the handover and the return inside the chat of the booking (Eden, 28.12.2026).
--   * Every proposal, approval and change of place is also a line in the chat (messages.kind = 'meeting', with the facts in
--     messages.meeting), so what was agreed stays written there. rental_meetings still holds the newest state of each stage.
--   * They meet at the owner's: rental_meetings.place null = "at the owner's, in the city of the dress". Only the owner
--     writes an address or another place (suggest_meeting, set_meeting_place). What the renter sends as a place is not read.
--   * Setting a meeting is only an option, and only the day is asked for: rental_meetings.day_only = no hour was said (`at`
--     is then noon of that day). Nothing in a booking waits for a meeting: not the code, not the return, not a reminder.
--   * Phones didn't change: rental_contact() shows them from the payment on.
-- Run after late_cap.sql. Safe to run again.

-- ================================================================ a line about a meeting in the chat
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('user', 'staff', 'meeting'));
alter table public.messages add column if not exists meeting jsonb;   -- {event: proposed | confirmed | place, stage, at, day_only, place}
alter table public.messages drop constraint if exists messages_meeting_check;
alter table public.messages add constraint messages_meeting_check check ((kind = 'meeting') = (meeting is not null));

-- A meeting has its own notice (kind 'meeting'), so its line in the chat doesn't send a second one.
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages
  for each row when (new.kind <> 'meeting') execute function public.notify_message();

alter table public.rental_meetings alter column place drop not null;
alter table public.rental_meetings add column if not exists day_only boolean not null default false;

-- The day, and the hour if one was said, for the Hebrew texts.
create or replace function public.meeting_when(p_m public.rental_meetings) returns text
language sql stable set search_path = public as $$
  select to_char(p_m.at at time zone 'Asia/Jerusalem', 'FMDD.FMMM')
      || case when p_m.day_only then '' else ' בשעה ' || to_char(p_m.at at time zone 'Asia/Jerusalem', 'HH24:MI') end;
$$;

-- The place in words, for the Hebrew texts.
create or replace function public.meeting_place(p_m public.rental_meetings) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(p_m.place, 'אצל ' || o.first_name || coalesce(', ' || nullif(r.snapshot->>'city', ''), ''))
    from public.rentals r join public.profiles o on o.id = r.owner_id where r.id = p_m.rental_id;
$$;

-- The body is for the list of chats and for the team; the chat itself draws a card from `meeting`, in her language.
create or replace function public.chat_meeting(p_m public.rental_meetings, p_event text, p_from uuid, p_when timestamptz default clock_timestamp()) returns void
language plpgsql security definer set search_path = public as $$
declare
  what text := case p_m.stage when 'fitting' then 'המדידה' when 'handover' then 'המסירה' else 'ההחזרה' end;
begin
  insert into public.messages (rental_id, sender_id, kind, body, meeting, created_at)
  values (p_m.rental_id, p_from, 'meeting',
          case p_event when 'place' then 'המקום של ' || what || ': ' || public.meeting_place(p_m)
            else case p_event when 'confirmed' then 'מועד ' || what || ' נקבע: ' else 'הצעה למועד ' || what || ': ' end
              || public.meeting_when(p_m) || ', ' || public.meeting_place(p_m) end,
          jsonb_build_object('event', p_event, 'stage', p_m.stage, 'at', p_m.at, 'day_only', p_m.day_only, 'place', p_m.place), p_when);
end $$;

-- meta.place is only the city when there is no address, because the notice is rebuilt in English and French from it.
create or replace function public.notify_meeting(p_m public.rental_meetings, p_event text, p_to uuid, p_from uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  who text;
  what text := case p_m.stage when 'fitting' then 'המדידה' when 'handover' then 'המסירה' else 'ההחזרה' end;
begin
  select first_name into who from public.profiles where id = p_from;
  insert into public.notifications (user_id, kind, title, body, link, rental_id, meta)
  values (p_to, 'meeting',
          case p_event when 'confirmed' then 'מועד ' || what || ' נקבע' when 'place' then 'עודכן המקום של ' || what else 'הצעה למועד ' || what end,
          case p_event when 'place' then who || ' עדכנה: ' || public.meeting_place(p_m)
            else who || case p_event when 'confirmed' then ' אישרה: ' else ' מציעה: ' end
              || public.meeting_when(p_m) || ', ' || public.meeting_place(p_m) end,
          '/r/' || p_m.rental_id || '#chat', p_m.rental_id,
          jsonb_build_object('event', p_event, 'stage', p_m.stage,
                             'place', coalesce(p_m.place, (select r.snapshot->>'city' from public.rentals r where r.id = p_m.rental_id)),
                             'when', to_char(p_m.at at time zone 'Asia/Jerusalem', case when p_m.day_only then 'FMDD/FMMM' else 'FMDD/FMMM HH24:MI' end)));
end $$;

-- ================================================================ propose, approve, place
-- p_time null = only the day was said.
-- p_place counts only when the owner sends it: a text = that place, '' = at her home without an address, null = as it was.
create or replace function public.suggest_meeting(p_rental uuid, p_stage text, p_day date, p_time time, p_place text)
returns public.rental_meetings language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  m public.rental_meetings;
  moment timestamptz := (p_day + coalesce(p_time, time '12:00')) at time zone 'Asia/Jerusalem';
  spot text;
begin
  select * into r from public.rentals where id = p_rental for update;
  if uid is null or r.id is null or uid not in (r.renter_id, r.owner_id) then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  if p_stage is null or p_stage not in ('fitting', 'handover', 'return') then raise exception 'פעולה לא מוכרת'; end if;
  if (p_stage in ('fitting', 'handover') and r.status <> 'paid') or (p_stage = 'return' and r.status not in ('paid', 'handed_over')) then
    raise exception 'אי אפשר לתאם מועד בשלב הזה';
  end if;
  if p_day is null or p_day < public.il_today() or (p_time is not null and moment < now()) then raise exception 'צריך לבחור מועד עתידי'; end if;
  if p_stage = 'fitting' then
    -- the owner may offer it herself also when she didn't mark it on the dress
    if uid = r.renter_id and not exists (select 1 from public.listings l where l.id = r.listing_id and l.try_on)
       and not exists (select 1 from public.rental_meetings x where x.rental_id = p_rental and x.stage = 'fitting') then
      raise exception 'המשכירה לא מציעה מדידה של השמלה הזו';
    end if;
    if p_day >= r.start_date then raise exception 'המדידה צריכה להיות לפני תחילת ההשכרה'; end if;
  end if;
  if p_stage = 'handover' and p_day not between r.start_date - 1 and r.end_date then
    raise exception 'המסירה צריכה להיות בתאריכי ההשכרה, או יום לפני';
  end if;
  if p_stage = 'return' and p_day not between r.start_date and greatest(r.end_date, public.il_today()) + 7 then
    raise exception 'ההחזרה צריכה להיות אחרי תחילת ההשכרה, ועד שבוע מסופה';
  end if;
  select * into m from public.rental_meetings where rental_id = p_rental and stage = p_stage;
  if uid = r.owner_id and p_place is not null then
    spot := nullif(left(trim(p_place), 200), '');
    if char_length(spot) < 2 then raise exception 'הכתובת קצרה מדי'; end if;
  elsif m.rental_id is not null then
    spot := m.place;
  else   -- the place she wrote for another meeting of this booking
    select x.meeting->>'place' into spot from public.messages x
     where x.rental_id = p_rental and x.kind = 'meeting' and x.sender_id = r.owner_id and x.meeting->>'event' in ('proposed', 'place')
     order by x.created_at desc limit 1;
  end if;
  insert into public.rental_meetings as x (rental_id, stage, at, day_only, place, proposed_by)
  values (p_rental, p_stage, moment, p_time is null, spot, uid)
  on conflict (rental_id, stage) do update
     set at = excluded.at, day_only = excluded.day_only, place = excluded.place, proposed_by = excluded.proposed_by, confirmed_at = null, updated_at = now()
  returning * into m;
  perform public.chat_meeting(m, 'proposed', uid);
  perform public.notify_meeting(m, 'proposed', case when uid = r.owner_id then r.renter_id else r.owner_id end, uid);
  return m;
end $$;

-- The way a page from before this file calls it: always with an hour.
create or replace function public.propose_meeting(p_rental uuid, p_stage text, p_at timestamptz, p_place text)
returns public.rental_meetings language sql security definer set search_path = public as $$
  select public.suggest_meeting(p_rental, p_stage, (p_at at time zone 'Asia/Jerusalem')::date, (p_at at time zone 'Asia/Jerusalem')::time, p_place);
$$;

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
  perform public.chat_meeting(m, 'confirmed', uid);
  perform public.notify_meeting(m, 'confirmed', m.proposed_by, uid);
  return m;
end $$;

-- The owner writes the address, or another place. The time and the approval stay; the renter gets a line and a notice.
create or replace function public.set_meeting_place(p_rental uuid, p_stage text, p_place text)
returns public.rental_meetings language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.rentals;
  m public.rental_meetings;
  spot text := nullif(left(trim(coalesce(p_place, '')), 200), '');
begin
  select * into r from public.rentals where id = p_rental;
  if uid is null or r.id is null or uid not in (r.renter_id, r.owner_id) then raise exception 'אין הרשאה'; end if;
  if uid <> r.owner_id then raise exception 'רק המשכירה יכולה לשנות את המקום'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  if char_length(spot) < 2 then raise exception 'הכתובת קצרה מדי'; end if;
  select * into m from public.rental_meetings where rental_id = p_rental and stage = p_stage for update;
  if m.rental_id is null or (m.stage in ('fitting', 'handover') and r.status <> 'paid') or (m.stage = 'return' and r.status not in ('paid', 'handed_over')) then
    raise exception 'אי אפשר לתאם מועד בשלב הזה';
  end if;
  if m.place is not distinct from spot then return m; end if;
  update public.rental_meetings set place = spot, updated_at = now() where rental_id = p_rental and stage = p_stage returning * into m;
  perform public.chat_meeting(m, 'place', uid);
  perform public.notify_meeting(m, 'place', r.renter_id, uid);
  return m;
end $$;

-- ================================================================ permissions
revoke execute on function public.meeting_place(public.rental_meetings), public.meeting_when(public.rental_meetings), public.chat_meeting(public.rental_meetings, text, uuid, timestamptz),
                           public.notify_meeting(public.rental_meetings, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.suggest_meeting(uuid, text, date, time, text), public.propose_meeting(uuid, text, timestamptz, text), public.confirm_meeting(uuid, text, timestamptz),
                           public.set_meeting_place(uuid, text, text) from public, anon;
grant execute on function public.suggest_meeting(uuid, text, date, time, text), public.propose_meeting(uuid, text, timestamptz, text), public.confirm_meeting(uuid, text, timestamptz),
                          public.set_meeting_place(uuid, text, text) to authenticated;

-- ================================================================ what was already proposed or agreed
-- Meetings from before this file get their lines in the chat, with the times they really happened. Sends nothing.
do $$
declare m public.rental_meetings;
begin
  for m in select x.* from public.rental_meetings x
            where not exists (select 1 from public.messages g where g.rental_id = x.rental_id and g.kind = 'meeting' and g.meeting->>'stage' = x.stage)
  loop
    perform public.chat_meeting(m, 'proposed', m.proposed_by, m.updated_at);
    if m.confirmed_at is not null then
      perform public.chat_meeting(m, 'confirmed', (select case when r.owner_id = m.proposed_by then r.renter_id else r.owner_id end
                                                     from public.rentals r where r.id = m.rental_id), m.confirmed_at);
    end if;
  end loop;
end $$;
