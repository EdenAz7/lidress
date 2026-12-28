-- LiDress self-test for migration 15 (lateness.sql): two business days between bookings, the price of a late day, and
-- asking for a delay. Like the other self-tests it runs as simulated users through the website's permissions and
-- always ends with an error, so nothing is kept. "SELFTEST LATENESS OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- another renter
  m uuid := gen_random_uuid();   -- service team
  lid uuid;
  rid uuid;
  nxt uuid;
  pend uuid;
  r public.rentals;
  d public.rental_delays;
  lim record;
  today date := public.il_today();
  sun date := public.il_today() + 21 - extract(dow from public.il_today())::int;   -- a Sunday, 15 to 21 days from now
  x date;
  g0 date := public.gap_end(public.il_today());       -- the free days of a dress that comes back today end here
  g4 date := public.gap_end(public.il_today() + 4);
  n int;
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'lt-a@lidress.local', 'נועה'), (b, 'lt-b@lidress.local', 'דנה'), (c, 'lt-c@lidress.local', 'מאיה'), (m, 'lt-m@lidress.local', 'שירות')) as u(id, mail, nm);
  update public.profile_private set staff_role = 'service' where id = m;

  step := 'the free days around a rental';
  -- back on Sunday: Monday and Tuesday. Back on Thursday: Friday to Monday. Out on Sunday: from Wednesday. Out on Tuesday: from Sunday.
  if public.gap_end(sun) <> sun + 2 or public.gap_end(sun + 3) <> sun + 7 or public.gap_end(sun + 4) <> sun + 8 or public.gap_end(sun + 5) <> sun + 8
     or public.gap_start(sun) <> sun - 4 or public.gap_start(sun + 1) <> sun - 3 or public.gap_start(sun + 2) <> sun or public.gap_start(sun + 6) <> sun + 3 then
    raise exception 'FAIL: free days % % % % % % % %', public.gap_end(sun), public.gap_end(sun + 3), public.gap_end(sun + 4), public.gap_end(sun + 5),
      public.gap_start(sun), public.gap_start(sun + 1), public.gap_start(sun + 2), public.gap_start(sun + 6);
  end if;
  for n in 0..6 loop   -- both ways of looking at it agree
    for k in 1..9 loop
      if (public.gap_end(sun + n) < sun + n + k) <> (public.gap_start(sun + n + k) > sun + n) then raise exception 'FAIL: % and % disagree', sun + n, sun + n + k; end if;
      if (public.gap_end(sun + n) < sun + n + k) <> (public.business_days(sun + n + 1, sun + n + k - 1) >= 2) then raise exception 'FAIL: not two business days: % %', sun + n, sun + n + k; end if;
    end loop;
  end loop;
  ok := ok || 'days ';

  step := 'the price of a late day';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת איחור', 'ערב', '38', 400, 50, 300, 'חיפה', 'active', 0) returning id into lid;
  if (select late_fee from public.listings where id = lid) is not null then raise exception 'FAIL: a price nobody chose'; end if;
  foreach n in array array[-1, 1001] loop
    begin
      update public.listings set late_fee = n where id = lid;
      raise exception 'FAIL: late price % was saved', n;
    exception when check_violation then null; end;
  end loop;
  update public.listings set late_fee = 0 where id = lid;
  update public.listings set late_fee = 70 where id = lid;
  insert into public.blocks (listing_id, start_date, end_date) values (lid, sun + 21, sun + 21);

  -- a booking from Tuesday to Thursday. Its late price is the price of an extra day (one_price.sql), not the old late_fee
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, sun + 2, sun + 4, null); rid := r.id;
  if r.snapshot->>'late_fee' <> '50' or r.snapshot->>'gap_days' <> '2' then raise exception 'FAIL: the booking does not keep the late price: %', r.snapshot; end if;
  if r.hold <> daterange(sun + 2, sun + 8, '[]') then raise exception 'FAIL: hold %', r.hold; end if;
  if r.rent_amount <> 40000 then raise exception 'FAIL: the late price changed the rent: %', r.rent_amount; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set price_extra_day = 200 where id = lid;
  if (select snapshot->>'late_fee' from public.rentals where id = rid) <> '50' then raise exception 'FAIL: the price of a booking changed later'; end if;
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  ok := ok || 'price ';

  step := 'two business days between bookings';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  foreach x in array array[sun + 5, sun + 6, sun + 7, sun + 8] loop   -- Friday to Monday after it
    begin
      perform public.request_rental(lid, x, x + 2, null);
      raise exception 'FAIL: booked too close after: %', x;
    exception when others then if sqlerrm <> 'התאריכים האלה כבר תפוסים' then raise; end if; end;
  end loop;
  foreach x in array array[sun, sun + 1] loop   -- it would come back on the Sunday or the Monday before it
    begin
      perform public.request_rental(lid, sun - 3, x, null);
      raise exception 'FAIL: booked too close before: %', x;
    exception when others then if sqlerrm <> 'התאריכים האלה כבר תפוסים' then raise; end if; end;
  end loop;
  begin
    perform public.request_rental(lid, sun - 3, sun - 1, null);   -- back on Saturday: Sunday and Monday stay free
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  if exists (select 1 from public.available_listing_ids(sun + 8, sun + 9) i where i = lid)
     or not exists (select 1 from public.available_listing_ids(sun + 9, sun + 10) i where i = lid) then raise exception 'FAIL: the catalog by dates'; end if;
  -- the calendar shows the same days
  select count(*) into n from public.busy_ranges(lid) z where (z.kind, z.start_date, z.end_date) in
    (('booked', sun + 2, sun + 4), ('prep', sun, sun + 1), ('prep', sun + 5, sun + 8), ('blocked', sun + 21, sun + 21));
  if n <> 4 or (select count(*) from public.busy_ranges(lid)) <> 4 then raise exception 'FAIL: calendar %', (select jsonb_agg(z) from public.busy_ranges(lid) z); end if;
  -- days the owner blocked are only the days she blocked
  begin
    perform public.request_rental(lid, sun + 18, sun + 21, null);
    raise exception 'FAIL: booked a blocked day';
  exception when others then if sqlerrm <> 'התאריכים האלה כבר תפוסים' then raise; end if; end;
  begin
    perform public.request_rental(lid, sun + 18, sun + 20, null);
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  nxt := (public.request_rental(lid, sun + 9, sun + 11, null)).id;   -- the first day that is allowed: Tuesday
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(nxt, 'approve');
  ok := ok || 'gap ';

  step := 'no asking before she has the dress';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.delay_dates(rid)) then raise exception 'FAIL: dates for a delay before the handover'; end if;
  begin
    perform public.request_delay(rid, sun + 5, null);
    raise exception 'FAIL: asked before the handover';
  exception when others then if sqlerrm not like 'אפשר לבקש איחור רק%' then raise; end if; end;
  perform public.rental_action(rid, 'received');

  step := 'the next booking limits the delay';
  -- the next one goes out on Tuesday, so Sunday and Monday stay free: Saturday is the last day
  select * into lim from public.delay_dates(rid);
  if lim.first_day <> sun + 5 or lim.last_day <> sun + 6 or not lim.booked then raise exception 'FAIL: dates %', lim; end if;
  begin
    perform public.request_delay(rid, sun + 7, null);
    raise exception 'FAIL: a delay into the free days';
  exception when others then if sqlerrm not like 'השמלה כבר מוזמנת אחרי%' then raise; end if; end;
  begin
    perform public.request_delay(rid, sun + 4, null);
    raise exception 'FAIL: a delay to the same day';
  exception when others then if sqlerrm not like 'צריך לבחור תאריך%' then raise; end if; end;
  d := public.request_delay(rid, sun + 6, 'הרכב במוסך');
  if d.status <> 'pending' or d.old_end <> sun + 4 or d.new_end <> sun + 6 then raise exception 'FAIL: request %', d; end if;
  if (select end_date from public.rentals where id = rid) <> sun + 4 then raise exception 'FAIL: the date moved before an answer'; end if;
  ok := ok || 'limit ';

  step := 'who may see and answer';
  begin
    perform public.answer_delay(d.id, true);
    raise exception 'FAIL: the renter approved her own delay';
  exception when others then if sqlerrm <> 'אין הרשאה' then raise; end if; end;
  begin
    insert into public.rental_delays (rental_id, old_end, new_end, status) values (rid, sun + 4, sun + 6, 'approved');
    raise exception 'FAIL: wrote an approval by herself';
  exception when insufficient_privilege then null; end;
  begin
    update public.rental_delays set status = 'approved' where id = d.id;
    raise exception 'FAIL: changed the request by herself';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.rental_delays where rental_id = rid) or exists (select 1 from public.delay_dates(rid)) then raise exception 'FAIL: another user sees the request'; end if;
  begin
    perform public.request_delay(rid, sun + 5, null);
    raise exception 'FAIL: another user asked';
  exception when others then if sqlerrm <> 'אין הרשאה' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.rental_delays where rental_id = rid) then raise exception 'FAIL: the team does not see the request'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.notifications where user_id = a and rental_id = rid and kind = 'delay_request' and meta->>'other' = 'דנה' and meta->>'new' is not null) then raise exception 'FAIL: no notice to the owner'; end if;
  ok := ok || 'private ';

  step := 'another date replaces the first';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  n := d.id;
  d := public.request_delay(rid, sun + 5, null);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.answer_delay(n, true);
    raise exception 'FAIL: approved a request that was replaced';
  exception when others then if sqlerrm not like 'הבקשה הזו כבר לא%' then raise; end if; end;

  step := 'no';
  d := public.answer_delay(d.id, false);
  if d.status <> 'declined' or (select end_date from public.rentals where id = rid) <> sun + 4 then raise exception 'FAIL: declined %', d; end if;
  ok := ok || 'replaced declined ';

  step := 'yes, when the dress is already late';
  execute 'reset role';
  update public.rentals set start_date = today - 5, end_date = today - 1, days = 5, handed_over_at = now() - interval '5 days', hold = daterange(today - 5, public.gap_end(today - 1), '[]') where id = rid;
  update public.rentals set start_date = today + 20, end_date = today + 21, hold = daterange(today + 20, public.gap_end(today + 21), '[]') where id = nxt;
  insert into public.rental_reminders (rental_id, kind) values (rid, 'reminder_return'), (rid, 'late');
  execute 'set local role authenticated';
  -- while it is out, the free days are counted from today and not from the date that passed
  if not exists (select 1 from public.busy_ranges(lid) z where z.kind = 'prep' and z.start_date = today + 1 and z.end_date = g0) then raise exception 'FAIL: a dress that is still out: %', (select jsonb_agg(z) from public.busy_ranges(lid) z); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  execute 'reset role';
  update public.rentals set status = 'cancelled', cancelled_by = 'renter' where id = nxt;
  execute 'set local role authenticated';
  pend := (public.request_rental(lid, g0 + 1, g0 + 2, null)).id;   -- right after the free days, and it waits for an answer
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select * into lim from public.delay_dates(rid);
  if lim.first_day <> today or lim.last_day <> today + 7 or lim.booked then raise exception 'FAIL: dates when late %', lim; end if;
  begin
    perform public.request_delay(rid, today + 8, null);
    raise exception 'FAIL: more than a week';
  exception when others then if sqlerrm not like 'אפשר לבקש איחור של עד שבוע%' then raise; end if; end;
  d := public.request_delay(rid, today + 4, null);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  d := public.answer_delay(d.id, true);
  select * into r from public.rentals where id = rid;
  if d.status <> 'approved' or d.answered_at is null or r.end_date <> today + 4 or r.days <> 10 or r.status <> 'handed_over'
     or r.hold <> daterange(today - 5, g4, '[]') or r.rent_amount <> 40000 then raise exception 'FAIL: approved % %', d, r; end if;
  execute 'reset role';
  select * into r from public.rentals where id = pend;
  if r.status <> 'declined' or r.cancelled_by <> 'system' then raise exception 'FAIL: a request inside the new dates stayed open: %', r.status; end if;
  if exists (select 1 from public.rental_reminders where rental_id = rid and kind in ('late', 'reminder_return')) then raise exception 'FAIL: no new reminder for the new date'; end if;
  if (select count(*) from public.notifications where user_id = b and rental_id = rid and kind in ('delay_approved', 'delay_declined')) <> 2 then raise exception 'FAIL: notices to the renter'; end if;
  if public.notif_group('delay_request') is not null then raise exception 'FAIL: the notice can be turned off'; end if;
  if (select count(*) from public.email_templates where kind like 'delay_%' and enabled and body_en is not null and body_fr is not null) <> 3 then raise exception 'FAIL: email templates'; end if;
  ok := ok || 'approved ';

  step := 'no answer is not a yes';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  d := public.request_delay(rid, today + 6, null);
  execute 'reset role';
  update public.rentals set start_date = today - 9, end_date = today - 4 where id = rid;
  update public.rental_delays set old_end = today - 4, new_end = today - 1 where id = d.id;   -- the date she asked for passed
  perform public.expire_stale();
  if (select status from public.rental_delays where id = d.id) <> 'unanswered' or (select end_date from public.rentals where id = rid) <> today - 4 then raise exception 'FAIL: a request without an answer'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.answer_delay(d.id, true);
    raise exception 'FAIL: approved after it closed';
  exception when others then if sqlerrm not like 'הבקשה הזו כבר לא%' then raise; end if; end;
  -- five requests in a booking, and no more
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  d := public.request_delay(rid, today + 1, null);
  begin
    perform public.request_delay(rid, today + 2, null);
    raise exception 'FAIL: a sixth request';
  exception when others then if sqlerrm not like 'כבר שלחת 5 בקשות%' then raise; end if; end;
  ok := ok || 'unanswered ';

  step := 'back with its owner: the free days count from the day it came back';
  perform public.rental_action(rid, 'returned');
  perform public.expire_stale();
  if (select status from public.rental_delays where id = d.id) <> 'unanswered' then raise exception 'FAIL: a request stayed open after the return'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'return_ok');
  execute 'reset role';
  if public.listing_is_free(lid, today + 1, today + 1) or not public.listing_is_free(lid, g0 + 1, g0 + 1) then raise exception 'FAIL: free days after a return'; end if;
  if exists (select 1 from public.busy_ranges(lid) z where z.kind = 'booked') then raise exception 'FAIL: a finished rental still shows as booked'; end if;
  ok := ok || 'back ';

  raise exception 'SELFTEST LATENESS OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST LATENESS OK%' then raise; end if;
  raise exception 'SELFTEST LATENESS FAILED at "%": %', step, sqlerrm;
end $$;
