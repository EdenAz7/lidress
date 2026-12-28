import { useEffect, useState } from 'react';
import { ErrorBox, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { agorot, DISPUTE_KINDS, fmtTime, LATE_NOT_YET } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const OTHER = 'אחר';
const REASONS = {
  renter: ['האירוע בוטל או נדחה', 'מצאתי שמלה אחרת', 'טעיתי בתאריכים או במידה', 'לא הצלחנו לתאם מסירה', OTHER],
  owner: ['השמלה לא זמינה בתאריכים האלה', 'השמלה ניזוקה או בניקוי', 'לא הצלחנו לתאם מסירה', OTHER],
};

function Choices({ name, legend, options, value, onChange }) {
  return (
    <fieldset className="stack8 plain-fs">
      <legend className="field">{legend}</legend>
      {options.map(([k, label]) => (
        <label key={k} className="check"><input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} /><span>{label}</span></label>
      ))}
    </fieldset>
  );
}

// The dress came back late: while its owner confirms the return she chooses whether to give up the late price.
export function LateReturnSheet({ open, r, owed, title, text, confirm, onClose, onDone }) {
  const [choice, setChoice] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setChoice(''); setErr(''); } }, [open]);

  async function go() {
    if (!choice) return setErr(t("צריך לבחור אם לבקש תשלום על האיחור או לוותר."));
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('confirm_return', { p_id: r.id, p_waive: choice === 'waive' });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onDone();
  }
  return (
    <Sheet open={open} title={title} onClose={onClose}
      footer={<button type="button" className="btn btn-primary grow" disabled={busy} onClick={go}>{busy ? t("רגע…") : confirm}</button>}>
      <p className="muted" style={{ margin: 0 }}>{text}</p>
      <Choices name="late" legend={owed.days === 1 ? t("השמלה חזרה באיחור של יום עסקים אחד. מה עושים?") : t("השמלה חזרה באיחור של {0} ימי עסקים. מה עושים?", [owed.days])}
        options={[['waive', t("מוותרת על התשלום")], ['ask', t("מבקשת תשלום על האיחור: {0}", [agorot(owed.amount)])]]} value={choice} onChange={(k) => { setChoice(k); setErr(''); }} />
      <p className="muted small" style={{ margin: 0 }}>{t("הסכום לפי המחיר בהזמנה, עד גובה הפיקדון.")} {LATE_NOT_YET}</p>
      <ErrorBox>{err}</ErrorBox>
    </Sheet>
  );
}

// Cancel a booking, with a reason that the other side sees.
export function CancelSheet({ open, r, isOwner, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(''); setText(''); setErr(''); } }, [open]);

  async function go() {
    const why = reason === OTHER ? text.trim() : reason;
    if (!reason) return setErr(t("צריך לבחור סיבה."));
    if (why.length < 2) return setErr(t("צריך לכתוב מה הסיבה."));
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('cancel_rental', { p_id: r.id, p_reason: why });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onDone();
  }

  return (
    <Sheet open={open} title={t("לבטל את ההזמנה?")} onClose={onClose}
      footer={<><button type="button" className="btn btn-outline" onClick={onClose}>{t("חזרה")}</button>
        <button type="button" className="btn btn-primary grow" disabled={busy} onClick={go}>{busy ? t("רגע…") : t("ביטול ההזמנה")}</button></>}>
      <p className="muted" style={{ margin: 0 }}>{t("הצד השני יקבל עדכון עם הסיבה. אי אפשר לחזור מביטול.")}{r.status === 'paid' ? ' ' + t("החזרים לפי מדיניות הביטול [נוסח מדיניות הביטול ממתין לאישור משפטי].") : ''}</p>
      <Choices name="cancel-reason" legend={t("למה את מבטלת?")} value={reason} onChange={setReason}
        options={REASONS[isOwner ? 'owner' : 'renter'].map((x) => [x, t(x)])} />
      {reason === OTHER && <label className="field">{t("הסיבה")}<input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} /></label>}
      <ErrorBox>{err}</ErrorBox>
    </Sheet>
  );
}

// Report a problem on a booking: what kind, and what happened. The team decides.
export function DisputeSheet({ open, r, isOwner, onClose, onDone }) {
  const [kind, setKind] = useState('');
  const [details, setDetails] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setKind(''); setDetails(''); setErr(''); } }, [open]);
  const kinds = r.status === 'paid' ? ['not_received', 'not_as_described', 'other']
    : isOwner ? ['damage', 'dirty', 'late', 'not_returned', 'other'] : ['not_as_described', 'damage', 'dirty', 'other'];

  async function go() {
    if (!kind) return setErr(t("צריך לבחור מה הבעיה."));
    if (details.trim().length < 10) return setErr(t("צריך לתאר מה קרה, לפחות במשפט אחד."));
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('open_dispute', { p_id: r.id, p_kind: kind, p_details: details.trim() });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onDone();
  }

  return (
    <Sheet open={open} title={t("דיווח על בעיה")} onClose={onClose}
      footer={<button type="button" className="btn btn-primary grow" disabled={busy} onClick={go}>{busy ? t("שולחת…") : t("פתיחת בירור")}</button>}>
      <Choices name="dispute-kind" legend={t("מה הבעיה?")} value={kind} onChange={setKind} options={kinds.map((k) => [k, DISPUTE_KINDS[k]])} />
      <label className="field">{t("מה קרה?")}
        <textarea rows={5} value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} placeholder={t("מתי זה קרה, מה ראית, ומה סיכמתן")} />
        <span className="hint">{t("הצד השני וצוות LiDress יראו את מה שכתבת. אחרי השליחה אפשר לצרף תמונות בעמוד ההזמנה.")}</span>
      </label>
      <ErrorBox>{err}</ErrorBox>
    </Sheet>
  );
}

// What was reported, and the team's decision once there is one.
export function DisputeBox({ r, isOwner }) {
  const [d, setD] = useState(null);
  const [decision, setDecision] = useState(null);
  useEffect(() => {
    supabase.from('rental_disputes').select('opened_by, kind, details, created_at').eq('rental_id', r.id).maybeSingle().then(({ data }) => setD(data));
    supabase.from('rental_events').select('at, note, to_status').eq('rental_id', r.id).eq('from_status', 'disputed').order('at', { ascending: false }).limit(1)
      .then(({ data }) => setDecision(data?.[0] || null));
  }, [r.id, r.status]);
  if (!d && !decision) return null;
  const by = d && (d.opened_by === (isOwner ? r.owner_id : r.renter_id) ? t("דיווחת") : t("{0} דיווחה", [d.opened_by === r.owner_id ? r.owner?.first_name : r.renter?.first_name]));
  return (
    <section className="infobox stack8" aria-label={t("בירור")}>
      {d && (
        <>
          <strong className="fs16">{t("בירור")}: {DISPUTE_KINDS[d.kind]}</strong>
          <span className="muted small">{by} · {fmtTime(d.created_at)}</span>
          <p className="pre">{d.details}</p>
        </>
      )}
      {decision ? (
        <div className="okbox stack4">
          <strong>{t("ההחלטה של צוות LiDress")}: {decision.to_status === 'completed' ? t("ההשכרה נסגרה כהושלמה") : t("ההזמנה בוטלה")}</strong>
          {decision.note && <span>{decision.note}</span>}
          <span className="small">{fmtTime(decision.at)}</span>
        </div>
      ) : <span className="small">{t("הצוות בודק. ההחלטה תופיע כאן, ותגיע אלייך התראה.")}</span>}
    </section>
  );
}
