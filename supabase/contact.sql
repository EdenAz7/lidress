-- LiDress migration 13: the contact form (/contact), next to the support form.
-- Both are kept in support_tickets with a tracking number. The kind of the request decides which mailbox it reaches
-- (Edge Function "send-email"): technical, account, rental, payment and other go to support@li-dress.com;
-- question, partner, press, supplier and general go to contact@li-dress.com.
-- Run after polish.sql. Safe to run again.

alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
  check (category in ('technical', 'account', 'rental', 'payment', 'other', 'question', 'partner', 'press', 'supplier', 'general'));

-- The same as in more.sql, with the kinds of the contact form.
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
          case when p_category in ('technical', 'account', 'rental', 'payment', 'other', 'question', 'partner', 'press', 'supplier', 'general')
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
revoke execute on function public.submit_support_ticket(text, text, text, text, text, text, text, text) from public;
grant execute on function public.submit_support_ticket(text, text, text, text, text, text, text, text) to anon, authenticated;
