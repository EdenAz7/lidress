import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, ErrorBox, Loader } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { t } from '../lib/i18n.js';

// The personal link at the bottom of a marketing message. Opening it is enough: no sign-in and no questions.
export default function Unsubscribe() {
  const { token } = useParams();
  const { reloadProfile } = useAuth();
  const [done, setDone] = useState(null);   // null = working, true, false = the link isn't known
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) { setDone(false); return; }
    supabase.rpc('unsubscribe_marketing', { p_token: token }).then(({ data, error }) => {
      if (error) return setErr(errorText(error));
      setDone(!!data);
      if (data) reloadProfile?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <>
      <TopBar title={t('הסרה מרשימת התפוצה')} to="/" />
      <main className="page pad stack14">
        <ErrorBox>{err}</ErrorBox>
        {done === null && !err && <Loader />}
        {done !== null && (
          <div className="empty" role="status">
            <span className="empty-icon"><Icon name={done ? 'check' : 'info'} size={36} /></span>
            <h2>{done ? t('הוסרת מרשימת התפוצה') : t('הקישור לא מוכר')}</h2>
            <p>{done ? t('לא נשלח לך יותר עדכונים ומבצעים. הודעות על ההזמנות שלך ימשיכו להגיע כרגיל.') : t('אפשר לבטל את העדכונים והמבצעים גם במסך ההגדרות.')}</p>
            <Link to="/settings" className="link-strong">{done ? t('התחרטת? אפשר לחזור במסך ההגדרות') : t('למסך ההגדרות')}</Link>
          </div>
        )}
      </main>
    </>
  );
}
