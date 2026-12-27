-- LiDress self-test for trial.sql: booking for the same day, 48 hours to answer, and the highest price.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST TRIAL OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- rents
  lid uuid;
  lid2 uuid;
  r public.rentals;
  n public.notifications;
  d date := public.il_today();
  last_moment timestamptz := (public.il_today() + time '23:59') at time zone 'Asia/Jerusalem';
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'tr-a@lidress.local', 'נועה'), (b, 'tr-b@lidress.local', 'דנה')) as u(id, mail, nm);

  step := 'the highest price';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
  values (a, 'שמלת ניסוי', '', 'ערב', '38', '{38}', 'ורוד', 1500, 50, 300, 'included', 'חיפה', 1, 'active') returning id into lid;
  begin
    insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
    values (a, 'שמלה יקרה', '', 'ערב', '38', '{38}', 'ורוד', 1501, 50, 300, 'included', 'חיפה', 1, 'active');
    raise exception 'FAIL: a price over 1,500';
  exception when check_violation then null; end;
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
  values (a, 'שמלת ניסוי 2', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'חיפה', 1, 'active') returning id into lid2;
  ok := ok || 'price ';

  step := 'a booking in the past';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.request_rental(lid, d - 1, d + 1);
    raise exception 'FAIL: a start day that passed';
  exception when others then if sqlerrm not like 'יום האיסוף כבר עבר%' then raise; end if; end;

  -- in the last minute of the day there is no time left to answer, so the rest is checked at any other time
  if now() < last_moment then
    step := 'a booking for today';
    r := public.request_rental(lid, d, d + 1);
    if r.respond_by <> last_moment then raise exception 'FAIL: today: answer until %', r.respond_by; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    select * into n from public.notifications where rental_id = r.id and kind = 'request';
    if n.body not like '%אפשר לענות עד % בשעה 23:59.' or n.meta->>'until' not like '% 23:59' or n.meta->>'dress' is null then raise exception 'FAIL: the notice: % %', n.body, n.meta; end if;
    r := public.rental_action(r.id, 'approve');
    if r.pay_by <= now() or r.pay_by > last_moment then raise exception 'FAIL: today: pay until %', r.pay_by; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    r := public.rental_action(r.id, 'pay');
    if r.status <> 'paid' then raise exception 'FAIL: today: %', r.status; end if;
    perform public.rental_action(r.id, 'received');
    ok := ok || 'today ';
  end if;

  step := '48 hours to answer';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid2, d + 10, d + 12);
  if r.respond_by <> now() + interval '48 hours' then raise exception 'FAIL: answer until %', r.respond_by; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (select count(*) from public.notifications where rental_id = r.id and kind = 'request') <> 1 then raise exception 'FAIL: not one notice'; end if;
  r := public.rental_action(r.id, 'approve');
  if r.pay_by <> now() + interval '12 hours' then raise exception 'FAIL: pay until %', r.pay_by; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if (select count(*) from public.notifications where rental_id = r.id and kind = 'approved') <> 1 then raise exception 'FAIL: no notice of the approval'; end if;
  ok := ok || 'hours';

  raise exception 'SELFTEST TRIAL OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST TRIAL OK%' then raise; end if;
  raise exception 'SELFTEST TRIAL FAILED at "%": %', step, sqlerrm;
end $$;
