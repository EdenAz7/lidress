// LiDress: sends the site's emails, through Resend. Each address has its own work:
//   no-reply@  sends every automatic notice (an answer to it reaches support@)
//   support@   gets the support form, and confirms it
//   contact@   gets the contact form, and confirms it
// Called by the database with:
//   {"id": <notification id>}  (email.sql)  a notice of a kind that has an active template. It claims the
//                               notice once (emailed_at), fills in the template the team edits in the admin
//                               (email_templates, in the user's language) and sends it to the user's email.
//   {"ticket": <ticket id>}    (more.sql, contact.sql)   a request from the support or the contact form: sent to
//                               its mailbox by its kind (reply goes to the sender), and a confirmation with the
//                               tracking number goes to the sender from that same address.
// Secrets (Supabase → Edge Functions → Secrets): RESEND_API_KEY. Optional: SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SITE_URL = Deno.env.get("SITE_URL") ?? "https://li-dress.com/";
const NO_REPLY = "no-reply@li-dress.com";
const SUPPORT = "support@li-dress.com";
const CONTACT = "contact@li-dress.com";
const from = (address: string) => `LiDress <${address}>`;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

type Lang = "he" | "en" | "fr";
const FOOTER: Record<Lang, string> = {
  he: "קיבלת את המייל הזה כי יש לך חשבון ב-LiDress. אפשר גם להשיב למייל הזה, והתשובה תגיע לצוות.",
  en: "You received this email because you have a LiDress account. You can also reply to this email and it will reach our team.",
  fr: "Vous recevez cet e-mail car vous avez un compte LiDress. Vous pouvez aussi répondre à cet e-mail, votre réponse parviendra à l'équipe.",
};
// Shown in a box in every automatic email (Eden, 12/2026): whoever can't manage writes to support.
const HELP: Record<Lang, string> = {
  he: `לא מסתדרת? כתבי לנו ונעזור לך: ${SUPPORT}`,
  en: `Having trouble? Write to us and we will help: ${SUPPORT}`,
  fr: `Un souci ? Écrivez-nous et nous vous aiderons : ${SUPPORT}`,
};
const BUTTON: Record<Lang, string> = { he: "לאתר", en: "Go to the site", fr: "Aller sur le site" };

const esc = (s: string) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function day(d: string) {
  const [y, m, dd] = d.split("-").map(Number);
  return { y, m, d: dd };
}
// 24–28.12.2026, or 30.12.2026–2.1.2027
function dates(start?: string, end?: string) {
  if (!start || !end) return "";
  const a = day(start), b = day(end);
  if (start === end) return `${b.d}.${b.m}.${b.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d}.${b.m}.${b.y}`;
  return `${a.d}.${a.m}.${a.y}–${b.d}.${b.m}.${b.y}`;
}
const fill = (t: string, v: Record<string, string>) => t.replace(/\{([^{}]+)\}/g, (m, k) => (k.trim() in v ? v[k.trim()] : m));

function html(title: string, body: string, link: string, button: string, lang: Lang = "he", footer = FOOTER[lang], help = "") {
  const dir = lang === "he" ? "rtl" : "ltr";
  const align = lang === "he" ? "right" : "left";
  const paras = esc(body).split(/\n+/).map((p) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#4A4450">${p}</p>`).join("");
  const helpBox = help && `<p style="margin:20px 0 0;padding:12px 14px;background:#FAF0F1;border-radius:12px;font-size:15px;line-height:1.6;color:#242127">${
    esc(help).replace(SUPPORT, `<a href="mailto:${SUPPORT}" dir="ltr" style="color:#782345;font-weight:bold;white-space:nowrap">${SUPPORT}</a>`)}</p>`;
  return `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#F6F1F3;font-family:Arial,Helvetica,sans-serif;color:#242127">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1F3;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td align="center" style="background:#FAF0F1;padding:0;text-align:center">
<img src="${SITE_URL}brand/mail_head.png" alt="LiDress Showroom" width="520" style="display:block;width:100%;max-width:520px;height:auto;margin:0 auto;border:0;font-size:20px;color:#782345">
</td></tr>
<tr><td style="padding:26px 26px 8px;text-align:${align}">
<h1 style="margin:0 0 14px;font-size:21px;line-height:1.35;color:#242127">${esc(title)}</h1>
${paras}
${link ? `<p style="margin:18px 0 0"><a href="${link}" style="display:inline-block;background:#782345;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 26px;border-radius:14px">${esc(button)}</a></p>` : ""}
${helpBox}
</td></tr>
<tr><td style="padding:22px 26px 26px;text-align:${align};font-size:13px;line-height:1.6;color:#6B6470">
${esc(footer)}
</td></tr></table>
</td></tr></table></body></html>`;
}

function serviceClient() {
  let secret = "";
  try { secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { /* not set */ }
  secret ||= Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(Deno.env.get("SUPABASE_URL")!, secret, { auth: { persistSession: false } });
}

async function resend(key: string, msg: Record<string, unknown>) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  });
  return res.ok ? "" : `resend ${res.status}: ${(await res.text()).slice(0, 300)}`;
}

