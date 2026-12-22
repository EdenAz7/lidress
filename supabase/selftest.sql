-- LiDress self-test: runs the whole rental flow as three simulated users against the real database,
-- through the same permissions (RLS + grants) the website uses. It always ends with an error message
-- so everything it created is rolled back: "SELFTEST OK ..." means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- outsider
  lid uuid;
  rid uuid;
  r public.rentals;
  n int;
  t text;
  step text := 'start';
  ok text := '';
begin
  -- users (the sign-up trigger fills profiles + profile_private)
  step := 'create users';
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'selftest-a@lidress.local', '', now(),
    '{"provider":"email","providers":["email"]}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'selftest-b@lidress.local', '', now(),
    '{"provider":"email","providers":["email"]}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now()),
   (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'selftest-c@lidress.local', '', now(),
    '{"provider":"email","providers":["email"]}', '{"first_name":"זרה","city":"אילת"}', now(), now());
  select count(*) into n from public.profile_private where id in (a, b, c) and terms_accepted_at is not null;
  if n <> 2 then raise exception 'FAIL: sign-up trigger (% with terms)', n; end if;
  ok := ok || 'signup ';

  execute 'set local role authenticated';

  -- owner publishes a dress with a photo
  step := 'owner publishes';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'active', 1) returning id into lid;
  insert into public.listing_images (listing_id, url, position) values (lid, a || '/' || lid || '/1.jpg', 0);
  insert into storage.objects (bucket_id, name, owner) values ('listing-images', a || '/' || lid || '/1.jpg', a);
  begin
    insert into storage.objects (bucket_id, name, owner) values ('listing-images', b || '/x.jpg', a);
    raise exception 'FAIL: uploaded a photo into another user''s folder';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city) values (b, 'זיוף', 'ערב', '38', 100, 'חיפה');
    raise exception 'FAIL: created a listing for another user';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  update public.listings set sizes = array['40', '38', '38'] where id = lid;
  select count(*) into n from public.listings where id = lid and sizes = array['38', '40'] and size = '38' and sizes && array['40'];
  if n <> 1 then raise exception 'FAIL: several sizes are not kept in order'; end if;
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city) values (a, 'סוג לא קיים', 'חינה', '38', 100, 'חיפה');
    raise exception 'FAIL: saved a listing with an unknown event type';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  insert into public.blocks (listing_id, start_date, end_date) values (lid, public.il_today() + 30, public.il_today() + 31);
  update public.profiles set city = 'יפו' where id = a;
  ok := ok || 'publish+photo+sizes+block ';

  -- renter: profile, favorites, request
  step := 'renter requests';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profile_private where id = a;
  if n <> 0 then raise exception 'FAIL: renter can read the owner''s phone'; end if;
  begin
    update public.profile_private set is_admin = true where id = b;
    raise exception 'FAIL: user made himself admin';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  update public.profile_private set marketing_opt_in = true where id = b;
  insert into public.favorites (user_id, listing_id) values (b, lid);
  begin
    perform public.request_rental(lid, public.il_today() + 30, public.il_today() + 30);
    raise exception 'FAIL: booked dates the owner blocked';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 14, 'היי! מתאים לי');
  rid := r.id;
  -- price: 400 for the included days, 50 per extra day (calendar days before features.sql, business days after)
  if to_regproc('public.business_days') is not null then
    n := 40000 + greatest(public.business_days(r.start_date, r.end_date) - 5, 0) * 5000;
  else
    n := 50000;
  end if;
  if r.status <> 'pending' or r.days <> 5 or r.rent_amount <> n or r.commission <> round(n * 0.18)
     or r.owner_net <> n - round(n * 0.18) or r.deposit <> 60000 then
    raise exception 'FAIL: price math % % % % %', r.days, r.rent_amount, r.commission, r.owner_net, r.deposit;
  end if;
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'הטלפון שלי 052-7654321 ואתר www.test.co.il');
  select body into t from public.messages where rental_id = rid;
  if t like '%7654321%' or t like '%www.%' then raise exception 'FAIL: phone/link not hidden before payment: %', t; end if;
  select count(*) into n from public.rental_contact(rid);
  if n <> 0 then raise exception 'FAIL: contact visible before payment'; end if;
  begin
    perform public.rental_action(rid, 'approve');
    raise exception 'FAIL: renter approved her own request';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'request(500₪/5d) chat-mask ';

  -- outsider sees nothing
  step := 'outsider';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rentals where id = rid;
  if n <> 0 then raise exception 'FAIL: outsider sees the rental'; end if;
  select count(*) into n from public.messages where rental_id = rid;
  if n <> 0 then raise exception 'FAIL: outsider reads the chat'; end if;
  begin
    insert into public.messages (rental_id, sender_id, body) values (rid, c, 'שלום');
    raise exception 'FAIL: outsider wrote in the chat';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'privacy ';

  -- owner sees the request and approves
  step := 'owner approves';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rentals where id = rid;
  if n <> 1 then raise exception 'FAIL: owner does not see the request'; end if;
  r := public.rental_action(rid, 'approve');
  if r.status <> 'approved' or r.pay_by is null then raise exception 'FAIL: approve -> %', r.status; end if;
  ok := ok || 'approve ';

  -- renter pays (test payment), contact opens
  step := 'renter pays';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.rental_action(rid, 'pay');
  if r.status <> 'paid' then raise exception 'FAIL: pay -> %', r.status; end if;
  select phone into t from public.rental_contact(rid);
  if t is distinct from '0501234567' then raise exception 'FAIL: owner phone after payment = %', t; end if;
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'מעולה, 052-7654321');
  select count(*) into n from public.messages where rental_id = rid and body like '%7654321%';
  if n <> 1 then raise exception 'FAIL: phone still hidden after payment'; end if;
  select count(*) into n from public.available_listing_ids(public.il_today() + 12, public.il_today() + 12) x where x = lid;
  if n <> 0 then raise exception 'FAIL: dress still shows as free on booked dates'; end if;
  select count(*) into n from public.busy_ranges(lid);
  if n < 2 then raise exception 'FAIL: calendar busy ranges = %', n; end if;
  ok := ok || 'pay contact calendar ';

  -- owner hands over and confirms return
  step := 'handover/return';
  -- (after features.sql the owner needs the renter's handover code; before it, the plain action works)
  if to_regclass('public.rental_secrets') is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'select handover_code from public.rental_secrets where rental_id = $1' into t using rid;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform public.confirm_handover(rid, t);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    r := public.rental_action(rid, 'handover');
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.rental_action(rid, 'return_ok');
  if r.status <> 'completed' then raise exception 'FAIL: return -> %', r.status; end if;
  ok := ok || 'completed';

  raise exception 'SELFTEST OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST FAILED at [%]: %', step, sqlerrm;
end $$;
