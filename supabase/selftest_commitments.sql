-- LiDress self-test for migration 8 (commitments.sql): nothing is required while the texts are drafts;
-- once a text is active, publishing a dress and sending a request need a recorded commitment.
-- Like the other self-tests it runs as simulated users through the website's permissions and always ends
-- with an error, so nothing is kept (the texts it switches on go back too).
-- "SELFTEST COMMITMENTS OK" means all checks passed.
do $$
declare
  a uuid := gen_random_uuid();   -- owner
  b uuid := gen_random_uuid();   -- renter
  lid uuid;
  lid2 uuid;
  r public.rentals;
  n int;
  at timestamptz;
  step text := 'start';
  ok text := '';
begin
  step := 'create users';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
   (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-a@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"נועה","city":"תל אביב-יפו","phone":"0501234567","terms_accepted":true}', now(), now()),
   (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ct-b@lidress.local', '', now(),
    '{"provider":"email"}', '{"first_name":"דנה","city":"חיפה","phone":"0527654321","terms_accepted":true}', now(), now());

  step := 'drafts: nothing required, nothing shown';
  update public.commitment_texts set active = false;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.commitment_texts;
  if n <> 0 then raise exception 'FAIL: % drafts visible', n; end if;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה אחת', 'ערב', '38', 400, 50, 600, 'תל אביב-יפו', 'active', 0) returning id into lid;
  begin
    perform public.accept_commitment('owner', 1, lid);
    raise exception 'FAIL: draft accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'draft ';

  step := 'switch on';
  execute 'reset role';
  update public.commitment_texts set active = true where version = 1 and kind in ('owner', 'renter');   -- the text of the photos is checked in selftest_legal.sql
  execute 'set local role authenticated';
  select count(*) into n from public.commitment_texts;
  if n <> 2 then raise exception 'FAIL: % active texts visible', n; end if;

  step := 'a dress that was already published stays and can be edited';
  update public.listings set price_event = 420, status = 'active' where id = lid;
  select count(*) into n from public.listings where id = lid and status = 'active' and price_event = 420;
  if n <> 1 then raise exception 'FAIL: published dress changed'; end if;

  step := 'publishing needs the commitment';
  begin
    insert into public.listings (owner_id, title, category, size, price_event, city, status)
    values (a, 'שמלת בדיקה', 'ערב', '38', 400, 'חיפה', 'active');
    raise exception 'FAIL: inserted as active without a commitment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into public.listings (owner_id, title, category, size, price_event, price_extra_day, deposit, city, status, buffer_days)
  values (a, 'שמלת בדיקה שתיים', 'כלה', '40', 900, 80, 1500, 'תל אביב-יפו', 'draft', 0) returning id into lid2;
  begin
    update public.listings set status = 'active' where id = lid2;
    raise exception 'FAIL: published without a commitment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'blocked ';

  step := 'nobody writes the records directly or accepts for another owner';
  begin
    insert into public.commitments (user_id, kind, version, listing_id) values (a, 'owner', 1, lid2);
    raise exception 'FAIL: direct insert accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    update public.commitment_texts set active = false;
    raise exception 'FAIL: user changed the texts';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.accept_commitment('owner', 1, lid);
    raise exception 'FAIL: accepted for another owner';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  ok := ok || 'guard ';

  step := 'accept and publish';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  at := public.accept_commitment('owner', 1, lid2, 'en');
  if at is null or public.accept_commitment('owner', 1, lid2) <> at then raise exception 'FAIL: acceptance time'; end if;
  update public.listings set status = 'active' where id = lid2;
  update public.listings set status = 'paused' where id = lid2;
  update public.listings set status = 'active' where id = lid2;
  select count(*) into n from public.commitments
   where user_id = a and listing_id = lid2 and lang = 'en' and listing_title = 'שמלת בדיקה שתיים';
  if n <> 1 then raise exception 'FAIL: % records', n; end if;
  ok := ok || 'publish ';

  step := 'request needs the renter''s commitment';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.commitments;
  if n <> 0 then raise exception 'FAIL: renter sees the owner''s record'; end if;
  begin
    r := public.request_rental(lid2, public.il_today() + 10, public.il_today() + 12);
    raise exception 'FAIL: request without a commitment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.accept_commitment('renter', 1, lid2);
  r := public.request_rental(lid2, public.il_today() + 10, public.il_today() + 12);
  if r.id is null then raise exception 'FAIL: no request'; end if;
  ok := ok || 'request ';

  step := 'an accepted text can''t be reworded, only switched off';
  execute 'reset role';
  begin
    update public.commitment_texts set checkbox = 'נוסח אחר' where kind = 'owner' and version = 1;
    raise exception 'FAIL: accepted text changed';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  update public.commitment_texts set active = false where kind = 'owner' and version = 1;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.commitment_texts where kind = 'owner';
  if n <> 1 then raise exception 'FAIL: she can''t read the text she accepted'; end if;
  ok := ok || 'frozen';

  raise exception 'SELFTEST COMMITMENTS OK: %', ok;
exception when others then
  if sqlerrm like 'SELFTEST COMMITMENTS OK%' then raise exception '%', sqlerrm; end if;
  raise exception 'SELFTEST COMMITMENTS FAILED at [%]: %', step, sqlerrm;
end $$;
