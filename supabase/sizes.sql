-- LiDress migration 3: a dress can fit several sizes, and there are three event types only
-- (ערב, כלה, בת מצווה). Run after schema.sql and admin.sql. Safe to run again.

-- ---------------------------------------------------------------- sizes
alter table public.listings add column if not exists sizes text[] not null default '{}';
update public.listings set sizes = array[size] where cardinality(sizes) = 0 and size is not null;

create or replace function public.size_order() returns text[] language sql immutable as $$
  select array['32', '34', '36', '38', '40', '42', '44', '46', '48', '50', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'מידה אחת']::text[];
$$;

-- Sizes are kept without repeats and in size order. `size` stays as the first size,
-- for older screens and the rental snapshot.
create or replace function public.sync_listing_sizes() returns trigger language plpgsql as $$
begin
  if new.sizes is null or cardinality(new.sizes) = 0 then
    new.sizes := case when new.size is not null then array[new.size] else '{}'::text[] end;
  end if;
  new.sizes := array(select s from unnest(new.sizes) s group by s order by array_position(public.size_order(), s) nulls last, s);
  new.size := new.sizes[1];
  return new;
end $$;
drop trigger if exists listings_sync_sizes on public.listings;
create trigger listings_sync_sizes before insert or update on public.listings
  for each row execute function public.sync_listing_sizes();

alter table public.listings drop constraint if exists listings_sizes_check;
alter table public.listings add constraint listings_sizes_check
  check (cardinality(sizes) between 1 and 5 and sizes <@ public.size_order());
create index if not exists listings_sizes_idx on public.listings using gin (sizes);

-- ---------------------------------------------------------------- event types
update public.listings set category = 'ערב' where category not in ('ערב', 'כלה', 'בת מצווה');
alter table public.listings drop constraint if exists listings_category_check;
alter table public.listings add constraint listings_category_check check (category in ('ערב', 'כלה', 'בת מצווה'));
