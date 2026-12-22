-- LiDress self-test for migration 5 (features.sql): free cleaning days, notifications, handover code,
-- photos, return window, reviews and profile completion. Like the other self-tests it runs as simulated
-- users through the website's permissions and always ends with an error, so nothing is kept.
-- "SELFTEST FEATURES OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- outsider (signs in with Google)
  lid uuid;
  rid uuid;
  rid2 uuid;
  r public.rentals;
  j jsonb;
  n int;
  t text;
  code text;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ft-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ft-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now()),
   (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ft-c@lidress.local', '', now(),
    '{"provider":"google"}', '{"full_name":"מיכל כהן","avatar_url":"https://example.com/p.jpg"}', now(), now());
  select first_name into t from public.profiles where id = c;
  if t <> 'מיכל' then raise exception 'FAIL: name from Google = %', t; end if;
  ok := ok || 'google-name ';

  execute 'set local role authenticated';

  step := 'profile completion';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.complete_profile('מיכל', 'חיפה', '123', false);
    raise exception 'FAIL: bad phone accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.complete_profile('מיכל', 'חיפה', '052-111-2233', true);
  select count(*) into n from public.profile_private where id = c and terms_accepted_at is not null and phone = '0521112233';
  if n <> 1 then raise exception 'FAIL: complete_profile'; end if;
  ok := ok || 'complete-profile ';

  step := 'owner publishes (renter cleans, model height)';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days, cleaning, model_height)
  values (a, 'שמלת בדיקה', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'active', 0, 'renter', 168) returning id into lid;
  begin
    update public.listings set model_height = 250 where id = lid;
    raise exception 'FAIL: model height 250 accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'height ';

  step := 'request: business days (7 included when the renter cleans)';
  if public.business_days('2026-12-18', '2026-12-19') <> 0 then raise exception 'FAIL: Fri+Sat are not business days'; end if;
  if public.business_days('2026-12-13', '2026-12-26') <> 10 then raise exception 'FAIL: 2 weeks = 10 business days'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 14);   -- 5 days
  if r.rent_amount <> 40000 then raise exception 'FAIL: 5 days with cleaning cost % agorot, expected 40000', r.rent_amount; end if;
  rid := r.id;
  perform public.rental_action(rid, 'cancel');
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 23);   -- 14 days = 10 business days: 3 extra
  if r.rent_amount <> 55000 then raise exception 'FAIL: 14 days cost %', r.rent_amount; end if;
  perform public.rental_action(r.id, 'cancel');
  begin
    perform public.request_rental(lid, public.il_today() + 10, public.il_today() + 24);
    raise exception 'FAIL: 15 days accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 16);
  if r.rent_amount <> 40000 then raise exception 'FAIL: a week cost %', r.rent_amount; end if;
  rid := r.id;
  ok := ok || 'business-days ';

  step := 'bridesmaid + banner';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set category = 'שושבינה' where id = lid;
  begin
    perform public.admin_set_banner('https://x.supabase.co/a.jpg', 'כותרת', 'לקטלוג', '/catalog');
    raise exception 'FAIL: non-staff changed the banner';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if (public.site_banner()) is null then raise exception 'FAIL: site_banner'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  ok := ok || 'bridesmaid banner ';

  step := 'notifications';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications where kind = 'request';
  if n <> 3 then raise exception 'FAIL: owner request notices = %', n; end if;
  select count(*) into n from public.notifications where user_id = b;
  if n <> 0 then raise exception 'FAIL: owner sees renter notices'; end if;
  r := public.rental_action(rid, 'approve');
  insert into public.messages (rental_id, sender_id, body) values (rid, a, 'היי');
  insert into public.messages (rental_id, sender_id, body) values (rid, a, 'עוד הודעה');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications where kind = 'chat';
  if n <> 1 then raise exception 'FAIL: chat notices should merge, got %', n; end if;
  select body into t from public.notifications where kind = 'chat';
  if t <> 'עוד הודעה' then raise exception 'FAIL: chat notice body %', t; end if;
  update public.notifications set read_at = now() where kind = 'chat';
  begin
    update public.notifications set title = 'x';
    raise exception 'FAIL: notice title editable';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from public.notifications where kind = 'approved';
  if n <> 1 then raise exception 'FAIL: approval notice'; end if;
  ok := ok || 'notices ';

  step := 'pay, code';
  r := public.rental_action(rid, 'pay');
  select handover_code into code from public.rental_secrets where rental_id = rid;
  if code !~ '^[0-9]{4}$' then raise exception 'FAIL: renter has no code'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rental_secrets;
  if n <> 0 then raise exception 'FAIL: owner can read the code'; end if;
  begin
    perform public.rental_action(rid, 'handover');
    raise exception 'FAIL: handover without code';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  j := public.confirm_handover(rid, case when code = '0000' then '1111' else '0000' end);
  if (j->>'ok')::boolean or (j->>'left')::int <> 4 then raise exception 'FAIL: wrong code -> %', j; end if;
  j := public.confirm_handover(rid, code);
  if not (j->>'ok')::boolean then raise exception 'FAIL: right code -> %', j; end if;
  select status into t from public.rentals where id = rid;
  if t <> 'handed_over' then raise exception 'FAIL: after code status %', t; end if;
  ok := ok || 'code ';

  step := 'photos';
  insert into public.rental_photos (rental_id, stage, path) values (rid, 'handover', rid || '/' || a || '/1.jpg');
  begin
    insert into public.rental_photos (rental_id, stage, path) values (rid, 'handover', rid || '/' || b || '/1.jpg');
    raise exception 'FAIL: photo under another user''s folder';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into storage.objects (bucket_id, name, owner) values ('rental-photos', rid || '/' || a || '/1.jpg', a);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rental_photos where rental_id = rid;
  if n <> 0 then raise exception 'FAIL: outsider sees photos'; end if;
  select count(*) into n from storage.objects where bucket_id = 'rental-photos';
  if n <> 0 then raise exception 'FAIL: outsider sees photo files'; end if;
  begin
    insert into storage.objects (bucket_id, name, owner) values ('rental-photos', rid || '/' || c || '/x.jpg', c);
    raise exception 'FAIL: outsider uploaded a photo';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rental_photos where rental_id = rid;
  if n <> 1 then raise exception 'FAIL: renter sees % photos', n; end if;
  ok := ok || 'photos ';

  step := 'return window';
  begin
    perform public.leave_review(rid, 5, 'מושלם');
    raise exception 'FAIL: review before completion';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  r := public.rental_action(rid, 'returned');
  if r.status <> 'returned' or r.returned_at is null then raise exception 'FAIL: returned -> %', r.status; end if;
  execute 'reset role';
  update public.rentals set returned_at = now() - interval '49 hours' where id = rid;
  execute 'set local role authenticated';
  perform public.expire_stale();
  select status into t from public.rentals where id = rid;
  if t <> 'completed' then raise exception 'FAIL: 48h auto-complete -> %', t; end if;
  select actor_kind into t from public.rental_events where rental_id = rid order by id desc limit 1;
  if t <> 'system' then raise exception 'FAIL: auto-complete logged as %', t; end if;
  ok := ok || 'returned+48h ';

  step := 'reviews';
  perform public.leave_review(rid, 5, 'שמלה מהממת');
  begin
    perform public.leave_review(rid, 4);
    raise exception 'FAIL: second review';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.leave_review(rid, 4, null);
  select count(*) into n from public.notifications where kind = 'review';
  if n <> 1 then raise exception 'FAIL: review notice'; end if;
  begin
    insert into public.reviews (rental_id, author_id, target_id, author_role, stars) values (rid, a, b, 'owner', 1);
    raise exception 'FAIL: direct insert into reviews';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{}', true);
  select count(*) into n from public.reviews where listing_id = lid;
  if n <> 2 then raise exception 'FAIL: public reviews = %', n; end if;
  if (select avg_owner from public.rating_summary(a)) <> 5 then raise exception 'FAIL: owner rating'; end if;
  ok := ok || 'reviews ';

  step := 'renter confirms receipt';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, public.il_today() + 30, public.il_today() + 31);
  rid2 := r.id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid2, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid2, 'pay');
  r := public.rental_action(rid2, 'received');
  if r.status <> 'handed_over' then raise exception 'FAIL: received -> %', r.status; end if;
  ok := ok || 'received ';

  step := 'code lockout';
  r := public.request_rental(lid, public.il_today() + 40, public.il_today() + 40);
  rid2 := r.id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid2, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid2, 'pay');
  select handover_code into code from public.rental_secrets where rental_id = rid2;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  for n in 1..5 loop
    perform public.confirm_handover(rid2, case when code = '0000' then '1111' else '0000' end);
  end loop;
  begin
    perform public.confirm_handover(rid2, code);
    raise exception 'FAIL: code accepted after 5 wrong tries';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'lockout';

  raise exception 'SELFTEST FEATURES OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST FEATURES OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST FEATURES FAILED at [%]: %', step, sqlerrm;
end $$;
