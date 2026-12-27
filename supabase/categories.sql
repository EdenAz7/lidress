-- LiDress migration 20: the team decides from which day to which day the banner shows, and manages the event types.
-- Run after corrections.sql. Safe to run again.

-- ================================================================ the days of the banner
-- Israeli days, both included; null = no limit. Outside them the home page shows its original banner.
alter table public.site_settings add column if not exists banner_from date;
alter table public.site_settings add column if not exists banner_to date;

create or replace function public.site_banner() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('url', banner_url, 'title', banner_title, 'button', banner_button, 'link', banner_link,
                                             'en', banner_en, 'fr', banner_fr)
                     from public.site_settings
                    where id = 1 and public.il_today() between coalesce(banner_from, '-infinity') and coalesce(banner_to, 'infinity')), '{}'::jsonb);
$$;

-- What the admin edits: the banner as it is saved, also before its first day and after the last one.
create or replace function public.admin_banner() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content']);
  return (select jsonb_build_object('url', banner_url, 'title', banner_title, 'button', banner_button, 'link', banner_link,
                                    'en', banner_en, 'fr', banner_fr, 'from', banner_from, 'to', banner_to)
            from public.site_settings where id = 1);
end $$;

create or replace function public.admin_set_banner_dates(p_from date, p_to date) returns void
language plpgsql security definer set search_path = public as $$
declare prev public.site_settings;
begin
  perform public.require_staff(array['manager', 'content']);
  if p_to < p_from then raise exception 'תאריך הסיום של הבאנר לפני תאריך ההתחלה'; end if;
  select * into prev from public.site_settings where id = 1 for update;
  if (prev.banner_from, prev.banner_to) is not distinct from (p_from, p_to) then return; end if;
  update public.site_settings set banner_from = p_from, banner_to = p_to, updated_at = now() where id = 1;
  perform public.audit('site.banner_dates', 'site', null, null,
                       jsonb_build_object('from', prev.banner_from, 'to', prev.banner_to), jsonb_build_object('from', p_from, 'to', p_to));
end $$;

-- ================================================================ event types
-- key is what a dress keeps (listings.category) and what stands in links and in the pages for Google, so it never changes;
-- name is what women read. A type that is off isn't offered in the filters and in the form, and its dresses stay.
create table if not exists public.categories (
  key text primary key check (char_length(key) between 2 and 30 and key !~ '[,"()]'),   -- a comma separates values in the address of the catalog
  name text not null check (char_length(name) between 2 and 30),
  name_en text check (char_length(name_en) <= 30),
  name_fr text check (char_length(name_fr) <= 30),
  position int not null default 0,
  active boolean not null default true,
  base boolean not null default false,          -- one of the first four: they have pages for Google, so they can be off but not deleted
  created_at timestamptz not null default now()
);
insert into public.categories (key, name, name_en, name_fr, position, base) values
  ('ערב', 'ערב', 'Evening', 'Soirée', 1, true), ('כלה', 'כלה', 'Bridal', 'Mariée', 2, true),
  ('בת מצווה', 'בת מצווה', 'Bat Mitzvah', 'Bat Mitzvah', 3, true), ('שושבינה', 'שושבינה', 'Bridesmaid', 'Demoiselle d''honneur', 4, true)
on conflict (key) do nothing;
alter table public.categories enable row level security;
drop policy if exists "everyone reads event types" on public.categories;
create policy "everyone reads event types" on public.categories for select using (true);
revoke all on public.categories from public, anon, authenticated;
grant select on public.categories to anon, authenticated;

-- A dress can only have a type from the table (until now: only one of four fixed words).
alter table public.listings drop constraint if exists listings_category_check;
alter table public.listings drop constraint if exists listings_category_fkey;
alter table public.listings add constraint listings_category_fkey foreign key (category) references public.categories (key);

