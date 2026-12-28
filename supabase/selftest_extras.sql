-- LiDress self-test for migration 8 (extras.sql): hidden contact details, meetings, cancellation reason,
-- problem report, reminders, notification choices, popular dresses, rating reports, tickets and numbers.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends
-- with an error, so nothing is kept. "SELFTEST EXTRAS OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- a stranger
  m uuid := gen_random_uuid();   -- manager
  lid uuid;
  lid2 uuid;
  rid uuid;
  rid2 uuid;
  r public.rentals;
  mt public.rental_meetings;
  j jsonb;
  n int;
  n2 int;
  t text;
  tid bigint;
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
    from (values (a, 'ex-a@lidress.local', 'נועה'), (b, 'ex-b@lidress.local', 'דנה'),
                 (c, 'ex-c@lidress.local', 'זרה'), (m, 'ex-m@lidress.local', 'מנהלת')) as u(id, mail, nm);
  update public.profile_private set staff_role = 'manager' where id = m;
  -- Google-style sign-ups may leave a user without a phone device: give the renter one, for the push check
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (b, 'https://push.example/ex-' || b, repeat('k', 30), repeat('a', 16));

  execute 'set local role authenticated';

  step := 'measurements';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days, bust, waist, hips)
  values (a, 'שמלת בדיקה שלוש', 'ערב', '38', 400, 50, 600, 'חיפה', 'active', 0, 90, 70, 98) returning id into lid;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה ארבע', 'ערב', '38', 400, 50, 600, 'חיפה', 'active', 0) returning id into lid2;
  begin
    update public.listings set waist = 7 where id = lid;
    raise exception 'FAIL: waist of 7 cm accepted';
  exception when check_violation then null; end;
  ok := ok || 'measurements ';

  step := 'popular';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.favorites (user_id, listing_id) values (b, lid);
  if not exists (select 1 from public.popular_listing_ids(24) x where x = lid) and (select count(*) from public.popular_listing_ids(24)) < 24 then
    raise exception 'FAIL: saved dress is not popular';
  end if;
  if exists (select 1 from public.popular_listing_ids(24) x where x = lid2) then raise exception 'FAIL: dress with no saves is popular'; end if;
  ok := ok || 'popular ';

  step := 'mask request note and chat';
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 12, 'אני בטלפון 052-7654321 או dana@gmail.com');
  rid := r.id;
  if r.message ~ '7654321' or r.message ~ 'gmail' then raise exception 'FAIL: contact in the request note: %', r.message; end if;
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'חפשי אותי @dana.dresses או instagram.com/dana') returning body into t;
  if t ~ 'dana' then raise exception 'FAIL: contact in chat: %', t; end if;
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'האירוע ב-24.12.2026, מידה 38, גובה 165') returning body into t;
  if t ~ 'מוסתר' then raise exception 'FAIL: plain text was hidden: %', t; end if;
  ok := ok || 'mask ';

  step := 'chat limit';
  begin
    for i in 1..25 loop insert into public.messages (rental_id, sender_id, body) values (rid, b, 'הודעה ' || i); end loop;
    raise exception 'FAIL: no limit on messages';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'limit ';

  step := 'meeting before payment';
  begin
    perform public.propose_meeting(rid, 'handover', now() + interval '10 days', 'רחוב הבדיקה 1');
    raise exception 'FAIL: meeting before payment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  step := 'approve and pay';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');

  step := 'meeting';
  begin
    perform public.propose_meeting(rid, 'handover', now() + interval '60 days', 'רחוב הבדיקה 1');
    raise exception 'FAIL: meeting far from the rental dates';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  mt := public.propose_meeting(rid, 'handover', ((public.il_today() + 10) + time '18:30') at time zone 'Asia/Jerusalem', 'רחוב הבדיקה 1');
  begin
    perform public.confirm_meeting(rid, 'handover', mt.updated_at);
    raise exception 'FAIL: confirmed her own proposal';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.rental_meetings where rental_id = rid) then raise exception 'FAIL: a stranger sees the meeting'; end if;
  begin
    perform public.confirm_meeting(rid, 'handover', mt.updated_at);
    raise exception 'FAIL: a stranger confirmed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select meta into j from public.notifications where user_id = a and rental_id = rid and kind = 'meeting';
  if j->>'stage' is distinct from 'handover' or j->>'when' not like '%18:30' or j->>'dress' is null then raise exception 'FAIL: meeting notice %', j; end if;
  begin
    perform public.confirm_meeting(rid, 'handover', mt.updated_at - interval '1 second');
    raise exception 'FAIL: confirmed an old proposal';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  mt := public.confirm_meeting(rid, 'handover', mt.updated_at);
  if mt.confirmed_at is null then raise exception 'FAIL: not confirmed'; end if;
  mt := public.propose_meeting(rid, 'handover', ((public.il_today() + 10) + time '20:00') at time zone 'Asia/Jerusalem', 'במקום אחר');
  if mt.confirmed_at is not null or mt.proposed_by <> a then raise exception 'FAIL: a new proposal kept the approval'; end if;
  begin
    update public.rental_meetings set confirmed_at = now() where rental_id = rid;
    raise exception 'FAIL: meetings can be edited directly';
  exception when insufficient_privilege then null; end;
  ok := ok || 'meeting ';

  step := 'cancel with a reason';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid2, public.il_today() + 10, public.il_today() + 12);
  rid2 := r.id;
  begin
    perform public.cancel_rental(rid2, ' ');
    raise exception 'FAIL: cancelled with no reason';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.cancel_rental(rid2, 'סתם');
    raise exception 'FAIL: a stranger cancelled';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.cancel_rental(rid2, 'האירוע בוטל, 0527654321');
  if r.status <> 'cancelled' or r.cancelled_by <> 'renter' or r.cancel_reason not like 'האירוע בוטל%' or r.cancel_reason ~ '7654321' then
    raise exception 'FAIL: cancel % %', r.status, r.cancel_reason;
  end if;
  ok := ok || 'cancel ';

  step := 'notification choices';
  begin
    perform public.set_my_notif_prefs(array['nothing'], '{}');
    raise exception 'FAIL: unknown group accepted';
  exception when check_violation then null; end;
  perform public.set_my_notif_prefs(array['reminders'], array['reminders', 'chat']);
  begin
    update public.profile_private set email_off = '{}' where id = b;
    raise exception 'FAIL: direct update of the choices';
  exception when insufficient_privilege then null; end;
  begin
    perform public.send_reminders();
    raise exception 'FAIL: users can run the reminders';
  exception when insufficient_privilege then null; end;
  ok := ok || 'prefs ';

  step := 'reminders';
  execute 'reset role';
  update public.rentals set start_date = public.il_today() + 1, end_date = public.il_today() + 3 where id = rid;
  perform public.send_reminders();
  select count(*) into n from public.notifications where rental_id = rid and kind = 'reminder_pickup';
  perform public.send_reminders();
  select count(*) into n2 from public.notifications where rental_id = rid and kind = 'reminder_pickup';
  if n <> 2 or n2 <> 2 then raise exception 'FAIL: pickup reminders % then %', n, n2; end if;
  update public.rentals set status = 'handed_over', start_date = public.il_today() - 5, end_date = public.il_today() where id = rid;
  perform public.send_reminders();
  update public.rentals set end_date = public.il_today() - 1 where id = rid;
  perform public.send_reminders();
  select count(*) filter (where kind = 'reminder_return'), count(*) filter (where kind = 'late') into n, n2 from public.notifications where rental_id = rid;
  if n <> 1 or n2 <> 2 then raise exception 'FAIL: return % late %', n, n2; end if;
  if (select notif_group('late')) is not null then raise exception 'FAIL: late notices can be turned off'; end if;
  if not exists (select 1 from cron.job where jobname = 'lidress-hourly') then raise exception 'FAIL: the hourly job is missing'; end if;
  if (select count(*) from public.email_templates where kind in ('approved', 'paid', 'returned', 'reminder_pickup', 'reminder_return', 'late')
        and subject_en is not null and body_fr is not null) <> 6 then raise exception 'FAIL: email templates'; end if;
  ok := ok || 'reminders ';
  execute 'set local role authenticated';

  step := 'problem report';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.open_dispute(rid, 'not_returned', 'קצר');
    raise exception 'FAIL: report with no details';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  r := public.open_dispute(rid, 'not_returned', 'השמלה הייתה צריכה לחזור אתמול ואין תשובה.');
  if r.status <> 'disputed' then raise exception 'FAIL: status %', r.status; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.rental_disputes where rental_id = rid and opened_by = a) then raise exception 'FAIL: the other side cannot see the report'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.rental_disputes where rental_id = rid) then raise exception 'FAIL: a stranger sees the report'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.admin_rental_action(rid, 'resolve_complete', 'השמלה הוחזרה תקינה');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.rental_events where rental_id = rid and from_status = 'disputed' and note = 'השמלה הוחזרה תקינה') then
    raise exception 'FAIL: the decision is not visible';
  end if;
  ok := ok || 'dispute ';

  step := 'report a rating';
  insert into public.reports (target_type, target_id, reason) values ('review', gen_random_uuid(), 'inappropriate');
  ok := ok || 'review-report ';

  step := 'tickets';
  perform public.submit_support_ticket('דנה', 'ex-b@lidress.local', 'account', 'בקשה למחיקת חשבון', 'אבקש למחוק את החשבון שלי');
  begin
    perform public.admin_assign_ticket(1, 'high', null);
    raise exception 'FAIL: a user can assign tickets';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select x.id into tid from public.admin_tickets(null, 'ex-b@lidress.local') x limit 1;
  begin
    perform public.admin_assign_ticket(tid, 'high', b);
    raise exception 'FAIL: assigned to a regular user';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_assign_ticket(tid, 'high', m);
  if (select x.priority || x.assigned_to from public.admin_tickets(null, 'ex-b@lidress.local') x) <> 'high' || m then raise exception 'FAIL: ticket not assigned'; end if;
  if not exists (select 1 from public.admin_service_staff() s where s.id = m) then raise exception 'FAIL: staff list'; end if;
  ok := ok || 'tickets ';

  step := 'numbers';
  j := public.admin_stats_flow(public.il_today(), public.il_today());
  if (j->>'answered')::int < 1 or (j->>'paid')::int < 1 or (j->>'closed')::int < 2 then raise exception 'FAIL: numbers %', j; end if;
  ok := ok || 'numbers';

  execute 'reset role';
  raise exception 'SELFTEST EXTRAS OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST EXTRAS OK%' then raise; end if;
  raise exception 'FAIL at "%": %', step, sqlerrm;
end $$;
