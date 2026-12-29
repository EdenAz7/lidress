import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Heart, Loader, ErrorBox, Empty, Chip, TopBar } from '../components/ui.jsx';
import Gallery from '../components/Gallery.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { fetchListing, fetchRating, REVIEW_FIELDS } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import Avatar from '../components/Avatar.jsx';
import AskOwner from '../components/AskOwner.jsx';
import ListingDetails from '../components/ListingDetails.jsx';
import MoreDresses from '../components/MoreDresses.jsx';
import { copyText, ShareCloset, ShareDress } from '../components/ShareRow.jsx';
import Review from '../components/Review.jsx';
import Stars from '../components/Stars.jsx';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { ils, imgUrl, LISTING_STATUS } from '../lib/format.js';
import { useTitle } from '../components/PageFrame.jsx';
import { pageData } from '../lib/pageData.js';
import { dressTitle } from '../lib/seo.js';
import { pageView } from '../lib/analytics.js';
import { LANDING } from '../lib/landing.js';
import { t, locale } from '../lib/i18n.js';

// From one dress to another ("more dresses") the page starts anew, so nothing of the last one stays.
export default function Listing() {
  const { id } = useParams();
  return <DressPage key={id} id={id} />;
}

function DressPage({ id }) {
  const published = !!useLocation().state?.published;   // she comes from the form, and the dress has just gone live
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState(() => pageData(`/d/${id}`)?.listing);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState(false);

  const [rating, setRating] = useState(null);
  const [reviews, setReviews] = useState([]);
  useTitle(l && dressTitle(l));
  useEffect(() => { if (l) pageView(`/d/${l.id}`, dressTitle(l)); }, [l]);

  useEffect(() => { fetchListing(id).then(setL).catch((e) => setErr(errorText(e))); }, [id]);
  useEffect(() => {
    if (!l?.owner_id) return;
    fetchRating(l.owner_id).then(setRating).catch(() => {});
    supabase.from('reviews').select(REVIEW_FIELDS).eq('listing_id', l.id).eq('author_role', 'renter').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setReviews(data || []));
  }, [l?.id, l?.owner_id]);

  if (err) return <><TopBar title={t("שמלה")} to="/catalog" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (l === undefined) return <Loader />;
  if (!l) return <><TopBar title={t("שמלה")} to="/catalog" /><main className="page pad"><Empty title={t("השמלה לא נמצאה")} text={t("ייתכן שהפרסום הוסר או הושהה.")} action={<Link to="/catalog" className="btn btn-primary">{t("לקטלוג")}</Link>} /></main></>;

  const imgs = (l.listing_images || []).slice().sort((a, b) => a.position - b.position);
  const mine = !!user && user.id === l.owner_id;
  const more = LANDING.find((p) => p.filter?.category === l.category);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: l.title, url }); } catch { /* cancelled */ } }
    else if (await copyText(url)) { setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  return (
    <>
      <main className="page wide has-footer listing-page">
        <div className="listing-cols">
          <Gallery key={l.id} photos={imgs.map((im, i) => ({ key: im.id || im.url, src: imgUrl(im.url), alt: im.alt ? `${l.title}: ${im.alt}` : t("{0}, תמונה {1} מתוך {2}", [l.title, i + 1, imgs.length]) }))}>
            <div className="gallery-top">
              <button type="button" className="heart-btn static" aria-label={t("חזרה")} onClick={() => (window.history.length > 1 ? nav(-1) : nav('/catalog'))}><Icon name="back" /></button>
              <div className="row gap8">
                <button type="button" className="heart-btn static" aria-label={t("שיתוף")} onClick={share}><Icon name="share" size={20} /></button>
                <Heart listingId={l.id} />
              </div>
            </div>
            {copied && <span className="toast" role="status">{t("הקישור הועתק")}</span>}
          </Gallery>

          <div className="pad stack18">
            {published && mine && l.status === 'active' && !l.hidden_at && (
              <section className="okbox stack10">
                <strong className="fs16" role="status">{t("השמלה שלך באתר!")}</strong>
                <ShareCloset userId={l.owner_id} />
              </section>
            )}
            <ListingDetails l={l}>
              {l.is_sample && <Chip tone="warn">{t("שמלה לדוגמה · אי אפשר להזמין")}</Chip>}
              {mine && l.hidden_at && <p className="errbox">{t("השמלה הוסתרה על ידי צוות LiDress ולא מופיעה בקטלוג. הסיבה:")} {l.hidden_reason}</p>}
              {mine && l.status !== 'active' && <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>}
            </ListingDetails>
            {l.status === 'active' && !l.hidden_at && !l.is_sample && <ShareDress l={l} mine={mine} />}

            <Link to={`/u/${l.owner_id}`} className="row gap12 owner-link">
              <Avatar name={l.owner?.first_name} url={l.owner?.avatar_url} />
              <div className="stack2 grow">
                <strong>{l.owner?.first_name || t("משכירה")}</strong>
                {rating?.count_owner > 0
                  ? <span className="row gap4 small"><Stars value={rating.avg_owner} size={14} /> {rating.avg_owner} · {rating.count_owner} {t("דירוגים")}</span>
                  : <span className="muted small">{t("עוד אין דירוגים")}</span>}
                <span className="muted small">{l.owner?.city}{l.owner?.created_at ? t(" · ב-LiDress מ{0}", [new Date(l.owner.created_at).toLocaleDateString(locale, { month: 'long', year: 'numeric' })]) : ''}</span>
              </div>
              <Icon name="forward" size={18} />
            </Link>
            {!mine && !l.is_sample && l.status === 'active' && <AskOwner l={l} />}
            {reviews.length > 0 && (
              <section className="stack10" aria-label={t("דירוגים על השמלה")}>
                <h2 className="h2">{t("מה אמרו על השמלה")}</h2>
                {reviews.map((rv) => <Review key={rv.id} rv={rv} />)}
              </section>
            )}
            {more && <Link to={more.path} className="link-strong" style={{ alignSelf: 'flex-start' }}>{t("עוד {0}", [t(more.name)])}</Link>}
            {!mine && !l.is_sample && (
              <button type="button" className="btn-link muted small" style={{ alignSelf: 'flex-start' }}
                onClick={() => (user ? setReport(true) : nav(`/login?next=/d/${l.id}`))}>{t("דיווח על השמלה")}</button>
            )}
            {!mine && <Link to={`/support?cat=photo&from=/d/${l.id}`} className="muted small" style={{ alignSelf: 'flex-start' }}>{t("פורסמה כאן תמונה שלי בלי רשות")}</Link>}
          </div>
        </div>
        {/* outside the two columns: the photo stays in its place while they scroll, and must stop above these */}
        {!mine && <MoreDresses l={l} />}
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
