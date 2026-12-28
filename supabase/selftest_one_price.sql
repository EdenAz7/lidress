-- LiDress self-test for one_price.sql: one price for an extra day and a late day, and giving up the late price.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST ONE PRICE OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- somebody else
  priced uuid;
  free uuid;
  r public.rentals;
  rid uuid;
  owed int;
  days int;
  today date := public.il_today();
  sun date := public.il_today() + 21 - extract(dow from public.il_today())::int;   -- a Sunday, 15 to 21 days from now
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'op-a@lidress.local', 'נועה'), (b, 'op-b@lidress.local', 'דנה'), (c, 'op-c@lidress.local', 'מאיה')) as u(id, mail, nm);

  step := 'the late price is the price of an extra day';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, late_fee)
  values (a, 'שמלה עם מחיר', 'ערב', '38', 400, 60, 100, 'חיפה', 'active', 35) returning id into priced;
  insert into public.listings (owner_id, title, category, size, price_event, deposit, city, status, late_fee)
  values (a, 'שמלה בלי מחיר', 'ערב', '38', 400, 500, 'חיפה', 'active', 35) returning id into free;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(priced, sun, sun + 9, null); rid := r.id;   -- 8 business days: 3 extra
  if r.snapshot->>'late_fee' <> '60' or r.rent_amount <> 58000 then raise exception 'FAIL: % %', r.snapshot, r.rent_amount; end if;
  r := public.request_rental(free, sun, sun + 1, null);
  if r.snapshot->>'late_fee' <> '0' then raise exception 'FAIL: no price for an extra day: %', r.snapshot; end if;
  ok := ok || 'price ';

  step := 'a booking keeps its price, and saved late prices stay';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set price_extra_day = 90 where id = priced;
  if (select snapshot->>'late_fee' from public.rentals where id = rid) <> '60' then raise exception 'FAIL: the price of a booking changed'; end if;
  if (select late_fee from public.listings where id = priced) <> 35 then raise exception 'FAIL: a saved late price was changed'; end if;
  ok := ok || 'kept ';

  step := 'on its way back in time';
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  perform public.rental_action(rid, 'received');
  begin
    perform public.confirm_return(rid, true);
    raise exception 'FAIL: the renter confirmed the return herself';
  exception when others then if sqlerrm <> 'אין הרשאה' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.confirm_return(rid, true);
    raise exception 'FAIL: a stranger confirmed the return';
  exception when others then if sqlerrm <> 'אין הרשאה' then raise; end if; end;
  begin
    update public.rentals set late_waived = true where id = rid;
    raise exception 'FAIL: the choice was written directly';
  exception when insufficient_privilege then null; end;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    r := public.confirm_return(rid, true);
    if r.status <> 'completed' or r.late_waived is not null then raise exception 'FAIL: not late: % %', r.status, r.late_waived; end if;
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  ok := ok || 'in time ';

  step := 'how much a late return comes to';
  execute 'reset role';
  update public.rentals set start_date = today - 13, end_date = today - 8, handed_over_at = now() - interval '13 days' where id = rid;
  select * into r from public.rentals where id = rid;
  days := public.business_days(today - 7, today);
  owed := public.late_owed(r);
  if days < 5 or owed <> 10000 then raise exception 'FAIL: more than the deposit: % days, %', days, owed; end if;   -- 60 a day, up to 100
  r.deposit := 1000000;
  if public.late_owed(r) <> days * 6000 then raise exception 'FAIL: % days, %', days, public.late_owed(r); end if;
  r.returned_at := (today - 8 + time '20:00') at time zone 'Asia/Jerusalem';
  if public.late_owed(r) <> 0 then raise exception 'FAIL: back on the last day is not late'; end if;
  r.returned_at := null; r.snapshot := r.snapshot - 'late_fee';   -- a booking from before the late price
  if public.late_owed(r) <> 0 then raise exception 'FAIL: a booking without a late price'; end if;
  r.snapshot := r.snapshot || '{"late_fee": 60}'; r.deposit := 0;
  if public.late_owed(r) <> 0 then raise exception 'FAIL: no deposit'; end if;
  r.deposit := 1000000; r.end_date := sun + 4; r.returned_at := (sun + 6 + time '20:00') at time zone 'Asia/Jerusalem';   -- Thursday, back on Saturday
  if public.late_owed(r) <> 0 then raise exception 'FAIL: Friday and Saturday count as late'; end if;
  r.returned_at := (sun + 7 + time '08:00') at time zone 'Asia/Jerusalem';
  if public.late_owed(r) <> 6000 then raise exception 'FAIL: one late day: %', public.late_owed(r); end if;
  ok := ok || 'amount ';

  step := 'the owner chooses';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.confirm_return(rid);
    raise exception 'FAIL: confirmed a late return without a choice';
  exception when others then if sqlerrm not like 'השמלה חזרה באיחור%' then raise; end if; end;
  foreach step in array array['true', 'false'] loop
    begin
      r := public.confirm_return(rid, step::boolean);
      if r.status <> 'completed' or r.late_waived is distinct from step::boolean then raise exception 'FAIL: % %', r.status, r.late_waived; end if;
      raise exception 'UNDO';
    exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  end loop;
  step := 'the renter marked the return, and the owner gives up';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'returned');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.confirm_return(rid, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if not (select late_waived from public.rentals where id = rid) then raise exception 'FAIL: the renter does not see the choice'; end if;
  if (select count(*) from public.notifications where rental_id = rid and user_id = b and kind = 'completed') <> 1 then raise exception 'FAIL: not one notice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.confirm_return(rid, false);
    raise exception 'FAIL: changed the choice after the end';
  exception when others then if sqlerrm not like 'אפשר לאשר החזרה%' then raise; end if; end;
  ok := ok || 'choice';

  raise exception 'SELFTEST ONE PRICE OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST ONE PRICE OK%' then raise; end if;
  raise exception 'SELFTEST ONE PRICE FAILED at "%": %', step, sqlerrm;
end $$;