const CATEGORY: Record<string, string> = { technical: "תקלה טכנית", account: "חשבון וכניסה", rental: "הזמנה", payment: "תשלום", cancel: "ביטול הזמנה", photo: "תמונה בלי רשות", other: "אחר",
  question: "שאלה לפני הרשמה", partner: "שיתוף פעולה", press: "עיתונות", supplier: "הצעה מספק", general: "אחר (יצירת קשר)" };
const CONTACT_KINDS = ["question", "partner", "press", "supplier", "general"];
const CONFIRM: Record<Lang, { subject: (c: string) => string; title: string; body: (n: string, c: string) => string; footer: string }> = {
  he: {
    subject: (c) => `קיבלנו את הפנייה שלך (${c})`,
    title: "קיבלנו את הפנייה שלך",
    body: (n, c) => `היי ${n}, הפנייה התקבלה ומספר המעקב שלה הוא ${c}.\nנחזור אלייך במייל בהקדם. אם יש עוד פרטים, אפשר להשיב למייל הזה.`,
    footer: "המייל נשלח כי פנית לצוות LiDress דרך האתר.",
  },
  en: {
    subject: (c) => `We received your request (${c})`,
    title: "We received your request",
    body: (n, c) => `Hi ${n}, we received your request. Its tracking number is ${c}.\nWe will get back to you by email soon. To add details, just reply to this email.`,
    footer: "This email was sent because you contacted the LiDress team through the site.",
  },
  fr: {
    subject: (c) => `Nous avons bien reçu votre demande (${c})`,
    title: "Nous avons bien reçu votre demande",
    body: (n, c) => `Bonjour ${n}, nous avons bien reçu votre demande. Son numéro de suivi est ${c}.\nNous vous répondrons par e-mail rapidement. Pour ajouter des détails, répondez simplement à cet e-mail.`,
    footer: "Cet e-mail vous est envoyé car vous avez contacté l'équipe LiDress via le site.",
  },
};

