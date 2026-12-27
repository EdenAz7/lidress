-- LiDress migration 18: two-step sign-in for the team, and a lock after wrong codes.
-- After the password (or Google), a team member who turned it on types the 6 digits of an authenticator app on her
-- phone. Until then the database treats her as a regular user: is_staff() says no, so every admin function, policy and
-- file rule is closed, not only the screen. A code works once. 5 wrong codes in a row lock the second step.
-- It is off for everyone until each one turns it on, and a manager who has it can make it required for the whole team.
-- Run after trial.sql. Safe to run again.
--
-- Why not the two-step sign-in of Supabase itself: it can't lock after wrong codes on this plan, and has no backup codes.
-- Somebody lost her phone and her backup codes: another manager resets her in "צוות". If there is no other manager, here:
--   delete from public.staff_two_step where user_id = (select id from auth.users where email = '...');

create extension if not exists pgcrypto with schema extensions;

-- ================================================================ what is kept
create table if not exists public.staff_two_step (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  secret bytea,                          -- shared with the app on her phone; null = not on yet
  pending bytea,                         -- shown to her now, and waits for a first code
  enabled_at timestamptz,
  last_step bigint not null default 0,   -- the half minute of the last code she used: a code works once
  fails int not null default 0,          -- wrong codes in a row
  locked_until timestamptz,
  recovery text[] not null default '{}'  -- fingerprints of the backup codes she has left
);
-- The sign-ins (one on each device) that passed the second step.
create table if not exists public.staff_sessions (
  session_id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  verified_at timestamptz not null default now()
);
create index if not exists staff_sessions_user_idx on public.staff_sessions (user_id);
alter table public.staff_two_step enable row level security;   -- no policies and no grants: only the functions below
alter table public.staff_sessions enable row level security;
revoke all on public.staff_two_step, public.staff_sessions from public, anon, authenticated;

alter table public.site_settings add column if not exists two_step_required boolean not null default false;

-- ================================================================ codes
-- The code of an authenticator app (TOTP, RFC 6238: SHA-1, 6 digits, half a minute).
create or replace function public.totp_code(p_secret bytea, p_step bigint) returns text
language plpgsql immutable set search_path = public as $$
declare
  h bytea := extensions.hmac(int8send(p_step), p_secret, 'sha1');
  o int := get_byte(h, 19) & 15;
  n bigint := ((get_byte(h, o) & 127)::bigint << 24) | (get_byte(h, o + 1) << 16) | (get_byte(h, o + 2) << 8) | get_byte(h, o + 3);
begin
  return lpad((n % 1000000)::text, 6, '0');
end $$;

-- The half minute in which this code is right (one before and one after are fine too), only after p_after. Null = wrong.
create or replace function public.totp_match(p_secret bytea, p_code text, p_after bigint) returns bigint
language sql stable set search_path = public as $$
  select max(s) from generate_series(floor(extract(epoch from now()) / 30)::bigint - 1, floor(extract(epoch from now()) / 30)::bigint + 1) s
   where s > p_after and p_secret is not null
     and public.totp_code(p_secret, s) = regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
$$;

-- The way authenticator apps read a secret.
create or replace function public.base32(p bytea) returns text
language plpgsql immutable set search_path = public as $$
declare
  bits text := '';
  res text := '';
  i int;
begin
  for i in 0..length(p) - 1 loop bits := bits || get_byte(p, i)::bit(8)::text; end loop;
  for i in 0..length(bits) / 5 - 1 loop
    res := res || substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', substr(bits, i * 5 + 1, 5)::bit(5)::int + 1, 1);
  end loop;
  return res;
end $$;

