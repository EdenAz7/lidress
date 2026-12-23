-- LiDress migration 11: what the full check of the site (QA, 12/2026) found in the database.
-- Hiding contact details catches more ways to write a phone number and leaves dates and measurements alone, and
-- works in the texts of a dress too; the list of last emails in the admin; an owner can really delete her photos;
-- limits on the length of names and texts; a dress keeps the date it was added.
-- Run after launch.sql. Safe to run again.

-- ================================================================ contact details before payment
-- Hidden: 050-1234567, 050.123.4567, (050) 1234567, +972 50 1234567, 03-1234567, 0 5 0 1 2 3 4 5 6 7, any number of
-- 9 digits or more in a row, and foreign numbers with a +. Not hidden: 22-01-2027, 05.08.2027 18:00, 88 70 95 168.
create or replace function public.mask_contact(p_text text) returns text
language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(p_text,
    '[[:alnum:]._%+-]+@[[:alnum:]-]+(\.[[:alnum:]-]+)+', '[מייל מוסתר עד התשלום]', 'g'),
    '(https?://\S+|www\.\S+|(wa\.me|t\.me|instagram\.com|facebook\.com|fb\.com|tiktok\.com)(/\S*)?)', '[קישור מוסתר עד התשלום]', 'gi'),
    '(\+|(?<!\d)00)?\(?(972[\s.()/\-]{0,3}\(?0?\)?|(?<!\d)0)[57]\d\)?([\s.()/\-]{0,3}\d){7}(?!\d)'              -- mobile, and 07x lines
    || '|(\+|(?<!\d)00)?\(?(972[\s.()/\-]{0,3}\(?0?\)?|(?<!\d)0)[23489]\)?[\s.()/\-]{0,3}\d{3}([\s.()/\-]{0,3}\d){4}(?!\d)'   -- 03-1234567
    || '|(?<!\d)0([\s.()/\-]{1,2}\d){8,9}(?!\d)'                                                          -- digit by digit
    || '|\+\d([\s.()/\-]{0,3}\d){8,13}(?!\d)'                                                        -- from abroad
    || '|\d{9,}', '[מספר מוסתר עד התשלום]', 'g'),
    '(^|\s)@[A-Za-z0-9._]{3,}', '\1[שם משתמש מוסתר עד התשלום]', 'g');
$$;

-- Asked by the form of a dress, to say so before anything is hidden.
create or replace function public.has_contact(p_text text) returns boolean
language sql immutable as $$ select public.mask_contact(p_text) is distinct from p_text $$;

-- ================================================================ the texts of a dress
-- They are public, so contact details are hidden in them too (only when a text changes). A dress keeps the day it
-- was added: the catalog is sorted by it. The lengths are those of the form.
create or replace function public.clean_listing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title then new.title := left(public.mask_contact(new.title), 80); end if;
  if tg_op = 'INSERT' or new.description is distinct from old.description then new.description := left(public.mask_contact(new.description), 1600); end if;
  if tg_op = 'INSERT' or new.brand is distinct from old.brand then new.brand := left(public.mask_contact(new.brand), 60); end if;
  if tg_op = 'INSERT' or new.color is distinct from old.color then new.color := left(public.mask_contact(new.color), 60); end if;
  if tg_op = 'INSERT' or new.area_note is distinct from old.area_note then new.area_note := left(public.mask_contact(new.area_note), 60); end if;
  if tg_op = 'INSERT' or new.city is distinct from old.city then new.city := left(new.city, 40); end if;
  if auth.uid() is not null and not public.is_staff() then
    new.created_at := case when tg_op = 'INSERT' then now() else old.created_at end;
  end if;
  return new;
end $$;
drop trigger if exists listings_clean on public.listings;
create trigger listings_clean before insert or update on public.listings
  for each row execute function public.clean_listing();

-- ================================================================ names
create or replace function public.clean_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  new.first_name := left(new.first_name, 40);
  new.city := left(new.city, 40);
  return new;
end $$;
drop trigger if exists profiles_clean on public.profiles;
create trigger profiles_clean before insert or update on public.profiles
  for each row execute function public.clean_profile();

-- ================================================================ photos the owner deletes
-- Storage deletes a file only for someone who may also see its row, so an owner's "delete" left the file in place.
drop policy if exists "listing photos: owner reads" on storage.objects;
create policy "listing photos: owner reads" on storage.objects for select to authenticated
  using (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ================================================================ last emails, in the admin
-- "kind" was both a column and a result of the function, so the list always failed.
create or replace function public.admin_email_log(p_limit int default 30)
returns table (id bigint, kind text, title text, created_at timestamptz, emailed_at timestamptz, email_error text, first_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content', 'service']);
  return query
    select n.id, n.kind, n.title, n.created_at, n.emailed_at, n.email_error, p.first_name
      from public.notifications n join public.profiles p on p.id = n.user_id
     where n.kind in (select t.kind from public.email_templates t)
     order by n.created_at desc limit least(coalesce(p_limit, 30), 100);
end $$;

revoke execute on function public.clean_listing(), public.clean_profile() from public, anon, authenticated;
