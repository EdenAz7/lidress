# LiDress – working notes for Claude

(מסמך עבודה טכני ל-Claude. ההוראות הכלליות נמצאות בהוראות הפרויקט ב-Claude, וב-README.md.)

Read this file and README.md at the start of every task. Update this file when a fact here changes
(a new migration, a new tool, a new decision, a new gotcha).

## 1. What it is
LiDress Showroom: peer-to-peer rental of event dresses in Israel. Owners list dresses, renters request
dates, the owner approves, the renter pays, they meet for the handover, the renter returns, the owner
confirms. Site: https://li-dress.com (GitHub Pages, behind an "under construction" gate with an access code).
Owner of the project: Eden Azulay (the only one who sends tasks). He reads Hebrew; answer him in Hebrew,
in the masculine. The site speaks to its users in the feminine.

## 2. Stack and layout
- React 18 + Vite 5 + react-router-dom 6 (BrowserRouter, base '/'), @supabase/supabase-js 2. No TypeScript.
- `src/config.js`: SUPABASE_URL, SUPABASE_KEY (publishable key, not a secret), GOOGLE_LOGIN (true), GOOGLE_CLIENT_ID, GA_ID (see 5c),
  SUPPORT_EMAIL, CONTACT_EMAIL, INSTAGRAM_URL, TIKTOK_URL, FACEBOOK_URL (empty = icon with "בקרוב", no link). tools/deploy.sh refuses to run if it doesn't point at the live project.
- `src/main.jsx` only starts: styles, `loadLang()` (downloads the one dictionary in use), then `src/App.jsx` (routes).
  Book, Rental, Editor, OwnerCalendar and the admin load on their own through `lazyPage()`, which reloads once if
  the file is gone after a new deploy.
- Shared behavior to reuse: `useDialog(ref, onClose)` (focus, Tab, Escape) for every window, or simply `Sheet`,
  `Confirm`, `PhotoView` from ui.jsx; `Gallery` for the photos of a dress (dress page and the preview while publishing); `useTitle()` + the TITLES list in PageFrame.jsx (every new route needs a name
  there); `ErrorBoundary`; `compressImage()` / `openImage()` in api.js (refuse a file that can't be read or isn't a photo, and say which); `lib/draft.js` (the
  new-dress form with its photos is kept on the device in IndexedDB until it is saved).
- Photos: a phone lets the site read a chosen file only for a while. Eden met it on 28.12.2026 (Android, "לא הצלחנו לפתוח את התמונה"
  on the last step of publishing). So a form that is sent later calls `compressImage()` the moment she chooses the photo and
  keeps only that small copy; never keep the File itself. A photo that can't be opened is in the error log as "Photo not opened: <reason>".
  Test: `UITEST_ONLY=photos` (UITEST_PHOTOS='phone he' | 'desktop he' | 'phone en' | 'phone fr' runs one round).
- A new dress is saved as a draft first and becomes active only after its photos, blocks and commitment are in.
- localStorage: lidress_gate_ok = the last gate check let her in, so the site opens at once and is checked again in
  the background; lidress_tour = the guided tour was seen on this device (an account remembers it too, see below).
- Addresses are clean (li-dress.com/how). The old `/#/how` form is in emails, push notices and saved links, and the
  Edge Functions still send it: App.jsx (OldLinks, start) opens the same page. Keep that forever.
- Guided tour: `src/components/Tour.jsx`. STOPS lists every stop (page, CSS selector of the button to light, title,
  text). A stop whose button isn't on the page is passed over, so renaming a class or moving a button silently drops
  its stop: after changing the home page, catalog, Swipe, personal page or menus run `UITEST_ONLY=tour` and compare the
  number of stops (phone 16, signed in 17, desktop 15). `html.touring` is on meanwhile (page views aren't counted, the
  cookie question waits). It starts by itself once: on the device without an account; with an account once in all, saved in
  the user's own metadata (`auth.updateUser({ data: { tour_seen: true } })`, so no table or migration). Device and account
  teach each other, and before showing it to a signed-in woman the server is asked, because her session may be an hour old.
- Filters (Filters.jsx, the catalog and Swipe): every filter that is a list takes any number of values (Eden, 2026-12-27).
  Within a filter one match is enough, between filters all must match. In the address the values are joined with commas,
  so a value may never contain one; links with a single value still work. `fetchListings()` takes one value or a list.
- Swipe (Swipe.jsx): saving moves on at once and the server is told meanwhile; a dress that wasn't saved comes back at the end.
  "להתחיל מחדש" shows the dresses that are already loaded, without a reload, and is hidden when everything left is saved. Eden asked for a
  circle with "נטען" from the moment of the press (2026-12-28): it stays 0.4 seconds, also when all is ready. The same circle stands in
  the place of a photo that isn't here yet; the next three photos are brought ahead of time.
