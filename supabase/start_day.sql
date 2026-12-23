-- LiDress migration 14: a paid booking can't be cancelled on the site from the day the rental starts (12/2026).
-- Before this, a booking that nobody marked as handed over could be cancelled even after its dates were over.
-- From the first day (Israel time) the two sides mark the handover or report a problem, and the team can still
-- cancel. The admin lists these bookings: status = 'paid' and start_date <= today.
-- Run after contact.sql. Safe to run again.

create or replace function public.guard_cancel_day() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'paid' and new.status = 'cancelled' and new.cancelled_by in ('renter', 'owner')
     and old.start_date <= public.il_today() then
    raise exception 'מיום תחילת ההשכרה אי אפשר לבטל באתר. אם משהו השתבש, אפשר לדווח על בעיה והצוות יטפל בזה';
  end if;
  return new;
end $$;
revoke execute on function public.guard_cancel_day() from public, anon, authenticated;

drop trigger if exists rentals_cancel_day on public.rentals;
create trigger rentals_cancel_day before update on public.rentals
  for each row execute function public.guard_cancel_day();
