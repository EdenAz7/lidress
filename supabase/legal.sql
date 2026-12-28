-- LiDress migration: what the lawyer asked for before the opening (28.12.2026), the parts that need no card payments.
--   * the owner's commitment to be paid through LiDress: version 2
--   * a second text an owner ticks before publishing: the photos are hers to publish ('photos')
--   * sign-up: "I am 18 or over" is kept with its time; the wording of the marketing consent is kept with every yes and no
--   * a dress: its real value, permission to show its photos in the social networks, a description for each photo
--   * a booking keeps whether a try-on was possible and the value of the dress, as they were when it was made
--   * two new kinds of support requests: cancelling a booking, and a photo published without permission
-- Nothing here charges money. Run after meeting_chat.sql. Safe to run again.

-- ================================================================ the texts
alter table public.commitment_texts drop constraint if exists commitment_texts_kind_check;
alter table public.commitment_texts add constraint commitment_texts_kind_check check (kind in ('owner', 'renter', 'photos'));

-- body: one clause per line, "heading: text".
insert into public.commitment_texts (kind, version, title, body, checkbox, title_en, body_en, checkbox_en, title_fr, body_fr, checkbox_fr)
values ('owner', 2,
'התחייבות לתשלום דרך LiDress',
'מה אני מתחייבת: כל השכרה של שמלה לשוכרת שפנתה אליי דרך LiDress תוזמן ותשולם רק דרך LiDress. לא אציע, לא אבקש ולא אקבל עליה תשלום מחוץ לאתר (למשל במזומן, בביט, בפייבוקס או בהעברה בנקאית).
על אילו השכרות זה חל: כל השכרה ששוכרת פנתה אליי לגביה דרך האתר, בבקשת השכרה או בהודעה. ההתחייבות לא חלה על השכרות אחרות.
מה נשאר מותר לי: לפרסם ולהשכיר את השמלות שלי גם במקומות אחרים, לנשים שלא פנו אליי דרך LiDress.
תוצאות הפרה: אם יש חשד סביר להפרה, LiDress תודיע לי ותיתן לי 3 ימי עסקים להגיב. אם יתברר שהפרתי, היא תוכל להסיר את השמלות שלי או להשעות את החשבון. הזמנות שכבר שולמו דרך האתר ימשיכו כרגיל. אין בהסרה או השעיה כדי לגרוע מזכותה של LiDress לתבוע את העמלה שאבדה בגין העסקה שנעשתה מחוץ לאתר.
אם יש תקלה בתשלום: אפנה לתמיכה של LiDress ואפעל לפי ההנחיות שאקבל, וזה לא ייחשב הפרה.
השפה הקובעת: במקרה של סתירה בין תרגומים לאנגלית או לצרפתית לבין הנוסח העברי, הנוסח העברי הוא הקובע.',
'קראתי ואני מתחייבת: השכרות לשוכרות שפנו אליי דרך LiDress ישולמו רק דרך האתר. אם אפר זאת, LiDress תוכל להסיר את השמלות שלי, להשעות את החשבון, ולשמור על זכותה לתבוע את העמלה שאבדה.',
'Commitment to payment through LiDress',
'What I commit to: Every rental of a dress to a renter who contacted me through LiDress will be booked and paid only through LiDress. I will not offer, ask for or accept payment for it outside the site (for example in cash, by Bit, by PayBox or by bank transfer).
Which rentals this covers: Every rental a renter contacted me about through the site, in a rental request or a message. The commitment does not cover other rentals.
What I can still do: List and rent out my dresses elsewhere, to women who did not contact me through LiDress.
If I break the commitment: If there is a reasonable suspicion of a breach, LiDress will notify me and give me 3 business days to respond. If it turns out that I broke the commitment, it may remove my dresses or suspend my account. Bookings already paid through the site will go ahead as usual. Removal or suspension does not take away LiDress''s right to claim the commission it lost on the deal made outside the site.
If there is a payment problem: I will contact LiDress support and follow the instructions I receive, and this will not count as a breach.
The version that counts: If the English or French translation differs from the Hebrew text, the Hebrew text prevails.',
'I have read this and I commit: rentals to renters who contacted me through LiDress will be paid only through the site. If I break this, LiDress may remove my dresses, suspend my account, and keep its right to claim the commission it lost.',
'Engagement de paiement via LiDress',
'Ce à quoi je m''engage : Toute location d''une robe à une locataire qui m''a contactée via LiDress sera réservée et payée uniquement via LiDress. Je ne proposerai, ne demanderai et n''accepterai aucun paiement en dehors du site (par exemple en espèces, par Bit, par PayBox ou par virement bancaire).
Quelles locations sont concernées : Toute location pour laquelle une locataire m''a contactée via le site, par une demande de location ou un message. L''engagement ne concerne pas les autres locations.
Ce que je peux toujours faire : Publier et louer mes robes ailleurs, à des femmes qui ne m''ont pas contactée via LiDress.
Si je ne respecte pas l''engagement : En cas de soupçon raisonnable de manquement, LiDress m''en informera et me laissera 3 jours ouvrés pour répondre. S''il s''avère que je n''ai pas respecté l''engagement, LiDress pourra retirer mes robes ou suspendre mon compte. Les réservations déjà payées via le site se poursuivront normalement. Le retrait ou la suspension ne prive pas LiDress de son droit de réclamer la commission perdue sur la transaction conclue en dehors du site.
En cas de problème de paiement : Je contacterai l''assistance de LiDress et suivrai ses instructions, et cela ne sera pas considéré comme un manquement.
La version qui fait foi : En cas de contradiction entre les traductions anglaise ou française et le texte en hébreu, le texte en hébreu fait foi.',
'J''ai lu et je m''engage : les locations aux locataires qui m''ont contactée via LiDress seront payées uniquement via le site. Sinon, LiDress pourra retirer mes robes, suspendre mon compte et conserver son droit de réclamer la commission perdue.'),
('photos', 1,
'התמונות של השמלה',
'על מה האישור: האישור חל על כל התמונות של השמלה הזו, גם על תמונות שאוסיף לה אחר כך.
מה אסור לפרסם: תמונות מקטלוג, מחנות או ממעצבת, בלי רשות בכתב מבעלת הזכויות.',
'השמלה שלי. צילמתי את התמונות או שיש לי רשות להשתמש בהן, ומי שמופיעה בהן הסכימה לפרסום ומלאו לה 18.',
'The photos of the dress',
'What this covers: All the photos of this dress, including photos I add to it later.
What may not be published: Photos from a catalog, a shop or a designer, without written permission from the owner of the rights.',
'The dress is mine. I took the photos or have permission to use them, and anyone who appears in them agreed to be published and is 18 or over.',
'Les photos de la robe',
'Ce que cela couvre : Toutes les photos de cette robe, y compris celles que j''ajouterai plus tard.
Ce qu''il est interdit de publier : Des photos d''un catalogue, d''une boutique ou d''une créatrice, sans l''autorisation écrite de la titulaire des droits.',
'La robe est à moi. J''ai pris les photos ou j''ai le droit de les utiliser, et toute personne qui y apparaît a accepté leur publication et a 18 ans ou plus.')
on conflict (kind, version) do update set
  title = excluded.title, body = excluded.body, checkbox = excluded.checkbox,
  title_en = excluded.title_en, body_en = excluded.body_en, checkbox_en = excluded.checkbox_en,
  title_fr = excluded.title_fr, body_fr = excluded.body_fr, checkbox_fr = excluded.checkbox_fr
  where not commitment_texts.active;   -- a draft follows this file; a text in use doesn't change

