-- LiDress self-test for questions.sql: a question about a dress before a booking request, and trying a dress on.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST QUESTIONS OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- asks, and rents
  c uuid := gen_random_uuid();   -- a stranger
  m uuid := gen_random_uuid();   -- service team
  lid uuid;
  other uuid;
  q uuid;
  rid uuid;
  mt public.rental_meetings;
  x record;
  d date := public.il_today();
  n int;
  step text := 'start';
  ok text := '';
begin
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.nm, 'city', 'חיפה', 'phone', '0521111111', 'terms_accepted', true), now(), now()
    from (values (a, 'qu-a@lidress.local', 'נועה'), (b, 'qu-b@lidress.local', 'דנה'), (c, 'qu-c@lidress.local', 'רות'),
                 (m, 'qu-m@lidress.local', 'שירות')) as u(id, mail, nm);
  update public.profile_private set staff_role = 'service' where id = m;
  if not exists (select 1 from public.email_templates where kind = 'question' and enabled) then raise exception 'FAIL: no email for a question'; end if;

  step := 'two dresses, one can be tried on';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status, try_on)
  values (a, 'שמלת שאלות', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'חיפה', 1, 'active', true) returning id into lid;
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status)
  values (a, 'שמלה בלי מדידה', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'חיפה', 1, 'active') returning id into other;

  step := 'the owner cannot ask about her own dress';
  begin
    perform public.ask_question(lid, 'שאלה לעצמי');
    raise exception 'FAIL: she asked herself';
  exception when others then if sqlerrm not like 'זו השמלה שלך%' then raise; end if; end;

  step := 'a visitor without an account cannot ask';
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform public.ask_question(lid, 'שאלה');
    raise exception 'FAIL: a visitor asked';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from public.questions;
    raise exception 'FAIL: a visitor read questions';
  exception when insufficient_privilege then null; end;
  ok := ok || 'who ';

  step := 'a question, with her phone hidden';
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.ask_question(lid, '   ');
    raise exception 'FAIL: an empty question';
  exception when others then if sqlerrm not like 'צריך לכתוב%' then raise; end if; end;
  if exists (select 1 from public.questions where asker_id = b) then raise exception 'FAIL: an empty question opened a conversation'; end if;
  q := public.ask_question(lid, 'היי, הבד נמתח? אפשר גם ב-050-1234567');
  select * into x from public.my_questions();
  if x.question_id <> q or x.role <> 'renter' or x.unread <> 0 or not x.last_mine or x.other_name <> 'נועה' then raise exception 'FAIL: her list %', x; end if;
  if x.last_body like '%1234567%' or x.last_body not like '%מוסתר%' then raise exception 'FAIL: the phone was not hidden: %', x.last_body; end if;
  if public.ask_question(lid, 'ועוד שאלה') <> q then raise exception 'FAIL: a second conversation for the same dress'; end if;
  begin
    insert into public.question_messages (question_id, sender_id, body) values (q, b, 'ישירות 050-1234567');
    raise exception 'FAIL: wrote around the function';
  exception when insufficient_privilege then null; end;
  ok := ok || 'ask ';

  step := 'the owner gets one notice, reads and answers';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*), max(body) as body, max(title) as title, max(link) as link, max(meta->>'role') as role into x
    from public.notifications where user_id = a and kind = 'question';
  if x.count <> 1 or x.body <> 'ועוד שאלה' or x.link <> '/q/' || q or x.role <> 'owner' or x.title <> 'שאלה על שמלת שאלות' then raise exception 'FAIL: notice %', x; end if;
  select unread into n from public.my_questions();
  if n <> 2 then raise exception 'FAIL: unread %', n; end if;
  perform public.mark_question_read(q);
  select unread into n from public.my_questions();
  if n <> 0 then raise exception 'FAIL: still unread %', n; end if;
  if exists (select 1 from public.notifications where user_id = a and kind = 'question' and read_at is null) then raise exception 'FAIL: the notice is still unread'; end if;
  perform public.answer_question(q, 'כן, קצת');
  execute 'reset role';
  update public.questions set asker_read_at = now() - interval '1 minute' where id = q;   -- the whole test is one moment
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select unread into n from public.my_questions();
  if n <> 1 then raise exception 'FAIL: the answer is not unread %', n; end if;
  if not exists (select 1 from public.notifications where user_id = b and kind = 'question' and title = 'תשובה על שמלת שאלות') then raise exception 'FAIL: no notice for the answer'; end if;
  if public.notif_group('question') <> 'requests' then raise exception 'FAIL: group'; end if;
  ok := ok || 'answer ';

  step := 'nobody else sees it, and the team does';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.question_messages where question_id = q;
  if n <> 0 or exists (select 1 from public.my_questions()) then raise exception 'FAIL: a stranger reads'; end if;
  begin
    perform public.answer_question(q, 'שלום');
    raise exception 'FAIL: a stranger answered';
  exception when others then if sqlerrm not like 'אין הרשאה%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.question_messages where question_id = q;
  if n <> 3 then raise exception 'FAIL: the team sees %', n; end if;
  ok := ok || 'private ';

  step := 'a paused dress: no new questions, the old ones go on';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set status = 'paused' where id = lid;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.ask_question(lid, 'עוד קיימת?');
    raise exception 'FAIL: asked about a paused dress';
  exception when others then if sqlerrm not like 'השמלה כבר לא%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.answer_question(q, 'תודה');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set status = 'active' where id = lid;
  ok := ok || 'paused ';

  step := 'trying on, only after the payment';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  rid := (public.request_rental(lid, d + 20, d + 22, null)).id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.propose_meeting(rid, 'fitting', now() + interval '2 days', 'הרצל 5');
    raise exception 'FAIL: a fitting before the payment';
  exception when others then if sqlerrm not like 'אי אפשר לתאם%' then raise; end if; end;
  perform public.rental_action(rid, 'pay');
  begin
    perform public.propose_meeting(rid, 'fitting', now() + interval '20 days', 'הרצל 5');
    raise exception 'FAIL: a fitting after the start';
  exception when others then if sqlerrm not like 'המדידה צריכה%' then raise; end if; end;
  mt := public.propose_meeting(rid, 'fitting', now() + interval '2 days', 'הרצל 5');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  mt := public.confirm_meeting(rid, 'fitting', mt.updated_at);
  if mt.confirmed_at is null then raise exception 'FAIL: not confirmed'; end if;
  ok := ok || 'fitting ';

  step := 'a dress without trying on';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  rid := (public.request_rental(other, d + 20, d + 22, null)).id;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'approve');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.rental_action(rid, 'pay');
  begin
    perform public.propose_meeting(rid, 'fitting', now() + interval '2 days', 'הרצל 5');
    raise exception 'FAIL: a fitting the owner does not offer';
  exception when others then if sqlerrm not like 'המשכירה לא מציעה%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.propose_meeting(rid, 'fitting', now() + interval '2 days', 'הרצל 5');   -- she may offer it herself
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.propose_meeting(rid, 'fitting', now() + interval '3 days', 'הרצל 5');
  ok := ok || 'offer';

  raise exception 'SELFTEST QUESTIONS OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST QUESTIONS OK%' then raise; end if;
  raise exception 'SELFTEST QUESTIONS FAILED at "%": %', step, sqlerrm;
end $$;
