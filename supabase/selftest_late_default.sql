-- LiDress self-test for late_default.sql: a late return is charged unless the owner gave it up.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST LATE DEFAULT OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  s uuid := gen_random_uuid();   -- the team
  priced uuid;
  rid uuid;
  r public.rentals;
  today date := public.il_today();
  sun date := public.il_today() + 21 - extract(dow from public.il_today())::int;   -- a Sunday, 15 to 21 days from now
  c record;
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  update public.site_settings set two_step_required = false;   -- checked in selftest_two_step.sql
  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'ld-a@lidress.local', 'נועה'), (b, 'ld-b@lidress.local', 'דנה'), (s, 'ld-s@lidress.local', 'צוות')) as u(id, mail, nm);

  step := 'a booking with a late price';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status)
  values (a, 'שמלה שחוזרת באיחור', 'ערב', '38', 400, 60, 5000, 'חיפה', 'active') returning id into priced;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(priced, sun, sun + 1, null); rid := r.id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  perform public.rental_action(rid, 'received');
  execute 'reset role';
  update public.rentals set start_date = today - 22, end_date = today - 20, handed_over_at = now() - interval '22 days' where id = rid;

  step := '48 hours without a choice';
  for c in select * from (values
      ('late, no choice',        60, 500000, today - 5,  interval '0',        'completed', false),
      ('back on the last day',   60, 500000, today - 20, interval '0',        'completed', null),
      ('no late price',           0, 500000, today - 5,  interval '0',        'completed', null),
      ('no deposit',             60, 0,      today - 5,  interval '0',        'completed', null),
      ('her 48 hours still run', 60, 500000, today,      interval '-1 hour',  'returned',  null)) as x(what, fee, deposit, back, gap, status, waived) loop
    begin
      update public.rentals set status = 'returned', deposit = c.deposit, snapshot = snapshot || jsonb_build_object('late_fee', c.fee),
             returned_at = case when c.back = today then now() + c.gap else (c.back + time '12:00') at time zone 'Asia/Jerusalem' end where id = rid;
      perform public.expire_stale();
      select * into r from public.rentals where id = rid;
      if r.status <> c.status or r.late_waived is distinct from c.waived then raise exception 'FAIL: %: % %', c.what, r.status, r.late_waived; end if;
      raise exception 'UNDO';
    exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  end loop;
  ok := ok || 'nochoice ';

  step := 'she still may give it up, or ask for it';
  foreach step in array array['true', 'false'] loop
    begin
      execute 'set local role authenticated';
      perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
      r := public.confirm_return(rid, step::boolean);
      if r.status <> 'completed' or r.late_waived is distinct from step::boolean then raise exception 'FAIL: % %', r.status, r.late_waived; end if;
      raise exception 'UNDO';
    exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  end loop;
  ok := ok || 'choice ';

  step := 'a page from before the choice existed';
  begin
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    r := public.rental_action(rid, 'return_ok');
    if r.status <> 'completed' or r.late_waived is distinct from false then raise exception 'FAIL: % %', r.status, r.late_waived; end if;
    raise exception 'UNDO';
  exception when others then if sqlerrm <> 'UNDO' then raise; end if; end;
  ok := ok || 'old ';

  step := 'a dispute is for the team to decide';
  execute 'reset role';
  update public.profile_private set staff_role = 'manager' where id = s;
  update public.rentals set status = 'disputed', returned_at = now() - interval '5 days' where id = rid;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  perform public.admin_rental_action(rid, 'resolve_complete', 'הבירור נסגר');
  execute 'reset role';
  select * into r from public.rentals where id = rid;
  if r.status <> 'completed' or r.late_waived is not null then raise exception 'FAIL: % %', r.status, r.late_waived; end if;
  ok := ok || 'dispute';

  raise exception 'SELFTEST LATE DEFAULT OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST LATE DEFAULT OK%' then raise; end if;
  raise exception 'SELFTEST LATE DEFAULT FAILED at "%": %', step, sqlerrm;
end $$;
