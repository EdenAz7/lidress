-- LiDress migration 19: the team can send a dress back to its owner to correct it, and can correct its details itself.
-- Sent back: the dress leaves the catalog (it is paused), its owner gets a notice and an email with the reason, and she
-- corrects it and publishes it again by herself: Eden decided (12/2026) that no dress waits for approval.
-- The team corrects what describes the dress. The price, the deposit, the days, the cleaning, the late price and the
-- photos stay the owner's. A booking keeps the terms it was made with (rentals.snapshot).
-- Run after two_step.sql. Safe to run again.

alter table public.listings add column if not exists fix_at timestamptz;      -- sent back, and not corrected yet
alter table public.listings add column if not exists fix_reason text;         -- what to correct, shown to the owner
alter table public.listings add column if not exists fix_from text;           -- its status before
alter table public.listings add column if not exists fixed_at timestamptz;    -- when the owner published it again

-- Only the functions below write these columns. When the owner publishes the dress again, it is corrected.
create or replace function public.guard_listing_fix() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('lidress.actor', true), '') = 'staff' then return new; end if;
  if tg_op = 'INSERT' then
    new.fix_at := null; new.fix_reason := null; new.fix_from := null; new.fixed_at := null;
    return new;
  end if;
  new.fix_at := old.fix_at; new.fix_reason := old.fix_reason; new.fix_from := old.fix_from; new.fixed_at := old.fixed_at;
  if old.fix_at is not null and new.status = 'active' and old.status <> 'active' then
    new.fix_at := null; new.fix_reason := null; new.fix_from := null; new.fixed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists listings_guard_fix on public.listings;
create trigger listings_guard_fix before insert or update on public.listings
  for each row execute function public.guard_listing_fix();

