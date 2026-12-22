import { useState } from 'react';
import { Sheet, ErrorBox } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { REPORT_REASONS } from '../lib/admin.js';
import { t } from '../lib/i18n.js';

const BY_TARGET = {
  listing: ['inappropriate', 'misleading', 'fraud', 'other'],
  user: ['behavior', 'fraud', 'other'],
  review: ['inappropriate', 'misleading', 'other'],
  rental: ['damage', 'behavior', 'fraud', 'other'],
};

// Report a dress, a user or a rental to the LiDress team.
export default function ReportSheet({ open, onClose, targetType, targetId, title = t("דיווח לצוות LiDress") }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  function close() { setReason(''); setDetails(''); setErr(''); setDone(false); onClose(); }

  async function send() {
    if (!reason) return setErr(t("צריך לבחור סיבה."));
    setBusy(true); setErr('');
    const { error } = await supabase.from('reports').insert({ target_type: targetType, target_id: targetId, reason, details: details.trim() || null });
    setBusy(false);
    if (error) return setErr(/row-level security/i.test(error.message) ? t("שלחת הרבה דיווחים בשעה האחרונה. אפשר לנסות שוב מאוחר יותר.") : errorText(error));
    setDone(true);
  }

  return (
    <Sheet open={open} title={title} onClose={close}
      footer={done ? <button type="button" className="btn btn-primary grow" onClick={close}>{t("סגירה")}</button>
        : <button type="button" className="btn btn-primary grow" onClick={send} disabled={busy}>{busy ? t("שולחת…") : t("שליחת הדיווח")}</button>}>
      {done ? (
        <p className="okbox" role="status">{t("הדיווח התקבל. הצוות יבדוק אותו, והפרטים שלך לא נמסרים לצד השני.")}</p>
      ) : (
        <>
          <fieldset className="stack8" style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="field" style={{ marginBottom: 8 }}>{t("מה הבעיה?")}</legend>
            {BY_TARGET[targetType].map((k) => (
              <label key={k} className="check">
                <input type="radio" name="report-reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                <span>{t(REPORT_REASONS[k])}</span>
              </label>
            ))}
          </fieldset>
          <label className="field">{t("פרטים (לא חובה)")}
            <textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} placeholder={t("מה קרה? כמה שיותר פרטים יעזרו לנו לבדוק")} />
          </label>
          <ErrorBox>{err}</ErrorBox>
        </>
      )}
    </Sheet>
  );
}
