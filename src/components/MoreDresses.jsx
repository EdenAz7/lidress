import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListingCard } from './ui.jsx';
import { fetchListings } from '../lib/api.js';
import { t } from '../lib/i18n.js';

const MOST = 8;

function Row({ title, items, all }) {
  const id = useId();
  if (!items.length) return null;
  return (
    <section className="stack10" aria-labelledby={id}>
      <div className="row between gap12">
        <h2 className="h2 minw0" id={id}>{title}</h2>
        {all && <Link to={all} className="link-strong more-all">{t("הצג הכל")}</Link>}
      </div>
      <div className="more-row" role="list">
        {items.map((l) => <div key={l.id} role="listitem"><ListingCard l={l} /></div>)}
      </div>
    </section>
  );
}

// Under a dress (Eden, 2026-12-29): more from the same closet, and dresses like it (the same event type and one of its sizes)
// from other closets. A row with nothing to show isn't there, and the page works without them.
export default function MoreDresses({ l }) {
  const [hers, setHers] = useState([]);
  const [like, setLike] = useState([]);
  const sizes = l.sizes?.length ? l.sizes : l.size ? [l.size] : [];
  useEffect(() => {
    let alive = true;
    // one more than is shown: this dress is among hers
    fetchListings({ owner: l.owner_id, limit: MOST + 2 }).then((d) => alive && setHers(d.filter((x) => x.id !== l.id))).catch(() => {});
    if (l.category && sizes.length) fetchListings({ category: l.category, sizes, excludeOwner: l.owner_id, limit: MOST }).then((d) => alive && setLike(d)).catch(() => {});
    return () => { alive = false; };
  }, [l.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hers.length && !like.length) return null;
  const name = l.owner?.first_name;
  return (
    <div className="more-dresses stack22">
      <Row title={name ? t("עוד מהארון של {0}", [name]) : t("עוד מהארון שלה")} items={hers.slice(0, MOST)} all={hers.length > MOST ? `/u/${l.owner_id}` : null} />
      <Row title={t("שמלות דומות")} items={like} />
    </div>
  );
}