-- Backup codes: 10 letters and digits (50 random bits), without letters that look like digits.
create or replace function public.recovery_print(p_code text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(translate(regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g'), 'OIL', '011'), 'UTF8')), 'hex');
$$;
create or replace function public.new_recovery_codes(p_user uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  codes text[] := '{}';
  rnd bytea;
  c text;
begin
  for i in 1..8 loop
    rnd := extensions.gen_random_bytes(10);
    c := '';
    for k in 0..9 loop c := c || substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(rnd, k) & 31) + 1, 1); end loop;
    codes := codes || (left(c, 5) || '-' || right(c, 5));
  end loop;
  update public.staff_two_step set recovery = (select array_agg(public.recovery_print(x)) from unnest(codes) x) where user_id = p_user;
  return codes;
end $$;

-- ================================================================ who counts as staff
create or replace function public.my_session() returns text
language sql stable set search_path = public as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
$$;

-- Did this sign-in pass the second step in the last 7 days? Without two-step: yes, as long as it isn't required.
create or replace function public.staff_session_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when t.enabled_at is null then not coalesce((select two_step_required from public.site_settings where id = 1), false)
              else exists (select 1 from public.staff_sessions s
                            where s.session_id = public.my_session() and s.user_id = p_user
                              and s.verified_at >= t.enabled_at and s.verified_at > now() - interval '7 days') end
    from (select 1) one left join public.staff_two_step t on t.user_id = p_user;
$$;

-- Is the signed-in user staff? With a list, only those roles count. (admin.sql, and now also the second step)
create or replace function public.is_staff(p_roles text[] default null) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case when pp.staff_role is null or (p_roles is not null and pp.staff_role <> all (p_roles)) then false
                               else public.staff_session_ok(pp.id) end
                     from public.profile_private pp where pp.id = auth.uid()), false);
$$;

-- For the functions of the second step itself: she has a role, and maybe didn't pass it yet.
create or replace function public.require_role() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if public.staff_role() is null then raise exception 'אין לך הרשאה לפעולה הזו'; end if;
  if public.my_session() is null then raise exception 'ההתחברות פגה. צריך להתחבר שוב.'; end if;
  return auth.uid();
end $$;

create or replace function public.pass_staff_session(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.staff_sessions where user_id = p_user and verified_at < now() - interval '7 days';   -- ended anyway
  insert into public.staff_sessions (session_id, user_id) values (public.my_session(), p_user)
  on conflict (session_id) do update set user_id = excluded.user_id, verified_at = now();
end $$;

-- ================================================================ the second step
-- What the admin asks before it opens.
create or replace function public.staff_gate() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'role', public.staff_role(),
    'ok', public.is_staff(),
    'enabled', t.enabled_at is not null,
    'enabled_at', t.enabled_at,
    'required', coalesce((select two_step_required from public.site_settings where id = 1), false),
    'locked_until', case when t.locked_until > now() then t.locked_until end,
    'recovery_left', coalesce(cardinality(t.recovery), 0))
    from (select 1) one left join public.staff_two_step t on t.user_id = auth.uid() and public.staff_role() is not null;
$$;

-- A new secret to scan. Changing the phone starts here too, and then only after passing the second step.
create or replace function public.staff_two_step_start() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_role();
  s bytea := extensions.gen_random_bytes(20);
begin
  if exists (select 1 from public.staff_two_step where user_id = me and enabled_at is not null) and not public.is_staff() then
    raise exception 'קודם צריך להיכנס עם הקוד הנוכחי';
  end if;
  insert into public.staff_two_step (user_id, pending) values (me, s) on conflict (user_id) do update set pending = excluded.pending;
  return public.base32(s);
end $$;

