-- LiDress migration 8: commitments a user ticks (the owner before publishing a dress, the renter when she
-- sends a request): rentals that came through LiDress are paid only through LiDress.
-- Run after more.sql. Safe to run again.
--
-- THE TEXTS BELOW ARE DRAFTS and are saved with active = false. While no text is active nothing is shown
-- on the site and nothing is required. After Eden says the lawyer approved the wording:
--   update public.commitment_texts set active = true where version = 1;
-- A text that somebody accepted can't be edited: a change of wording is a new version.

-- ================================================================ the texts
create table if not exists public.commitment_texts (
  kind text not null check (kind in ('owner', 'renter')),
  version int not null check (version > 0),
  active boolean not null default false,
  title text not null, body text not null default '', checkbox text not null,
  title_en text, body_en text, checkbox_en text,
  title_fr text, body_fr text, checkbox_fr text,
  created_at timestamptz not null default now(),
  primary key (kind, version)
);
create unique index if not exists commitment_texts_one_active on public.commitment_texts (kind) where active;

-- ================================================================ who accepted what, and when
create table if not exists public.commitments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  version int not null,
  listing_id uuid references public.listings(id) on delete set null,
  listing_title text,               -- stays when the dress is deleted
  lang text not null default 'he' check (lang in ('he', 'en', 'fr')),   -- the language she read it in
  accepted_at timestamptz not null default now(),
  foreign key (kind, version) references public.commitment_texts (kind, version),
  unique (user_id, kind, version, listing_id)
);
create index if not exists commitments_listing_idx on public.commitments (listing_id);

alter table public.commitment_texts enable row level security;
alter table public.commitments enable row level security;
drop policy if exists "read active or accepted texts" on public.commitment_texts;
create policy "read active or accepted texts" on public.commitment_texts for select
  using (active or public.is_staff()
         or exists (select 1 from public.commitments c where c.user_id = auth.uid()
                     and c.kind = commitment_texts.kind and c.version = commitment_texts.version));
drop policy if exists "read own commitments" on public.commitments;
create policy "read own commitments" on public.commitments for select
  using (user_id = auth.uid() or public.is_staff());
revoke all on public.commitment_texts, public.commitments from anon, authenticated;
grant select on public.commitment_texts, public.commitments to authenticated;   -- written only by accept_commitment

-- The wording somebody accepted is the evidence: it can't change afterwards.
create or replace function public.guard_commitment_text() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (to_jsonb(new) - 'active') is distinct from (to_jsonb(old) - 'active')
     and exists (select 1 from public.commitments c where c.kind = old.kind and c.version = old.version) then
    raise exception 'הנוסח הזה כבר אושר על ידי משתמשות. צריך ליצור גרסה חדשה';
  end if;
  return new;
end $$;
drop trigger if exists commitment_texts_guard on public.commitment_texts;
create trigger commitment_texts_guard before update on public.commitment_texts
  for each row execute function public.guard_commitment_text();

-- ================================================================ accepting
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
  if l.id is null or (p_kind = 'owner') <> (l.owner_id = uid) or (p_kind = 'renter' and l.status <> 'active') then
    raise exception 'השמלה לא נמצאה';
  end if;
  insert into public.commitments (user_id, kind, version, listing_id, listing_title, lang)
  values (uid, p_kind, p_version, l.id, l.title, case when p_lang in ('en', 'fr') then p_lang else 'he' end)
  on conflict (user_id, kind, version, listing_id) do nothing;
  select accepted_at into at from public.commitments
   where user_id = uid and kind = p_kind and version = p_version and listing_id = l.id;
  return at;
end $$;
revoke execute on function public.accept_commitment(text, int, uuid, text) from public, anon;
grant execute on function public.accept_commitment(text, int, uuid, text) to authenticated;

-- ================================================================ enforced in the database, not only on the page
create or replace function public.require_commitment(p_kind text, p_user uuid, p_listing uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.commitment_texts x where x.kind = p_kind and x.active
     and not exists (select 1 from public.commitments c where c.user_id = p_user and c.listing_id = p_listing
                      and c.kind = x.kind and c.version = x.version));