// deno-lint-ignore no-explicit-any
async function sendTicket(db: any, id: number, key: string) {
  const { data: t } = await db.from("support_tickets")
    .update({ emailed_at: new Date().toISOString() })
    .eq("id", id).is("emailed_at", null).gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
    .select("*").maybeSingle();
  if (!t) return json({ skipped: "already sent or too old" });
  const lang: Lang = ["he", "en", "fr"].includes(t.lang) ? t.lang : "he";
  const contact = CONTACT_KINDS.includes(t.category);
  const box = contact ? CONTACT : SUPPORT;

  const lines = [
    `מספר פנייה: ${t.code}`,
    `שם: ${t.name}`,
    `מייל: ${t.email}`,
    `נושא: ${CATEGORY[t.category] ?? t.category}`,
    `משתמשת רשומה: ${t.user_id ? "כן" : "לא"}`,
    t.page ? `עמוד: ${t.page}` : "",
    t.user_agent ? `דפדפן: ${t.user_agent}` : "",
    `שפה: ${lang}`,
    "",
    t.body,
  ].filter((l, i) => l !== "" || i === 8);
  const subject = `[${t.code}] ${t.subject}`;
  let err = await resend(key, {
    from: from(NO_REPLY), to: [box], reply_to: t.email, subject,
    html: html(t.subject, lines.join("\n"), SITE_URL + "#/admin/tickets", "לפניות בממשק הניהול", "he", `${contact ? "פנייה מטופס יצירת הקשר באתר" : "פנייה מטופס הפנייה לתמיכה באתר"}. אפשר להשיב ישירות למייל הזה, והתשובה תגיע לפונה.`),
    text: lines.join("\n"),
  });
  if (!err) {
    const c = CONFIRM[lang];
    const body = c.body(t.name, t.code);
    err = await resend(key, {
      from: from(box), to: [t.email], reply_to: box, subject: c.subject(t.code),
      html: html(c.title, body, "", "", lang, c.footer),
      text: body,
    });
  }
  if (err) {
    await db.from("support_tickets").update({ email_error: err.slice(0, 500) }).eq("id", t.id);
    return json({ error: err }, 500);
  }
  return json({ sent: true });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let input: { id?: unknown; ticket?: unknown };
  try { input = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const db = serviceClient();
  const key = Deno.env.get("RESEND_API_KEY") ?? "";

  if (input.ticket !== undefined) {
    const tid = Number(input.ticket);
    if (!Number.isFinite(tid)) return json({ error: "bad request" }, 400);
    if (!key) return json({ error: "RESEND_API_KEY is not set" }, 500);
    return await sendTicket(db, tid, key);
  }

  const id = Number(input.id);
  if (!Number.isFinite(id)) return json({ error: "bad request" }, 400);

  // only kinds with an active template are ever emailed
  const { data: peek, error: perr } = await db.from("notifications").select("kind").eq("id", id).maybeSingle();
  if (perr) return json({ error: `db: ${perr.message}` }, 500);
  if (!peek) return json({ skipped: "not found" });
  const { data: tpl } = await db.from("email_templates").select("*").eq("kind", peek.kind).maybeSingle();
  if (!tpl?.enabled) return json({ skipped: "no active template" });

  // claim the notification once; old or already-sent ones are ignored
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: n } = await db.from("notifications")
    .update({ emailed_at: new Date().toISOString() })
    .eq("id", id).is("emailed_at", null).gte("created_at", since)
    .select("id, user_id, kind, title, body, link, rental_id, meta").maybeSingle();
  if (!n) return json({ skipped: "already sent or too old" });

  const fail = async (msg: string) => {
    await db.from("notifications").update({ email_error: msg.slice(0, 500) }).eq("id", n.id);
    return json({ error: msg }, 500);
  };
  if (!key) return fail("RESEND_API_KEY is not set");

  const { data: u, error: uerr } = await db.auth.admin.getUserById(n.user_id);
  const to = u?.user?.email;
  if (uerr || !to) return fail("no email for user");

  const { data: me } = await db.from("profiles").select("first_name").eq("id", n.user_id).maybeSingle();
  const { data: pp } = await db.from("profile_private").select("lang").eq("id", n.user_id).maybeSingle();
  const lang: Lang = ["en", "fr"].includes(pp?.lang) ? pp.lang : "he";
  const meta = (n.meta ?? {}) as Record<string, string>;
  let vars: Record<string, string> = {
    "שם": me?.first_name || "", "שמלה": meta.dress || "", "תאריכים": "", "שם הצד השני": meta.other || "",
    "קוד הזמנה": "", "סיבה": meta.reason || "",
  };
  if (n.rental_id) {
    const { data: r } = await db.from("rentals").select("code, start_date, end_date, snapshot, renter_id, owner_id").eq("id", n.rental_id).maybeSingle();
    if (r) {
      const otherId = r.owner_id === n.user_id ? r.renter_id : r.owner_id;
      const { data: other } = await db.from("profiles").select("first_name").eq("id", otherId).maybeSingle();
      vars = { ...vars, "שמלה": r.snapshot?.title || vars["שמלה"], "תאריכים": dates(r.start_date, r.end_date), "שם הצד השני": other?.first_name || "", "קוד הזמנה": r.code };
    }
  }
  // the template in the user's language, or the Hebrew one when it has none
  const pick = (f: string) => (lang !== "he" && tpl[`${f}_${lang}`]) || tpl[f];
  const useLang: Lang = lang !== "he" && tpl[`subject_${lang}`] && tpl[`body_${lang}`] ? lang : "he";
  const subject = fill(useLang === "he" ? tpl.subject : pick("subject"), vars).replace(/\s+/g, " ").trim() || n.title;
  const body = fill(useLang === "he" ? tpl.body : pick("body"), vars);
  const button = (useLang === "he" ? tpl.button : pick("button")) || BUTTON[useLang];
  const link = SITE_URL + "#" + (n.link || "/orders");

  const err = await resend(key, {
    from: from(NO_REPLY), to: [to], reply_to: SUPPORT, subject,
    html: html(subject, body, link, button, useLang, FOOTER[useLang], HELP[useLang]),
    text: `${body}\n\n${link}\n\n${HELP[useLang]}`,
  });
  if (err) return fail(err);
  return json({ sent: true });
});
