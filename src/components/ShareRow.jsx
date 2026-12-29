import { useState } from 'react';
import Icon from './Icon.jsx';
import { SocialIcon } from './SocialLinks.jsx';
import { ils } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// Copies also where the browser has no clipboard of its own, or refuses it.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way, below */ }
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  box.style.cssText = 'position:fixed;opacity:0';
  document.body.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}

// Two buttons (Eden, 2026-12-29): WhatsApp with a few words and the link, and "copy link" for everywhere else.
function ShareRow({ title, hint, words, path }) {
  const [done, setDone] = useState(null);   // true = copied, false = couldn't
  const url = window.location.origin + path;
  const copy = async () => {
    const ok = await copyText(url);
    setDone(ok);
    if (ok) setTimeout(() => setDone(null), 2500);
  };
  return (
    <section className="share-row" aria-label={title}>
      <div className="stack2"><strong>{title}</strong>{hint && <span className="muted small">{hint}</span>}</div>
      <div className="row gap8 wrap">
        <a href={`https://wa.me/?text=${encodeURIComponent(`${words}\n${url}`)}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm"><SocialIcon name="whatsapp" size={22} />{t("וואטסאפ")}</a>
        <button type="button" className="btn btn-outline btn-sm" onClick={copy}><Icon name={done ? 'check' : 'link'} size={18} />{done ? t("הקישור הועתק") : t("העתקת קישור")}</button>
      </div>
      <span className={done === false ? 'small' : 'sr-only'} role="status">{done ? t("הקישור הועתק") : done === false ? <>{t("לא הצלחנו להעתיק. זה הקישור:")} <span dir="ltr" className="share-url">{url}</span></> : ''}</span>
    </section>
  );
}

// Under the details of a dress: she asks her friends before she decides. Its owner shares it as hers.
export function ShareDress({ l, mine }) {
  const about = `${l.title}, ${ils(l.price_event)} ${t("לאירוע")}`;
  return <ShareRow title={mine ? t("לשתף את השמלה שלך") : t("רוצה להתייעץ עם חברות?")} path={`/d/${l.id}`}
    words={`${mine ? t("השמלה שלי להשכרה ב-LiDress:") : t("מה דעתך על השמלה הזאת?")}\n${about}`} />;
}

// All her dresses in one link: in her closet, and right after she published a dress.
export function ShareCloset({ userId }) {
  return <ShareRow title={t("שתפי את הארון שלי")} hint={t("קישור אחד לכל השמלות שלך, גם לאינסטגרם.")} path={`/u/${userId}`} words={t("השמלות שלי להשכרה ב-LiDress:")} />;
}