-- p_key null adds a new type, last in the order.
create or replace function public.admin_save_category(p_key text, p_name text, p_name_en text, p_name_fr text, p_active boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  nm text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  en text := nullif(trim(coalesce(p_name_en, '')), '');
  fr text := nullif(trim(coalesce(p_name_fr, '')), '');
  prev public.categories;
  k text := p_key;
begin
  perform public.require_staff(array['manager', 'content']);
  if char_length(nm) not between 2 and 30 then raise exception 'השם צריך להיות באורך 2 עד 30 תווים'; end if;
  if nm ~ '[,"()]' then raise exception 'אי אפשר להשתמש בשם בפסיק, במירכאות או בסוגריים'; end if;
  if char_length(en) > 30 or char_length(fr) > 30 then raise exception 'השם צריך להיות באורך 2 עד 30 תווים'; end if;
  perform 1 from public.categories order by key for update;   -- two people at once don't turn off the last two types
  if exists (select 1 from public.categories where (lower(name) = lower(nm) or key = nm) and key is distinct from p_key) then
    raise exception 'כבר יש סוג אירוע בשם הזה';
  end if;
  if p_key is null then
    k := nm;
    insert into public.categories (key, name, name_en, name_fr, active, position)
    values (k, nm, en, fr, coalesce(p_active, true), (select coalesce(max(position), 0) + 1 from public.categories));
  else
    select * into prev from public.categories where key = p_key;
    if prev.key is null then raise exception 'סוג האירוע לא נמצא'; end if;
    if not coalesce(p_active, true) and not exists (select 1 from public.categories where active and key <> p_key) then
      raise exception 'צריך להשאיר לפחות סוג אירוע אחד מוצג';
    end if;
    update public.categories set name = nm, name_en = en, name_fr = fr, active = coalesce(p_active, true) where key = p_key;
  end if;
  perform public.audit(case when p_key is null then 'category.add' else 'category.edit' end, 'category', k, null,
                       case when prev.key is not null then jsonb_build_object('name', prev.name, 'en', prev.name_en, 'fr', prev.name_fr, 'active', prev.active) end,
                       jsonb_build_object('name', nm, 'en', en, 'fr', fr, 'active', coalesce(p_active, true)));
  return k;
end $$;

-- The order on the site: all the keys, first to last. The home page shows the first five that are on.
create or replace function public.admin_order_categories(p_keys text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content']);
  if (select array_agg(key order by key) from public.categories) is distinct from (select array_agg(k order by k) from unnest(p_keys) k) then
    raise exception 'הרשימה השתנתה בינתיים. צריך לרענן את המסך ולנסות שוב';
  end if;
  update public.categories c set position = o.n from unnest(p_keys) with ordinality o(k, n) where c.key = o.k;
  perform public.audit('category.order', 'category', null, null, null, jsonb_build_object('order', array_to_string(p_keys, ' · ')));
end $$;

-- Only a type that was added here and no dress ever used.
create or replace function public.admin_delete_category(p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.categories;
begin
  perform public.require_staff(array['manager', 'content']);
  perform 1 from public.categories order by key for update;
  select * into c from public.categories where key = p_key;
  if c.key is null then raise exception 'סוג האירוע לא נמצא'; end if;
  if c.base then raise exception 'את סוגי האירוע הראשונים אפשר להסתיר, אבל לא למחוק'; end if;
  if exists (select 1 from public.listings where category = p_key) then raise exception 'יש שמלות מהסוג הזה. אפשר להסתיר אותו במקום למחוק'; end if;
  if c.active and not exists (select 1 from public.categories where active and key <> p_key) then raise exception 'צריך להשאיר לפחות סוג אירוע אחד מוצג'; end if;
  delete from public.categories where key = p_key;
  perform public.audit('category.delete', 'category', p_key, null, jsonb_build_object('name', c.name), null);
end $$;

-- The list for the admin, with the number of dresses in each type.
create or replace function public.admin_categories()
returns table (key text, name text, name_en text, name_fr text, active boolean, base boolean, dresses int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'content']);
  return query select c.key, c.name, c.name_en, c.name_fr, c.active, c.base,
                      (select count(*)::int from public.listings l where l.category = c.key)
                 from public.categories c order by c.position, c.key;
end $$;

revoke execute on function public.admin_banner(), public.admin_set_banner_dates(date, date), public.admin_save_category(text, text, text, text, boolean),
  public.admin_order_categories(text[]), public.admin_delete_category(text), public.admin_categories() from public, anon;
grant execute on function public.admin_banner(), public.admin_set_banner_dates(date, date), public.admin_save_category(text, text, text, text, boolean),
  public.admin_order_categories(text[]), public.admin_delete_category(text), public.admin_categories() to authenticated;
