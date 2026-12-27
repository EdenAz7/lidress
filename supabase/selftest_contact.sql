-- LiDress self-test for migration 13 (contact.sql): the kinds of the contact form next to those of the support form.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends
-- with an error, so nothing is kept (the emails too: they are sent only when a request is really saved).
-- "SELFTEST CONTACT OK" means all checks passed.
do $$
declare
  m uuid := gen_random_uuid();   -- manager
  k text;
  code text;
  n int;
  i int := 0;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  step := 'a visitor writes through the contact form';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  foreach k in array array['question', 'partner', 'press', 'supplier', 'general', 'technical', 'account', 'rental', 'payment', 'other'] loop
    i := i + 1;
    code := public.submit_support_ticket('אורחת', 'ct-' || i || '@example.com', k, 'בדיקה ' || k, 'טקסט של בדיקה', '/contact', 'test', 'he');
    if code not like 'S-%' then raise exception 'FAIL: % got %', k, code; end if;
  end loop;
  perform public.submit_support_ticket('אורחת', 'ct-x@example.com', 'something else', 'בדיקה אחרת', 'טקסט של בדיקה');
  ok := ok || 'form ';

  step := 'she cannot read or change what was sent';
  begin
    perform count(*) from public.support_tickets;
    raise exception 'FAIL: a visitor read the requests';
  exception when insufficient_privilege then null; end;
  ok := ok || 'private ';

  step := 'the team sees each request with its kind';
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_tickets(null, 'ct-') t where t.subject = 'בדיקה ' || t.category;
  if n <> 10 then raise exception 'FAIL: % of 10 kinds were kept', n; end if;
  select count(*) into n from public.admin_tickets(null, 'ct-x@example.com') t where t.category = 'other';
  if n <> 1 then raise exception 'FAIL: an unknown kind did not become other'; end if;
  ok := ok || 'kinds';

  raise exception 'SELFTEST CONTACT OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST CONTACT OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST CONTACT FAILED at [%]: %', step, sqlerrm;
end $$;
