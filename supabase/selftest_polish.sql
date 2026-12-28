-- LiDress self-test for migration 12 (polish.sql): a rental of Friday and Saturday only, and the banner's words in
-- English and French. Like the other self-tests it runs as simulated users through the website's permissions and
-- always ends with an error, so nothing is kept. "SELFTEST POLISH OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- somebody else
  m uuid := gen_random_uuid();   -- manager
  l public.listings;
  r public.rentals;
  fri date := public.il_today() + 7 + (5 - extract(isodow from public.il_today())::int + 7) % 7;   -- a Friday in the next weeks
  j jsonb;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pt-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pt-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now()),
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pt-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  step := 'a dress';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, description, category, size, sizes, color, price_event, price_extra_day, deposit, cleaning, city, buffer_days, status, min_days)
  values (a, 'שמלת סוף שבוע', '', 'ערב', '38', '{38}', 'ורוד', 400, 50, 300, 'included', 'חיפה', 1, 'draft', 1) returning * into l;
  if exists (select 1 from public.commitment_texts where kind = 'owner' and active) then
    perform public.accept_commitment('owner', (select max(version) from public.commitment_texts where kind = 'owner' and active), l.id, 'he');
  end if;
  if exists (select 1 from public.commitment_texts where kind = 'photos' and active) then
    perform public.accept_commitment('photos', (select max(version) from public.commitment_texts where kind = 'photos' and active), l.id, 'he');
  end if;
  update public.listings set status = 'active' where id = l.id;

  step := 'Friday to Saturday counts as one day';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.commitment_texts where kind = 'renter' and active) then
    perform public.accept_commitment('renter', (select max(version) from public.commitment_texts where kind = 'renter' and active), l.id, 'he');
  end if;
  r := public.request_rental(l.id, fri, fri + 1, null);
  if r.rent_amount <> 40000 then raise exception 'FAIL: a weekend costs %', r.rent_amount; end if;
  perform public.rental_action(r.id, 'cancel');
  ok := ok || 'weekend ';

  step := 'but not as two';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set min_days = 2 where id = l.id;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.request_rental(l.id, fri, fri + 1, null);
    raise exception 'FAIL: shorter than the owner allows';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'minimum ';

  step := 'only the team writes the banner';
  begin
    perform public.admin_set_banner_texts('{"title":"x"}', null);
    raise exception 'FAIL: a user changed the banner';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.admin_set_banner_texts(jsonb_build_object('title', repeat('a', 200), 'button', ' Catalog ', 'other', 'x'), '{"title":" "}');
  j := public.site_banner();
  if char_length(j->'en'->>'title') <> 90 or j->'en'->>'button' <> 'Catalog' or j->'en' ? 'other' or j->>'fr' is not null then raise exception 'FAIL: banner %', j; end if;
  if not j ? 'url' or not j ? 'link' then raise exception 'FAIL: the banner lost its picture'; end if;
  ok := ok || 'banner';

  raise exception 'SELFTEST POLISH OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST POLISH OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST POLISH FAILED at [%]: %', step, sqlerrm;
end $$;