-- Where version 1 of the owner's commitment is in use, version 2 takes its place. Dresses in the catalog stay there;
-- the owner is asked for the new version the next time she publishes the dress.
do $$
begin
  if exists (select 1 from public.commitment_texts where kind = 'owner' and version = 1 and active) then
    update public.commitment_texts set active = false where kind = 'owner' and version = 1;
    update public.commitment_texts set active = true where kind = 'owner' and version = 2;
  end if;
end $$;
-- The text of the photos starts switched off, because the site has to know how to show it first. After the site is up:
--   update public.commitment_texts set active = true where kind = 'photos' and version = 1;

-- The same as in commitments.sql, with the text of the photos: like 'owner', it is accepted by the owner of the dress.
create or replace function public.accept_commitment(p_kind text, p_version int, p_listing uuid, p_lang text default 'he')
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  l public.listings;
  at timestamptz;
begin
  if uid is null then raise exception 'צריך להתחבר'; end if;
  if not exists (select 1 from public.commitment_texts where kind = p_kind and version = p_version and active) then
    raise exception 'נוסח ההתחייבות התעדכן. רענני את העמוד ונסי שוב';
  end if;
  select * into l from public.listings where id = p_listing;
  if l.id is null or (p_kind in ('owner', 'photos')) <> (l.owner_id = uid) or (p_kind = 'renter' and l.status <> 'active') then
    raise exception 'השמלה לא נמצאה';
  end if;
  insert into public.commitments (user_id, kind, version, listing_id, listing_title, lang)
  values (uid, p_kind, p_version, l.id, l.title, case when p_lang in ('en', 'fr') then p_lang else 'he' end)
  on conflict (user_id, kind, version, listing_id) do nothing;
  select accepted_at into at from public.commitments
   where user_id = uid and kind = p_kind and version = p_version and listing_id = l.id;
  return at;
