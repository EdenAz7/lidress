import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Stars from './Stars.jsx';
import Review from './Review.jsx';
import { supabase } from '../lib/supabase.js';
import { fetchRating, REVIEW_FIELDS } from '../lib/api.js';
import { t } from '../lib/i18n.js';

// What earlier owners said about the renter, for the owner who has to answer her request.
export default function RenterRating({ id, name }) {
  const [rating, setRating] = useState(undefined);
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    fetchRating(id).then(setRating, () => {});
    supabase.from('reviews').select(REVIEW_FIELDS).eq('target_id', id).eq('author_role', 'owner').is('hidden_at', null)
      .order('created_at', { ascending: false }).limit(3).then(({ data }) => setReviews(data || []));
  }, [id]);
  if (rating === undefined) return null;
  const n = rating?.count_renter || 0;
  return (
    <section className="infobox stack8" aria-label={t("הדירוג של {0} כשוכרת", [name])}>
      <div className="row between gap8 wrap">
        <strong className="fs16">{t("הדירוג של {0} כשוכרת", [name])}</strong>
        {n > 0 && <span className="row gap6 small"><Stars value={rating.avg_renter} size={16} /> <b>{rating.avg_renter}</b> · {n === 1 ? t("דירוג אחד") : t("{0} דירוגים", [n])}</span>}
      </div>
      {n === 0 && <span className="muted small">{t("עוד אין לה דירוגים ממשכירות. אפשר לשאול אותה בצ׳אט לפני שמאשרים.")}</span>}
      {reviews.map((rv) => <Review key={rv.id} rv={rv} />)}
      <Link to={`/u/${id}`} className="link-strong small">{t("לפרופיל של {0}", [name])}</Link>
    </section>
  );
}