-- The first code proves that the phone has it. From here on it is needed at every sign-in. Returns the backup codes, once.
create or replace function public.staff_two_step_confirm(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_role();
  t public.staff_two_step;
  s bigint;
begin
  select * into t from public.staff_two_step where user_id = me for update;
  if t.pending is null then raise exception 'צריך להתחיל את ההפעלה מחדש'; end if;
  if t.enabled_at is not null and not public.is_staff() then raise exception 'קודם צריך להיכנס עם הקוד הנוכחי'; end if;
  s := public.totp_match(t.pending, p_code, 0);
  if s is null then return jsonb_build_object('ok', false); end if;
  update public.staff_two_step set secret = pending, pending = null, enabled_at = now(), last_step = s, fails = 0, locked_until = null
   where user_id = me;
  delete from public.staff_sessions where user_id = me;   -- the other devices type a code too
  perform public.pass_staff_session(me);
  perform public.audit(case when t.enabled_at is null then 'staff.two_step_on' else 'staff.two_step_new_phone' end, 'user', me::text, null);
  return jsonb_build_object('ok', true, 'codes', to_jsonb(public.new_recovery_codes(me)));
end $$;

-- The code at sign-in. It answers instead of raising an error, because an error would also undo the count.
create or replace function public.staff_two_step_verify(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_role();
  t public.staff_two_step;
  s bigint;
  until_ timestamptz;
  who text;
begin
  select * into t from public.staff_two_step where user_id = me for update;
  if t.enabled_at is null then raise exception 'כניסה בשני שלבים לא מופעלת בחשבון הזה'; end if;
  if t.locked_until > now() then return jsonb_build_object('ok', false, 'locked_until', t.locked_until); end if;
  s := public.totp_match(t.secret, p_code, t.last_step);
  if s is not null then
    update public.staff_two_step set last_step = s, fails = 0, locked_until = null where user_id = me;
    perform public.pass_staff_session(me);
    return jsonb_build_object('ok', true);
  end if;
  -- every 5 wrong codes lock it: a quarter of an hour, then an hour, then a day each time
  if (t.fails + 1) % 5 = 0 then
    until_ := now() + case t.fails + 1 when 5 then interval '15 minutes' when 10 then interval '1 hour' else interval '1 day' end;
  end if;
  update public.staff_two_step set fails = fails + 1, locked_until = until_ where user_id = me;
  if until_ is null then return jsonb_build_object('ok', false, 'left', 5 - (t.fails + 1) % 5); end if;
  perform public.audit('staff.locked', 'user', me::text, null, null, jsonb_build_object('fails', t.fails + 1, 'locked_until', until_));
  select first_name into who from public.profiles where id = me;
  insert into public.notifications (user_id, kind, title, body, link)
  select pp.id, 'staff_lock', 'הכניסה לממשק הניהול ננעלה',
         case when pp.id = me then 'הוקלדו 5 קודים שגויים ברצף בחשבון שלך. אם זה לא היה אצלך, כדאי להחליף סיסמה עכשיו.'
              else 'הוקלדו 5 קודים שגויים ברצף בחשבון של ' || coalesce(nullif(who, ''), 'אשת צוות') || '. אם זה לא היה אצלה, כדאי שתחליף סיסמה.' end,
         case when pp.id = me then '/reset' else '/admin/staff' end
    from public.profile_private pp where pp.id = me or pp.staff_role = 'manager';
  return jsonb_build_object('ok', false, 'locked_until', until_);
end $$;

-- A backup code instead of the phone. It works once, also while the codes are locked: nobody guesses 50 random bits.
create or replace function public.staff_two_step_recover(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_role();
  t public.staff_two_step;
  f text := public.recovery_print(p_code);
begin
  select * into t from public.staff_two_step where user_id = me for update;
  if t.enabled_at is null then raise exception 'כניסה בשני שלבים לא מופעלת בחשבון הזה'; end if;
  if not f = any (t.recovery) then return jsonb_build_object('ok', false); end if;
  update public.staff_two_step set recovery = array_remove(recovery, f), fails = 0, locked_until = null where user_id = me;
  perform public.pass_staff_session(me);
  perform public.audit('staff.recovery_used', 'user', me::text, null, null, jsonb_build_object('left', cardinality(t.recovery) - 1));
  return jsonb_build_object('ok', true, 'left', cardinality(t.recovery) - 1);
end $$;

-- New backup codes; the old ones stop working.
create or replace function public.staff_two_step_codes() returns text[]
language plpgsql security definer set search_path = public as $$
declare me uuid := public.require_staff();
begin
  if not exists (select 1 from public.staff_two_step where user_id = me and enabled_at is not null) then
    raise exception 'כניסה בשני שלבים לא מופעלת בחשבון הזה';
  end if;
  perform public.audit('staff.two_step_codes', 'user', me::text, null);
  return public.new_recovery_codes(me);
end $$;

-- Turning it off needs a code from the phone, so an open computer isn't enough.
create or replace function public.staff_two_step_off(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff();
  res jsonb;
begin
  if (select two_step_required from public.site_settings where id = 1) then raise exception 'כניסה בשני שלבים היא חובה לכל הצוות'; end if;
  res := public.staff_two_step_verify(p_code);
  if not (res->>'ok')::boolean then return res; end if;
  delete from public.staff_sessions where user_id = me;
  delete from public.staff_two_step where user_id = me;
  perform public.audit('staff.two_step_off', 'user', me::text, null);
  return res;
end $$;

-- ================================================================ for managers, in "צוות"
create or replace function public.admin_two_step_list()
returns table (user_id uuid, enabled_at timestamptz, locked_until timestamptz, recovery_left int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager']);
  return query select t.user_id, t.enabled_at, case when t.locked_until > now() then t.locked_until end, cardinality(t.recovery)
                 from public.staff_two_step t where t.enabled_at is not null;
end $$;

-- She lost her phone: her two-step is removed, and she sets it up again.
create or replace function public.admin_two_step_reset(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.require_staff(array['manager']);
begin
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  if p_user = me then raise exception 'את הכניסה של עצמך משנים במסך ״כניסה בשני שלבים״'; end if;
  if not exists (select 1 from public.staff_two_step where user_id = p_user) then raise exception 'כניסה בשני שלבים לא מופעלת בחשבון הזה'; end if;
  delete from public.staff_sessions where user_id = p_user;
  delete from public.staff_two_step where user_id = p_user;
  perform public.audit('staff.two_step_reset', 'user', p_user::text, trim(p_reason));
end $$;

-- Required for the whole team. Only a manager who already uses it can turn this on, so she can't lock herself out.
create or replace function public.admin_set_two_step_required(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff(array['manager']);
  prev boolean;
begin
  if p_on and not exists (select 1 from public.staff_two_step where user_id = me and enabled_at is not null) then
    raise exception 'קודם צריך להפעיל כניסה בשני שלבים בחשבון שלך';
  end if;
  select two_step_required into prev from public.site_settings where id = 1 for update;
  if prev = p_on then return; end if;
  update public.site_settings set two_step_required = p_on, updated_at = now() where id = 1;
  perform public.audit('site.two_step', 'site', null, null, jsonb_build_object('required', prev), jsonb_build_object('required', p_on));
end $$;

-- ================================================================ permissions
revoke execute on function public.totp_code(bytea, bigint), public.totp_match(bytea, text, bigint), public.base32(bytea),
  public.recovery_print(text), public.new_recovery_codes(uuid), public.staff_session_ok(uuid), public.require_role(),
  public.pass_staff_session(uuid), public.my_session() from public, anon, authenticated;
revoke execute on function public.staff_gate(), public.staff_two_step_start(), public.staff_two_step_confirm(text),
  public.staff_two_step_verify(text), public.staff_two_step_recover(text), public.staff_two_step_codes(), public.staff_two_step_off(text),
  public.admin_two_step_list(), public.admin_two_step_reset(uuid, text), public.admin_set_two_step_required(boolean) from public, anon;
grant execute on function public.staff_gate(), public.staff_two_step_start(), public.staff_two_step_confirm(text),
  public.staff_two_step_verify(text), public.staff_two_step_recover(text), public.staff_two_step_codes(), public.staff_two_step_off(text),
  public.admin_two_step_list(), public.admin_two_step_reset(uuid, text), public.admin_set_two_step_required(boolean) to authenticated;