- Dress page (Eden, 2026-12-29, after nemyz.com): the explanations are lines that open on a tap (`Fold` in ListingDetails.jsx). What she has to
  know (deposit, late price, try-on, city) stands in the title of each line, so it is read without opening: keep it that way. "איך את מוגנת" says
  only what the site already does; a new promise there is a legal text. Under it a row that shares the dress (ShareRow.jsx: WhatsApp and copy
  link), and at the bottom two rows (MoreDresses.jsx): more of the same owner's dresses, and similar ones (same event type and one of the sizes, other owners).
  They stand outside `.listing-cols`, or the photo that stays in its place on a computer covers them. `ShareCloset` = one link to all her dresses
  (/u/<id>), in her closet and right after publishing (`state.published`). Test: UITEST_ONLY=dress.
- "הכול בכפוף לתקנון האתר" (Eden, 2026-12-29): `TermsNote.jsx` stands under every text that tells the rules of a rental (dress page, /how, /faq, /cancel,
  the pages for searches, before paying). A new page like that needs it too. The request form and the sign-up have their own box with the terms.
- Page files, Google and AI engines: see section 5b. `index.html` is only the mold; its `<!--page-->` part is rewritten.
- `src/pages/*` public pages; `src/pages/admin/*` the admin (Hebrew only, `dir="rtl"`); `src/components/*`;
  `src/lib/*` (supabase, auth, api, format, notifications, push, install, i18n, admin).
- `public/sw.js` service worker (network-first cache + push handlers), `public/manifest.webmanifest`, `public/CNAME`.
- `src/styles.css` (site), `src/admin.css` (admin). Use logical CSS properties (inset-inline-start/end,
  margin-inline…) so English/French (LTR) work; `[dir="ltr"]` overrides sit at the end of styles.css.

## 3. Database (Supabase project "lidress", ref tbqlrlnftwwufwmdmybt)
- Migrations in `supabase/`, run in the order of `supabase/migrations.txt`. Every file must be safe to run
  again (create or replace, if not exists, drop … if exists then create). Add new work as a NEW file and
  list it in migrations.txt and in README.md.
- Each migration has a self-test `supabase/selftest_<name>.sql`: one DO block that creates users in
  auth.users, switches role (`set local role authenticated`/`anon`), sets `request.jwt.claims`, checks
  through the real permissions, and ALWAYS ends with `raise exception 'SELFTEST <NAME> OK: …'` so everything
  rolls back. Failures raise 'FAIL: …'.
- Security model: RLS on every table; writes that need rules go through `security definer` functions with
  `set search_path = public`; the auto-grant option is OFF, so every new table/function needs explicit
  `revoke … from public, anon` / `grant … to authenticated` (and `to service_role` for what Edge Functions
  read). Staff roles in profile_private.staff_role: manager / service / finance / content;
  `public.require_staff(array[...])`, `public.is_staff(...)`, `public.audit(action, type, id, reason, before, after)`.
- Key tables: profiles, profile_private (phone, lang, staff_role, terms…), listings (+listing_images, sizes
  text[]), rentals (snapshot jsonb keeps the terms; listing_id is nullable, on delete set null), messages
  (body or image_path), notifications (meta jsonb, emailed_at, pushed_at), rental_events, reviews,
  rental_photos, rental_secrets (handover code), reports, support_tickets, push_subscriptions, push_keys,
  chat_reads, email_templates (he + _en/_fr columns), site_settings (maintenance, preview_code, banner),
  admin_audit (append-only), commitment_texts (versioned wording, he/en/fr) + commitments (who accepted
  which version, for which dress, when), rental_meetings (one row per stage: fitting / handover / return; see meeting_chat.sql; suggest_meeting, set_meeting_place,
  confirm_meeting), rental_disputes (what was reported; open_dispute), rental_reminders (what was already sent).
- launch.sql: client_errors (errors on the site, equal ones counted together, no user id; written by
  log_client_error, read in the admin screen "תקלות באתר" → admin_errors / admin_error_fixed; src/lib/errors.js
  sends them), marketing_consents (every yes/no with its time, written by a trigger on
  profile_private.marketing_opt_in) and profile_private.marketing_token for the personal unsubscribe link
  `/unsubscribe/<token>` (every marketing message must carry it; the manager exports the list in "משתמשות"),
  listings.min_days / max_days (business days, checked by a trigger on rentals), listing_images.thumb_url (800px
  copy for lists; null = use url), support_tickets.image_path / rental_id (attach_to_ticket, private bucket support-images).
- Hourly job: pg_cron `lidress-hourly` runs `run_hourly()`: expires old requests, and between 9:00 and 21:00
  Israel time sends reminders (`send_reminders()`: reply, pay, pickup, return, late). Reminders are normal
  notifications, so they also go out by email and push. See `select * from cron.job_run_details`.
- Notification settings: profile_private.email_off / push_off hold groups (requests, rentals, chat, reminders,
  reviews). `notif_group(kind)` maps a kind to its group; a kind without a group is always sent (cancelled,
  late, disputed, staff, listing_deleted). A new kind needs a decision there too.
- `mask_contact(text)` hides phones, emails, links and @names in chat, in the request note and (quality.sql) in the
  public texts of a dress. Numbers with dots, brackets or spaces count; dates and body measurements don't.
  `has_contact(text)` says yes/no, so the publish form can explain it before saving.
