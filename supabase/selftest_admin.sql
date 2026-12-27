-- LiDress admin self-test: staff roles and permissions, hiding, suspension, reports, disputes and the audit log.
-- Runs as simulated users and always ends with an error so nothing is kept: "ADMIN SELFTEST OK ..." means all passed.
do $$
declare
  m uuid := gen_random_uuid();   -- manager
  s uuid := gen_random_uuid();   -- service
  f uuid := gen_random_uuid();   -- finance
  k uuid := gen_random_uuid();   -- content
  o uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  x uuid := gen_random_uuid();   -- regular user
  lid uuid; lid2 uuid; rid uuid; rep uuid;
  r public.rentals;
  n int; t text; j jsonb;
  step text := 'start';
  ok text := '';
  uids uuid[];
  names text[] := array['מנהלת', 'שירות', 'כספים', 'תוכן', 'נועה', 'דנה', 'רגילה'];
  i int;
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  uids := array[m, s, f, k, o, b, x];
  for i in 1..7 loop
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (uids[i], '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'adm-selftest-' || i || '@lidress.local', '', now(), '{"provider":"email","providers":["email"]}',
            jsonb_build_object('first_name', names[i], 'city', 'חיפה', 'phone', '05' || (20000000 + i)::text, 'terms_accepted', true),
            now(), now());
  end loop;
  update public.profile_private set staff_role = 'manager' where id = m;
  update public.profile_private set staff_role = 'service' where id = s;
  update public.profile_private set staff_role = 'finance' where id = f;
  update public.profile_private set staff_role = 'content' where id = k;

  execute 'set local role authenticated';

  step := 'users cannot make themselves staff';
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin
    update public.profile_private set staff_role = 'manager' where id = x;
    raise exception 'FAIL: user gave herself a staff role';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform public.admin_stats(public.il_today() - 30, public.il_today());
    raise exception 'FAIL: regular user opened the dashboard';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform * from public.admin_users();
    raise exception 'FAIL: regular user listed users';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'no-self-promotion ';

  step := 'owner publishes, renter books and pays';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status)
  values (o, 'שמלת בדיקה', 'ערב', '38', 400, 50, 600, 'חיפה', 'active') returning id into lid;
  insert into public.listings (owner_id, title, category, size, price_event, city, status, hidden_at, hidden_reason)
  values (o, 'שמלה שנייה', 'ערב', '40', 300, 'חיפה', 'active', now(), 'ניסיון') returning id into lid2;
  select count(*) into n from public.listings where id = lid2 and hidden_at is null;
  if n <> 1 then raise exception 'FAIL: owner hid her own listing on insert'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 14);
  rid := r.id;
  insert into public.reports (target_type, target_id, reason, details) values ('listing', lid, 'misleading', 'התמונה לא תואמת');
  select id into rep from public.reports where target_id = lid;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from public.reports;
  if n <> 0 then raise exception 'FAIL: owner sees reports about her'; end if;
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  select count(*) into n from public.rental_events where rental_id = rid;
  if n <> 3 then raise exception 'FAIL: history has % events, expected 3', n; end if;
  ok := ok || 'history ';

  step := 'finance role';
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  j := public.admin_stats(public.il_today() - 30, public.il_today());
  if (j->>'deals')::int < 1 or (j->>'commission')::int < 7200 then raise exception 'FAIL: dashboard numbers %', j; end if;
  select count(*) into n from public.admin_finance(public.il_today() - 1, public.il_today()) a where a.owner_id = o and a.net = (select owner_net from public.rentals where id = rid);
  if n <> 1 then raise exception 'FAIL: finance per owner'; end if;
  select count(*) into n from public.admin_export_rentals(public.il_today() - 1, public.il_today()) e where e.code = r.code;
  if n <> 1 then raise exception 'FAIL: export'; end if;
  select count(*) into n from public.rentals where id = rid;
  if n <> 1 then raise exception 'FAIL: finance cannot see rentals'; end if;
  select count(*) into n from public.messages;
  if n <> 0 then raise exception 'FAIL: finance reads chats'; end if;
  begin
    perform public.admin_set_suspension(b, true, 'בדיקה');
    raise exception 'FAIL: finance suspended a user';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'finance ';

  step := 'content role hides a listing';
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  perform public.admin_set_listing_hidden(lid2, true, 'תמונה לא מתאימה');
  begin
    perform public.admin_rental_action(rid, 'cancel', 'בדיקה');
    raise exception 'FAIL: content role cancelled a rental';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.listings where id = lid2;
  if n <> 0 then raise exception 'FAIL: hidden listing is still public'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select hidden_reason into t from public.listings where id = lid2;
  if t is distinct from 'תמונה לא מתאימה' then raise exception 'FAIL: owner does not see the reason'; end if;
  begin
    update public.listings set hidden_at = null where id = lid2;
    raise exception 'FAIL: owner un-hid her listing';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.request_rental(lid2, public.il_today() + 20, public.il_today() + 21);
    raise exception 'FAIL: booked a hidden listing';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'hide ';

  step := 'service role: users, dispute, reports';
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_users('05' || (20000000 + 5)::text);
  if n <> 1 then raise exception 'FAIL: search by phone found %', n; end if;
  select count(*) into n from public.admin_rental_parties(rid) p where p.email like 'adm-selftest-%';
  if n <> 2 then raise exception 'FAIL: rental parties'; end if;
  r := public.admin_rental_action(rid, 'dispute', 'השוכרת דיווחה על נזק');
  if r.status <> 'disputed' then raise exception 'FAIL: dispute -> %', r.status; end if;
  r := public.admin_rental_action(rid, 'resolve_complete', 'נבדק, אין נזק. ההזמנה הושלמה');
  if r.status <> 'completed' then raise exception 'FAIL: resolve -> %', r.status; end if;
  select count(*) into n from public.rental_events where rental_id = rid and actor_kind = 'staff' and note is not null;
  if n <> 2 then raise exception 'FAIL: staff events in history = %', n; end if;
  select count(*) into n from public.messages where rental_id = rid and kind = 'staff';
  if n <> 2 then raise exception 'FAIL: staff notes in chat = %', n; end if;
  begin
    perform public.admin_update_report(rep, 'closed', null);
    raise exception 'FAIL: closed a report without a resolution';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform public.admin_update_report(rep, 'in_progress');
  perform public.admin_update_report(rep, 'closed', 'התמונה הוחלפה');
  begin
    perform public.admin_set_suspension(m, true, 'בדיקה');
    raise exception 'FAIL: suspended a staff member';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform public.admin_set_staff_role('adm-selftest-7@lidress.local', 'manager');
    raise exception 'FAIL: service role gave a staff role';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  select count(*) into n from public.admin_audit;
  if n <> 0 then raise exception 'FAIL: service role reads the audit log'; end if;
  ok := ok || 'dispute reports ';

  step := 'suspension';
  perform public.admin_set_suspension(b, true, 'חשד להונאה');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.request_rental(lid, public.il_today() + 40, public.il_today() + 41);
    raise exception 'FAIL: suspended user requested a rental';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    insert into public.messages (rental_id, sender_id, body) values (rid, b, 'שלום');
    raise exception 'FAIL: suspended user wrote in chat';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city) values (b, 'חדשה', 'ערב', '38', 200, 'חיפה');
    raise exception 'FAIL: suspended user published';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  select suspended_reason into t from public.profile_private where id = b;
  if t is distinct from 'חשד להונאה' then raise exception 'FAIL: user does not see her suspension reason'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  perform public.admin_set_suspension(b, false, 'הבירור הסתיים');
  ok := ok || 'suspend ';

  step := 'site gate';
  begin
    perform public.admin_set_site_settings(false, '1234');
    raise exception 'FAIL: service role changed the site settings';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  begin
    perform count(*) from public.site_settings;
    raise exception 'FAIL: the access code is readable through the API';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.admin_set_site_settings(true, 'ab12cd');
  if not (public.site_gate('ab12cd')->>'ok')::boolean or (public.site_gate('000000')->>'ok')::boolean
     or (public.site_gate(null)->>'ok')::boolean then raise exception 'FAIL: access code check'; end if;
  perform public.admin_set_site_settings(false, 'ab12cd');
  if not (public.site_gate(null)->>'ok')::boolean then raise exception 'FAIL: site stays closed after opening'; end if;
  ok := ok || 'gate ';

  step := 'manager: roles and audit';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.admin_set_staff_role('adm-selftest-7@lidress.local', 'content');
  if (select count(*) from public.admin_users(null, 'staff') a where a.staff_role = 'manager') = 1 then
    begin
      perform public.admin_set_staff_role('adm-selftest-1@lidress.local', null);
      raise exception 'FAIL: removed the last manager';
    exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  end if;
  select count(*) into n from public.admin_users(null, 'staff');
  if n < 5 then raise exception 'FAIL: staff list has %', n; end if;
  select count(*) into n from public.admin_audit where actor_id in (s, k, m, f);
  if n < 8 then raise exception 'FAIL: audit log has % entries', n; end if;
  begin
    delete from public.admin_audit;
    raise exception 'FAIL: audit log was deleted';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  execute 'reset role';
  begin
    update public.admin_audit set reason = 'x';
    raise exception 'FAIL: audit log was edited';
  exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end;
  ok := ok || 'roles audit(' || n || ')';

  raise exception 'ADMIN SELFTEST OK: %', ok;
exception when others then
  if sqlerrm like 'ADMIN SELFTEST OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'ADMIN SELFTEST FAILED at [%]: %', step, sqlerrm;
end $$;