end $$;

create or replace function public.guard_listing_commitment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') and auth.uid() = new.owner_id then
    if not public.require_commitment('owner', new.owner_id, new.id) then
      raise exception 'לפני הפרסום צריך לאשר את ההתחייבות לתשלום דרך LiDress, בשלב האחרון של עריכת השמלה';
    end if;
    if not public.require_commitment('photos', new.owner_id, new.id) then
      raise exception 'לפני הפרסום צריך לאשר שמותר לפרסם את התמונות, בשלב האחרון של עריכת השמלה. אם האישור לא מופיע שם, רענני את העמוד';
    end if;
  end if;
  return new;
end $$;

-- ================================================================ sign-up: 18 or over, and which marketing text she agreed to
-- marketing_version 1: email and text messages (until 28.12.2026). 2: also WhatsApp and notifications to the phone.
alter table public.profile_private add column if not exists adult_at timestamptz;   -- when she confirmed that she is 18 or over
alter table public.profile_private add column if not exists marketing_version int not null default 1;
alter table public.profile_private drop constraint if exists profile_private_marketing_version_check;
alter table public.profile_private add constraint profile_private_marketing_version_check check (marketing_version in (1, 2));
alter table public.marketing_consents add column if not exists version int not null default 1;
grant select (adult_at, marketing_version) on public.profile_private to authenticated;
grant update (marketing_version) on public.profile_private to authenticated;   -- adult_at is written only by the functions here

-- The same as in features.sql, with these two.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, first_name, city, avatar_url)
  values (new.id,
          left(coalesce(nullif(m->>'first_name', ''), nullif(m->>'given_name', ''),
                        nullif(split_part(coalesce(m->>'full_name', m->>'name', ''), ' ', 1), ''), ''), 40),
          coalesce(m->>'city', ''),
          nullif(coalesce(m->>'avatar_url', m->>'picture'), ''));
  insert into public.profile_private (id, phone, marketing_opt_in, marketing_version, terms_accepted_at, adult_at)
  values (new.id,
          nullif(m->>'phone', ''),
          coalesce((m->>'marketing_opt_in')::boolean, false),
          case when m->>'marketing_version' = '2' then 2 else 1 end,
          case when coalesce((m->>'terms_accepted')::boolean, false) then now() end,
          case when m->>'adult' = 'true' then now() end);
  return new;
end $$;

