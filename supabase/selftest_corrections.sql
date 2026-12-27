-- LiDress self-test for migration 19 (corrections.sql): sending a dress back to its owner, and the team's corrections.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an error,
-- so nothing is kept. "SELFTEST CORRECTIONS OK" means all checks passed.
do $$
declare
  o uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  k uuid := gen_random_uuid();   -- content
  f uuid := gen_random_uuid();   -- finance
  l public.listings;
  r public.rentals;
  n int; t text; j jsonb;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;
  update public.commitment_texts set active = false;   -- checked in selftest_commitments.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.name, 'city', 'חיפה', 'phone', '0501234567', 'terms_accepted', true), now(), now()
    from (values (o, 'co-o@lidress.local', 'נועה'), (b, 'co-b@lidress.local', 'דנה'), (k, 'co-k@lidress.local', 'תוכן'), (f, 'co-f@lidress.local', 'כספים')) u(id, mail, name);
  update public.profile_private set staff_role = 'content' where id = k;
  update public.profile_private set staff_role = 'finance' where id = f;

  step := 'a dress with a booking';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, deposit, city, status, fix_at, fix_reason)
  values (o, 'שמלת תיקון', 'ערב', '38', 400, 300, 'חיפה', 'active', now(), 'ניסיון') returning * into l;
  if l.fix_at is not null or l.fix_reason is not null then raise exception 'FAIL: the owner wrote the correction herself'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(l.id, public.il_today() + 10, public.il_today() + 12, null);

  step := 'who may send back';
  begin
    perform public.admin_set_listing_fix(l.id, true, 'סיבה');
    raise exception 'FAIL: a user sent a dress back';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_set_listing_fix(l.id, true, 'סיבה');
    raise exception 'FAIL: finance sent a dress back';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_set_listing_fix(l.id, true, ' ');
    raise exception 'FAIL: without a reason';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_set_listing_fix(l.id, false, 'סיבה');
    raise exception 'FAIL: cancelled what was not sent back';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'who ';

  step := 'sent back';
  perform public.admin_set_listing_fix(l.id, true, 'התמונה הראשונה מטושטשת');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.listings where id = l.id;
  if n <> 0 then raise exception 'FAIL: still in the catalog'; end if;
  select count(*) into n from public.rentals where id = r.id and status = 'pending';
  if n <> 1 then raise exception 'FAIL: the booking changed'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select * into l from public.listings where id = l.id;
  if l.status <> 'paused' or l.fix_at is null or l.fix_reason <> 'התמונה הראשונה מטושטשת' then raise exception 'FAIL: the owner sees %, %', l.status, l.fix_reason; end if;
  select meta into j from public.notifications where user_id = o and kind = 'listing_fix';
  if j->>'reason' <> 'התמונה הראשונה מטושטשת' or j->>'dress' <> 'שמלת תיקון' then raise exception 'FAIL: notice %', j; end if;
  ok := ok || 'back ';

  step := 'saving is not publishing';
  update public.listings set description = 'תיאור חדש', fix_at = null, fix_reason = null where id = l.id returning * into l;
  if l.fix_at is null or l.fix_reason is null then raise exception 'FAIL: the owner removed the mark'; end if;
  update public.listings set status = 'active' where id = l.id returning * into l;
  if l.fix_at is not null or l.fix_reason is not null or l.fixed_at is null then raise exception 'FAIL: published, and still waits'; end if;
  ok := ok || 'corrected ';

  step := 'sent back by mistake';
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  perform public.admin_set_listing_fix(l.id, true, 'פעם שנייה');
  perform public.admin_set_listing_fix(l.id, true, 'פעם שלישית');
  perform public.admin_set_listing_fix(l.id, false, 'בטעות');
  select * into l from public.listings where id = l.id;
  if l.status <> 'active' or l.fix_at is not null then raise exception 'FAIL: after cancelling: %', l.status; end if;
  ok := ok || 'cancel ';

  step := 'the team corrects the details';
  begin
    perform public.admin_edit_listing(l.id, '{"price_event": 50}', 'סיבה');
    raise exception 'FAIL: the team changed the price';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_edit_listing(l.id, jsonb_build_object('title', l.title), 'סיבה');
    raise exception 'FAIL: nothing changed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_edit_listing(l.id, '{"sizes": []}', 'סיבה');
    raise exception 'FAIL: no sizes';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_edit_listing(l.id, '{"title": " שמלה מתוקנת ", "sizes": ["40", "36"], "bust": 90, "modest": true, "description": "טלפון 050-1234567"}', 'טעות בשם');
  select * into l from public.listings where id = l.id;
  if l.title <> 'שמלה מתוקנת' or l.sizes <> '{36,40}' or l.size <> '36' or l.bust <> 90 or not l.modest or l.description like '%1234567%' or l.price_event <> 400 or l.owner_id <> o then
    raise exception 'FAIL: after the edit: %', to_jsonb(l);
  end if;
  select count(*) into n from public.admin_listing_history(l.id) h where h.action in ('listing.fix', 'listing.fix_cancel', 'listing.edit');
  if n <> 5 then raise exception 'FAIL: history %', n; end if;
  execute 'reset role';
  select before::text || after::text into t from public.admin_audit where action = 'listing.edit' and target_id = l.id::text;
  if t not like '%שמלת תיקון%' or t not like '%שמלה מתוקנת%' or t like '%price%' then raise exception 'FAIL: log %', t; end if;
  if (select snapshot->>'title' from public.rentals where id = r.id) <> 'שמלת תיקון' then raise exception 'FAIL: the booking changed'; end if;
  if not exists (select 1 from public.notifications where user_id = o and kind = 'listing_edited' and body = 'טעות בשם') then raise exception 'FAIL: the owner was not told'; end if;
  if not exists (select 1 from public.email_templates where kind = 'listing_fix' and body_en is not null and body_fr is not null) then raise exception 'FAIL: no email'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  begin
    perform public.admin_edit_listing(l.id, '{"title": "אחר"}', 'סיבה');
    raise exception 'FAIL: a user used the team''s edit';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.admin_listing_history(l.id);
    raise exception 'FAIL: a user read the history';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'edit';

  raise exception 'SELFTEST CORRECTIONS OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST CORRECTIONS OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST CORRECTIONS FAILED at [%]: %', step, sqlerrm;
end $$;