-- p_return false: it was sent back by mistake, so it returns to what it was.
create or replace function public.admin_set_listing_fix(p_listing uuid, p_return boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  why text := left(trim(coalesce(p_reason, '')), 1000);
begin
  perform public.require_staff(array['manager', 'service', 'content']);
  if char_length(why) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  select * into l from public.listings where id = p_listing for update;
  if l.id is null then raise exception 'השמלה לא נמצאה'; end if;
  if p_return then
    if l.hidden_at is not null then raise exception 'השמלה מוסתרת. קודם מחזירים אותה לקטלוג'; end if;
    if l.status not in ('active', 'paused') then raise exception 'אפשר להחזיר לתיקון רק שמלה שפורסמה'; end if;
  elsif l.fix_at is null then raise exception 'השמלה לא מחכה לתיקון';
  end if;
  perform set_config('lidress.actor', 'staff', true);
  if p_return then
    update public.listings set status = 'paused', fix_at = now(), fix_reason = why, fixed_at = null,
           fix_from = case when l.fix_at is null then l.status else l.fix_from end
     where id = p_listing;
  else
    update public.listings set status = coalesce(l.fix_from, 'paused'), fix_at = null, fix_reason = null, fix_from = null where id = p_listing;
  end if;
  perform set_config('lidress.actor', '', true);
  if p_return then
    insert into public.notifications (user_id, kind, title, body, link, meta)
    values (l.owner_id, 'listing_fix', 'צריך לתקן משהו בשמלה "' || l.title || '"', why, '/publish/' || l.id,
            jsonb_build_object('dress', l.title, 'reason', why));
  end if;
  perform public.audit(case when p_return then 'listing.fix' else 'listing.fix_cancel' end, 'listing', p_listing::text, why,
                       jsonb_build_object('title', l.title, 'status', l.status), null);
end $$;

-- Changes only the fields it gets, and only those that describe the dress. The owner gets a notice with the reason.
create or replace function public.admin_edit_listing(p_listing uuid, p_changes jsonb, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.require_staff(array['manager', 'service', 'content']);
  fields text[] := array['title', 'description', 'category', 'sizes', 'color', 'length', 'sleeve', 'modest', 'brand', 'condition',
                         'model_height', 'bust', 'waist', 'hips', 'city', 'area_note'];
  why text := left(trim(coalesce(p_reason, '')), 1000);
  l public.listings;
  n public.listings;
  was jsonb;
  ch jsonb;
begin
  if char_length(why) < 3 then raise exception 'צריך לכתוב סיבה'; end if;
  select * into l from public.listings where id = p_listing for update;
  if l.id is null then raise exception 'השמלה לא נמצאה'; end if;
  was := to_jsonb(l);
  if exists (select 1 from jsonb_object_keys(p_changes) k where k <> all (fields)) then raise exception 'את השדה הזה רק המשכירה יכולה לשנות'; end if;
  select jsonb_object_agg(e.key, e.value) into ch from jsonb_each(p_changes) e where e.value is distinct from was->e.key;
  if ch is null then raise exception 'לא השתנה שום דבר'; end if;
  n := jsonb_populate_record(l, ch);
  if char_length(trim(coalesce(n.title, ''))) not between 2 and 80 then raise exception 'השם צריך להיות באורך 2 עד 80 תווים'; end if;
  if coalesce(cardinality(n.sizes), 0) not between 1 and 5 or not n.sizes <@ public.size_order() then raise exception 'צריך לבחור בין מידה אחת ל-5 מידות'; end if;
  if char_length(trim(coalesce(n.city, ''))) < 2 then raise exception 'חסרה עיר'; end if;
  update public.listings set title = trim(n.title), description = coalesce(n.description, ''), category = n.category, sizes = n.sizes,
         color = coalesce(n.color, ''), length = n.length, sleeve = n.sleeve, modest = coalesce(n.modest, false), brand = n.brand,
         condition = n.condition, model_height = n.model_height, bust = n.bust, waist = n.waist, hips = n.hips,
         city = n.city, area_note = n.area_note
   where id = p_listing returning * into n;
  if l.owner_id <> me then
    insert into public.notifications (user_id, kind, title, body, link, meta)
    values (l.owner_id, 'listing_edited', 'הצוות תיקן את הפרטים של "' || n.title || '"', why, '/d/' || l.id,
            jsonb_build_object('dress', n.title, 'reason', why));
  end if;
  perform public.audit('listing.edit', 'listing', p_listing::text, why,
                       jsonb_build_object('title', l.title) || (select jsonb_object_agg(k, was->k) from jsonb_object_keys(ch) k),
                       (select jsonb_object_agg(k, to_jsonb(n)->k) from jsonb_object_keys(ch) k));
end $$;

-- What the team did with a dress, for everyone who takes care of dresses (the full log is only for managers).
create or replace function public.admin_listing_history(p_listing uuid)
returns table (at timestamptz, who text, action text, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager', 'service', 'content']);
  return query select a.at, p.first_name, a.action, a.reason
                 from public.admin_audit a join public.profiles p on p.id = a.actor_id
                where a.target_type = 'listing' and a.target_id = p_listing::text order by a.at desc limit 30;
end $$;

insert into public.email_templates (kind, label, subject, body, button, subject_en, body_en, button_en, subject_fr, body_fr, button_fr) values
  ('listing_fix', 'שמלה הוחזרה לתיקון (נשלח לבעלת השמלה)',
   'צריך לתקן משהו בשמלה {שמלה}',
   'היי {שם}, ביקשנו תיקון קטן בשמלה "{שמלה}", ועד אז היא לא מופיעה בקטלוג.' || chr(10) || 'מה לתקן: {סיבה}' || chr(10) || 'אחרי התיקון לוחצים על ״פרסום״ והשמלה חוזרת מיד לקטלוג.',
   'לתיקון השמלה',
   'Your dress {שמלה} needs a small correction',
   'Hi {שם}, your dress "{שמלה}" needs a small correction, and until then it is not in the catalog.' || chr(10) || 'What to correct: {סיבה}' || chr(10) || 'When you are done, press "Publish" and the dress is back in the catalog right away.',
   'Correct the dress',
   'Votre robe {שמלה} a besoin d''une petite correction',
   'Bonjour {שם}, votre robe « {שמלה} » a besoin d''une petite correction. D''ici là, elle n''apparaît pas dans le catalogue.' || chr(10) || 'À corriger : {סיבה}' || chr(10) || 'Ensuite, appuyez sur « Publier » et la robe revient tout de suite dans le catalogue.',
   'Corriger la robe')
on conflict (kind) do nothing;

revoke execute on function public.guard_listing_fix() from public, anon, authenticated;
revoke execute on function public.admin_set_listing_fix(uuid, boolean, text), public.admin_edit_listing(uuid, jsonb, text),
  public.admin_listing_history(uuid) from public, anon;
grant execute on function public.admin_set_listing_fix(uuid, boolean, text), public.admin_edit_listing(uuid, jsonb, text),
  public.admin_listing_history(uuid) to authenticated;
