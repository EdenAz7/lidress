-- LiDress self-test for migration 18 (two_step.sql): the second step of the team's sign-in, the lock after wrong codes,
-- backup codes, and making it required. Like the other self-tests it runs as simulated users through the website's
-- permissions and always ends with an error, so nothing is kept. "SELFTEST TWOSTEP OK" means all checks passed.
do $$
declare
  m uuid := gen_random_uuid();   -- manager
  s uuid := gen_random_uuid();   -- service
  x uuid := gen_random_uuid();   -- regular user
  m1 text; m2 text; s1 text; x1 text;   -- sign-ins (m2: the manager on another device)
  key text; j jsonb; codes text[]; c text;
  sec bytea; now_ bigint := floor(extract(epoch from now()) / 30)::bigint;
  n int; i int;
  step text := 'start';
  ok text := '';
begin
  step := 'codes as in the standard (RFC 6238 and 4648)';
  sec := convert_to('12345678901234567890', 'UTF8');
  if public.totp_code(sec, 59 / 30) <> '287082' or public.totp_code(sec, 1111111109 / 30) <> '081804' or public.totp_code(sec, 2000000000 / 30) <> '279037' then
    raise exception 'FAIL: a code is not what an app shows';
  end if;
  if public.base32(sec) <> 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' then raise exception 'FAIL: base32'; end if;
  ok := ok || 'standard ';

  step := 'create users';
  update public.site_settings set two_step_required = false;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.name, 'city', 'חיפה', 'phone', '0501234567', 'terms_accepted', true), now(), now()
    from (values (m, 'ts-m@lidress.local', 'מנהלת'), (s, 'ts-s@lidress.local', 'שירות'), (x, 'ts-x@lidress.local', 'רגילה')) u(id, mail, name);
  update public.profile_private set staff_role = 'manager' where id = m;
  update public.profile_private set staff_role = 'service' where id = s;
  m1 := json_build_object('sub', m, 'role', 'authenticated', 'session_id', gen_random_uuid())::text;
  m2 := json_build_object('sub', m, 'role', 'authenticated', 'session_id', gen_random_uuid())::text;
  s1 := json_build_object('sub', s, 'role', 'authenticated', 'session_id', gen_random_uuid())::text;
  x1 := json_build_object('sub', x, 'role', 'authenticated', 'session_id', gen_random_uuid())::text;

  step := 'off until she turns it on';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', m1, true);
  j := public.staff_gate();
  if not (j->>'ok')::boolean or (j->>'enabled')::boolean or j->>'role' <> 'manager' then raise exception 'FAIL: gate %', j; end if;
  begin
    perform public.admin_set_two_step_required(true);
    raise exception 'FAIL: required before she has it herself';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', x1, true);
  begin
    perform public.staff_two_step_start();
    raise exception 'FAIL: a regular user started it';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform 1 from public.staff_two_step;
    raise exception 'FAIL: the secrets are readable';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    insert into public.staff_sessions (session_id, user_id) values ('x', x);
    raise exception 'FAIL: a user wrote a sign-in';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.totp_code('\x00', 1);
    raise exception 'FAIL: an inner function is open';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'private ';

  step := 'turning it on';
  perform set_config('request.jwt.claims', m1, true);
  key := public.staff_two_step_start();
  if char_length(key) <> 32 then raise exception 'FAIL: key %', key; end if;
  if not public.is_staff() then raise exception 'FAIL: locked before the first code'; end if;
  j := public.staff_two_step_confirm('12');
  if (j->>'ok')::boolean then raise exception 'FAIL: a wrong first code'; end if;
  execute 'reset role'; select pending into sec from public.staff_two_step where user_id = m;
  c := public.totp_code(sec, now_ - 1); execute 'set local role authenticated';
  j := public.staff_two_step_confirm(' ' || left(c, 3) || ' ' || right(c, 3));
  if not (j->>'ok')::boolean or jsonb_array_length(j->'codes') <> 8 then raise exception 'FAIL: confirm %', j; end if;
  codes := array(select jsonb_array_elements_text(j->'codes'));
  if not public.is_staff(array['manager']) then raise exception 'FAIL: this device should be in'; end if;
  ok := ok || 'on ';

  step := 'another device waits for a code';
  perform set_config('request.jwt.claims', m2, true);
  j := public.staff_gate();
  if (j->>'ok')::boolean or not (j->>'enabled')::boolean or j->>'recovery_left' <> '8' then raise exception 'FAIL: gate %', j; end if;
  begin
    perform public.admin_stats(public.il_today() - 1, public.il_today());
    raise exception 'FAIL: the dashboard opened without a code';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from public.admin_audit;
  if n <> 0 then raise exception 'FAIL: the log is readable without a code'; end if;
  begin
    perform public.staff_two_step_start();
    raise exception 'FAIL: a new phone without the old code';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.staff_two_step_off(c);
    raise exception 'FAIL: turned off without passing it';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (public.staff_two_step_verify(c)->>'ok')::boolean then raise exception 'FAIL: the same code twice'; end if;
  execute 'reset role'; c := public.totp_code(sec, now_); execute 'set local role authenticated';
  j := public.staff_two_step_verify(c);   -- on its own: a statement doesn't see what it wrote itself
  if not (j->>'ok')::boolean or not public.is_staff() then raise exception 'FAIL: a right code %', j; end if;
  ok := ok || 'code ';

  step := 'it ends after a week';
  execute 'reset role'; update public.staff_two_step set enabled_at = now() - interval '30 days', last_step = 0 where user_id = m;
  update public.staff_sessions set verified_at = now() - interval '8 days' where user_id = m;
  execute 'set local role authenticated';
  if public.is_staff() then raise exception 'FAIL: a sign-in of last week'; end if;
  ok := ok || 'week ';

  step := 'the lock';
  c := case when c = '000000' then '111111' else '000000' end;
  for i in 1..5 loop j := public.staff_two_step_verify(c); end loop;
  if j->>'locked_until' is null then raise exception 'FAIL: not locked after 5: %', j; end if;
  if (public.staff_gate()->>'locked_until') is null then raise exception 'FAIL: the gate does not say it is locked'; end if;
  execute 'reset role'; c := public.totp_code(sec, now_); execute 'set local role authenticated';
  if (public.staff_two_step_verify(c)->>'ok')::boolean then raise exception 'FAIL: a right code opened a locked account'; end if;
  execute 'reset role';
  select count(*) into n from public.notifications where kind = 'staff_lock' and user_id = m;
  if n <> 1 then raise exception 'FAIL: notices of the lock: %', n; end if;
  if not exists (select 1 from public.admin_audit where action = 'staff.locked' and target_id = m::text) then raise exception 'FAIL: the lock is not in the log'; end if;
  update public.staff_two_step set locked_until = now() - interval '1 minute' where user_id = m;
  c := case when c = '000000' then '111111' else '000000' end;
  execute 'set local role authenticated';
  j := public.staff_two_step_verify(c);
  if j->>'left' <> '4' then raise exception 'FAIL: tries after the lock %', j; end if;
  for i in 1..4 loop j := public.staff_two_step_verify(c); end loop;
  if (j->>'locked_until')::timestamptz < now() + interval '50 minutes' then raise exception 'FAIL: the second lock is short: %', j; end if;
  ok := ok || 'lock ';

  step := 'a backup code';
  if (public.staff_two_step_recover('AAAAA-AAAAA')->>'ok')::boolean then raise exception 'FAIL: any backup code'; end if;
  j := public.staff_two_step_recover(lower(replace(codes[1], '-', ' ')));
  if not (j->>'ok')::boolean or j->>'left' <> '7' or not public.is_staff() then raise exception 'FAIL: backup code %', j; end if;
  if (public.staff_two_step_recover(codes[1])->>'ok')::boolean then raise exception 'FAIL: a backup code twice'; end if;
  codes := public.staff_two_step_codes();
  if cardinality(codes) <> 8 or public.staff_gate()->>'recovery_left' <> '8' then raise exception 'FAIL: new backup codes'; end if;
  ok := ok || 'backup ';

  step := 'required for all';
  perform public.admin_set_two_step_required(true);
  begin
    perform public.staff_two_step_off('123456');
    raise exception 'FAIL: turned off while it is required';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', s1, true);
  if public.is_staff() or (public.staff_gate()->>'ok')::boolean then raise exception 'FAIL: service works without it'; end if;
  perform public.staff_two_step_start();
  execute 'reset role'; select pending into sec from public.staff_two_step where user_id = s; c := public.totp_code(sec, now_); execute 'set local role authenticated';
  j := public.staff_two_step_confirm(c);
  if not (j->>'ok')::boolean or not public.is_staff() then raise exception 'FAIL: service could not turn it on'; end if;
  begin
    perform public.admin_two_step_reset(m, 'סיבה');
    raise exception 'FAIL: service reset a manager';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', x1, true);
  if public.is_staff() or public.staff_gate()->>'role' is not null then raise exception 'FAIL: a regular user'; end if;
  ok := ok || 'required ';

  step := 'a manager helps who lost her phone';
  perform set_config('request.jwt.claims', m2, true);
  select count(*) into n from public.admin_two_step_list() where user_id in (m, s);
  if n <> 2 then raise exception 'FAIL: the list has %', n; end if;
  begin
    perform public.admin_two_step_reset(m, 'סיבה');
    raise exception 'FAIL: she reset herself';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_two_step_reset(s, 'איבדה את הטלפון');
  perform set_config('request.jwt.claims', s1, true);
  if public.is_staff() or (public.staff_gate()->>'enabled')::boolean then raise exception 'FAIL: after the reset'; end if;
  ok := ok || 'reset ';

  step := 'turning it off';
  perform set_config('request.jwt.claims', m2, true);
  perform public.admin_set_two_step_required(false);
  execute 'reset role'; update public.staff_two_step set last_step = 0 where user_id = m returning secret into sec; c := public.totp_code(sec, now_); execute 'set local role authenticated';
  if not (public.staff_two_step_off(c)->>'ok')::boolean then raise exception 'FAIL: off'; end if;
  if not public.is_staff() or (public.staff_gate()->>'enabled')::boolean then raise exception 'FAIL: she is out after turning it off'; end if;
  ok := ok || 'off';

  raise exception 'SELFTEST TWOSTEP OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST TWOSTEP OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST TWOSTEP FAILED at [%]: %', step, sqlerrm;
end $$;