$$;
revoke execute on function public.require_commitment(text, uuid, uuid) from public, anon, authenticated;

-- Becoming active (first publication or back from pause) needs the owner's commitment for this dress.
-- A dress that was already active when a text is switched on stays active.
create or replace function public.guard_listing_commitment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') and auth.uid() = new.owner_id
     and not public.require_commitment('owner', new.owner_id, new.id) then
    raise exception 'לפני הפרסום צריך לאשר את ההתחייבות לתשלום דרך LiDress, בשלב האחרון של עריכת השמלה';
  end if;
  return new;
end $$;
drop trigger if exists listings_guard_commitment on public.listings;
create trigger listings_guard_commitment before insert or update of status on public.listings
  for each row execute function public.guard_listing_commitment();

create or replace function public.guard_rental_commitment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.require_commitment('renter', new.renter_id, new.listing_id) then
    raise exception 'לפני שליחת הבקשה צריך לאשר את ההתחייבות לתשלום דרך LiDress. רענני את העמוד ונסי שוב';
  end if;
  return new;
end $$;
drop trigger if exists rentals_guard_commitment on public.rentals;
create trigger rentals_guard_commitment before insert on public.rentals
  for each row execute function public.guard_rental_commitment();

-- ================================================================ version 1 (DRAFT, not active)
-- body: one clause per line, "heading: text".
insert into public.commitment_texts (kind, version, title, body, checkbox, title_en, body_en, checkbox_en, title_fr, body_fr, checkbox_fr)
values ('owner', 1,
'התחייבות לתשלום דרך LiDress',
'מה אני מתחייבת: כל השכרה של שמלה לשוכרת שהגיעה אליי דרך LiDress תוזמן ותשולם רק דרך LiDress. לא אציע, לא אבקש ולא אקבל עליה תשלום מחוץ לאתר, למשל במזומן, בביט או בהעברה בנקאית.
מי נחשבת שוכרת שהגיעה דרך LiDress: מי ששלחה לי דרך האתר בקשת השכרה או הודעה, או מי שאני יודעת שמצאה אותי בעקבות שמלה שפרסמתי כאן.
לכמה זמן: ההתחייבות חלה גם על השכרות נוספות לאותה שוכרת, במשך 12 חודשים מהפנייה האחרונה שלה אליי דרך האתר.
מה נשאר מותר לי: לפרסם ולהשכיר את השמלות שלי גם במקומות אחרים, לנשים שלא הגיעו אליי דרך LiDress. ההתחייבות לא חלה על מי שכבר שכרה ממני לפני שפנתה אליי דרך האתר.
אם אפר את ההתחייבות: אשלם ל-LiDress פיצוי מוסכם בגובה העמלה שהייתה משולמת על אותה השכרה אילו נעשתה דרך האתר. כיום העמלה היא 18% מדמי ההשכרה, בלי הפיקדון.
הסרת שמלות והשעיה: אם יש חשד סביר להפרה, LiDress תודיע לי ותיתן לי 3 ימי עסקים להגיב. אם יתברר שהפרתי, היא תוכל להסיר את השמלות שלי או להשעות את החשבון. הזמנות שכבר שולמו דרך האתר ימשיכו כרגיל.
אם יש תקלה בתשלום: אפנה לתמיכה של LiDress ואפעל לפי ההנחיות שאקבל, וזה לא ייחשב הפרה.',
'קראתי ואני מתחייבת: השכרות לשוכרות שהגיעו אליי דרך LiDress ישולמו רק דרך האתר. אם אפר זאת, אשלם פיצוי בגובה העמלה על אותה השכרה.',
'Commitment to payment through LiDress',
'What I commit to: Every rental of a dress to a renter who came to me through LiDress will be booked and paid only through LiDress. I will not offer, ask for or accept payment for it outside the site, for example in cash, by Bit or by bank transfer.
Who counts as a renter who came through LiDress: Anyone who sent me a rental request or a message through the site, or who I know found me because of a dress I listed here.
For how long: The commitment also covers further rentals to the same renter, for 12 months from the last time she contacted me through the site.
What I can still do: List and rent out my dresses elsewhere, to women who did not come to me through LiDress. The commitment does not cover anyone who had already rented from me before she contacted me through the site.
If I break the commitment: I will pay LiDress agreed compensation equal to the commission that would have been paid on that rental had it been made through the site. The commission is currently 18% of the rental price, not including the deposit.
Removing dresses and suspension: If there is a reasonable suspicion of a breach, LiDress will notify me and give me 3 business days to respond. If it turns out that I broke the commitment, it may remove my dresses or suspend my account. Bookings already paid through the site will go ahead as usual.
If there is a payment problem: I will contact LiDress support and follow the instructions I receive, and this will not count as a breach.',
'I have read this and I commit: rentals to renters who came to me through LiDress will be paid only through the site. If I break this, I will pay compensation equal to the commission on that rental.',
'Engagement de paiement via LiDress',
'Ce à quoi je m''engage : Toute location d''une robe à une locataire venue à moi via LiDress sera réservée et payée uniquement via LiDress. Je ne proposerai, ne demanderai et n''accepterai aucun paiement en dehors du site, par exemple en espèces, par Bit ou par virement bancaire.
Qui est une locataire venue via LiDress : Toute personne qui m''a envoyé une demande de location ou un message via le site, ou dont je sais qu''elle m''a trouvée grâce à une robe que j''ai publiée ici.
Pendant combien de temps : L''engagement couvre aussi les locations suivantes à la même locataire, pendant 12 mois à compter de son dernier contact avec moi via le site.
Ce que je peux toujours faire : Publier et louer mes robes ailleurs, à des femmes qui ne sont pas venues à moi via LiDress. L''engagement ne concerne pas celles qui avaient déjà loué chez moi avant de me contacter via le site.
Si je ne respecte pas l''engagement : Je paierai à LiDress une indemnité convenue égale à la commission qui aurait été versée pour cette location si elle avait été faite via le site. La commission est actuellement de 18 % du prix de la location, hors caution.
Retrait des robes et suspension : En cas de soupçon raisonnable de manquement, LiDress m''en informera et me laissera 3 jours ouvrés pour répondre. S''il s''avère que je n''ai pas respecté l''engagement, LiDress pourra retirer mes robes ou suspendre mon compte. Les réservations déjà payées via le site se poursuivront normalement.
En cas de problème de paiement : Je contacterai l''assistance de LiDress et suivrai ses instructions, et cela ne sera pas considéré comme un manquement.',
'J''ai lu et je m''engage : les locations aux locataires venues à moi via LiDress seront payées uniquement via le site. Sinon, je paierai une indemnité égale à la commission sur cette location.'),
('renter', 1,
'תשלום דרך LiDress', '',
'אני מתחייבת לשלם על ההשכרה הזאת, ועל השכרות נוספות מאותה משכירה ב-12 החודשים הקרובים, רק דרך LiDress ולא ישירות למשכירה.',
'Payment through LiDress', '',
'I commit to paying for this rental, and for any further rentals from the same owner in the next 12 months, only through LiDress and not directly to the owner.',
'Paiement via LiDress', '',
'Je m''engage à payer cette location, ainsi que toute autre location auprès de la même propriétaire au cours des 12 prochains mois, uniquement via LiDress et non directement à la propriétaire.')
on conflict (kind, version) do update set
  title = excluded.title, body = excluded.body, checkbox = excluded.checkbox,
  title_en = excluded.title_en, body_en = excluded.body_en, checkbox_en = excluded.checkbox_en,
  title_fr = excluded.title_fr, body_fr = excluded.body_fr, checkbox_fr = excluded.checkbox_fr
  where not commitment_texts.active;   -- a draft follows this file; a text in use doesn't change
