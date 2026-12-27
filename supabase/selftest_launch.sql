-- LiDress self-test for migration 10 (launch.sql): the error log, the marketing consent record and its
-- unsubscribe link, the shortest and longest rental, small pictures, and a photo on a support request.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends
-- with an error, so nothing is kept. "SELFTEST LAUNCH OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  m uuid := gen_random_uuid();   -- manager
  lid uuid;
  r public.rentals;
  e public.client_errors;
  tok uuid;
  code text;
  j jsonb;
  d date;
  n int;
  was int;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lt-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lt-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true,"marketing_opt_in":true}', now(), now()),
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lt-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  step := 'errors: anyone reports, equal ones are counted together';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.log_client_error('page', 'LT boom 050-1234567', 'at x (assets/App.js:1:2)', '/d/' || a, 'v1', 'phone');
  perform public.log_client_error('page', 'LT boom 050-1234567', 'at x (assets/App.js:1:2)', '/d/' || b, 'v2', 'phone');
  perform public.log_client_error('page', '  ');
  begin
    select count(*) into n from public.client_errors;
    raise exception 'FAIL: visitors read the error log';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_errors();
    raise exception 'FAIL: visitors call admin_errors';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_errors();
    raise exception 'FAIL: a user read the error log';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_errors() where message like 'LT boom%';
  if n <> 1 then raise exception 'FAIL: % rows for one error', n; end if;
  select * into e from public.admin_errors() where message like 'LT boom%';
  if e.hits <> 2 or e.page <> '/d/:id' or e.version <> 'v2' or e.message like '%1234567%' then raise exception 'FAIL: error row %', to_jsonb(e); end if;
  perform public.admin_error_fixed(e.id, true);
  select count(*) into n from public.admin_errors() where id = e.id;
  if n <> 0 then raise exception 'FAIL: fixed error still open'; end if;
  perform public.log_client_error('page', 'LT boom 050-1234567', null, '/d/' || a);
  select count(*) into n from public.admin_errors() where id = e.id and hits = 3;
  if n <> 1 then raise exception 'FAIL: an error that came back is not open'; end if;
  ok := ok || 'errors ';

  step := 'errors: a flood is limited';
  execute 'reset role';
  select count(*) into was from public.client_errors;
  for i in 1..90 loop perform public.log_client_error('script', 'LT flood ' || chr(64 + i % 26) || chr(97 + i / 26)); end loop;
  select count(*) into n from public.client_errors;
  if n - was > 60 then raise exception 'FAIL: % new rows', n - was; end if;
  execute 'set local role authenticated';

  step := 'marketing: a dated record of every yes and no';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.marketing_consents where user_id = b and opted_in and source = 'signup';
  if n <> 1 then raise exception 'FAIL: sign-up consent not recorded'; end if;
  update public.profile_private set phone = '0527654322' where id = b;
  update public.profile_private set marketing_opt_in = false where id = b;
  update public.profile_private set marketing_opt_in = true where id = b;
  select count(*) into n from public.marketing_consents where user_id = b;
  if n <> 3 then raise exception 'FAIL: % records', n; end if;
  begin
    insert into public.marketing_consents (user_id, opted_in, source) values (b, true, 'site');
    raise exception 'FAIL: a user wrote the record';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select marketing_token into tok from public.profile_private where id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.marketing_consents;
  if n <> 0 then raise exception 'FAIL: she sees the records of others'; end if;
  begin
    perform public.admin_marketing_list();
    raise exception 'FAIL: a user read the marketing list';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_marketing_list() x
   where x.email = 'lt-b@lidress.local' and x.agreed_at is not null and x.unsubscribe like '%/#/unsubscribe/' || tok;
  if n <> 1 then raise exception 'FAIL: not in the marketing list'; end if;

  step := 'marketing: the unsubscribe link works without signing in';
  execute 'reset role'; execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if public.unsubscribe_marketing(gen_random_uuid()) then raise exception 'FAIL: unknown link accepted'; end if;
  if not public.unsubscribe_marketing(tok) or not public.unsubscribe_marketing(tok) then raise exception 'FAIL: link refused'; end if;
  execute 'reset role'; execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.marketing_consents where user_id = b and not opted_in and source = 'link';
  if n <> 1 or (select marketing_opt_in from public.profile_private where id = b) then raise exception 'FAIL: not unsubscribed (%)', n; end if;
  ok := ok || 'marketing ';

  step := 'shortest and longest rental';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city, status, min_days, max_days)
    values (a, 'שמלת בדיקה', 'ערב', '38', 400, 'חיפה', 'draft', 5, 3);
    raise exception 'FAIL: min above max';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days, min_days, max_days)
  values (a, 'שמלת בדיקה אחת', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'active', 0, 2, 4) returning id into lid;
  insert into public.listing_images (listing_id, url, thumb_url, position)
  values (lid, 'https://x.supabase.co/storage/v1/object/public/listing-images/' || a || '/one.jpg',
               'https://x.supabase.co/storage/v1/object/public/listing-images/' || a || '/one_s.jpg', 0);
  d := public.il_today() + 10;
  while extract(dow from d) <> 0 loop d := d + 1; end loop;   -- a Sunday
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    r := public.request_rental(lid, d, d);
    raise exception 'FAIL: shorter than the shortest';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    r := public.request_rental(lid, d, d + 4);
    raise exception 'FAIL: longer than the longest';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  r := public.request_rental(lid, d, d + 3);
  if r.id is null then raise exception 'FAIL: no request'; end if;
  ok := ok || 'length ';

  step := 'support request: a photo and a booking';
  code := public.submit_support_ticket('דנה', 'lt-b@lidress.local', 'technical', 'בדיקה', 'טקסט של בדיקה');
  begin
    perform public.attach_to_ticket(code, a || '/x.jpg', null);
    raise exception 'FAIL: a file from another folder';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into storage.objects (bucket_id, name) values ('support-images', b || '/x.jpg');
  begin
    insert into storage.objects (bucket_id, name) values ('support-images', a || '/x.jpg');
    raise exception 'FAIL: uploaded to another folder';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.attach_to_ticket(code, b || '/x.jpg', r.id);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.attach_to_ticket(code, null, r.id);
    raise exception 'FAIL: changed the request of somebody else';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from storage.objects where bucket_id = 'support-images';
  if n <> 0 then raise exception 'FAIL: she sees the photos of others'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_tickets(null, code) t where t.image_path = b || '/x.jpg' and t.rental_id = r.id;
  if n <> 1 then raise exception 'FAIL: the team doesn''t see the photo'; end if;
  select count(*) into n from storage.objects where bucket_id = 'support-images' and name = b || '/x.jpg';
  if n <> 1 then raise exception 'FAIL: the team can''t open the photo'; end if;
  ok := ok || 'ticket ';

  step := 'deleting a dress returns the small pictures too';
  j := public.admin_delete_listing(lid, 'בדיקה עצמית');
  if j->'photos' <> jsonb_build_array(a || '/one.jpg', a || '/one_s.jpg') then raise exception 'FAIL: photos %', j; end if;
  ok := ok || 'thumbs';

  raise exception 'SELFTEST LAUNCH OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST LAUNCH OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST LAUNCH FAILED at [%]: %', step, sqlerrm;
end $$;
