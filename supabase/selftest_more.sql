-- LiDress self-test for migration 7 (more.sql): language, notice details, chat list and photos,
-- push subscriptions, support requests and permanent deletion of a dress. Like the other self-tests
-- it runs as simulated users through the website's permissions and always ends with an error, so
-- nothing is kept. "SELFTEST MORE OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  m uuid := gen_random_uuid();   -- manager
  lid uuid;
  lid2 uuid;
  rid uuid;
  rid2 uuid;
  r public.rentals;
  j jsonb;
  n int;
  t text;
  code text;
  tid bigint;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mt-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mt-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now()),
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mt-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  execute 'set local role authenticated';

  step := 'language';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.set_my_lang('fr');
  begin
    perform public.set_my_lang('de');
    raise exception 'FAIL: language de accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'lang ';

  step := 'owner publishes two dresses';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה אחת', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'active', 0) returning id into lid;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה שתיים', 'כלה', '40', 900, 80, 1500, 'תל אביב-יפו', 'active', 0) returning id into lid2;
  insert into public.listing_images (listing_id, url, position)
  values (lid, 'https://example.supabase.co/storage/v1/object/public/listing-images/' || a || '/one.jpg', 0);

  step := 'request: notice details';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 12);
  rid := r.id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select meta into j from public.notifications where user_id = a and rental_id = rid and kind = 'request';
  if j->>'dress' <> 'שמלת בדיקה אחת' or j->>'role' <> 'owner' or j->>'other' <> 'דנה' then
    raise exception 'FAIL: notice meta %', j;
  end if;
  ok := ok || 'meta ';

  step := 'chat: list, unread and photos';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'היי, השמלה מתאימה לגובה 165?');
  -- the whole test is one transaction, so now() is the same for every message: make the text the older one
  reset role;
  update public.messages set created_at = created_at - interval '1 minute' where rental_id = rid and body is not null;
  set local role authenticated;
  insert into public.messages (rental_id, sender_id, image_path) values (rid, b, rid || '/' || b || '/photo.jpg');
  begin
    insert into public.messages (rental_id, sender_id, image_path) values (rid, b, rid || '/' || a || '/photo.jpg');
    raise exception 'FAIL: photo in another user''s folder accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    insert into public.messages (rental_id, sender_id) values (rid, b);
    raise exception 'FAIL: empty message accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select body into t from public.notifications where user_id = a and rental_id = rid and kind = 'chat';
  if t <> '📷 תמונה' then raise exception 'FAIL: photo notice text %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select unread, last_image::text into n, t from public.my_chats() where rental_id = rid;
  if n <> 2 or t <> 'true' then raise exception 'FAIL: owner chat list unread=% last_image=%', n, t; end if;
  perform public.mark_chat_read(rid);
  select unread into n from public.my_chats() where rental_id = rid;
  if n <> 0 then raise exception 'FAIL: unread after reading = %', n; end if;
  begin
    select count(*) into n from public.chat_reads;
    raise exception 'FAIL: chat_reads readable directly';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'chats photos ';

  step := 'push subscriptions';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.save_push_subscription('https://push.example.com/abc', repeat('k', 87), repeat('s', 22), 'test');
  if not public.has_push('https://push.example.com/abc') then raise exception 'FAIL: subscription not saved'; end if;
  begin
    perform public.save_push_subscription('http://insecure.example.com/x', repeat('k', 87), repeat('s', 22), 'test');
    raise exception 'FAIL: http endpoint accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    select count(*) into n from public.push_subscriptions;
    raise exception 'FAIL: subscriptions readable directly';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.remove_push_subscription('https://push.example.com/abc');
  if public.has_push('https://push.example.com/abc') then raise exception 'FAIL: subscription not removed'; end if;
  ok := ok || 'push ';

  step := 'support requests';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  code := public.submit_support_ticket('אורחת', 'Guest@Example.com', 'technical', 'הכפתור לא עובד', 'ניסיתי לפרסם ולא קרה כלום', '/publish', 'test', 'he');
  if code not like 'S-%' then raise exception 'FAIL: ticket code %', code; end if;
  begin
    perform public.submit_support_ticket('אורחת', 'not-an-email', 'technical', 'נושא', 'תוכן הפנייה', null, null, 'he');
    raise exception 'FAIL: bad email accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  for i in 1..4 loop
    perform public.submit_support_ticket('אורחת', 'guest@example.com', 'other', 'עוד פנייה', 'עוד פנייה לבדיקה', null, null, 'he');
  end loop;
  begin
    perform public.submit_support_ticket('אורחת', 'guest@example.com', 'other', 'שישית', 'פנייה שישית בשעה', null, null, 'he');
    raise exception 'FAIL: 6th request in an hour accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_tickets(null, null);
    raise exception 'FAIL: guest read tickets';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_tickets(null, null);
    raise exception 'FAIL: user read tickets';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select id into tid from public.admin_tickets(null, code);
  if tid is null then raise exception 'FAIL: manager cannot find ticket %', code; end if;
  begin
    perform public.admin_update_ticket(tid, 'closed', null);
    raise exception 'FAIL: closed without summary';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_update_ticket(tid, 'closed', 'תוקן בגרסה החדשה');
  select count(*) into n from public.admin_tickets('closed', code);
  if n <> 1 then raise exception 'FAIL: ticket not closed'; end if;
  ok := ok || 'tickets ';

  step := 'delete a dress: blocked while approved';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid2, public.il_today() + 20, public.il_today() + 22);
  rid2 := r.id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid2, 'approve');
  begin
    perform public.admin_delete_listing(lid2, 'בדיקה');
    raise exception 'FAIL: owner deleted through the admin function';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_delete_listing(lid2, 'תמונות לא מתאימות');
    raise exception 'FAIL: deleted a dress with an approved rental';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_delete_listing(lid, '');
    raise exception 'FAIL: deleted without a reason';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;

  step := 'owner cannot delete a dress with an open request';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    delete from public.listings where id = lid;
    raise exception 'FAIL: owner deleted a dress with an open request';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);

  step := 'delete a dress with an open request';
  j := public.admin_delete_listing(lid, 'התמונות לא שלך');
  if (j->>'cancelled')::int <> 1 or j->'photos'->>0 <> a || '/one.jpg' then raise exception 'FAIL: delete result %', j; end if;
  select count(*) into n from public.listings where id = lid;
  if n <> 0 then raise exception 'FAIL: dress still there'; end if;
  select * into r from public.rentals where id = rid;
  if r.status <> 'cancelled' or r.listing_id is not null or r.snapshot->>'title' <> 'שמלת בדיקה אחת' then
    raise exception 'FAIL: rental after delete: % % %', r.status, r.listing_id, r.snapshot->>'title';
  end if;
  select count(*) into n from public.admin_audit where action = 'listing.delete' and target_id = lid::text;
  if n <> 1 then raise exception 'FAIL: delete not in the audit log'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select meta->>'reason' into t from public.notifications where user_id = a and kind = 'listing_deleted';
  if t <> 'התמונות לא שלך' then raise exception 'FAIL: owner notice reason %', t; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications where user_id = b and rental_id = rid and kind = 'cancelled';
  if n <> 1 then raise exception 'FAIL: renter not told about the cancelled request'; end if;
  ok := ok || 'delete';

  raise exception 'SELFTEST MORE OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST MORE OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST MORE FAILED at [%]: %', step, sqlerrm;
end $$;
