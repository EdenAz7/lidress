-- LiDress migration 12: small changes Eden asked for after the QA (12/2026).
-- A rental of Friday and Saturday only counts as one business day, and the banner of the home page can have its
-- words in English and French.
-- Run after quality.sql. Safe to run again.

-- ================================================================ a weekend counts as one business day
-- business_days() itself still doesn't count Friday and Saturday: this only decides if the rental is long enough.
create or replace function public.guard_rental_length() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  bd int := greatest(public.business_days(new.start_date, new.end_date), 1);
begin
  select * into l from public.listings where id = new.listing_id;
  if bd < coalesce(l.min_days, 0) or bd > coalesce(l.max_days, 1000) then
    raise exception 'משך ההשכרה לא מתאים למה שהמשכירה קבעה לשמלה הזו';
  end if;
  return new;
end $$;

-- ================================================================ the banner's words in English and French
-- {"title": "...", "button": "..."} for each language. Empty: the Hebrew words are shown.
alter table public.site_settings add column if not exists banner_en jsonb;
alter table public.site_settings add column if not exists banner_fr jsonb;

create or replace function public.site_banner() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('url', banner_url, 'title', banner_title, 'button', banner_button, 'link', banner_link,
                            'en', banner_en, 'fr', banner_fr)
    from public.site_settings where id = 1;
$$;

create or replace function public.banner_words(p jsonb) returns jsonb
language sql immutable as $$
  select nullif(jsonb_strip_nulls(jsonb_build_object('title', nullif(trim(left(p->>'title', 90)), ''),
                                                     'button', nullif(trim(left(p->>'button', 30)), ''))), '{}'::jsonb);
$$;

create or replace function public.admin_set_banner_texts(p_en jsonb, p_fr jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare prev public.site_settings;
begin
  perform public.require_staff(array['manager', 'content']);
  select * into prev from public.site_settings where id = 1 for update;
  if (prev.banner_en, prev.banner_fr) is not distinct from (public.banner_words(p_en), public.banner_words(p_fr)) then return; end if;
  update public.site_settings set banner_en = public.banner_words(p_en), banner_fr = public.banner_words(p_fr), updated_at = now()
   where id = 1;
  perform public.audit('site.banner', 'site', null, null,
                       jsonb_build_object('en', prev.banner_en, 'fr', prev.banner_fr),
                       jsonb_build_object('en', public.banner_words(p_en), 'fr', public.banner_words(p_fr)));
end $$;

revoke execute on function public.admin_set_banner_texts(jsonb, jsonb), public.banner_words(jsonb) from public, anon;
grant execute on function public.admin_set_banner_texts(jsonb, jsonb) to authenticated;
