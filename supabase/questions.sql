-- LiDress migration: a question about a dress before a booking request, and trying a dress on (12/2026).
-- 1. A signed-in woman can ask the owner about a dress without choosing dates. Each woman has one conversation
--    for each dress. Phones, emails and links are always hidden in it, because nothing was paid yet.
-- 2. The owner can say that a dress may be tried on. The two sides arrange it on the booking page, and only
--    after the renter paid.
-- Run last. Safe to run again.

-- ================================================================ questions: the tables
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete set null,   -- the conversation stays when the dress is deleted
  owner_id uuid not null references public.profiles(id) on delete cascade,
  asker_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  image text,
  created_at timestamptz not null default now(),
  owner_read_at timestamptz,
  asker_read_at timestamptz,
  unique (listing_id, asker_id),
  check (owner_id <> asker_id)
);
create index if not exists questions_owner_idx on public.questions (owner_id);
create index if not exists questions_asker_idx on public.questions (asker_id);

create table if not exists public.question_messages (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists question_messages_idx on public.question_messages (question_id, created_at);

alter table public.questions enable row level security;
alter table public.question_messages enable row level security;
drop policy if exists "parties and staff see questions" on public.questions;
create policy "parties and staff see questions" on public.questions for select
  using (auth.uid() in (owner_id, asker_id) or public.is_staff(array['manager', 'service']));
drop policy if exists "parties and staff read question messages" on public.question_messages;
create policy "parties and staff read question messages" on public.question_messages for select
  using (exists (select 1 from public.questions q where q.id = question_id
                  and (auth.uid() in (q.owner_id, q.asker_id) or public.is_staff(array['manager', 'service']))));
revoke all on public.questions, public.question_messages from anon, authenticated;
grant select on public.questions, public.question_messages to authenticated;   -- written only by the functions below

-- ================================================================ questions: asking and answering
create or replace function public.add_question_message(p_q public.questions, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  target uuid := case when uid = p_q.owner_id then p_q.asker_id else p_q.owner_id end;
  who text;
  txt text := left(public.mask_contact(trim(coalesce(p_body, ''))), 2000);
  address text := '/q/' || p_q.id;
begin
  if txt = '' then raise exception 'צריך לכתוב הודעה'; end if;
  if (select count(*) from public.question_messages m where m.sender_id = uid and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'שלחת הרבה הודעות ברצף. אפשר להמשיך בעוד דקה';
  end if;
  insert into public.question_messages (question_id, sender_id, body) values (p_q.id, uid, txt);
  select first_name into who from public.profiles where id = uid;
  -- one unread notice for a conversation, with its newest message
  update public.notifications set body = left(txt, 120), created_at = now()
   where user_id = target and kind = 'question' and link = address and read_at is null;
  if not found then
    insert into public.notifications (user_id, kind, title, body, link, meta)
    values (target, 'question',
            case when target = p_q.owner_id then 'שאלה על ' || p_q.title else 'תשובה על ' || p_q.title end,
            left(txt, 120), address,
            jsonb_strip_nulls(jsonb_build_object('dress', p_q.title, 'other', who,
                                                 'role', case when target = p_q.owner_id then 'owner' else 'renter' end)));
  end if;
end $$;

-- The first question opens the conversation; asking again about the same dress continues it.
create or replace function public.ask_question(p_listing uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  l public.listings;
  q public.questions;
begin
  if uid is null then raise exception 'צריך להתחבר'; end if;
  if public.is_suspended(uid) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  select * into q from public.questions where listing_id = p_listing and asker_id = uid;
  if q.id is null then
    select * into l from public.listings where id = p_listing;
    if l.id is null or l.status <> 'active' or l.hidden_at is not null or l.is_sample or public.is_suspended(l.owner_id) then
      raise exception 'השמלה כבר לא מוצגת באתר';
    end if;
    if l.owner_id = uid then raise exception 'זו השמלה שלך'; end if;
    if (select count(*) from public.questions x where x.asker_id = uid and x.created_at > now() - interval '1 hour') >= 15 then
      raise exception 'שאלת על הרבה שמלות בשעה האחרונה. אפשר לנסות שוב מאוחר יותר';
    end if;
    insert into public.questions (listing_id, owner_id, asker_id, title, image, asker_read_at)
    values (l.id, l.owner_id, uid, l.title,
            (select coalesce(i.thumb_url, i.url) from public.listing_images i where i.listing_id = l.id order by i.position limit 1), now())
    returning * into q;
  end if;
  perform public.add_question_message(q, p_body);
  return q.id;
end $$;

create or replace function public.answer_question(p_question uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare q public.questions;
begin
  select * into q from public.questions where id = p_question;
  if auth.uid() is null or q.id is null or auth.uid() not in (q.owner_id, q.asker_id) then raise exception 'אין הרשאה'; end if;
  if public.is_suspended(auth.uid()) then raise exception 'החשבון שלך מושעה. לפרטים אפשר לפנות לשירות'; end if;
  perform public.add_question_message(q, p_body);
end $$;

create or replace function public.mark_question_read(p_question uuid) returns void
language sql security definer set search_path = public as $$
  update public.questions
     set owner_read_at = case when owner_id = auth.uid() then now() else owner_read_at end,
         asker_read_at = case when asker_id = auth.uid() then now() else asker_read_at end
   where id = p_question and auth.uid() in (owner_id, asker_id);
  update public.notifications set read_at = now()
   where user_id = auth.uid() and kind = 'question' and link = '/q/' || p_question and read_at is null;
$$;

-- For the list of chats, next to my_chats().
create or replace function public.my_questions()
returns table (question_id uuid, listing_id uuid, title text, image text, role text, other_name text,
               last_body text, last_mine boolean, last_at timestamptz, unread int)
language sql stable security definer set search_path = public as $$
  select q.id, q.listing_id, q.title, q.image,
         case when q.owner_id = auth.uid() then 'owner' else 'renter' end,
         o.first_name, m.body, m.sender_id = auth.uid(), m.created_at,
         (select count(*)::int from public.question_messages x
           where x.question_id = q.id and x.sender_id <> auth.uid()
             and x.created_at > coalesce(case when q.owner_id = auth.uid() then q.owner_read_at else q.asker_read_at end, '-infinity'::timestamptz))
    from public.questions q
    join public.profiles o on o.id = case when q.owner_id = auth.uid() then q.asker_id else q.owner_id end
    join lateral (select mm.* from public.question_messages mm where mm.question_id = q.id order by mm.created_at desc limit 1) m on true
   where auth.uid() in (q.owner_id, q.asker_id)
   order by m.created_at desc
   limit 200;
$$;

revoke execute on function public.add_question_message(public.questions, text) from public, anon, authenticated;
revoke execute on function public.ask_question(uuid, text), public.answer_question(uuid, text),
                         public.mark_question_read(uuid), public.my_questions() from public, anon;
grant execute on function public.ask_question(uuid, text), public.answer_question(uuid, text),
                       public.mark_question_read(uuid), public.my_questions() to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'question_messages') then
    alter publication supabase_realtime add table public.question_messages;
  end if;
end $$;

-- One email for a conversation, until she reads it (the same template for a question and for an answer).
insert into public.email_templates (kind, label, subject, body, button, subject_en, body_en, button_en, subject_fr, body_fr, button_fr) values
  ('question', 'שאלה על שמלה לפני הזמנה, או תשובה עליה',
   '{שם הצד השני} כתבה לך על {שמלה}',
   'היי {שם}, {שם הצד השני} כתבה לך על "{שמלה}".' || chr(10) || 'אפשר לקרוא ולענות באתר.', 'לשיחה',
   '{שם הצד השני} wrote to you about {שמלה}',
   'Hi {שם}, {שם הצד השני} wrote to you about "{שמלה}".' || chr(10) || 'You can read and answer on the site.', 'Open the chat',
   '{שם הצד השני} vous a écrit au sujet de {שמלה}',
   'Bonjour {שם}, {שם הצד השני} vous a écrit au sujet de « {שמלה} ».' || chr(10) || 'Vous pouvez lire et répondre sur le site.', 'Ouvrir la discussion')
on conflict (kind) do nothing;

-- In her notification settings a question goes with the requests. A newer message on an unread notice is pushed again.
create or replace function public.notif_group(p_kind text) returns text
language sql immutable as $$
  select case
    when p_kind in ('request', 'question', 'approved', 'declined', 'expired') then 'requests'
    when p_kind in ('paid', 'handed_over', 'returned', 'completed', 'meeting') then 'rentals'
    when p_kind = 'chat' then 'chat'
    when p_kind like 'reminder%' then 'reminders'
    when p_kind = 'review' then 'reviews' end;
$$;

create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'UPDATE' and not (new.kind in ('chat', 'question') and new.read_at is null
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
  return new;
end $$;

-- ================================================================ trying a dress on
alter table public.listings add column if not exists try_on boolean not null default false;

-- A third kind of meeting on the booking page, before the rental starts.
alter table public.rental_meetings drop constraint if exists rental_meetings_stage_check;
alter table public.rental_meetings add constraint rental_meetings_stage_check check (stage in ('fitting', 'handover', 'return'));

create or replace function public.notify_meeting(p_m public.rental_meetings, p_event text, p_to uuid, p_from uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  who text;
  local_at timestamp := p_m.at at time zone 'Asia/Jerusalem';
  what text := case p_m.stage when 'fitting' then 'המדידה' when 'handover' then 'המסירה' else 'ההחזרה' end;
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
  if p_stage is null or p_stage not in ('fitting', 'handover', 'return') then raise exception 'פעולה לא מוכרת'; end if;
  if (p_stage in ('fitting', 'handover') and r.status <> 'paid') or (p_stage = 'return' and r.status not in ('paid', 'handed_over')) then
    raise exception 'אי אפשר לתאם מועד בשלב הזה';
  end if;
  if p_at is null or p_at < now() then raise exception 'צריך לבחור מועד עתידי'; end if;
  if p_stage = 'fitting' then
    -- the owner may offer it herself also when she didn't mark it on the dress
    if uid = r.renter_id and not exists (select 1 from public.listings l where l.id = r.listing_id and l.try_on)
       and not exists (select 1 from public.rental_meetings x where x.rental_id = p_rental and x.stage = 'fitting') then
      raise exception 'המשכירה לא מציעה מדידה של השמלה הזו';
    end if;
    if d >= r.start_date then raise exception 'המדידה צריכה להיות לפני תחילת ההשכרה'; end if;
  end if;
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