- quality.sql: what the QA of 2026-12-23 found. Triggers listings_clean / profiles_clean (contact details, lengths,
  created_at can't be changed by an owner), storage policy "listing photos: owner reads" (without it a delete of a
  photo file silently did nothing), and admin_email_log (it always failed on an ambiguous column name).
- polish.sql: a rental of Friday and Saturday only counts as one business day (guard_rental_length; business_days()
  itself still says 0, and Book.jsx does the same), and the banner's words in English and French (site_settings.banner_en /
  banner_fr, admin_set_banner_texts; empty = the Hebrew words).
- contact.sql: the kinds of the contact form (question, partner, press, supplier, general) in support_tickets.category
  and submit_support_ticket. The same list is in Support.jsx, lib/admin.js (CONTACT_KINDS) and send-email.
- start_day.sql: from the first day of the rental (Israel time) the two sides can't cancel a paid booking (trigger
  rentals_cancel_day); they mark the handover or report a problem, and the team can still cancel. `notHandedOver()` in
  format.js is the same rule on the site. The admin counts these bookings on the dashboard and lists them in
  "הזמנות" → "התחילו ולא סומנו כנמסרו" (/admin/rentals?status=stuck).
- lateness.sql: `gap_days()` = 2 business days stay free between two bookings of a dress, for every dress. rentals.hold is
  the rental and the free days AFTER it (`gap_end`), and `listing_is_free` / `busy_ranges` follow it; days an owner blocks
  are exactly those days, with no gap. `rental_back_day()` = when the dress is really back (a dress still out counts as back
  today at the earliest). listings.buffer_days is not read any more. listings.late_fee is not read any more either (since
  one_price.sql; the saved prices stay in it). A booking keeps its price for a late BUSINESS day in snapshot.late_fee. rental_delays + delay_dates / request_delay / answer_delay: the renter asks while the
  booking is handed_over, up to a week and never into the next booking or its gap, 5 requests at most; approval moves
  end_date, days and hold; no answer = `unanswered` (expire_stale) = not approved. Its three notice kinds have no group.
- questions.sql: a question to the owner before any booking. questions (one per woman and dress; it stays when the dress is
  deleted) + question_messages, written only by ask_question / answer_question; contact details are always hidden, because
  nothing was paid. Page `/q/:id` (Question.jsx), in the list of chats through my_questions(), notice and email kind
  `question` (group requests, one until she reads it). The service team reads them in the admin (`/admin/questions`), and can't write there.
  Trying a dress on: listings.try_on (the owner marks it in the form) and rental_meetings.stage 'fitting': only while the
  booking is paid and before its first day; the owner may offer it also when it isn't marked.
- trial.sql: Eden's decisions of 2026-12-27. It holds the newest rental_action (the newest request_rental is in late_cap.sql). A booking may start today;
  the owner has 48 hours, and both answering and paying end at 23:59 of the start day at the latest (start_day_end). The
  notice of a request comes from notify_request (its own trigger) and names the exact time (meta.until). The highest price
  for an event is 1,500. The form also asks for 2 photos before publishing (Editor.jsx only, not the database).
- two_step.sql: the second step of the staff sign-in, in the database (own TOTP, not Supabase MFA: that one can't lock after
  wrong codes on this plan and has no backup codes). is_staff() is false until this sign-in (JWT session_id, in
  staff_sessions, 7 days) passed it, so every admin function, policy and file rule closes together; a new admin function only
  has to call require_staff() / is_staff() as before. staff_role() alone is not a permission. Off for each one until she
  turns it on at /admin/security; site_settings.two_step_required makes it a must and only a manager who uses it can set it.
  Every 5 wrong codes lock it (15 minutes, an hour, then a day), backup codes work also then. Wrong passwords are limited only by Supabase's
  own limits. Nobody can get in: the SQL line at the top of the file (it deletes a row, so ask Eden). Never scan, type or read a code for Eden.
  A self-test that acts as staff first sets two_step_required to false (see the first step in selftest_admin.sql).
