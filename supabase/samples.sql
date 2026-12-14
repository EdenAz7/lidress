-- Sample dresses so the catalog is not empty. They are marked is_sample and cannot be booked.
-- Delete them any time with:  delete from auth.users where email = 'samples@lidress.local';
do $$
declare
  sid uuid := gen_random_uuid();
  lid uuid;
  d record;
begin
  if exists (select 1 from auth.users where email = 'samples@lidress.local') then return; end if;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (sid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'samples@lidress.local',
          '', now(), '{"provider":"email","providers":["email"]}',
          '{"first_name":"LiDress","city":"תל אביב-יפו"}', now(), now());

  for d in select * from (values
    ('שמלת ערב נוצצת', 'ערב', '38', 'כסוף', 'מקסי', 'ללא', 550, 80, 700, 'תל אביב-יפו', 'samples/d_silver.jpg', 'שמלת פאייטים בגוון כסוף-שמפניה עם חצאית מלאה. נלבשה פעמיים.'),
    ('שמלת סאטן מוקה', 'ערב', '36', 'מוקה', 'מקסי', 'ללא', 450, 60, 500, 'רמת גן', 'samples/d_mauve.jpg', 'סאטן רך עם שסע בצד. מתאימה לחתונות ולאירועי ערב.'),
    ('שמלת סאטן שמפניה', 'אירוסין', '38', 'שמפניה', 'מקסי', 'ללא', 480, 70, 600, 'הרצליה', 'samples/d_champ.jpg', 'גזרה צמודה עם קפלים במותן.'),
    ('שמלה שחורה קלאסית', 'ערב', '38', 'שחור', 'מקסי', 'ללא', 380, 50, 400, 'פתח תקווה', 'samples/d_black.jpg', 'שמלה שחורה בגזרת A, מחשוף לב.'),
    ('שמלת פוקסיה עם שסע', 'ערב', '36', 'ורוד', 'מקסי', 'ללא', 420, 60, 500, 'ראשון לציון', 'samples/d_pink.jpg', 'צבע חזק ושמח, בד נושם.'),
    ('שמלת שיפון לימון', 'בת מצווה', '38', 'צהוב', 'מקסי', 'ללא', 320, 40, 300, 'חולון', 'samples/d_yellow.jpg', 'שיפון קליל בגוון לימון בהיר.'),
    ('שמלת סטרפלס שחורה', 'ערב', '36', 'שחור', 'מקסי', 'ללא', 450, 60, 500, 'גבעתיים', 'samples/d_noir.jpg', 'סטרפלס עם שסע וקפלים.'),
    ('שמלת וולנים לילך', 'בת מצווה', '34', 'סגול', 'מקסי', 'ללא', 400, 50, 400, 'רחובות', 'samples/d_lilac.jpg', 'שכבות וולנים בגוון לילך.')
  ) as t(title, category, size, color, length, sleeve, price, extra, deposit, city, img, descr)
  loop
    insert into public.listings (owner_id, title, description, category, size, color, length, sleeve, price_event,
                                 price_extra_day, deposit, city, status, is_sample)
    values (sid, d.title, d.descr, d.category, d.size, d.color, d.length, d.sleeve, d.price, d.extra, d.deposit, d.city,
            'active', true)
    returning id into lid;
    insert into public.listing_images (listing_id, url, position) values (lid, d.img, 0);
  end loop;
end $$;
