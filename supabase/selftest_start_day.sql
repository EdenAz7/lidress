-- LiDress self-test for migration 14 (start_day.sql): cancelling a paid booking before the rental starts, on its
-- first day and after it. Like the other self-tests it runs as simulated users through the website's permissions and
-- always ends with an error, so nothing is kept. "SELFTEST STARTDAY OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  m uuid := gen_random_uuid();   -- service team
  lid uuid;
  rid uuid;
  r public.rentals;
  d date := public.il_today();
  who uuid;
  k int;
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
    from (values (a, 'sd-a@lidress.local', 'נועה'), (b, 'sd-b@lidress.local', 'דנה'), (m, 'sd-m@lidress.local', 'שירות')) as u(id, mail, nm);
  update public.profile_private set staff_role = 'service' where id = m;

  step := 'a dress and a paid booking';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
  values (a, 'שמלת יום ראשון', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'חיפה', 1, 'active') returning id into lid;

  -- before the first day both sides may still cancel
  for k in 1..2 loop
    step := 'cancel before the first day ' || k;
    who := case k when 1 then b else a end;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    rid := (public.request_rental(lid, d + 10, d + 12, null)).id;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform public.rental_action(rid, 'approve');
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    perform public.rental_action(rid, 'pay');
    execute 'reset role';
    update public.rentals set start_date = d + 1, end_date = d + 3 where id = rid;   -- it starts tomorrow
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    r := public.cancel_rental(rid, 'האירוע בוטל');
    if r.status <> 'cancelled' then raise exception 'FAIL: % could not cancel the day before', k; end if;
  end loop;
  ok := ok || 'before ';

  step := 'a booking that starts today';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  rid := (public.request_rental(lid, d + 10, d + 12, null)).id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  -- on the first day, and long after the dates
  for k in 1..2 loop
    execute 'reset role';
    update public.rentals set start_date = d - (k - 1) * 9, end_date = d - (k - 1) * 9 + 2 where id = rid;
    execute 'set local role authenticated';
    foreach who in array array[a, b] loop
      step := 'no cancelling from the first day ' || k;
      perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
      begin
        perform public.cancel_rental(rid, 'התחרטתי');
        raise exception 'FAIL: cancelled after the start';
      exception when others then if sqlerrm not like 'מיום תחילת ההשכרה%' then raise; end if; end;
      begin
        perform public.rental_action(rid, 'cancel');
        raise exception 'FAIL: cancelled after the start, the short way';
      exception when others then if sqlerrm not like 'מיום תחילת ההשכרה%' then raise; end if; end;
    end loop;
  end loop;
  select * into r from public.rentals where id = rid;
  if r.status <> 'paid' or r.cancelled_by is not null or r.cancel_reason is not null then raise exception 'FAIL: the booking changed: %', r.status; end if;
  ok := ok || 'locked ';

  step := 'the team sees it';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rentals where status = 'paid' and start_date <= d and id = rid;
  if n <> 1 then raise exception 'FAIL: the team does not see it'; end if;
  ok := ok || 'team ';

  step := 'the renter can still say she got it';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    r := public.rental_action(rid, 'received');
    if r.status <> 'handed_over' then raise exception 'FAIL: received %', r.status; end if;
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  ok := ok || 'received ';

  step := 'and report a problem';
  begin
    r := public.open_dispute(rid, 'not_received', 'המשכירה לא הגיעה למסירה');
    if r.status <> 'disputed' then raise exception 'FAIL: dispute %', r.status; end if;
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  ok := ok || 'problem ';

  step := 'the team can cancel';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  r := public.admin_rental_action(rid, 'cancel', 'השמלה לא נמסרה');
  if r.status <> 'cancelled' or r.cancelled_by <> 'admin' then raise exception 'FAIL: team cancel % %', r.status, r.cancelled_by; end if;
  ok := ok || 'teamcancel ';

  raise exception 'SELFTEST STARTDAY OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST STARTDAY OK%' then raise; end if;
  raise exception 'SELFTEST STARTDAY FAILED at "%": %', step, sqlerrm;
end $$;
