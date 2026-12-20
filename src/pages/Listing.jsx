import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Heart, Loader, ErrorBox, Empty, Chip } from '../components/ui.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { fetchListing, fetchRating, REVIEW_FIELDS } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import Stars from '../components/Stars.jsx';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { ils, imgUrl, LISTING_STATUS, sizeLabel, includedDays, fmtHeight, CLEANING_FREE_DAYS, BASE_DAYS, timeAgo } from '../lib/format.js';
import { t, locale } from '../lib/i18n.js';

export default function Listing() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState(undefined);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState(false);

  const [rating, setRating] = useState(null);
  const [reviews, setReviews] = useState([]);

  useEffect(() => { fetchListing(id).then(setL).catch((e) => setErr(errorText(e))); }, [id]);
  useEffect(() => {
    if (!l?.owner_id) return;
    fetchRating(l.owner_id).then(setRating).catch(() => {});
    supabase.from('reviews').select(REVIEW_FIELDS).eq('listing_id', l.id).eq('author_role', 'renter').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setReviews(data || []));
  }, [l?.id, l?.owner_id]);

  if (err) return <main className="page pad"><ErrorBox>{err}</ErrorBox></main>;
  if (l === undefined) return <Loader />;
  if (!l) return <Empty title={t("השמלה לא נמצאה")} text={t("ייתכן שהפרסום הוסר או הושהה.")} action={<Link to="/catalog" className="btn btn-primary">{t("לקטלוג")}</Link>} />;

  const imgs = (l.listing_images || []).slice().sort((a, b) => a.position - b.position);
  const mine = user?.id === l.owner_id;
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: l.title, url }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  return (
    <>
      <main className="page wide has-footer listing-page">
        <div className="gallery">
          <div className="gallery-track">
            {imgs.length ? imgs.map((im, i) => <img key={im.id} src={imgUrl(im.url)} alt={t("{0}, תמונה {1} מתוך {2}", [l.title, i + 1, imgs.length])} />)
              : <div className="noimg tall"><Icon name="dress" size={56} /></div>}
          </div>
          <div className="gallery-top">
            <button type="button" className="heart-btn static" aria-label={t("חזרה")} onClick={() => (window.history.length > 1 ? nav(-1) : nav('/catalog'))}><Icon name="back" /></button>
            <div className="row gap8">
              <button type="button" className="heart-btn static" aria-label={t("שיתוף")} onClick={share}><Icon name="share" size={20} /></button>
              <Heart listingId={l.id} />
            </div>
          </div>
          {imgs.length > 1 && <span className="gallery-count">{imgs.length} {t("תמונות · החליקי לצפייה")}</span>}
          {copied && <span className="toast" role="status">{t("הקישור הועתק")}</span>}
        </div>

        <div className="pad stack18">
          <div className="stack6">
            {l.is_sample && <Chip tone="warn">{t("שמלה לדוגמה · אי אפשר להזמין")}</Chip>}
            {mine && l.hidden_at && <p className="errbox">{t("השמלה הוסתרה על ידי צוות LiDress ולא מופיעה בקטלוג. הסיבה:")} {l.hidden_reason}</p>}
            {mine && l.status !== 'active' && <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>}
            <h1 className="h1">{l.title}</h1>
            <p className="price-lg">{ils(l.price_event)} <small>{t("לאירוע, עד")} {includedDays(l)} {t("ימי עסקים")}{l.price_extra_day ? t(" · יום עסקים נוסף {0}", [ils(l.price_extra_day)]) : ''}</small></p>
          </div>
          <div className="wrap8">
            <span className="tag">{sizeLabel(l)}</span>
            <span className="tag">{t(l.category)}</span>
            {l.color && <span className="tag">{t(l.color)}</span>}
            {l.length && <span className="tag">{t(l.length)}</span>}
            {l.sleeve && <span className="tag">{t("שרוול:")} {t(l.sleeve)}</span>}
            {l.modest && <span className="tag">{t("סגנון צנוע")}</span>}
            {l.model_height && <span className="tag tag-strong"><Icon name="ruler" size={16} /> {t("בתמונות: אישה בגובה")} {fmtHeight(l.model_height)}</span>}
            {l.brand && <span className="tag">{l.brand}</span>}
            <span className="tag">{t("מצב:")} {t(l.condition)}</span>
          </div>
          {l.description && <p className="body">{l.description}</p>}

          <section className="infobox">
            <div className="info-row">
              <Icon name="shield" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>{t("פיקדון")} {ils(l.deposit)}</strong><br /><span className="muted">{t("תפיסת מסגרת באשראי יום-יומיים לפני המסירה. זה לא חיוב, והמסגרת משתחררת אחרי אישור ההחזרה.")}</span></div>
            </div>
            <div className="info-row">
              <Icon name="drop" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>{l.cleaning === 'included' ? t("ניקוי כלול במחיר") : t("מחזירים אחרי ניקוי יבש · {0} ימי עסקים נוספים חינם", [CLEANING_FREE_DAYS])}</strong><br />
                <span className="muted">{l.cleaning === 'included' ? t("מחזירים בלי ניקוי. המשכירה דואגת לניקוי.") : t("השוכרת דואגת לניקוי יבש לפני ההחזרה, ולכן המחיר כולל {0} ימי עסקים במקום {1}.", [includedDays(l), BASE_DAYS])}</span></div>
            </div>
            <div className="info-row">
              <Icon name="pin" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>{t("איסוף עצמי,")} {l.city}{l.area_note ? ` (${l.area_note})` : ''}</strong><br /><span className="muted">{t("הכתובת המדויקת והטלפון נמסרים רק אחרי תשלום.")}</span></div>
            </div>
          </section>

          <Link to={`/u/${l.owner_id}`} className="row gap12 owner-link">
            <span className="avatar" aria-hidden="true">{(l.owner?.first_name || '?').slice(0, 1)}</span>
            <div className="stack2 grow">
              <strong>{l.owner?.first_name || t("משכירה")}</strong>
              {rating?.count_owner > 0
                ? <span className="row gap4 small"><Stars value={rating.avg_owner} size={14} /> {rating.avg_owner} · {rating.count_owner} {t("דירוגים")}</span>
                : <span className="muted small">{t("עוד אין דירוגים")}</span>}
              <span className="muted small">{l.owner?.city}{l.owner?.created_at ? t(" · ב-LiDress מ{0}", [new Date(l.owner.created_at).toLocaleDateString(locale, { month: 'long', year: 'numeric' })]) : ''}</span>
            </div>
            <Icon name="forward" size={18} />
          </Link>
          {reviews.length > 0 && (
            <section className="stack10" aria-label={t("דירוגים על השמלה")}>
              <h2 className="h2">{t("מה אמרו על השמלה")}</h2>
              {reviews.map((rv) => (
                <article key={rv.id} className="review">
                  <div className="row between"><Stars value={rv.stars} size={14} /><span className="muted small">{timeAgo(rv.created_at)}</span></div>
                  {rv.body && <p>{rv.body}</p>}
                  <span className="muted small">{rv.author?.first_name}{rv.author?.city ? `, ${rv.author.city}` : ''}</span>
                </article>
              ))}
            </section>
          )}
          {!mine && !l.is_sample && (
            <button type="button" className="btn-link muted small" style={{ alignSelf: 'flex-start' }}
              onClick={() => (user ? setReport(true) : nav(`/login?next=/d/${l.id}`))}>{t("דיווח על השמלה")}</button>
          )}
        </div>
      </main>
      <footer className="actionbar">
        <div className="stack2">
          <strong className="fs18">{ils(l.price_event)}</strong>
          <span className="muted small">{t("+ פיקדון")} {ils(l.deposit)} {t("בנפרד")}</span>
        </div>
        {mine ? <Link to={`/publish/${l.id}`} className="btn btn-primary grow">{t("עריכת השמלה")}</Link>
          : l.is_sample ? <button type="button" className="btn btn-primary grow" disabled>{t("שמלה לדוגמה")}</button>
          : <Link to={`/d/${l.id}/book`} className="btn btn-primary grow">{t("בקשת השכרה")}</Link>}
      </footer>
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="listing" targetId={l.id} title={t("דיווח על השמלה")} />
    </>
  );
}