- corrections.sql: admin_set_listing_fix sends a dress back (paused + fix_at, fix_reason; notice and email `listing_fix`); when the owner
  publishes it again the trigger clears that and sets fixed_at. Nothing waits for approval (Eden's decision). admin_edit_listing changes only
  what describes the dress; price, deposit, days, cleaning, late price and photos stay the owner's (my choice, told to Eden).
- categories.sql: site_settings.banner_from / banner_to (Israeli days, both included; site_banner() is empty outside them; the admin reads
  admin_banner()). categories = the event types: `key` never changes (listings.category, ?cat= links, the pages for Google), `name`, name_en,
  name_fr are shown. On the site use useCategories() / typeName(key) from src/lib/categories.js, not CATEGORIES of format.js (the
  first list before the answer arrives, and the pages for Google in tools/seo). The first four can be hidden, not deleted. The home page shows the first 5.
  The guided tour still names the first four in its text.
- meeting_chat.sql (Eden, 2026-12-28): the handover, the return and the try-on are set in the chat of the booking. It holds the newest
  notify_meeting, propose_meeting (only for pages from before) and confirm_meeting. It is only an option: nothing may wait for a meeting, and only a day is asked for
  (rental_meetings.day_only; `at` is then noon). place null = at the owner's home, in the city of the dress; only she writes another. Each step is
  also a message (kind 'meeting', facts in messages.meeting, written only by the functions), drawn as a card by MeetingCard in
  Meetings.jsx; the last card of a stage has the buttons. Its notice is kind 'meeting', so these messages don't send a 'chat' notice too:
  running features.sql again brings the old trigger back, so run meeting_chat.sql after it.
- one_price.sql (Eden, 2026-12-28): a late business day costs the same as an extra one, so there is one field in the form
  (listings.price_extra_day; 0 or empty = lateness costs nothing) and `dressLateFee()` in format.js; `lateFee(snapshot)` is the price of a
  booking. When a dress comes back late its owner chooses while she confirms the return: confirm_return(p_id, p_waive) →
  rentals.late_waived (LateReturnSheet in RentalProblems.jsx; both sides and the admin see it). null = nothing to choose, or a dispute
  the team closed.
  `late_owed()` / `lateOwed()` = the amount, up to the deposit.
- late_default.sql (Eden, 2026-12-28): no choice within her 48 hours = the late days are owed. The trigger rentals_late_default sets
  late_waived = false when a rental that came back late ends without a waiver. Rentals that ended before it stay null.
- late_cap.sql (Eden, 2026-12-28): a late day costs at most 30% of the price for an event (`late_day_price()`, and `LATE_MAX_PERCENT` in
  format.js: change both together). An extra day booked in advance has no such limit. Show the late price only through `dressLateFee(l)`,
  never price_extra_day. Bookings from before keep their price.
- legal.sql (2026-12-28, before the opening): the legal corrections that don't need real payments. It holds the newest
  handle_new_user, complete_profile (p_adult, p_marketing_version), accept_commitment, guard_listing_commitment, admin_marketing_list and
  submit_support_ticket (kinds 'cancel' and 'photo' too: the list is also in Support.jsx, lib/admin.js and send-email).
  - commitment_texts has a third kind, 'photos', ticked by the owner before publishing, like 'owner'. The publish form shows every active text.
  - profile_private.adult_at = when she confirmed 18+; empty for accounts from before. marketing_version 1 = the old consent (email and SMS
    only), 2 = also WhatsApp and phone notifications: never send those two to version 1. The wording is in src/lib/marketing.js.
  - listings.dress_value, promo_ok (may LiDress show the photos in its ads) and listing_images.alt are optional.
  - rentals.snapshot keeps try_on and dress_value as they were when the booking was made; older bookings don't have them.
  - `REFUND_DAYS` (2 business days) and `PAY_NOT_YET` are in format.js. What still waits for an answer is in the project's memory, not here:
    this repository is public, so nothing from the lawyer's letters goes into it.
  - No limit on the number of active dresses (Eden, 2026-12-28). Private owners only.
  Test: UITEST_ONLY=legal.
- Storage buckets: listing-images (public), rental-photos (private), chat-images (private), site-assets.
- Local test: `cd tools/dbtest && npm install && node run.mjs` (PGlite + tools/dbtest/stub.sql). Must print
  PASS for every self-test before anything goes live.

### Running SQL on the live database (no connector has access to this project)
The Supabase connector in Claude is linked to Eden's OTHER account and gets "permission denied" here.
Use the Supabase dashboard in Eden's Chrome (Claude in Chrome):
1. Push the SQL file to GitHub first.
2. Open https://supabase.com/dashboard/project/tbqlrlnftwwufwmdmybt/sql/new
3. In the page: `const r = await fetch('https://raw.githubusercontent.com/EdenAz7/lidress/<commit>/supabase/<file>.sql');
   window.monaco.editor.getModels()[0].setValue(await r.text())`, then click "Run".
4. A "Potential issue detected / destructive operations" dialog appears for any DROP: it is fine to confirm
   when the drops are of policies/constraints/triggers/functions that the same file re-creates. If the file
   deletes data (DELETE, TRUNCATE, DROP TABLE, DROP COLUMN), ask Eden first.
5. Read the result from the page text ("Success. No rows returned" or "Failed to run sql query: ERROR: …").
   Self-tests show their OK message as an error – that is the pass.
6. Leaving the editor with text in it triggers a "Leave site?" dialog: navigate with force.
7. Run ALL self-tests on the live database after any migration (selftest.sql, selftest_admin.sql,
   selftest_features.sql, selftest_more.sql, selftest_extras.sql, selftest_commitments.sql, selftest_launch.sql, selftest_quality.sql, selftest_polish.sql, selftest_contact.sql, selftest_start_day.sql, selftest_lateness.sql, selftest_questions.sql, selftest_trial.sql, selftest_two_step.sql, selftest_corrections.sql, selftest_categories.sql, selftest_one_price.sql, selftest_late_cap.sql, selftest_meeting_chat.sql, selftest_legal.sql, selftest_late_default.sql, and newer ones). Note: the admin self-test's comment line also
   contains its OK text; read the "Failed to run sql query" line.

## 4. Edge Functions (deployed from the dashboard)
- `send-email`: emails through Resend, each address with its own work (section 8). Secret RESEND_API_KEY (set in Supabase).
  Called by the database with {"id": notification id} (kinds that have an enabled email_templates row) or
  {"ticket": id}. Picks the template in the user's language (profile_private.lang). Verify JWT: OFF.
- `send-push`: Web Push. {"action":"key"} returns the public VAPID key (creates the key pair on first use in
  push_keys); {"id": notification id} pushes to the user's devices, in her language. Verify JWT: OFF.
- Update an existing function: Edge Functions → the function → Code → set the editor (monaco) to the file
  fetched from raw.githubusercontent.com at a commit → "Deploy updates" → confirm. Close Supabase popups
  first (they can cover the button).
- New function: /functions/new → editor → name field at the bottom → "Deploy function" → then Settings →
  turn OFF "Verify JWT" if the database or the site calls it without a user token → Save.
- Test: fetch the function URL from the page (CORS allows it).

## 5. Publishing the site
`bash tools/deploy.sh "<message>"` from the repo root: builds, commits and pushes main, publishes dist/ to
gh-pages (keeps the old preview/ folder there), and checks that gh-pages serves the new build.
Git identity: EdenAz7 <EdenAz7@users.noreply.github.com>. A "push negotiation failed" warning is harmless.
Domain: li-dress.com at GoDaddy (A records to GitHub Pages, CNAME www → edenaz7.github.io), HTTPS enforced.

## 5b. Google and AI engines (SEO)
- GitHub Pages has only files, so every address Google should know needs one: `tools/seo/render.mjs` draws the fixed
  pages with React after the build (into seo.json), and `tools/seo/pages.mjs` writes an HTML file per page and per
  dress (title, description, canonical, share picture, schema.org facts, the content itself), sitemap.xml, robots.txt,
  llms.txt and 404.html (the site itself, for every other address). Many AI engines don't run scripts, so the content
  must be in the file. Look at a file with scripts off to see what they see.
- `.github/workflows/pages.yml` runs pages.mjs on gh-pages every half hour: new dresses get a page, hidden or deleted
  ones lose it (404). Each owner of a public dress also gets /u/<id>.html (her first name and a picture, noindex), so that a closet
  she shares has a preview in WhatsApp. It never builds the site. After a push it asks GitHub to publish (a workflow's push doesn't
  publish by itself) and tells Bing through IndexNow (the key file is public/<key>.txt; it is not a secret).
- Closed site (site_gate says maintenance), Eden's choice of 2026-12-24: the 12 general pages (`soon: true` in
  `src/lib/seo.js`: home, /how, /faq, /rent/…, /lend) are in Google already, with the site map and llms.txt. A visitor
  gets the "under construction" card and the page's texts under it (`src/components/ClosedInfo.jsx`), and the file holds
  exactly the same words: showing Google something else is against its rules. Their descriptions start with "נפתח בקרוב.".
  No dress, price or photo is public before the opening, and every other page is noindex and empty.
  Opening the site in the admin is enough: the next run fills everything. Nothing to deploy. GitHub skips most of the
  half-hourly runs (on 12/2026 there were about five a day), so on opening day run the workflow by hand.
  `data-site="open"` or `"closed"` on <html> tells SiteGate what to show at once, before the server answers.
