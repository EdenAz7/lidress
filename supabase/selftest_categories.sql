-- LiDress self-test for migration 20 (categories.sql): the days of the banner, and the event types.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an error,
-- so nothing is kept. "SELFTEST CATEGORIES OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- a user
  k uuid := gen_random_uuid();   -- content
  lid uuid;
  n int; t text; j jsonb; keys text[];
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false, banner_from = null, banner_to = null;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.mail, '', now(), '{"provider":"email"}',
         jsonb_build_object('first_name', u.name, 'city', 'חיפה', 'phone', '0501234567', 'terms_accepted', true), now(), now()
    from (values (a, 'ca-a@lidress.local', 'נועה'), (k, 'ca-k@lidress.local', 'תוכן')) u(id, mail, name);
  update public.profile_private set staff_role = 'content' where id = k;

  step := 'the days of the banner';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  perform public.admin_set_banner('https://example.com/b.jpg', 'כותרת', 'כפתור', '/catalog');
  if public.site_banner()->>'title' <> 'כותרת' then raise exception 'FAIL: without days it always shows'; end if;
  perform public.admin_set_banner_dates(public.il_today(), public.il_today());
  if public.site_banner()->>'title' <> 'כותרת' then raise exception 'FAIL: both days are included'; end if;
  perform public.admin_set_banner_dates(public.il_today() + 1, null);
  if public.site_banner() ? 'url' then raise exception 'FAIL: before its first day'; end if;
  if public.admin_banner()->>'title' <> 'כותרת' or (public.admin_banner()->>'from')::date <> public.il_today() + 1 then raise exception 'FAIL: the admin does not see it'; end if;
  perform public.admin_set_banner_dates(null, public.il_today() - 1);
  if public.site_banner() ? 'url' then raise exception 'FAIL: after its last day'; end if;
  begin
    perform public.admin_set_banner_dates(public.il_today() + 2, public.il_today());
    raise exception 'FAIL: ends before it starts';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'banner ';

  step := 'only the team';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.admin_banner(); raise exception 'FAIL: a user read the banner''s days'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.admin_save_category(null, 'חינה', null, null, true); raise exception 'FAIL: a user added a type'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into public.categories (key, name) values ('חינה', 'חינה'); raise exception 'FAIL: a user wrote a type'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  select count(*) into n from public.categories where base;
  if n <> 4 then raise exception 'FAIL: a user sees % types', n; end if;
  execute 'set local role anon'; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.categories where base;
  if n <> 4 then raise exception 'FAIL: a visitor sees % types', n; end if;
  execute 'set local role authenticated';
  ok := ok || 'private ';

  step := 'a new type';
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  t := public.admin_save_category(null, '  בדיקת   חינה ', 'Henna', '', true);
  if t <> 'בדיקת חינה' then raise exception 'FAIL: key %', t; end if;
  if (select c.key from public.admin_categories() c offset (select count(*) - 1 from public.categories)) <> t then raise exception 'FAIL: it is not the last'; end if;
  begin perform public.admin_save_category(null, 'בדיקת חינה', null, null, true); raise exception 'FAIL: the same name twice'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.admin_save_category(null, 'א, ב', null, null, true); raise exception 'FAIL: a comma'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_save_category(t, 'חינה ואירוסין', 'Henna', 'Henné', true);
  if not exists (select 1 from public.categories where key = t and name = 'חינה ואירוסין' and name_fr = 'Henné') then raise exception 'FAIL: renamed'; end if;
  ok := ok || 'add ';

  step := 'a dress of this type';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, city) values (a, 'שמלת חינה', t, '38', 400, 'חיפה') returning id into lid;
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city) values (a, 'שמלה', 'אין כזה', '38', 400, 'חיפה');
    raise exception 'FAIL: a type that does not exist';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  if (select c.dresses from public.admin_categories() c where c.key = t) <> 1 then raise exception 'FAIL: the count'; end if;
  begin perform public.admin_delete_category(t); raise exception 'FAIL: deleted with a dress'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.admin_delete_category('כלה'); raise exception 'FAIL: deleted one of the first'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.admin_save_category(t, 'חינה ואירוסין', 'Henna', 'Henné', false);
  if (select category from public.listings where id = lid) <> t then raise exception 'FAIL: turning it off changed the dress'; end if;
  ok := ok || 'dress ';

  step := 'the order, and the last one stays';
  select array_agg(c.key order by c.key desc) into keys from public.admin_categories() c;
  perform public.admin_order_categories(keys);
  if (select array_agg(c.key) from public.admin_categories() c) <> keys then raise exception 'FAIL: order'; end if;
  begin perform public.admin_order_categories(keys[2:]); raise exception 'FAIL: a part of the list'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  execute 'reset role'; update public.categories set active = (key = 'ערב'); execute 'set local role authenticated';
  begin perform public.admin_save_category('ערב', 'ערב', null, null, false); raise exception 'FAIL: nothing is left'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  t := public.admin_save_category(null, 'זמני לבדיקה', null, null, true);
  perform public.admin_delete_category(t);
  if exists (select 1 from public.categories where key = t) then raise exception 'FAIL: not deleted'; end if;
  ok := ok || 'order';

  raise exception 'SELFTEST CATEGORIES OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST CATEGORIES OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST CATEGORIES FAILED at [%]: %', step, sqlerrm;
end $$;
