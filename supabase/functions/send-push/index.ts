// LiDress: sends a notification to the user's phones and computers (Web Push).
// Called by the database (more.sql) with {"id": <notification id>} when a notice is created.
// The site calls it with {"action": "key"} to get the public key it needs to subscribe.
// The server's key pair (VAPID) is created on first use and kept in public.push_keys, readable only
// with the service key. Deploy with "Verify JWT" off: the database calls it without a user token.
import { createClient } from "jsr:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const CONTACT = "mailto:support@li-dress.com";
const SITE_URL = Deno.env.get("SITE_URL") ?? "https://li-dress.com/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Notices in English and French, built from the notice's details (the site keeps them in Hebrew).
type Meta = { dress?: string; other?: string; role?: string; reason?: string; event?: string; stage?: string; when?: string; place?: string; until?: string; new?: string; old?: string };
const T: Record<string, Record<string, (m: Meta) => [string, string]>> = {
  en: {
    request: (m) => [`New request: ${m.dress ?? "your dress"}`, `${m.other ?? "Someone"} wants to rent it. ${m.until ? `You can reply until ${m.until}.` : "Open the booking to reply."}`],
    approved: (m) => ["Request approved!", `${m.other ?? "The owner"} approved ${m.dress ?? "the rental"}. You can pay now.`],
    declined: (m) => ["Request not approved", `${m.dress ?? "The dress"} is not available on these dates.`],
    expired: (m) => ["Request expired", `The request for ${m.dress ?? "the dress"} expired.`],
    paid: (m) => m.role === "owner"
      ? ["Booking paid", `${m.other ?? "The renter"} paid for ${m.dress ?? "the dress"}. Arrange the handover in the chat.`]
      : ["Booking confirmed", "Your handover code is waiting on the booking page."],
    cancelled: (m) => ["Booking cancelled", `The booking of ${m.dress ?? "the dress"} was cancelled.`],
    handed_over: (m) => ["Handover recorded", m.role === "owner" ? `${m.dress ?? "The dress"} is with ${m.other ?? "the renter"}.` : "Enjoy the event!"],
    returned: (m) => [`${m.other ?? "The renter"} returned the dress`, `You have 48 hours to check ${m.dress ?? "the dress"}.`],
    completed: () => ["Rental completed", "You can now leave a rating."],
    disputed: (m) => ["A review was opened", `The LiDress team is looking into ${m.dress ?? "the booking"}.`],
    meeting: (m) => m.event === 'place' ? [`${m.stage === 'return' ? 'Return' : m.stage === 'fitting' ? 'Try-on' : 'Handover'} place updated`, `${m.other ?? 'The owner'} updated the place: ${m.place ?? ''}`] : [m.event === 'confirmed' ? `${m.stage === 'return' ? 'Return' : m.stage === 'fitting' ? 'Try-on' : 'Handover'} time agreed` : `Suggested ${m.stage === 'return' ? 'return' : m.stage === 'fitting' ? 'try-on' : 'handover'} time`, `${m.other ?? 'The other side'} ${m.event === 'confirmed' ? 'confirmed' : 'suggests'}: ${m.when ?? ''}, ${m.place ?? ''}`],
    reminder_reply: (m) => ['A request is waiting for your reply', `The request for ${m.dress ?? 'your dress'} will expire soon if you do not reply.`],
    reminder_pay: (m) => ['Little time left to pay', `If you do not pay in time, the booking of ${m.dress ?? 'the dress'} will expire.`],
    reminder_pickup: (m) => ['The rental is starting', `The handover of ${m.dress ?? 'the dress'} is coming up. Make sure you agreed on a time and place.`],
    reminder_return: (m) => ['The dress is due back today', `Today is the last day of your rental of ${m.dress ?? 'the dress'}. Mark it as returned on the booking page.`],
    delay_request: (m) => ["A request to return the dress later", `${m.other ?? "The renter"} asks to return ${m.dress ?? "the dress"} on ${m.new ?? "a later date"} instead of ${m.old ?? "the agreed date"}. Without your answer, the delay is not approved.`],
    delay_approved: (m) => ["The delay was approved", `${m.other ?? "The owner"} approved returning ${m.dress ?? "the dress"} by ${m.new ?? "the later date"}. Until then it does not count as late.`],
    delay_declined: (m) => ["The delay was not approved", `${m.other ?? "The owner"} did not approve the delay. ${m.dress ?? "The dress"} is still due on ${m.old ?? "the agreed date"}.`],
    late: (m) => ['The return is late', m.role === 'owner' ? `${m.dress ?? 'The dress'} is not marked as returned yet. Write to the renter in the chat or report a problem.` : `The return date of ${m.dress ?? 'the dress'} has passed. Please arrange the return soon.`],
    question: (m) => [m.role === "owner" ? `${m.other ?? "Someone"} asked about ${m.dress ?? "your dress"}` : `${m.other ?? "The owner"} answered about ${m.dress ?? "the dress"}`, ""],
    chat: (m) => [`New message from ${m.other ?? "LiDress"}`, ""],
    staff: () => ["Message from the LiDress team", ""],
    review: () => ["You got a new rating", ""],
    listing_deleted: (m) => [`Your dress "${m.dress ?? ""}" was removed`, m.reason ?? ""],
    listing_fix: (m) => [`Your dress "${m.dress ?? ""}" needs a correction`, m.reason ?? ""],
    listing_edited: (m) => [`Our team corrected the details of "${m.dress ?? ""}"`, m.reason ?? ""],
  },
  fr: {
    request: (m) => [`Nouvelle demande : ${m.dress ?? "votre robe"}`, `${m.other ?? "Quelqu'un"} souhaite la louer. ${m.until ? `Vous pouvez répondre jusqu'au ${m.until}.` : "Ouvrez la demande pour répondre."}`],
    approved: (m) => ["Demande acceptée !", `${m.other ?? "La propriétaire"} a accepté la location de ${m.dress ?? "la robe"}. Vous pouvez payer.`],
    declined: (m) => ["Demande non acceptée", `${m.dress ?? "La robe"} n'est pas disponible à ces dates.`],
    expired: (m) => ["Demande expirée", `La demande pour ${m.dress ?? "la robe"} a expiré.`],
    paid: (m) => m.role === "owner"
      ? ["Réservation payée", `${m.other ?? "La locataire"} a payé ${m.dress ?? "la robe"}. Organisez la remise dans le chat.`]
      : ["Réservation confirmée", "Votre code de remise vous attend sur la page de la réservation."],
    cancelled: (m) => ["Réservation annulée", `La réservation de ${m.dress ?? "la robe"} a été annulée.`],
    handed_over: (m) => ["Remise enregistrée", m.role === "owner" ? `${m.dress ?? "La robe"} est chez ${m.other ?? "la locataire"}.` : "Profitez bien de l'événement !"],
    returned: (m) => [`${m.other ?? "La locataire"} a rendu la robe`, `Vous avez 48 heures pour vérifier ${m.dress ?? "la robe"}.`],
    completed: () => ["Location terminée", "Vous pouvez maintenant laisser une note."],
    disputed: (m) => ["Une vérification est ouverte", `L'équipe LiDress examine ${m.dress ?? "la réservation"}.`],
    meeting: (m) => m.event === 'place' ? [`Lieu ${m.stage === 'return' ? 'du retour' : m.stage === 'fitting' ? "de l'essayage" : 'de la remise'} modifié`, `${m.other ?? 'La propriétaire'} a indiqué le lieu : ${m.place ?? ''}`] : [m.event === 'confirmed' ? `Rendez-vous ${m.stage === 'return' ? 'de retour' : m.stage === 'fitting' ? "d'essayage" : 'de remise'} fixé` : `Proposition pour ${m.stage === 'return' ? 'le retour' : m.stage === 'fitting' ? "l'essayage" : 'la remise'}`, `${m.other ?? "L'autre partie"} ${m.event === 'confirmed' ? 'a confirmé' : 'propose'} : ${m.when ?? ''}, ${m.place ?? ''}`],
    reminder_reply: (m) => ['Une demande attend votre réponse', `La demande pour ${m.dress ?? 'votre robe'} expirera bientôt sans réponse de votre part.`],
    reminder_pay: (m) => ['Il reste peu de temps pour payer', `Sans paiement à temps, la réservation de ${m.dress ?? 'la robe'} expirera.`],
    reminder_pickup: (m) => ['La location commence', `La remise de ${m.dress ?? 'la robe'} approche. Vérifiez que l'heure et le lieu sont fixés.`],
    reminder_return: (m) => ["La robe est à rendre aujourd'hui", `C'est le dernier jour de location de ${m.dress ?? 'la robe'}. Indiquez son retour sur la page de la réservation.`],
    delay_request: (m) => ["Demande de retour plus tardif", `${m.other ?? "La locataire"} demande à rendre ${m.dress ?? "la robe"} le ${m.new ?? "…"} au lieu du ${m.old ?? "…"}. Sans réponse de votre part, le retard n'est pas accepté.`],
    delay_approved: (m) => ["Le retard est accepté", `${m.other ?? "La propriétaire"} accepte que vous rendiez ${m.dress ?? "la robe"} jusqu'au ${m.new ?? "…"}. D'ici là, ce n'est pas un retard.`],
    delay_declined: (m) => ["Le retard n'est pas accepté", `${m.other ?? "La propriétaire"} n'a pas accepté le retard. ${m.dress ?? "La robe"} est toujours à rendre le ${m.old ?? "…"}.`],
    late: (m) => ['Le retour est en retard', m.role === 'owner' ? `${m.dress ?? 'La robe'} n'est pas encore indiquée comme rendue. Écrivez à la locataire dans le chat ou signalez un problème.` : `La date de retour de ${m.dress ?? 'la robe'} est passée. Organisez le retour rapidement.`],
    question: (m) => [m.role === "owner" ? `${m.other ?? "Quelqu'un"} a une question sur ${m.dress ?? "votre robe"}` : `${m.other ?? "La propriétaire"} a répondu au sujet de ${m.dress ?? "la robe"}`, ""],
    chat: (m) => [`Nouveau message de ${m.other ?? "LiDress"}`, ""],
    staff: () => ["Message de l'équipe LiDress", ""],
    review: () => ["Vous avez reçu une nouvelle note", ""],
    listing_deleted: (m) => [`Votre robe « ${m.dress ?? ""} » a été retirée`, m.reason ?? ""],
    listing_fix: (m) => [`Votre robe « ${m.dress ?? ""} » est à corriger`, m.reason ?? ""],
    listing_edited: (m) => [`Notre équipe a corrigé les détails de « ${m.dress ?? ""} »`, m.reason ?? ""],
  },
};

function serviceClient() {
  let secret = "";
  try { secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { /* not set */ }
  secret ||= Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(Deno.env.get("SUPABASE_URL")!, secret, { auth: { persistSession: false } });
}

// deno-lint-ignore no-explicit-any
async function loadKeys(db: any): Promise<{ keys: CryptoKeyPair; publicKey: string }> {
  const { data, error } = await db.from("push_keys").select("keys, public_key").eq("id", 1).maybeSingle();
  if (error) throw new Error(`db: ${error.message}`);
  if (data) {
    return { keys: await webpush.importVapidKeys(data.keys, { extractable: false }), publicKey: data.public_key };
  }
  const fresh = await webpush.generateVapidKeys({ extractable: true });
  const exported = await webpush.exportVapidKeys(fresh);
  const publicKey = await webpush.exportApplicationServerKey(fresh);
  const { error: ierr } = await db.from("push_keys").insert({ id: 1, keys: exported, public_key: publicKey });
  if (ierr) {
    // another call created the keys at the same moment: use those
    const { data: again } = await db.from("push_keys").select("keys, public_key").eq("id", 1).maybeSingle();
    if (!again) throw new Error(`db: ${ierr.message}`);
    return { keys: await webpush.importVapidKeys(again.keys, { extractable: false }), publicKey: again.public_key };
  }
  return { keys: fresh, publicKey };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  let input: { id?: unknown; action?: unknown };
  try { input = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const db = serviceClient();

  try {
    if (input.action === "key") {
      const { publicKey } = await loadKeys(db);
      return json({ publicKey });
    }

    const id = Number(input.id);
    if (!Number.isFinite(id)) return json({ error: "bad request" }, 400);

    // claim: each notice (or each refresh of a chat notice) is pushed once, and only while it is fresh
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: cur } = await db.from("notifications").select("id, created_at, pushed_at").eq("id", id).maybeSingle();
    if (!cur) return json({ skipped: "not found" });
    if (cur.created_at < since || (cur.pushed_at && cur.pushed_at >= cur.created_at)) return json({ skipped: "already pushed or too old" });
    let claim = db.from("notifications").update({ pushed_at: new Date().toISOString() }).eq("id", id);
    claim = cur.pushed_at ? claim.eq("pushed_at", cur.pushed_at) : claim.is("pushed_at", null);
    const { data: n } = await claim.select("id, user_id, kind, title, body, link, rental_id, meta").maybeSingle();
    if (!n) return json({ skipped: "claimed by another call" });

    const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
    if (!subs?.length) return json({ skipped: "no devices" });

    const { data: pp } = await db.from("profile_private").select("lang").eq("id", n.user_id).maybeSingle();
    const lang = pp?.lang ?? "he";
    let title = n.title as string;
    let body = (n.body as string) ?? "";
    const build = T[lang]?.[n.kind as string];
    if (build) {
      const [t, b] = build((n.meta ?? {}) as Meta);
      title = t;
      // chat and staff messages are shown as written
      body = ["chat", "question", "staff", "review"].includes(n.kind) ? body : b;
    }
    const payload = JSON.stringify({
      title, body,
      url: SITE_URL + "#" + (n.link || "/notifications"),
      tag: n.rental_id ? `rental-${n.rental_id}` : n.kind === "question" ? `q-${n.link}` : `n-${n.id}`,
      lang,
    });

    const { keys } = await loadKeys(db);
    const server = await webpush.ApplicationServer.new({ contactInformation: CONTACT, vapidKeys: keys });
    let sent = 0;
    const gone: number[] = [];
    for (const s of subs) {
      try {
        await server.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
          .pushTextMessage(payload, { ttl: 24 * 3600, urgency: webpush.Urgency.High });
        sent++;
        await db.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
      } catch (e) {
        const status = e instanceof webpush.PushMessageError ? e.response.status : 0;
        if (status === 404 || status === 410) gone.push(s.id);
        else console.error("push failed", status, String(e));
      }
    }
    if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
    return json({ sent, removed: gone.length });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