- After a deploy that changes what Google should read, run the workflow by hand with `announce`: it sends the whole site
  map to Bing and its partners (IndexNow). A run that finds nothing new tells nobody.
- Google Search Console: the property https://li-dress.com/ is in Eden's own Google account, and
  public/google04f540404f012e5c.html proves the ownership (not a secret). Deleting that file ends the access.
- Supabase can't be reached from Claude's cloud computer, so deploy.sh uses what the live site knew last
  (seo-state.json on gh-pages) and the next run of the workflow corrects it.
- Names and descriptions: `src/lib/seo.js` (a new public page needs a line there; other routes go in TITLES). The
  pages for searches (/rent/…, /lend): `src/lib/landing.js`, chosen from Eden's Google keyword file (12/2026).
  Don't add a page per color or city: Google treats many near-identical pages as spam. No prom page: the site is 18+.
- /terms and /accessibility are noindex until their final text is in: then remove `noindex` in seo.js.
- `pageData()` gives a page the dresses already written in its file, so there is no spinner on the first page.

## 5c. Visitor numbers (Google Analytics)
- Eden chose Google Analytics on 2026-12-22 (account and property "LiDress" in Eden's own Google account). `GA_ID` in
  src/config.js is its measurement ID, not a secret. Empty = off: no question about cookies and nothing is loaded.
- `src/lib/analytics.js` loads Google's script only after she agrees (CookieNotice.jsx; the answer is kept on the
  device and can be changed in the footer). It counts page views only. The "under construction" screen asks and counts
  too, and there the page names start with "בשיפוצים", so the two can be told apart. Ids of orders and people, unsubscribe codes, the
  admin and searches are never sent: `cleanPath()` decides, so a new private address must be added there.
- In `load()` every `set` must come before `gtag('js')`. Until 2026-12-25 they came after it, so Google's script also
  counted the first page of every visit by itself: views from 22 to 25/12/2026 are too high (visitors are right). The
  sign of it in the page report: names that end with "· LiDress", which our code never sends.
