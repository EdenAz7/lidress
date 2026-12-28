-- LiDress self-test for migration 11 (quality.sql): contact details in chat and in the texts of a dress, lengths,
-- the date of a dress, photos an owner deletes, and the list of last emails in the admin.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends
-- with an error, so nothing is kept. "SELFTEST QUALITY OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- somebody else
  m uuid := gen_random_uuid();   -- manager
  l public.listings;
  x text;
  n int;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qt-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qt-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now()),
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qt-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  step := 'phone numbers are hidden';
  foreach x in array array['050-1234567', '050.123.4567', '(050) 1234567', '050 123 45 67', '+972 50 1234567', '+972 (0)50 1234567',
      '00972501234567', '03-1234567', '077-1234567', '0 5 0 1 2 3 4 5 6 7', '501234567', '+33 6 12 34 56 78', 'דברי איתי ל050-1234567'] loop
    if public.mask_contact(x) not like '%[מספר מוסתר עד התשלום]' or public.mask_contact(x) ~ '\d' then raise exception 'FAIL: % became %', x, public.mask_contact(x); end if;
  end loop;
  step := 'dates and measurements are not';
  foreach x in array array['22-01-2027', '05.08.2027 18:00', '04-05-2027 9:00', 'מ-01.01.2027 עד 04.01.2027', 'היקפים 88 70 95 168', 'הזמנה LD-10023',
      'מידות 38 40 42 44', 'נקנתה ב-2024 ב-1,200 ₪'] loop
    if public.mask_contact(x) <> x then raise exception 'FAIL: % became %', x, public.mask_contact(x); end if;
  end loop;
  if public.has_contact('מידות 38 40 42') or not public.has_contact('050-1234567') then raise exception 'FAIL: has_contact'; end if;
  ok := ok || 'mask ';

  step := 'the texts of a dress';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status, created_at)
  values (a, 'שמלת בדיקה 050-1234567', 'סאטן. וואטסאפ 052.765.4321, מידה 38', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', repeat('א', 200), 1, 'draft', '2035-01-01')
  returning * into l;
  if l.title ~ '\d{3}' or l.description like '%4321%' or l.description not like '%מידה 38' then raise exception 'FAIL: texts % / %', l.title, l.description; end if;
  if char_length(l.city) > 40 then raise exception 'FAIL: a very long city'; end if;
  if l.created_at > now() then raise exception 'FAIL: a dress from the future'; end if;
  update public.listings set description = 'התקשרי 0527654321', created_at = '2035-01-01', price_event = 410 where id = l.id returning * into l;
  if l.description like '%4321%' or l.created_at > now() or l.price_event <> 410 then raise exception 'FAIL: update %', to_jsonb(l); end if;
  ok := ok || 'dress ';

  step := 'names';
  update public.profiles set first_name = repeat('א', 300), city = repeat('ב', 300) where id = a;
  select char_length(first_name) + char_length(city) into n from public.profiles where id = a;
  if n <> 80 then raise exception 'FAIL: % letters', n; end if;
  ok := ok || 'names ';

  step := 'an owner sees (and so can delete) only her own photo files';
  insert into storage.objects (bucket_id, name) values ('listing-images', a || '/' || l.id || '/1.jpg');
  select count(*) into n from storage.objects where bucket_id = 'listing-images' and name = a || '/' || l.id || '/1.jpg';
  if n <> 1 then raise exception 'FAIL: the owner doesn''t see her file'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'listing-images' and name like a || '/%';
  if n <> 0 then raise exception 'FAIL: somebody else sees the file'; end if;
  ok := ok || 'photos ';

  step := 'last emails';
  begin
    perform public.admin_email_log(5);
    raise exception 'FAIL: a user read the email log';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role';
  insert into public.notifications (user_id, kind, title, body) select a, t.kind, 'QT', 'QT' from public.email_templates t limit 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_email_log(100) e where e.title = 'QT';
  if n <> 1 then raise exception 'FAIL: % emails in the list', n; end if;
  ok := ok || 'emails';

  raise exception 'SELFTEST QUALITY OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST QUALITY OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST QUALITY FAILED at [%]: %', step, sqlerrm;
end $$;
