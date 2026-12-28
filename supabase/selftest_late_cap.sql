-- LiDress self-test for late_cap.sql: a late day costs at most 30% of the price for an event.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST LATE CAP OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  dear uuid;
  cheap uuid;
  r public.rentals;
  sun date := public.il_today() + 21 - extract(dow from public.il_today())::int;   -- a Sunday, 15 to 21 days from now
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'the limit';
  if public.late_day_price(400, 60) <> 60 or public.late_day_price(400, 120) <> 120 or public.late_day_price(400, 121) <> 120
     or public.late_day_price(1500, 1000) <> 450 or public.late_day_price(50, 1000) <> 15 or public.late_day_price(99, 1000) <> 29
     or public.late_day_price(400, 0) <> 0 or public.late_day_price(400, null) <> 0 then
    raise exception 'FAIL: % % %', public.late_day_price(400, 121), public.late_day_price(99, 1000), public.late_day_price(400, null);
  end if;
  ok := ok || 'limit ';

  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'lc-a@lidress.local', 'נועה'), (b, 'lc-b@lidress.local', 'דנה')) as u(id, mail, nm);

  step := 'bookings';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status)
  values (a, 'יום נוסף יקר', 'ערב', '38', 300, 200, 500, 'חיפה', 'active') returning id into dear;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status)
  values (a, 'יום נוסף זול', 'ערב', '38', 300, 40, 500, 'חיפה', 'active') returning id into cheap;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(dear, sun, sun + 9, null);   -- 8 business days: 3 extra, at their full price
  if r.snapshot->>'late_fee' <> '90' or r.snapshot->>'price_extra_day' <> '200' or r.rent_amount <> 90000 then
    raise exception 'FAIL: % %', r.snapshot, r.rent_amount;
  end if;
  r := public.request_rental(cheap, sun, sun + 1, null);
  if r.snapshot->>'late_fee' <> '40' or r.rent_amount <> 30000 then raise exception 'FAIL: under the limit: %', r.snapshot; end if;
  ok := ok || 'bookings ';

  step := 'a late return by the limited price';
  execute 'reset role';
  select * into r from public.rentals where listing_id = dear and renter_id = b;
  r.end_date := sun + 1; r.returned_at := (sun + 3 + time '10:00') at time zone 'Asia/Jerusalem';   -- 2 business days late
  if public.late_owed(r) <> 18000 then raise exception 'FAIL: %', public.late_owed(r); end if;
  ok := ok || 'late';

  raise exception 'SELFTEST LATE CAP OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST LATE CAP OK%' then raise; end if;
  raise exception 'SELFTEST LATE CAP FAILED at "%": %', step, sqlerrm;
end $$;