- In Google's settings of the data stream "Enhanced measurement" must stay off: it would count each page twice and
  send the full addresses by itself.
- The privacy text has to mention it before the opening (the lawyer's draft, chapters 5 and 8).

## 6. Languages (he / en / fr)
- Write texts in Hebrew in the code, wrapped in `t()` from `src/lib/i18n.js`:
  `t('טקסט')`, `t('שלום {name}', { name })`, `t('{0} אישרה', [name])`.
- Add every new text to BOTH `src/i18n/en.json` and `src/i18n/fr.json` (key = the Hebrew text).
  Check with `cd tools/i18n && npm install && node collect.mjs` → must say "missing a translation: 0"
  (writes tools/i18n/missing.json otherwise). `node wrap.mjs --write <files>` wraps bare Hebrew in t().
- Texts kept in a variable and shown with t(variable) are not found by collect.mjs: add the file to its
  list (HowItWorks.jsx, Support.jsx, A11yMenu.jsx are there now).
- Data values stay Hebrew in the database (event types, sizes, lengths, colors, sleeves, conditions,
  cities): never translate the value; display with `t(value)`. Cities are not translated.
- Changing language stores it (localStorage lidress_lang + set_my_lang) and reloads the page, so t() at
  module level is fine. Dates/money use `locale` from i18n.js. The admin stays Hebrew.
- Server error messages (raise exception '…') pass through t() in errorText: add new messages to the
  dictionaries too (collect.mjs picks up those without %).
- Notifications are saved in Hebrew; in en/fr the site rebuilds them from notifications.meta
  (src/lib/notifications.jsx TEXT) and send-push has the same table. A new notification kind needs both.

- A Hebrew letter joined to a name (ל, מ, ב…) takes a hyphen before Latin letters: "ל-David", but "לדנה". `t('… ל{0}', [name])` does it by
  itself; when the name stands outside t(), use `joined(before, name)` from i18n.js. The list of notices fixes what the database wrote
  (notifText). Emails and phone notices in Hebrew still go out without it ("הודעה חדשה מDavid"): the words are joined in notify_message.

## 7. Testing in the browser
- Simulated server (no real data): `bash tools/uitest/build_mock.sh` then `python3 tools/uitest/mock_site.py`.
  Extend handle() with what the feature reads, add checks and screenshots (saved in /tmp/uitest). Look at
  the screenshots (/tmp/mockdist_open is the site once it is open, from tools/uitest/open.json.
  UITEST_ONLY=dress | signup | google | commit | launch | launchdb | quality | gallery | swipe | filters | lateness | questions | trial | meeting | photos | whatsapp | rating | legal | admin2 (UITEST_SIZE=390 or 1366: one screen) | seo | cookies | tour | pages runs one part (UITEST_TOUR=phone: one walk of the tour; UITEST_LATE=he | dt | en | fr | owner: one round of lateness). Run the parts side by side, each with
  its own UITEST_PORT and UITEST_OUT, instead of one long run; phone 390×844 and desktop 1366×860, Hebrew and English).
- Live site: it is behind the access code. Never type the code yourself; ask Eden to type it on the page in
  Chrome, then check. After testing in English, switch the browser back to Hebrew.
- Don't submit forms on the live site that send real emails or notifications unless Eden asked.

## 8. Decisions that override the spec (LiDress_Master_v3.1)
- Swipe: left (toward the heart) saves, right skips.
- Event types: ערב, כלה, בת מצווה, שושבינה (Eden added שושבינה).
- A dress can have up to 5 sizes. Sample dresses were removed.
- What the price covers (Eden, 2027-01-01): "for 5 business days", or 7 when the renter cleans, and what every further day costs are
  written by `PriceDays.jsx` in the same words in the form, on the dress page and before a request. The question who cleans comes first in
  the price step, because it decides 5 or 7. The longest rental is 14 calendar days = 10 business days (`MOST_BUSINESS_DAYS`), so never
  show 12. The owner has to write the extra-day price (Eden, 2027-01-01):
  0 = extra days and lateness are free, and the form says so. The database can't tell 0 from empty, so dresses from before keep their 0. An extra day booked ahead is never called late.
- Price per event includes 5 business days (Friday and Saturday not counted) + price per extra business
  day. If the renter returns it after dry cleaning she gets 2 extra business days free.
- Lateness (Eden, 2026-12-27 and 28): one price for an extra day and for a late day, 0 is allowed, and a late day is at most 30% of the price for an event; the owner may give it up when the
  dress comes back; an approved delay costs nothing; no answer = not approved; it is taken from the deposit, up to the deposit, and all of it goes to the owner, without
  the 18%. Two business days are locked between bookings, for every dress. The lawyer hasn't approved the rules and nothing
  is charged, so every place that shows the price also shows LATE_NOT_YET (format.js): change it there when payments start.
- Before the trial (Eden's answers on cards, 2026-12-27): a renter may ask the owner a question before a request; a dress can
  be tried on only after the advance (מקדמה, Eden's word on 2026-12-28; the site itself still takes the whole price at once) and only if its owner agreed; pickup only, no delivery; the owner sees the renter's
  rating and what earlier owners wrote next to her request (RenterRating.jsx); the owner sets the deposit and 0 is allowed,
  with a warning in the form; no laundry receipt is asked for.
- LiDress commission 18%. Payments are NOT real yet (a "test payment" button); deposit is shown as a card hold.
- Handover with a 4-digit code the renter gives the owner (5 tries); photos at handover and return;
  after "returned", the owner has 48 hours to confirm or open a review; ratings within 14 days.
- The rating is the last step (Eden, 2026-12-28, "at the end, when the dress is returned"): it opens for both sides only when the booking is
  completed. The owner's button "השמלה חזרה תקינה" therefore appears only after the renter marked the return, or from the return day on
  (`canConfirmReturn()` in format.js; Claude's choice, told to Eden). Before that it stood there from the moment of the handover, and Eden closed a booking with it
  28 seconds after it. The rule is on the site only; confirm_return in the database still accepts a booking that is handed_over.
  Test: UITEST_ONLY=rating.
- Sign-in: email + password, and Google (Google Cloud project "LiDress" on edenaz31@gmail.com, app
  published to production). Google writes above the accounts the address its answer goes back to, so since 2026-12-27 the
  site asks Google by itself (src/lib/google.js, `response_type=id_token`, then `signInWithIdToken` in auth.jsx) and Google
  shows li-dress.com, not supabase.co (Eden's choice on a card). `https://li-dress.com/` must stay in the client's redirect URIs, exactly so.
  Accounts didn't change: Supabase knows a woman by her Google id. GOOGLE_CLIENT_ID empty = the old way through Supabase (its callback
  is still registered). Test: UITEST_ONLY=google. The name "LiDress Showroom" with the logo needs Google's free brand check
  (Branding → Verify branding): it asks for a real privacy policy on li-dress.com, linked from the home page that everybody sees
  (now /terms is a placeholder behind the code), so it waits for the lawyer's text. Then: put the new addresses in Branding (they
  are still /#/terms), and remove the supabase.co callback and domain, which nobody can prove is ours. SMS login is on hold because of its price (WhatsApp chat, 12/2026). To build it later: choose a provider (Twilio is built into
  Supabase, about $0.26 per message to Israel; an Israeli provider needs the Send SMS hook) and open the account.
- Launch (Eden, 2026-12-22): everyone enters together, no early access for owners; a new dress goes live at once,
  no approval; no "tell me when you open" form on the renovation screen; dresses should appear in Google after the opening.
- Guided tour (Eden, 2026-12-22): it replaced the three opening slides; the page "איך זה עובד" stays. One continuous tour
  that moves by itself through all the screens, the same for renters and owners, on the first visit, also without an account.
  It must not nag (2026-12-23): once for each account on all her devices, once for each device without an account.
- Email addresses (Eden, 2026-12-23): support@ = women who already use the site (support form, problems with a rental,
  sign-in, reports, cancelling, accessibility). contact@ = everybody else (contact form, questions before signing up,
  collaborations, press, suppliers). no-reply@ = automatic emails (password reset, requests, approvals, reminders);
  an answer to one reaches support@. A new automatic email leaves from no-reply@ with reply-to support@.
  Every automatic email has a box "לא מסתדרת? כתבי לנו ונעזור לך: support@…" under its text (HELP in send-email, and in recovery.html).
  All of them open with the picture `public/brand/mail_head.png` (opaque pink, so it stays light in dark mode). The header is in three
  places: html() in send-email, `supabase/auth/confirmation.html` and `supabase/auth/recovery.html`. The two templates are copied by hand to
  Authentication → Emails; all three were live and equal to the repo on 2026-12-28.
- Support: two forms in Support.jsx, /support and /contact → support_tickets (S-1001…) → email to support@ or contact@
  by the kind + a confirmation from that same address;
  admin screen "פניות שירות". Instagram: instagram.com/lidress.showroom.
  TikTok and Facebook icons are shown (SocialLinks.jsx); Facebook is linked by its page number; Eden will send the TikTok address. No WhatsApp for the support.
- The other side's phone on a paid booking (Rental.jsx): the number calls, and the WhatsApp logo next to it opens a chat (Eden, 2026-12-28).
  `whatsappUrl()` in format.js gives the address, or null when it isn't an Israeli mobile, and then there is no logo. Test: UITEST_ONLY=whatsapp.
- Footer (Eden, 2026-12-23, "looks a bit messy"): the links stand in two straight columns, four for help and three legal,
  each with an icon of its own, then the networks. A new link needs an icon too, and `.sitefoot-links` counts four rows.
- Photos of a dress (Eden, 2026-12-23): arrows right and left only on a computer; on a phone a swipe, without arrows.
- "Save draft" of a new dress that isn't complete keeps it on the device (lib/draft.js), and the closet leads back to it.
  A complete one is saved in the account as before.
- Accessibility menu on every page; its button can be dragged (place kept in localStorage `lidress_a11y_pos`); statement at /accessibility still needs the coordinator's name and phone.
- Terms of use, rental terms, cancellation policy and privacy: to be decided with Eden in a dedicated
  sitting (with a lawyer). Don't write final legal text.
- Handover and return are arranged on the booking page: one side suggests a date, time and place, the other
  confirms. The place is seen only by the two sides and the team.
- Home banner (Eden, 2026-12-27): the picture is Eden's own drawing, `public/brand/home-banner-light.jpg` (1024x892, cut from a square
  original). Eden asked that its background be the banner's own (#FAF0F1, --powder) instead of the original strong pink. It shows as long as no banner is saved in the admin (site_settings.banner_url is empty). A new picture gets
  a new file name, so that phones don't keep showing the old one.
- Home page: no date and city search box. The spec (3.2, 06) asks for one, but Eden had it removed (2026-12-22).
  Dates and city are chosen in the catalog filters.
- A paid booking can be cancelled on the site until the day before the rental starts (Eden, 2026-12-23); after that only the team cancels.
- Cancelling needs a reason, which the other side sees. Account deletion is a support request, not automatic.
- Admin: permanent dress deletion (manager only, reason sent to the owner; blocked while a rental is
  approved/paid). A dress with any open rental can't be deleted by anyone (database trigger).

- Commitment to pay only through LiDress (commitments.sql, legal.sql): the owner ticks it before publishing, per dress; the
  renter's sentence sits next to the rental terms. The owner's text is version 2, the lawyer's own wording (2026-12-28): it adds the
  right to claim the lost commission, and that the Hebrew text prevails. The renter's is still version 1.
  A text that somebody accepted can't be edited: a change is a new version, and the old one is switched off
  (`update public.commitment_texts set active = ... where version = ...`). Payment itself is still a test button.
  Eden's decision (2026-12-22): breaking it means removal/suspension, and since version 2 also the right to claim the lost commission; it covers only the
  rental the renter contacted her about through the site (no 12 months); ticked for every dress; the renter commits too.
  Lawyer's document: https://claude.ai/artifact/PCb3NtgyQxWCJzLqUDAqmC (keep its wording the same as the SQL).

## 9. Gotchas
- Sign-in emails ("forgot password") are sent by Supabase itself, not by send-email: Authentication → Emails → SMTP Settings
  (Resend, from no-reply@li-dress.com, on since 2026-12-23) and Templates → Reset password. The template is kept in
  `supabase/auth/recovery.html` (subject: איפוס הסיסמה שלך ב-LiDress): change it there and copy it to the dashboard.
  Its link is `/reset?token_hash={{ .TokenHash }}&type=recovery`, which `Reset.jsx` accepts on any device. The default link
  (`{{ .ConfirmationURL }}`) works only in the browser that asked, because Auth uses PKCE.
  The Resend account with the domain is edenaz31@gmail.com's; its key "lidress" is the one send-email uses.
- Confirming the email at sign-up is ON since 2026-12-27 (Eden, during the trial): Sign In / Providers → "Confirm email". It concerns
  sign-up with a password only (Google has confirmed its own). `ConfirmMail.jsx` is the waiting screen in `Login.jsx`, `Confirm.jsx` is
  `/confirm?token_hash=…&type=email`; test: `UITEST_ONLY=confirm`. The email is `supabase/auth/confirmation.html`, copied to
  Emails → Templates → Confirm sign up (subject: אישור המייל שלך ב-LiDress). The link is good for an hour. In a browser that doesn't know the
  site's code the renovation screen comes first, and the link works after it. Limit: 30 auth emails an hour (Rate Limits): raise it before the opening.
- The email is the account's fixed name (Eden, 2026-12-27): the site has no way to change it, and shouldn't get one. The password is changed in
  the settings through the same emailed link as "forgot password".
- What sticks out of the page on its end side (left in Hebrew, right in English) makes the page wider, and then an Android phone
  slides the whole page with its fixed bars. `.shell` has `overflow-x: clip` against it. It shows in a test only with `is_mobile=True`.
- An iPhone gives every `<button>` 1em of padding on each side (a computer: 6px), so in a small round one the icon is squeezed or gone. A new
  class for an icon button goes into the `padding: 0` list at the top of styles.css. To see it on a computer, put
  `:where(button) { padding: 0 1em }` first in the page (UITEST_ONLY=rating does it).
- On a phone `:hover` stays after a tap, so a hover style must not hide the chosen state (it happened to the end day in the calendar).
- `supabase.rpc(...)` / query builders are lazy: without `await` or `.then()` nothing is sent.
- PostgREST embeds of profiles from listings must name the FK: `owner:profiles!listings_owner_id_fkey(...)`.
- In dashboard fields, select-all doesn't always clear text: click, End, Backspace × n, then type.
- Never deploy if any local or live self-test fails.
- The "Gaps" doc ("LiDress – מה חסר לפי האפיון", https://claude.ai/artifact/GfZH4Ju8kCzevWc8duNJYR) is a Claude
  Doc: read it with the Docs tools, update the "מצב" of the rows a task changed (בוצע / חלקי / חסר / שלב 2),
  and add a row for new work that isn't listed.
