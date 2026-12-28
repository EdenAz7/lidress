import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { useAuth } from './auth.jsx';
import { lang } from './i18n.js';

// Notifications inside the site: a list, an unread count for the bell, and live updates.
const NotifCtx = createContext({ items: [], unread: 0, ready: false });

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setItems([]); setReady(true); return; }
    const { data } = await supabase.from('notifications').select('id, kind, title, body, link, rental_id, created_at, read_at, meta')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(60);
    setItems(data || []);
    setReady(true);
  }, [user]);

  useEffect(() => {
    load();
    if (!user) return undefined;
    const ch = supabase.channel('notifications-' + user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, load]);

  const markRead = useCallback(async (ids) => {
    const list = (ids || items.filter((n) => !n.read_at).map((n) => n.id));
    if (!list.length) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (list.includes(n.id) ? { ...n, read_at: n.read_at || now } : n)));
    await supabase.from('notifications').update({ read_at: now }).in('id', list).is('read_at', null);
  }, [items]);

  // Opening a rental marks its notices as read.
  const markRental = useCallback((rentalId) => {
    const ids = items.filter((n) => n.rental_id === rentalId && !n.read_at).map((n) => n.id);
    if (ids.length) markRead(ids);
  }, [items, markRead]);

  const unread = items.filter((n) => !n.read_at).length;
  const unreadChats = items.filter((n) => !n.read_at && ['chat', 'question', 'staff'].includes(n.kind)).length;
  return <NotifCtx.Provider value={{ items, unread, unreadChats, ready, markRead, markRental, reload: load }}>{children}</NotifCtx.Provider>;
}

export function useNotifications() {
  return useContext(NotifCtx);
}

export const NOTIF_ICON = {
  request: 'calendar', approved: 'check', declined: 'close', expired: 'clock', paid: 'card', cancelled: 'close',
  handed_over: 'dress', returned: 'hanger', completed: 'check', disputed: 'shield', chat: 'chat', question: 'chat', staff: 'info', review: 'star',
  listing_deleted: 'trash', listing_fix: 'edit', listing_edited: 'edit', staff_lock: 'shield', meeting: 'pin', reminder_reply: 'clock', reminder_pay: 'clock', reminder_pickup: 'clock', reminder_return: 'clock', late: 'clock',
  delay_request: 'clock', delay_approved: 'check', delay_declined: 'close',
};