-- The two new values have defaults, so a page that was opened before this change can still finish a sign-up.
drop function if exists public.complete_profile(text, text, text, boolean);
create or replace function public.complete_profile(p_first_name text, p_city text, p_phone text, p_marketing boolean,
                                                   p_adult boolean default false, p_marketing_version int default 1)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'צריך להתחבר'; end if;
  if char_length(trim(coalesce(p_first_name, ''))) < 1 then raise exception 'חסר שם פרטי'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'חסרה עיר'; end if;
  if regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g') !~ '^0?5[0-9]{8}$' then
    raise exception 'מספר הנייד צריך להיות ישראלי, למשל 050-1234567';
  end if;
  update public.profiles set first_name = left(trim(p_first_name), 40), city = left(trim(p_city), 40) where id = uid;
  update public.profile_private set phone = regexp_replace(p_phone, '[\s-]', '', 'g'),
         marketing_opt_in = coalesce(p_marketing, false), marketing_version = case when p_marketing_version = 2 then 2 else 1 end,
         terms_accepted_at = coalesce(terms_accepted_at, now()),
         adult_at = case when p_adult then coalesce(adult_at, now()) else adult_at end
   where id = uid;
end $$;
revoke execute on function public.complete_profile(text, text, text, boolean, boolean, int) from public, anon;
grant execute on function public.complete_profile(text, text, text, boolean, boolean, int) to authenticated;

-- The same as in launch.sql, with the wording. Agreeing to a wider wording is a new "yes" of its own.
create or replace function public.log_marketing_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.marketing_opt_in then
      insert into public.marketing_consents (user_id, opted_in, source, version) values (new.id, true, 'signup', new.marketing_version);
    end if;
  elsif new.marketing_opt_in is distinct from old.marketing_opt_in or (new.marketing_opt_in and new.marketing_version <> old.marketing_version) then
    insert into public.marketing_consents (user_id, opted_in, source, version)
    values (new.id, new.marketing_opt_in,
            case when current_setting('lidress.consent_source', true) = 'link' then 'link' else 'site' end, new.marketing_version);
  end if;
  return new;
end $$;
drop trigger if exists profile_private_log_consent on public.profile_private;
create trigger profile_private_log_consent after insert or update of marketing_opt_in, marketing_version on public.profile_private
  for each row execute function public.log_marketing_consent();

-- wide = she agreed also to WhatsApp and phone notifications; the others may get only emails and text messages.
drop function if exists public.admin_marketing_list();
create function public.admin_marketing_list()
returns table (first_name text, email text, lang text, agreed_at timestamptz, unsubscribe text, wide boolean)
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager']);
  perform public.audit('export.marketing', 'site', null, null, null, null);
  return query
    select p.first_name, u.email::text, pp.lang,
           (select max(c.at) from public.marketing_consents c where c.user_id = pp.id and c.opted_in),
           'https://li-dress.com/#/unsubscribe/' || pp.marketing_token, pp.marketing_version = 2
      from public.profile_private pp
      join public.profiles p on p.id = pp.id
      join auth.users u on u.id = pp.id
     where pp.marketing_opt_in and pp.suspended_at is null
     order by 4;
end $$;
revoke execute on function public.admin_marketing_list() from public, anon;
grant execute on function public.admin_marketing_list() to authenticated;

-- ================================================================ a dress
alter table public.listings add column if not exists dress_value int;            -- what it is worth, in shekels, as its owner says; null = not stated
alter table public.listings drop constraint if exists listings_dress_value_check;
alter table public.listings add constraint listings_dress_value_check check (dress_value is null or dress_value between 1 and 50000);
-- "LiDress may use the photos of the dress in social networks and in advertisements. This can be withdrawn at any time."
alter table public.listings add column if not exists promo_ok boolean not null default false;
alter table public.listings add column if not exists promo_at timestamptz;       -- when she last allowed it
alter table public.listings add column if not exists promo_off_at timestamptz;   -- when she last withdrew it

create or replace function public.log_listing_promo() returns trigger
language plpgsql set search_path = public as $$
begin
  new.promo_at := case when tg_op = 'UPDATE' then old.promo_at end;
  new.promo_off_at := case when tg_op = 'UPDATE' then old.promo_off_at end;
  if new.promo_ok and (tg_op = 'INSERT' or not old.promo_ok) then new.promo_at := now(); end if;
  if tg_op = 'UPDATE' and old.promo_ok and not new.promo_ok then new.promo_off_at := now(); end if;
  return new;
