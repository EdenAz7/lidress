import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Heart, Loader, ErrorBox, Empty, Chip } from '../components/ui.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { fetchListing } from '../lib/api.js';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { ils, imgUrl, LISTING_STATUS, sizeLabel } from '../lib/format.js';

export default function Listing() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState(undefined);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState(false);

  useEffect(() => { fetchListing(id).then(setL).catch((e) => setErr(errorText(e))); }, [id]);

  if (err) return <main className="page pad"><ErrorBox>{err}</ErrorBox></main>;
  if (l === undefined) return <Loader />;
  if (!l) return <Empty title="השמלה לא נמצאה" text="ייתכן שהפרסום הוסר או הושהה." action={<Link to="/catalog" className="btn btn-primary">לקטלוג</Link>} />;

  const imgs = (l.listing_images || []).slice().sort((a, b) => a.position - b.position);
  const mine = user?.id === l.owner_id;
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: l.title, url }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  return (
    <>
      <main className="page has-footer">
        <div className="gallery">
          <div className="gallery-track">
            {imgs.length ? imgs.map((im, i) => <img key={im.id} src={imgUrl(im.url)} alt={`${l.title}, תמונה ${i + 1} מתוך ${imgs.length}`} />)
              : <div className="noimg tall"><Icon name="dress" size={56} /></div>}
          </div>
          <div className="gallery-top">
            <button type="button" className="heart-btn static" aria-label="חזרה" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/catalog'))}><Icon name="back" /></button>
            <div className="row gap8">
              <button type="button" className="heart-btn static" aria-label="שיתוף" onClick={share}><Icon name="share" size={20} /></button>
              <Heart listingId={l.id} />
            </div>
          </div>
          {imgs.length > 1 && <span className="gallery-count">{imgs.length} תמונות · החליקי לצפייה</span>}
          {copied && <span className="toast" role="status">הקישור הועתק</span>}
        </div>

        <div className="pad stack18">
          <div className="stack6">
            {l.is_sample && <Chip tone="warn">שמלה לדוגמה · אי אפשר להזמין</Chip>}
            {mine && l.hidden_at && <p className="errbox">השמלה הוסתרה על ידי צוות LiDress ולא מופיעה בקטלוג. הסיבה: {l.hidden_reason}</p>}
            {mine && l.status !== 'active' && <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>}
            <h1 className="h1">{l.title}</h1>
            <p className="price-lg">{ils(l.price_event)} <small>לאירוע, עד 3 ימים{l.price_extra_day ? ` · יום נוסף ${ils(l.price_extra_day)}` : ''}</small></p>
          </div>
          <div className="wrap8">
            <span className="tag">{sizeLabel(l)}</span>
            <span className="tag">{l.category}</span>
            {l.color && <span className="tag">{l.color}</span>}
            {l.length && <span className="tag">{l.length}</span>}
            {l.sleeve && <span className="tag">שרוול: {l.sleeve}</span>}
            {l.modest && <span className="tag">סגנון צנוע</span>}
            {l.brand && <span className="tag">{l.brand}</span>}
            <span className="tag">מצב: {l.condition}</span>
          </div>
          {l.description && <p className="body">{l.description}</p>}

          <section className="infobox">
            <div className="info-row">
              <Icon name="shield" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>פיקדון {ils(l.deposit)}</strong><br /><span className="muted">תפיסת מסגרת באשראי יום-יומיים לפני המסירה. זה לא חיוב, והמסגרת משתחררת אחרי אישור ההחזרה.</span></div>
            </div>
            <div className="info-row">
              <Icon name="drop" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>{l.cleaning === 'included' ? 'ניקוי כלול במחיר' : 'מחזירים אחרי ניקוי יבש'}</strong><br />
                <span className="muted">{l.cleaning === 'included' ? 'מחזירים בלי ניקוי. המשכירה דואגת לניקוי.' : 'השוכרת דואגת לניקוי יבש לפני ההחזרה.'}</span></div>
            </div>
            <div className="info-row">
              <Icon name="pin" style={{ color: '#782345', flexShrink: 0 }} />
              <div><strong>איסוף עצמי, {l.city}{l.area_note ? ` (${l.area_note})` : ''}</strong><br /><span className="muted">הכתובת המדויקת והטלפון נמסרים רק אחרי תשלום.</span></div>
            </div>
          </section>

          <section className="row gap12">
            <span className="avatar" aria-hidden="true">{(l.owner?.first_name || '?').slice(0, 1)}</span>
            <div className="stack2">
              <strong>{l.owner?.first_name || 'משכירה'}</strong>
              <span className="muted small">{l.owner?.city}{l.owner?.created_at ? ` · ב-LiDress מ${new Date(l.owner.created_at).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })}` : ''}</span>
            </div>
          </section>
          {!mine && !l.is_sample && (
            <button type="button" className="btn-link muted small" style={{ alignSelf: 'flex-start' }}
              onClick={() => (user ? setReport(true) : nav(`/login?next=/d/${l.id}`))}>דיווח על השמלה</button>
          )}
        </div>
      </main>
      <footer className="actionbar">
        <div className="stack2">
          <strong className="fs18">{ils(l.price_event)}</strong>
          <span className="muted small">+ פיקדון {ils(l.deposit)} בנפרד</span>
        </div>
        {mine ? <Link to={`/publish/${l.id}`} className="btn btn-primary grow">עריכת השמלה</Link>
          : l.is_sample ? <button type="button" className="btn btn-primary grow" disabled>שמלה לדוגמה</button>
          : <Link to={`/d/${l.id}/book`} className="btn btn-primary grow">בקשת השכרה</Link>}
      </footer>
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="listing" targetId={l.id} title="דיווח על השמלה" />
    </>
  );
}
