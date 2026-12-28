-- LiDress self-test for meeting_chat.sql: setting the handover and the return in the chat of the booking.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST MEETING CHAT OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  c uuid := gen_random_uuid();   -- a stranger
  lid uuid;
  rid uuid;
  mt public.rental_meetings;
  j jsonb;
  x record;
  d date := public.il_today() + 10;
  code text;
  n int;
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', u.ph, 'terms_accepted', true), now(), now()
    from (values (a, 'mc-a@lidress.local', 'נועה', '0521111111'), (b, 'mc-b@lidress.local', 'דנה', '0522222222'), (c, 'mc-c@lidress.local', 'רות', '0523333333')) as u(id, mail, nm, ph);

  step := 'a paid booking';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
  values (a, 'שמלת תיאום', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'ירושלים', 1, 'active') returning id into lid;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  rid := (public.request_rental(lid, d, d + 2, null)).id;
  begin
    perform public.suggest_meeting(rid, 'handover', d, '18:30', null);
    raise exception 'FAIL: a meeting before the payment';
  exception when others then if sqlerrm not like 'אי אפשר לתאם%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  if (select count(*) from public.rental_contact(rid) z where z.phone = '0521111111') <> 1 then raise exception 'FAIL: the phone is not shown after the payment'; end if;

  step := 'the renter proposes: the place is the owner''s';
  mt := public.suggest_meeting(rid, 'handover', d, '18:30', 'קניון עזריאלי');
  if mt.place is not null or mt.day_only or to_char(mt.at at time zone 'Asia/Jerusalem', 'HH24:MI') <> '18:30' then raise exception 'FAIL: her proposal %', mt; end if;
  select * into x from public.messages where rental_id = rid and kind = 'meeting';
  if x.sender_id <> b or x.meeting->>'event' <> 'proposed' or x.meeting->>'stage' <> 'handover' or x.meeting->>'place' is not null
     or x.body not like 'הצעה למועד המסירה: % בשעה 18:30, אצל נועה, ירושלים' then raise exception 'FAIL: the line in the chat %', x; end if;
  begin
    perform public.set_meeting_place(rid, 'handover', 'קניון עזריאלי');
    raise exception 'FAIL: the renter changed the place';
  exception when others then if sqlerrm not like 'רק המשכירה%' then raise; end if; end;
  ok := ok || 'propose ';

  step := 'one notice, to the other side, that opens the chat';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.notifications where user_id = a and rental_id = rid and kind = 'chat';
  if n <> 0 then raise exception 'FAIL: a second notice, about a message'; end if;
  select link, meta into x from public.notifications where user_id = a and rental_id = rid and kind = 'meeting';
  if x.link <> '/r/' || rid || '#chat' or x.meta->>'place' <> 'ירושלים' or x.meta->>'when' not like '% 18:30' then raise exception 'FAIL: notice %', x; end if;
  select * into x from public.my_chats() z where z.rental_id = rid;
  if x.unread <> 1 or x.last_kind <> 'meeting' or x.last_mine then raise exception 'FAIL: list of chats %', x; end if;

  step := 'the owner approves, and then writes the address';
  mt := public.confirm_meeting(rid, 'handover', mt.updated_at);
  if mt.confirmed_at is null then raise exception 'FAIL: not confirmed'; end if;
  mt := public.set_meeting_place(rid, 'handover', '  הרצל 5  ');
  if mt.place <> 'הרצל 5' or mt.confirmed_at is null then raise exception 'FAIL: the address %', mt; end if;
  perform public.set_meeting_place(rid, 'handover', 'הרצל 5');   -- the same place: no second line
  select string_agg((g.meeting->>'event') || case when g.sender_id = a then ':a' else ':b' end, ' ' order by g.created_at) into code
    from public.messages g where g.rental_id = rid and g.kind = 'meeting';
  if code <> 'proposed:b confirmed:a place:a' then raise exception 'FAIL: the story in the chat: %', code; end if;
  begin
    perform public.set_meeting_place(rid, 'handover', 'ה');
    raise exception 'FAIL: an address of one letter';
  exception when others then if sqlerrm not like 'הכתובת קצרה%' then raise; end if; end;
  begin
    perform public.set_meeting_place(rid, 'return', 'הרצל 5');
    raise exception 'FAIL: a place for a meeting nobody proposed';
  exception when others then if sqlerrm not like 'אי אפשר לתאם%' then raise; end if; end;
  ok := ok || 'approve address ';

  step := 'the return: only a day, and the address is known';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if (select meta->>'place' from public.notifications where user_id = b and rental_id = rid and kind = 'meeting' and meta->>'event' = 'place') is distinct from 'הרצל 5' then
    raise exception 'FAIL: no notice about the address';
  end if;
  mt := public.suggest_meeting(rid, 'return', d + 2, null, null);
  if not mt.day_only or (mt.at at time zone 'Asia/Jerusalem')::date <> d + 2 or mt.place is distinct from 'הרצל 5' then raise exception 'FAIL: only a day %', mt; end if;
  select body, meeting into x from public.messages where rental_id = rid and kind = 'meeting' and meeting->>'stage' = 'return';
  if x.body like '%בשעה%' or not (x.meeting->>'day_only')::boolean then raise exception 'FAIL: an hour nobody said: %', x; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (select meta->>'when' from public.notifications where user_id = a and rental_id = rid and kind = 'meeting' and meta->>'stage' = 'return') like '%:%' then
    raise exception 'FAIL: an hour in the notice';
  end if;
  mt := public.suggest_meeting(rid, 'return', d + 3, '09:00', '');   -- the owner takes her address back
  if mt.place is not null or mt.day_only or mt.proposed_by <> a or mt.confirmed_at is not null then raise exception 'FAIL: her own proposal %', mt; end if;
  begin
    perform public.suggest_meeting(rid, 'return', public.il_today() - 1, null, null);
    raise exception 'FAIL: a day that passed';
  exception when others then if sqlerrm not like 'צריך לבחור מועד%' then raise; end if; end;
  ok := ok || 'day-only ';

  step := 'a page from before still works';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  mt := public.propose_meeting(rid, 'return', ((d + 2) + time '10:15') at time zone 'Asia/Jerusalem', 'אצלך');
  if mt.day_only or mt.place is not null or to_char(mt.at at time zone 'Asia/Jerusalem', 'HH24:MI') <> '10:15' then raise exception 'FAIL: the old way %', mt; end if;
  ok := ok || 'old-page ';

  step := 'nobody writes such a line by hand';
  begin
    insert into public.messages (rental_id, sender_id, kind, body, meeting) values (rid, b, 'meeting', 'נקבע', '{"event":"confirmed","stage":"return"}');
    raise exception 'FAIL: a made-up approval in the chat';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.messages (rental_id, sender_id, body, meeting) values (rid, b, 'נקבע', '{"event":"confirmed","stage":"return"}');
    raise exception 'FAIL: facts on a regular message';
  exception when check_violation then null; end;
  insert into public.messages (rental_id, sender_id, body) values (rid, b, 'הודעה רגילה');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (select count(*) from public.notifications where user_id = a and rental_id = rid and kind = 'chat') <> 1 then raise exception 'FAIL: a regular message lost its notice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.messages where rental_id = rid) then raise exception 'FAIL: a stranger reads the chat'; end if;
  begin
    perform public.suggest_meeting(rid, 'handover', d, null, null);
    raise exception 'FAIL: a stranger proposed';
  exception when others then if sqlerrm not like 'אין הרשאה%' then raise; end if; end;
  begin
    perform public.set_meeting_place(rid, 'handover', 'אצלי');
    raise exception 'FAIL: a stranger changed the place';
  exception when others then if sqlerrm not like 'אין הרשאה%' then raise; end if; end;
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform public.suggest_meeting(rid, 'handover', d, null, null);
    raise exception 'FAIL: a visitor proposed';
  exception when insufficient_privilege then null; end;
  ok := ok || 'who ';

  step := 'a whole rental without any meeting';
  execute 'reset role';
  delete from public.rentals where id = rid;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  rid := (public.request_rental(lid, d, d + 2, null)).id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  select handover_code into code from public.rental_secrets where rental_id = rid;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := to_jsonb(public.confirm_handover(rid, code));
  if not (j->>'ok')::boolean then raise exception 'FAIL: the code needs a meeting: %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'returned');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'return_ok');
  if (select status from public.rentals where id = rid) <> 'completed' then raise exception 'FAIL: not completed'; end if;
  if exists (select 1 from public.rental_meetings where rental_id = rid) then raise exception 'FAIL: a meeting appeared by itself'; end if;
  ok := ok || 'optional';

  raise exception 'SELFTEST MEETING CHAT OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST MEETING CHAT OK%' then raise; end if;
  raise exception 'SELFTEST MEETING CHAT FAILED at "%": %', step, sqlerrm;
end $$;
