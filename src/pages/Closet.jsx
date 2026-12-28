import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, ErrorBox, Empty, Chip, Confirm } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { LISTING_FIELDS, removeListingFiles } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { readDraft } from '../lib/draft.js';
import { coverOf, LISTING_STATUS, ils, imgUrl, sizeLabel } from '../lib/format.js';
import { t } from '../lib/i18n.js';

export default function Closet() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(null);   // a dress she started and didn't finish, on this device
  const kept = !!useLocation().state?.kept;

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('listings').select(LISTING_FIELDS).eq('owner_id', user.id).neq('status', 'removed').order('created_at', { ascending: false });
    if (error) return setErr(errorText(error));
    setRows(data);
  }, [user.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { readDraft(`dress:${user.id}`).then((d) => setWaiting(d || null)); }, [user.id]);

  async function setStatus(l, status) {
    setErr('');
    const { error } = await supabase.from('listings').update({ status }).eq('id', l.id);
    if (error) return setErr(errorText(error));
    load();
  }
  async function remove() {
    setBusy(true); setErr('');
    const { error } = await supabase.from('listings').delete().eq('id', del.id);
    if (!error) await removeListingFiles(user.id, (del.listing_images || []).flatMap((im) => [im.url, im.thumb_url]));
    setBusy(false); setDel(null);
    if (error) {
      // a dress with rental history cannot be deleted; hide it instead
      if (/foreign key|rentals/i.test(error.message)) { await setStatus(del, 'removed'); return; }
      return setErr(errorText(error));
    }
    load();
  }

  return (
    <>
      <TopBar title={t("הארון שלי")} to="/me" end={<Link to="/publish" className="btn btn-sm btn-primary"><Icon name="plus" size={16} width={2.2} />{t("הוספה")}</Link>} />
      <main className="page wide pad stack12">
        <ErrorBox>{err}</ErrorBox>
        {!rows && !err && <Loader />}
        {waiting && (
          <section className="infobox stack8" role={kept ? 'status' : undefined}>
            <strong>{kept ? t("הטיוטה נשמרה במכשיר הזה") : t("יש לך שמלה שהתחלת לפרסם")}</strong>
            <span className="small">{waiting.f?.title?.trim() || t("בלי שם")} · {t("השמלה תופיע בארון אחרי שיושלמו כל הפרטים.")}</span>
            <Link to="/publish" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }}>{t("להמשיך מאיפה שעצרת")}</Link>
          </section>
        )}
        {rows && rows.length === 0 && !waiting && (
          <Empty icon="hanger" title={t("הארון שלך ריק")} text={t("פרסמי שמלה ותתחילי להרוויח ממנה.")} action={<Link to="/publish" className="btn btn-primary">{t("לפרסם שמלה")}</Link>} />
        )}
        {rows?.length > 0 && <Link to="/calendar" className="link-strong gap8"><Icon name="calendar" size={20} /> {t("היומן שלי: השכרות וחסימות של כל השמלות")}</Link>}
        {rows?.map((l) => {
          const img = coverOf(l);
          const st = LISTING_STATUS[l.status];
          return (
            <article key={l.id} className="ocard">
              <Link to={`/d/${l.id}`} aria-label={l.title}>
                {img ? <img src={imgUrl(img)} alt="" /> : <span className="ocard-noimg"><Icon name="camera" /></span>}
              </Link>
              <div className="stack4 grow minw0">
                {l.hidden_at ? <Chip tone="err">{t("הוסתרה ע״י הצוות")}</Chip> : l.fix_at ? <Chip tone="err">{t("מחכה לתיקון שלך")}</Chip> : <Chip tone={st?.tone}>{st?.label}</Chip>}
                <strong>{l.title}</strong>
                {l.hidden_at && <span className="small" style={{ color: 'var(--red)' }}>{t("הסיבה:")} {l.hidden_reason}{t(". לשאלות אפשר לפנות לשירות.")}</span>}
                {!l.hidden_at && l.fix_at && <span className="small" style={{ color: 'var(--red)' }}>{t("מה לתקן:")} {l.fix_reason}<br />{t("עד אז השמלה לא מופיעה בקטלוג.")}</span>}
                <span className="muted small">{ils(l.price_event)} {t("לאירוע ·")} {sizeLabel(l)}</span>
                {l.late_fee === null && <span className="small">{t("עוד לא קבעת מחיר לכל יום איחור.")} <Link to={`/publish/${l.id}`} state={{ step: 2 }} className="link-strong">{t("לקביעת המחיר")}</Link></span>}
                <div className="row gap14 small wrap">
                  <Link to={`/publish/${l.id}`} className="link-strong">{!l.hidden_at && l.fix_at ? t("לתיקון ולפרסום מחדש") : t("עריכה")}</Link>
                  {!l.hidden_at && l.status === 'active' && <button type="button" className="btn-link" onClick={() => setStatus(l, 'paused')}>{t("השהיה")}</button>}
                  {!l.hidden_at && !l.fix_at && l.status === 'paused' && <button type="button" className="btn-link" onClick={() => setStatus(l, 'active')}>{t("החזרה לפרסום")}</button>}
                  <button type="button" className="btn-link muted" onClick={() => setDel(l)}>{t("מחיקה")}</button>
                </div>
              </div>
            </article>
          );
        })}
        {rows?.length > 0 && <p className="muted small center">{t("השהיה לא מבטלת הזמנות קיימות.")}</p>}
      </main>
      <Confirm open={!!del} title={t("למחוק את השמלה?")} text={t("השמלה והתמונות שלה יימחקו, ואי אפשר לשחזר אותן. הזמנות קודמות שלה יישארו ברשימת ההזמנות שלך.")} confirmLabel={t("מחיקה")}
        busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />
    </>
  );
}
