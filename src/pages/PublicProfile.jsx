import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TopBar, ListingCard, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import Stars from '../components/Stars.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { fetchListings, fetchRating, REVIEW_FIELDS } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { timeAgo } from '../lib/format.js';
import { t, locale } from '../lib/i18n.js';

// Public page of a member: first name, city, ratings, active dresses and what others wrote.
export default function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [p, setP] = useState(undefined);
  const [rating, setRating] = useState(null);
  const [items, setItems] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [tab, setTab] = useState('owner');
  const [err, setErr] = useState('');
  const [report, setReport] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('profiles').select('id, first_name, city, created_at').eq('id', id).maybeSingle();
      if (error) throw error;
      setP(data);
      if (!data) return;
      const [rt, ls, rv] = await Promise.all([
        fetchRating(id),
        supabase.from('listings').select('id').eq('owner_id', id).eq('status', 'active'),
        supabase.from('reviews').select(REVIEW_FIELDS).eq('target_id', id).order('created_at', { ascending: false }).limit(30),
      ]);
      setRating(rt);
      setReviews(rv.data || []);
      setItems(await fetchListings({ ids: (ls.data || []).map((x) => x.id), limit: 60 }));
    })().catch((e) => setErr(errorText(e)));
  }, [id]);

  if (err) return <><TopBar title={t("פרופיל")} /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (p === undefined) return <Loader />;
  if (!p) return <><TopBar title={t("פרופיל")} /><Empty icon="user" title={t("המשתמשת לא נמצאה")} /></>;

  const shown = reviews.filter((r) => (tab === 'owner' ? r.author_role === 'renter' : r.author_role === 'owner'));
  return (
    <>
      <TopBar title={p.first_name || t("פרופיל")} />
      <main className="page wide pad stack18">
        <section className="row gap14">
          <span className="avatar lg" aria-hidden="true">{(p.first_name || '?').slice(0, 1)}</span>
          <div className="stack2 grow">
            <h1 className="h1">{p.first_name}</h1>
            <span className="muted small">{p.city}{p.created_at ? t(" · ב-LiDress מ{0}", [new Date(p.created_at).toLocaleDateString(locale, { month: 'long', year: 'numeric' })]) : ''}</span>
            {rating?.count_all > 0
              ? <span className="row gap6 small"><Stars value={rating.avg_all} size={16} /> <b>{rating.avg_all}</b> · {rating.count_all} {t("דירוגים")}</span>
              : <span className="muted small">{t("עוד אין דירוגים")}</span>}
          </div>
        </section>

        <section className="stack12">
          <h2 className="h2">{t("שמלות להשכרה")} {items ? `(${items.length})` : ''}</h2>
          {!items && <Loader />}
          {items?.length === 0 && <p className="muted">{t("אין כרגע שמלות פעילות.")}</p>}
          <div className="grid2 gap-cards">{items?.map((l) => <ListingCard key={l.id} l={l} />)}</div>
        </section>

        <section className="stack10">
          <h2 className="h2">{t("דירוגים")}</h2>
          <div role="tablist" className="seg">
            <button type="button" role="tab" aria-selected={tab === 'owner'} onClick={() => setTab('owner')}>{t("כמשכירה (")}{rating?.count_owner || 0})</button>
            <button type="button" role="tab" aria-selected={tab === 'renter'} onClick={() => setTab('renter')}>{t("כשוכרת (")}{rating?.count_renter || 0})</button>
          </div>
          {shown.length === 0 && <p className="muted small">{t("אין עדיין דירוגים כאן. דירוג אפשרי רק אחרי השכרה שהושלמה דרך LiDress.")}</p>}
          {shown.map((rv) => (
            <article key={rv.id} className="review">
              <div className="row between"><Stars value={rv.stars} size={14} /><span className="muted small">{timeAgo(rv.created_at)}</span></div>
              {rv.body && <p>{rv.body}</p>}
              <span className="muted small">{rv.author?.first_name}{rv.author?.city ? `, ${rv.author.city}` : ''}</span>
            </article>
          ))}
        </section>
        {user && user.id !== p.id && <button type="button" className="btn-link muted small" style={{ alignSelf: 'flex-start' }} onClick={() => setReport(true)}>{t("דיווח על המשתמשת")}</button>}
        {!user && <Link to="/login" className="small">{t("כניסה כדי לדווח")}</Link>}
      </main>
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="user" targetId={p.id} title={t("דיווח על משתמשת")} />
    </>
  );
}
