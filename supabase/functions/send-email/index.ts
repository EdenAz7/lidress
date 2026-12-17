// LiDress: sends a notification by email from support@li-dress.com, through Resend.
// Called by the database (email.sql) with {"id": <notification id>}. It loads the notification with
// the service key, claims it once (emailed_at), fills in the template that the team edits in the
// admin (email_templates), and sends it to the user's email.
// Secrets (Supabase → Edge Functions → Secrets): RESEND_API_KEY. Optional: EMAIL_FROM, SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SITE_URL = Deno.env.get("SITE_URL") ?? "https://li-dress.com/";
const FROM = Deno.env.get("EMAIL_FROM") ?? "LiDress <support@li-dress.com>";
const REPLY_TO = "support@li-dress.com";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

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

function html(title: string, body: string, link: string, button: string) {
  const paras = esc(body).split(/\n+/).map((p) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.6;color:#4A4450">${p}</p>`).join("");
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#F6F1F3;font-family:Arial,Helvetica,sans-serif;color:#242127">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1F3;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#FAF0F1;padding:22px;text-align:center">
<img src="${SITE_URL}brand/logo_word.png" alt="LiDress Showroom" width="170" style="display:inline-block;border:0">
</td></tr>
<tr><td style="padding:26px 26px 8px;text-align:right">
<h1 style="margin:0 0 14px;font-size:21px;line-height:1.35;color:#242127">${esc(title)}</h1>
${paras}
<p style="margin:18px 0 0"><a href="${link}" style="display:inline-block;background:#782345;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 26px;border-radius:14px">${esc(button)}</a></p>
</td></tr>
<tr><td style="padding:22px 26px 26px;text-align:right;font-size:13px;line-height:1.6;color:#6B6470">
קיבלת את המייל הזה כי יש לך חשבון ב-LiDress. אפשר להשיב למייל הזה, והתשובה תגיע לצוות.
</td></tr></table>
</td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let id: number;
  try { id = Number((await req.json()).id); } catch { return json({ error: "bad request" }, 400); }
  if (!Number.isFinite(id)) return json({ error: "bad request" }, 400);

  // the project's secret key (new key system), or the legacy service role key
  let secret = "";
  try { secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { /* not set */ }
  secret ||= Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, secret, { auth: { persistSession: false } });

  // only kinds with an active template are ever emailed
  const { data: peek, error: perr } = await db.from("notifications").select("kind").eq("id", id).maybeSingle();
  if (perr) return json({ error: `db: ${perr.message}` }, 500);
  if (!peek) return json({ skipped: "not found" });
  const { data: tpl } = await db.from("email_templates").select("subject, body, button, enabled").eq("kind", peek.kind).maybeSingle();
  if (!tpl?.enabled) return json({ skipped: "no active template" });

  // claim the notification once; old or already-sent ones are ignored
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: n } = await db.from("notifications")
    .update({ emailed_at: new Date().toISOString() })
    .eq("id", id).is("emailed_at", null).gte("created_at", since)
    .select("id, user_id, kind, title, body, link, rental_id").maybeSingle();
  if (!n) return json({ skipped: "already sent or too old" });

  const fail = async (msg: string) => {
    await db.from("notifications").update({ email_error: msg.slice(0, 500) }).eq("id", n.id);
    return json({ error: msg }, 500);
  };

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return fail("RESEND_API_KEY is not set");

  const { data: u, error: uerr } = await db.auth.admin.getUserById(n.user_id);
  const to = u?.user?.email;
  if (uerr || !to) return fail("no email for user");

  const { data: me } = await db.from("profiles").select("first_name").eq("id", n.user_id).maybeSingle();
  let vars: Record<string, string> = { "שם": me?.first_name || "", "שמלה": "", "תאריכים": "", "שם הצד השני": "", "קוד הזמנה": "" };
  if (n.rental_id) {
    const { data: r } = await db.from("rentals").select("code, start_date, end_date, snapshot, renter_id, owner_id").eq("id", n.rental_id).maybeSingle();
    if (r) {
      const otherId = r.owner_id === n.user_id ? r.renter_id : r.owner_id;
      const { data: other } = await db.from("profiles").select("first_name").eq("id", otherId).maybeSingle();
      vars = { ...vars, "שמלה": r.snapshot?.title || "", "תאריכים": dates(r.start_date, r.end_date), "שם הצד השני": other?.first_name || "", "קוד הזמנה": r.code };
    }
  }
  const subject = fill(tpl.subject, vars).replace(/\s+/g, " ").trim() || n.title;
  const body = fill(tpl.body, vars);
  const link = SITE_URL + "#" + (n.link || "/orders");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM, to: [to], reply_to: REPLY_TO, subject,
      html: html(subject, body, link, tpl.button || "לאתר"),
      text: `${body}\n\n${link}`,
    }),
  });
  if (!res.ok) return fail(`resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return json({ sent: true });
});
