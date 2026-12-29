import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import TermsNote from '../components/TermsNote.jsx';
import { Chip, ErrorBox, TopBar } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtRange, imgUrl, notHandedOver, PAY_NOT_YET, STATUS } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// "Cancel a transaction", linked at the bottom of every page. A booking is cancelled on its own page; whoever has no
// account, or can't cancel there any more, sends a request to the team.
export default function Cancel() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!user) return;
    supabase.from('rentals').select('id, code, status, start_date, end_date, snapshot, owner_id')
      .or(`renter_id.eq.${user.id},owner_id.eq.${user.id}`).in('status', ['pending', 'approved', 'paid']).order('start_date')
      .then(({ data, error }) => {
        if (error) return setErr(errorText(error));
        // the same as the "cancel" button on the page of the booking: an owner declines a request, and doesn't cancel it
        setRows(data.filter((r) => !notHandedOver(r) && !(r.status === 'pending' && r.owner_id === user.id)));
      });
  }, [user]);

  return (
    <>
      <TopBar title={t("ביטול עסקה")} />
      <main className="page pad stack18">
        {user ? (
          <section className="stack10">
            <h2 className="h2">{t("ההזמנות שאפשר לבטל")}</h2>
            {rows.length === 0 && <p className="muted" style={{ margin: 0 }}>{t("אין לך עכשיו הזמנה שאפשר לבטל באתר.")}</p>}
            {rows.map((r) => (
              <Link key={r.id} to={`/r/${r.id}`} className="row gap12 owner-link">
                {r.snapshot?.image && <img src={imgUrl(r.snapshot.image)} alt="" className="thumb" />}
                <span className="stack4 grow minw0">
                  <strong>{r.snapshot?.title}</strong>
                  <span className="muted small">{r.code} · {fmtRange(r.start_date, r.end_date)}</span>
                  <span><Chip tone={STATUS[r.status]?.tone}>{STATUS[r.status]?.label}</Chip></span>
                </span>
                <Icon name="forward" size={18} />
              </Link>
            ))}
            <ErrorBox>{err}</ErrorBox>
          </section>
        ) : (
          <section className="stack10">
            <p className="body">{t("יש לך חשבון? מבטלים בעמוד ההזמנה, ורואים כאן את כל ההזמנות שאפשר לבטל.")}</p>
            <Link to="/login?next=/cancel" className="btn btn-primary btn-block">{t("כניסה לחשבון")}</Link>
          </section>
        )}
        <section className="stack10">
          <h2 className="h2">{t("אין לך חשבון, או שלא מצאת את ההזמנה?")}</h2>
          <p className="body">{t("שולחים בקשת ביטול בטופס קצר. מועד הביטול הוא הרגע שבו הבקשה נשלחה.")}</p>
          <Link to="/support?cat=cancel" className="btn btn-outline btn-block">{t("בקשת ביטול בטופס")}</Link>
        </section>
        <section className="infobox stack8 small">
          <strong className="fs16">{t("מה מקבלים בחזרה")}</strong>
          <ul className="bullets">
            <li>{t("לפני התשלום: הביטול לא עולה כסף.")}</li>
            <li>{t("אחרי תשלום המקדמה, עד 2 ימי עסקים לפני האיסוף: החזר, פחות 5% מדמי ההשכרה או 100 ₪, הנמוך מביניהם.")}</li>
            <li>{t("פחות מ-2 ימי עסקים לפני האיסוף: המקדמה לא מוחזרת.")}</li>
            <li>{t("המשכירה ביטלה: השוכרת מקבלת החזר מלא.")}</li>
          </ul>
          <span>{t("הכללים האלה לא גורעים מזכות ביטול שהחוק נותן.")}</span>
          <span className="muted">{t("זה סיכום קצר. הנוסח המלא של תנאי הביטול יעלה לאתר לפני שהתשלום יתחיל.")} {PAY_NOT_YET}</span>
        </section>
        <TermsNote />
      </main>
    </>
  );
}
