import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BottomNav, ListingCard, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import { fetchListings } from '../lib/api.js';
import { errorText } from '../lib/supabase.js';
import { useFavActions } from '../lib/favorites.jsx';
import { t } from '../lib/i18n.js';

export default function Favorites() {
  const { ids, loaded } = useFavActions();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const key = [...ids].sort().join(',');

  useEffect(() => {
    if (!loaded) return;   // still asking which ones were saved
    fetchListings({ ids: [...ids], limit: 200 }).then(setItems).catch((e) => setErr(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loaded]);

  const hidden = items ? ids.size - items.length : 0;
  return (
    <>
      <header className="topbar plain"><h1 className="topbar-title">{t("מועדפים")}</h1></header>
      <main className="page wide pad stack12">
        <ErrorBox>{err}</ErrorBox>
        {!items && !err && <Loader />}
        {items && items.length === 0 && (
          <Empty icon="heart" title={t("עוד לא שמרת שמלות")} text={t("לחצי על הלב בשמלה שאהבת, והיא תחכה לך כאן.")}
            action={<Link to="/catalog" className="btn btn-primary">{t("גלי שמלות")}</Link>} />
        )}
        {items && items.length > 0 && <p className="muted small">{items.length} {t("שמלות שמורות")}</p>}
        {hidden > 0 && <p className="muted small">{hidden} {t("שמלות ששמרת כבר לא זמינות כרגע.")}</p>}
        <div className="grid2 gap-cards">{items?.map((l) => <ListingCard key={l.id} l={l} />)}</div>
      </main>
      <BottomNav />
    </>
  );
}