// Notices are saved in Hebrew. In English and French they are rebuilt from their details (meta).
const TEXT = {
  en: {
    request: (m) => [`New request: ${m.dress ?? 'your dress'}`, `${m.other ?? 'Someone'} wants to rent it. ${m.until ? `You can reply until ${m.until}.` : 'Open the booking to reply.'}`],
    approved: (m) => ['Request approved!', `${m.other ?? 'The owner'} approved ${m.dress ?? 'the rental'}. You can pay now.`],
    declined: (m) => ['Request not approved', `${m.dress ?? 'The dress'} is not available on these dates.`],
    expired: (m) => ['Request expired', `The request for ${m.dress ?? 'the dress'} expired.`],
    paid: (m) => (m.role === 'owner'
      ? ['Booking paid', `${m.other ?? 'The renter'} paid for ${m.dress ?? 'the dress'}. Arrange the handover in the chat.`]
      : ['Booking confirmed', 'Your handover code is waiting on the booking page. Give it to the owner when you get the dress.']),
    cancelled: (m) => ['Booking cancelled', m.by === 'admin' ? `The LiDress team cancelled the booking of ${m.dress ?? 'the dress'}. The explanation is in the chat.` : `The booking of ${m.dress ?? 'the dress'} was cancelled.`],
    handed_over: (m) => ['Handover recorded', m.role === 'owner' ? `${m.dress ?? 'The dress'} is with ${m.other ?? 'the renter'}. Take photos when it comes back.` : 'Enjoy the event! At the end, mark here that you returned the dress.'],
    returned: (m) => [`${m.other ?? 'The renter'} returned the dress`, `You have 48 hours to check ${m.dress ?? 'the dress'} and confirm it is fine, or report a problem.`],
    completed: (m) => ['Rental completed', m.role === 'owner' ? `You can rate ${m.other ?? 'the renter'}.` : `How was it? You can rate ${m.other ?? 'the owner'} and the dress.`],
    disputed: (m) => ['A review was opened', `The LiDress team is looking into the booking of ${m.dress ?? 'the dress'} and will get back to you.`],
    meeting: (m) => m.event === 'place' ? [`${m.stage === 'return' ? 'Return' : m.stage === 'fitting' ? 'Try-on' : 'Handover'} place updated`, `${m.other ?? 'The owner'} updated the place: ${m.place ?? ''}`] : [m.event === 'confirmed' ? `${m.stage === 'return' ? 'Return' : m.stage === 'fitting' ? 'Try-on' : 'Handover'} time agreed` : `Suggested ${m.stage === 'return' ? 'return' : m.stage === 'fitting' ? 'try-on' : 'handover'} time`, `${m.other ?? 'The other side'} ${m.event === 'confirmed' ? 'confirmed' : 'suggests'}: ${m.when ?? ''}, ${m.place ?? ''}`],
    reminder_reply: (m) => ['A request is waiting for your reply', `The request for ${m.dress ?? 'your dress'} will expire soon if you do not reply.`],
    reminder_pay: (m) => ['Little time left to pay', `If you do not pay in time, the booking of ${m.dress ?? 'the dress'} will expire.`],
    reminder_pickup: (m) => ['The rental is starting', `The handover of ${m.dress ?? 'the dress'} is coming up. Make sure you agreed on a time and place.`],
    reminder_return: (m) => ['The dress is due back today', `Today is the last day of your rental of ${m.dress ?? 'the dress'}. Mark it as returned on the booking page.`],
    delay_request: (m) => ['A request to return the dress later', `${m.other ?? 'The renter'} asks to return ${m.dress ?? 'the dress'} on ${m.new ?? 'a later date'} instead of ${m.old ?? 'the agreed date'}. Without your answer, the delay is not approved.`],
    delay_approved: (m) => ['The delay was approved', `${m.other ?? 'The owner'} approved returning ${m.dress ?? 'the dress'} by ${m.new ?? 'the later date'}. Until then it does not count as late.`],
    delay_declined: (m) => ['The delay was not approved', `${m.other ?? 'The owner'} did not approve the delay. ${m.dress ?? 'The dress'} is still due on ${m.old ?? 'the agreed date'}.`],
    late: (m) => ['The return is late', m.role === 'owner' ? `${m.dress ?? 'The dress'} is not marked as returned yet. Write to the renter in the chat or report a problem.` : `The return date of ${m.dress ?? 'the dress'} has passed. Please arrange the return soon.`],
    question: (m, n) => [m.role === 'owner' ? `${m.other ?? 'Someone'} asked about ${m.dress ?? 'your dress'}` : `${m.other ?? 'The owner'} answered about ${m.dress ?? 'the dress'}`, n.body],
    chat: (m, n) => [`New message from ${m.other ?? 'LiDress'}`, n.body === '📷 תמונה' ? '📷 Photo' : n.body],
    staff: (m, n) => ['Message from the LiDress team', n.body],
    review: (m, n) => ['You got a new rating', n.body],
    listing_deleted: (m) => [`Your dress "${m.dress ?? ''}" was removed from the site`, m.reason ?? ''],
    listing_fix: (m) => [`Your dress "${m.dress ?? ''}" needs a correction`, `${m.reason ?? ''} Until you correct it and publish it again, it is not in the catalog.`],
    listing_edited: (m) => [`Our team corrected the details of "${m.dress ?? ''}"`, m.reason ?? ''],
  },
  fr: {
    request: (m) => [`Nouvelle demande : ${m.dress ?? 'votre robe'}`, `${m.other ?? "Quelqu'un"} souhaite la louer. ${m.until ? `Vous pouvez répondre jusqu'au ${m.until}.` : 'Ouvrez la demande pour répondre.'}`],
    approved: (m) => ['Demande acceptée !', `${m.other ?? 'La propriétaire'} a accepté la location de ${m.dress ?? 'la robe'}. Vous pouvez payer.`],
    declined: (m) => ['Demande non acceptée', `${m.dress ?? 'La robe'} n'est pas disponible à ces dates.`],
    expired: (m) => ['Demande expirée', `La demande pour ${m.dress ?? 'la robe'} a expiré.`],
    paid: (m) => (m.role === 'owner'
      ? ['Réservation payée', `${m.other ?? 'La locataire'} a payé ${m.dress ?? 'la robe'}. Organisez la remise dans le chat.`]
      : ['Réservation confirmée', 'Votre code de remise vous attend sur la page de la réservation. Donnez-le à la propriétaire en recevant la robe.']),
    cancelled: (m) => ['Réservation annulée', m.by === 'admin' ? `L'équipe LiDress a annulé la réservation de ${m.dress ?? 'la robe'}. L'explication est dans le chat.` : `La réservation de ${m.dress ?? 'la robe'} a été annulée.`],
    handed_over: (m) => ['Remise enregistrée', m.role === 'owner' ? `${m.dress ?? 'La robe'} est chez ${m.other ?? 'la locataire'}. Prenez des photos à son retour.` : "Profitez bien de l'événement ! À la fin, indiquez ici que vous avez rendu la robe."],
    returned: (m) => [`${m.other ?? 'La locataire'} a rendu la robe`, `Vous avez 48 heures pour vérifier ${m.dress ?? 'la robe'} et confirmer qu'elle est en bon état, ou signaler un problème.`],
    completed: (m) => ['Location terminée', m.role === 'owner' ? `Vous pouvez noter ${m.other ?? 'la locataire'}.` : `Comment ça s'est passé ? Vous pouvez noter ${m.other ?? 'la propriétaire'} et la robe.`],
    disputed: (m) => ['Une vérification est ouverte', `L'équipe LiDress examine la réservation de ${m.dress ?? 'la robe'} et reviendra vers vous.`],
    meeting: (m) => m.event === 'place' ? [`Lieu ${m.stage === 'return' ? 'du retour' : m.stage === 'fitting' ? "de l'essayage" : 'de la remise'} modifié`, `${m.other ?? 'La propriétaire'} a indiqué le lieu : ${m.place ?? ''}`] : [m.event === 'confirmed' ? `Rendez-vous ${m.stage === 'return' ? 'de retour' : m.stage === 'fitting' ? "d'essayage" : 'de remise'} fixé` : `Proposition pour ${m.stage === 'return' ? 'le retour' : m.stage === 'fitting' ? "l'essayage" : 'la remise'}`, `${m.other ?? "L'autre partie"} ${m.event === 'confirmed' ? 'a confirmé' : 'propose'} : ${m.when ?? ''}, ${m.place ?? ''}`],
    reminder_reply: (m) => ['Une demande attend votre réponse', `La demande pour ${m.dress ?? 'votre robe'} expirera bientôt sans réponse de votre part.`],
    reminder_pay: (m) => ['Il reste peu de temps pour payer', `Sans paiement à temps, la réservation de ${m.dress ?? 'la robe'} expirera.`],
    reminder_pickup: (m) => ['La location commence', `La remise de ${m.dress ?? 'la robe'} approche. Vérifiez que l'heure et le lieu sont fixés.`],
    reminder_return: (m) => ["La robe est à rendre aujourd'hui", `C'est le dernier jour de location de ${m.dress ?? 'la robe'}. Indiquez son retour sur la page de la réservation.`],
    delay_request: (m) => ['Demande de retour plus tardif', `${m.other ?? 'La locataire'} demande à rendre ${m.dress ?? 'la robe'} le ${m.new ?? '…'} au lieu du ${m.old ?? '…'}. Sans réponse de votre part, le retard n'est pas accepté.`],
    delay_approved: (m) => ['Le retard est accepté', `${m.other ?? 'La propriétaire'} accepte que vous rendiez ${m.dress ?? 'la robe'} jusqu'au ${m.new ?? '…'}. D'ici là, ce n'est pas un retard.`],
    delay_declined: (m) => ["Le retard n'est pas accepté", `${m.other ?? 'La propriétaire'} n'a pas accepté le retard. ${m.dress ?? 'La robe'} est toujours à rendre le ${m.old ?? '…'}.`],
    late: (m) => ['Le retour est en retard', m.role === 'owner' ? `${m.dress ?? 'La robe'} n'est pas encore indiquée comme rendue. Écrivez à la locataire dans le chat ou signalez un problème.` : `La date de retour de ${m.dress ?? 'la robe'} est passée. Organisez le retour rapidement.`],
    question: (m, n) => [m.role === 'owner' ? `${m.other ?? "Quelqu'un"} a une question sur ${m.dress ?? 'votre robe'}` : `${m.other ?? 'La propriétaire'} a répondu au sujet de ${m.dress ?? 'la robe'}`, n.body],
    chat: (m, n) => [`Nouveau message de ${m.other ?? 'LiDress'}`, n.body === '📷 תמונה' ? '📷 Photo' : n.body],
    staff: (m, n) => ["Message de l'équipe LiDress", n.body],
    review: (m, n) => ['Vous avez reçu une nouvelle note', n.body],
    listing_deleted: (m) => [`Votre robe « ${m.dress ?? ''} » a été retirée du site`, m.reason ?? ''],
    listing_fix: (m) => [`Votre robe « ${m.dress ?? ''} » est à corriger`, `${m.reason ?? ''} Tant qu'elle n'est pas corrigée et republiée, elle n'apparaît pas dans le catalogue.`],
    listing_edited: (m) => [`Notre équipe a corrigé les détails de « ${m.dress ?? ''} »`, m.reason ?? ''],
  },
};

export function notifText(n) {
  const build = TEXT[lang]?.[n.kind];
  if (!build) {   // Hebrew: the words the database wrote. It joins ל or מ to a name without a hyphen, so ones in Latin letters get it here.
    const hyphen = (s) => s?.replace(/(^|[^א-ת])([ולמבכהש])(?=[A-Za-zÀ-ɏ])/g, '$1$2-');
    return [hyphen(n.title), ['chat', 'question', 'staff', 'review'].includes(n.kind) ? n.body : hyphen(n.body)];   // what women wrote stays as it is
  }
  return build(n.meta || {}, n);
}
