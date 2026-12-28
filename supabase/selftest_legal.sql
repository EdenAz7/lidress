-- LiDress self-test for legal.sql (what the lawyer asked for before the opening): the new version of the owner's
-- commitment, the text of the photos, 18 or over, the wording of the marketing consent, the value of a dress and the
-- descriptions of its photos, what a booking keeps, and the new kinds of support requests.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends with an
-- error, so nothing is kept. "SELFTEST LEGAL OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter, signed up before the change
  g uuid := gen_random_uuid();   -- came with Google
  m uuid := gen_random_uuid();   -- manager
  lid uuid;
  lid2 uuid;
  img uuid;
  r public.rentals;
  l public.listings;
  n int;
  at1 timestamptz;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  update public.site_settings set two_step_required = false;   -- the second step is checked in selftest_two_step.sql
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lg-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true,"adult":true,"marketing_opt_in":true,"marketing_version":2}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lg-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true,"marketing_opt_in":true}', now(), now()),
   (g, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lg-g@lidress.local', '', now(),
    '{"provider":"google"}', '{"full_name":"מיכל כהן"}', now(), now()),
   (m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lg-m@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"מנהלת","city":"חיפה","phone":"0521111111","terms_accepted":true}', now(), now());
  update public.profile_private set staff_role = 'manager' where id = m;

  step := '18 or over is kept with its time, only for those who confirmed it';
  select count(*) into n from public.profile_private where (id = a and adult_at is not null) or (id in (b, g) and adult_at is null);
  if n <> 3 then raise exception 'FAIL: %', n; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', g, 'role', 'authenticated')::text, true);
  begin
    update public.profile_private set adult_at = now() where id = g;
    raise exception 'FAIL: written directly';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.complete_profile(p_first_name => 'מיכל', p_city => 'חיפה', p_phone => '052-111-2233', p_marketing => false);   -- a page from before the change
  if (select adult_at from public.profile_private where id = g) is not null then raise exception 'FAIL: marked without a confirmation'; end if;
  perform public.complete_profile('מיכל', 'חיפה', '052-111-2233', true, true, 2);
  select adult_at into at1 from public.profile_private where id = g;
  if at1 is null then raise exception 'FAIL: not kept'; end if;
  ok := ok || 'adult ';

  step := 'marketing: every yes keeps the wording she saw';
  select count(*) into n from public.marketing_consents where user_id = g and opted_in and version = 2 and source = 'site';
  if n <> 1 then raise exception 'FAIL: Google sign-up (%)', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.marketing_consents where user_id = b and version = 1 and source = 'signup';
  if n <> 1 then raise exception 'FAIL: the old wording (%)', n; end if;
  update public.profile_private set marketing_version = 2 where id = b;   -- she agrees to the wider wording too
  select count(*) into n from public.marketing_consents where user_id = b and version = 2 and opted_in;
  if n <> 1 then raise exception 'FAIL: the wider wording (%)', n; end if;
  update public.profile_private set marketing_opt_in = false where id = b;
  select count(*) into n from public.marketing_consents where user_id = b;
  if n <> 3 then raise exception 'FAIL: % records', n; end if;
  update public.profile_private set marketing_opt_in = true, marketing_version = 1 where id = b;
  begin
    update public.profile_private set marketing_version = 9 where id = b;
    raise exception 'FAIL: a wording that does not exist';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from public.admin_marketing_list() x where (x.email = 'lg-a@lidress.local' and x.wide) or (x.email = 'lg-b@lidress.local' and not x.wide);
  if n <> 2 then raise exception 'FAIL: the list (%)', n; end if;
  ok := ok || 'marketing ';

  step := 'the texts';
  execute 'reset role';
  update public.commitment_texts set active = false;
  update public.commitment_texts set active = true where (kind = 'owner' and version = 2) or (kind = 'photos' and version = 1);
  if exists (select 1 from public.commitment_texts where kind = 'owner' and version = 2
              and (checkbox not like '%העמלה שאבדה%' or body not like '%השפה הקובעת%' or body_en is null or body_fr is null)) then
    raise exception 'FAIL: version 2';
  end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days, try_on, dress_value, promo_ok)
  values (a, 'שמלת בדיקה', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'draft', 0, true, 1800, true) returning id into lid;
  perform public.accept_commitment('owner', 2, lid);
  begin
    update public.listings set status = 'active' where id = lid;
    raise exception 'FAIL: published without the text of the photos';
  exception when others then if sqlerrm like 'FAIL%' or sqlerrm not like '%התמונות%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.accept_commitment('photos', 1, lid);
    raise exception 'FAIL: somebody else accepted for the owner';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  at1 := public.accept_commitment('photos', 1, lid, 'fr');
  if at1 is null then raise exception 'FAIL: no time'; end if;
  update public.listings set status = 'active' where id = lid;
  select count(*) into n from public.commitments where user_id = a and listing_id = lid and kind = 'photos' and lang = 'fr';
  if n <> 1 then raise exception 'FAIL: % records', n; end if;
  ok := ok || 'photos ';

  step := 'the value of a dress and the permission for social networks';
  select * into l from public.listings where id = lid;
  if l.dress_value <> 1800 or l.promo_at is null or l.promo_off_at is not null then raise exception 'FAIL: not kept'; end if;
  update public.listings set promo_ok = false, promo_at = null, promo_off_at = null where id = lid returning * into l;
  if l.promo_at is null or l.promo_off_at is null then raise exception 'FAIL: the times were rewritten'; end if;
  begin
    update public.listings set dress_value = 0 where id = lid;
    raise exception 'FAIL: a value of 0';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'value ';

  step := 'the description of a photo';
  insert into public.listing_images (listing_id, url, position, alt) values (lid, a || '/' || lid || '/1.jpg', 0, '  שמלה ורודה, מבט מהחזית. 050-1234567 ') returning id into img;
  if (select alt from public.listing_images where id = img) not like 'שמלה ורודה, מבט מהחזית.%מוסתר%' then raise exception 'FAIL: %', (select alt from public.listing_images where id = img); end if;
  update public.listing_images set alt = ' ' where id = img;
  if (select alt from public.listing_images where id = img) is not null then raise exception 'FAIL: an empty description was kept'; end if;
  ok := ok || 'alt ';

  step := 'a booking keeps the try-on and the value from the day it was made';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.request_rental(lid, public.il_today() + 10, public.il_today() + 12);
  if (r.snapshot->>'try_on')::boolean is not true or (r.snapshot->>'dress_value')::int <> 1800 or r.snapshot->>'title' <> 'שמלת בדיקה' then
    raise exception 'FAIL: %', r.snapshot;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.listings set try_on = false, dress_value = null where id = lid;
  if (select snapshot->>'dress_value' from public.rentals where id = r.id) <> '1800' then raise exception 'FAIL: the booking changed'; end if;
  ok := ok || 'booking ';

  step := 'support: cancelling and a photo without permission, also without an account';
  execute 'reset role';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.submit_support_ticket('דנה', 'lg-x@lidress.local', 'cancel', 'ביטול הזמנה', 'LD-10003', '/support', null, 'he');
  perform public.submit_support_ticket('דנה', 'lg-x@lidress.local', 'photo', 'תמונה שלי', 'התמונה שלי פורסמה בלי רשות', '/support', null, 'he');
  execute 'reset role';
  select count(*) into n from public.support_tickets where email = 'lg-x@lidress.local' and category in ('cancel', 'photo');
  if n <> 2 then raise exception 'FAIL: % requests', n; end if;
  ok := ok || 'support';

  raise exception 'SELFTEST LEGAL OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST LEGAL OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST LEGAL FAILED at [%]: %', step, sqlerrm;
end $$;