end $$;
drop trigger if exists listings_log_promo on public.listings;
create trigger listings_log_promo before insert or update on public.listings
  for each row execute function public.log_listing_promo();

-- What is seen in a photo, for women who use a screen reader. Public like the other texts, so contact details are hidden.
alter table public.listing_images add column if not exists alt text;
create or replace function public.clean_listing_image() returns trigger
language plpgsql set search_path = public as $$
begin
  new.alt := nullif(left(trim(public.mask_contact(new.alt)), 120), '');
  return new;
end $$;
drop trigger if exists listing_images_clean on public.listing_images;
create trigger listing_images_clean before insert or update of alt on public.listing_images
  for each row execute function public.clean_listing_image();

-- ================================================================ a booking keeps what the renter saw before she booked
create or replace function public.add_rental_terms() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb)
    || coalesce((select jsonb_build_object('try_on', l.try_on, 'dress_value', l.dress_value) from public.listings l where l.id = new.listing_id), '{}'::jsonb);
  return new;
end $$;
drop trigger if exists rentals_add_terms on public.rentals;
create trigger rentals_add_terms before insert on public.rentals
  for each row execute function public.add_rental_terms();
revoke execute on function public.log_listing_promo(), public.clean_listing_image(), public.add_rental_terms() from public, anon, authenticated;

-- ================================================================ support requests: cancelling a booking, a photo without permission
-- Both reach support@li-dress.com and work without an account, like the rest of the form.
alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
  check (category in ('technical', 'account', 'rental', 'payment', 'cancel', 'photo', 'other', 'question', 'partner', 'press', 'supplier', 'general'));

-- The same as in contact.sql, with the two new kinds.
create or replace function public.submit_support_ticket(p_name text, p_email text, p_category text, p_subject text, p_body text,
                                                        p_page text default null, p_user_agent text default null, p_lang text default 'he')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  t public.support_tickets;
  mail text := lower(trim(coalesce(p_email, '')));
  recent int;
begin
  if char_length(trim(coalesce(p_name, ''))) < 1 then raise exception 'חסר שם'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(mail) > 200 then raise exception 'כתובת המייל לא תקינה'; end if;
  if char_length(trim(coalesce(p_subject, ''))) < 2 then raise exception 'חסר נושא לפנייה'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 5 then raise exception 'צריך לכתוב מה קרה'; end if;
  select count(*) into recent from public.support_tickets
   where created_at > now() - interval '1 hour' and (email = mail or (auth.uid() is not null and user_id = auth.uid()));
  if recent >= 5 then raise exception 'נשלחו הרבה פניות בשעה האחרונה. אפשר לנסות שוב מאוחר יותר'; end if;
  if auth.uid() is null then
    select count(*) into recent from public.support_tickets where created_at > now() - interval '10 minutes' and user_id is null;
    if recent >= 30 then raise exception 'יש עומס בפניות כרגע. אפשר לנסות שוב בעוד כמה דקות'; end if;
  end if;
  insert into public.support_tickets (user_id, name, email, category, subject, body, page, user_agent, lang)
  values (auth.uid(), left(trim(p_name), 80), mail,
          case when p_category in ('technical', 'account', 'rental', 'payment', 'cancel', 'photo', 'other', 'question', 'partner', 'press', 'supplier', 'general')
               then p_category else 'other' end,
          left(trim(p_subject), 150), left(trim(p_body), 4000), left(p_page, 300), left(p_user_agent, 300),
          case when p_lang in ('he', 'en', 'fr') then p_lang else 'he' end)
  returning * into t;
  begin
    perform net.http_post(
      url := 'https://tbqlrlnftwwufwmdmybt.supabase.co/functions/v1/send-email',
      body := jsonb_build_object('ticket', t.id),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  exception when others then null;
  end;
  return t.code;
end $$;
