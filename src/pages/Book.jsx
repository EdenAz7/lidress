import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Calendar, { rangeHasBusy } from '../components/Calendar.jsx';
import { TopBar, Loader, ErrorBox } from '../components/ui.jsx';
import { fetchListing, fetchBusy } from '../lib/api.js';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { ils, imgUrl, todayIL, addDays, daysBetween, fmtRange, priceFor, includedDays, maxDays, businessDays, CLEANING_FREE_DAYS, MAX_CALENDAR_DAYS } from '../lib/format.js';

export default function Book() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState(null);
  const [busy, setBusy] = useState([]);
  const [range, setRange] = useState({ start: null, end: null });
  const [message, setMessage] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([fetchListing(id), fetchBusy(id)]).then(([a, b]) => { setL(a); setBusy(b); }).catch((e) => setErr(errorText(e)));
  }, [id]);

  if (err && !l) return <><TopBar title="בקשת השכרה" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (!l) return <Loader />;
  if (l.owner_id === user.id) return <><TopBar title="בקשת השכרה" /><main className="page pad"><p>זו השמלה שלך.</p></main></>;

  const minDate = addDays(todayIL(), 2);
  const { start, end } = range;
  const days = start && end ? daysBetween(start, end) + 1 : 0;
  // The new rental needs its own preparation days too, so busy days are widened by the listing's buffer.
  const buf = l.buffer_days || 0;
  const calBusy = buf ? busy.flatMap((b) => [b,
    { start_date: addDays(b.start_date, -buf), end_date: addDays(b.start_date, -1), kind: 'prep' },
    { start_date: addDays(b.end_date, 1), end_date: addDays(b.end_date, buf), kind: 'prep' }]) : busy;
  const clash = start && end && rangeHasBusy(calBusy, start, end);
  const inc = includedDays(l);
  const bd = start && end ? businessDays(start, end) : 0;
  const tooLong = days > MAX_CALENDAR_DAYS || bd > maxDays(l);
  const valid = start && end && !clash && !tooLong;
  const price = valid ? priceFor(l, start, end) : 0;
  const img = l.listing_images?.slice().sort((a, b) => a.position - b.position)[0]?.url;

  async function send() {
    setErr(''); setSending(true);
    const { data, error } = await supabase.rpc('request_rental', { p_listing: l.id, p_start: start, p_end: end, p_message: message });
    setSending(false);
    if (error) return setErr(errorText(error));
    nav(`/r/${data.id}?sent=1`, { replace: true });
  }

  return (
    <>
      <TopBar title="בקשת השכרה" />
      <main className="page pad stack14 has-footer">
        <section className="row gap12">
          {img && <img src={imgUrl(img)} alt="" className="thumb" />}
          <div className="stack2">
            <strong>{l.title}</strong>
            <span className="muted small">{ils(l.price_event)} לאירוע, עד {inc} ימי עסקים{l.price_extra_day ? ` · יום נוסף ${ils(l.price_extra_day)}` : ''}</span>
          </div>
        </section>

        <Calendar busy={calBusy} start={start} end={end} minDate={minDate} onPick={(s, e) => setRange({ start: s, end: e })} />

        <section className="sumbox" aria-live="polite">
          {!start && <p className="muted">בחרי את יום האיסוף.</p>}
          {start && !end && <p className="muted">עכשיו בחרי את יום ההחזרה.</p>}
          {clash && <p className="err-text">הטווח כולל ימים תפוסים. בחרי טווח אחר.</p>}
          {tooLong && <p className="err-text">אפשר להשכיר עד {maxDays(l)} ימי עסקים, ועד {MAX_CALENDAR_DAYS} ימים בסך הכל.</p>}
          {valid && (
            <>
              <div className="sumrow"><strong>{fmtRange(start, end)}</strong><span>{bd} ימי עסקים</span></div>
              <div className="sumrow"><span>דמי השכרה (עד {inc} ימי עסקים)</span><span>{ils(l.price_event)}</span></div>
              <div className="sumrow muted small"><span>שישי ושבת לא נספרים{l.cleaning === 'renter' ? `, וכלולים ${CLEANING_FREE_DAYS} ימים לניקוי יבש` : ''}</span><span>✓</span></div>
              {bd > inc && <div className="sumrow"><span>{bd - inc} ימי עסקים נוספים × {ils(l.price_extra_day)}</span><span>{ils((bd - inc) * l.price_extra_day)}</span></div>}
              <div className="sumrow"><span>דמי שירות</span><span>0 ₪</span></div>
              <div className="sumrow total"><span>לתשלום אחרי אישור</span><span>{ils(price)}</span></div>
              <div className="sumrow muted"><span>פיקדון (תפיסת מסגרת, לא חיוב)</span><span>{ils(l.deposit)}</span></div>
            </>
          )}
        </section>

        {valid && (
          <>
            <section className="infobox stack8 small">
              <strong className="fs16">מה קורה עכשיו</strong>
              <ol className="steps">
                <li>הבקשה נשלחת ל{l.owner?.first_name || 'משכירה'}. עדיין אין חיוב.</li>
                <li>יש לה עד 24 שעות לענות.</li>
                <li>אחרי אישור יש לך 12 שעות לשלם, ואז ההזמנה סופית.</li>
              </ol>
            </section>
            <label className="field">הודעה ל{l.owner?.first_name || 'משכירה'} (לא חובה)
              <textarea rows={3} value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} placeholder="למשל: האירוע בערב, אשמח לאסוף ביום חמישי" />
              <span className="hint">מספרי טלפון וקישורים מוסתרים עד התשלום.</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>קראתי ואני מסכימה ל<Link to="/terms">תנאי ההשכרה ומדיניות הביטול</Link></span>
            </label>
          </>
        )}
        <ErrorBox>{err}</ErrorBox>
      </main>
      <footer className="actionbar">
        <div className="stack2">
          <span className="muted small">לתשלום אחרי אישור</span>
          <strong className="fs18">{ils(price)}</strong>
        </div>
        <button type="button" className="btn btn-primary grow" disabled={!valid || !agree || sending} onClick={send}>
          {sending ? 'שולחת…' : 'שליחת בקשה'}
        </button>
      </footer>
    </>
  );
}
