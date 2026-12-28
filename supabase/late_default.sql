-- LiDress migration: a late return is charged unless the owner gave it up (Eden, 28.12.2026).
--   * The owner has the 48 hours of checking the dress to give up the late price (confirm_return). If she doesn't choose, the
--     rental closes by itself and the booking says that the late days are owed (rentals.late_waived = false).
--   * Only when the booking has a late price, the dress came back after its date and there is a deposit (late_owed() > 0).
--   * A dispute the team closed is left open (null): the team decides what is owed in it.
--   * Rentals that ended before this file stay as they were.
-- Nothing here charges money. Run after one_price.sql. Safe to run again.

create or replace function public.late_default() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.late_waived is null and public.late_owed(new) > 0 then new.late_waived := false; end if;
  return new;
end $$;

drop trigger if exists rentals_late_default on public.rentals;
create trigger rentals_late_default before update on public.rentals
  for each row when (new.status = 'completed' and old.status in ('handed_over', 'returned')) execute function public.late_default();

-- ================================================================ permissions
revoke execute on function public.late_default() from public, anon, authenticated;
