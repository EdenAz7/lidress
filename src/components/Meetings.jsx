import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { Chip, ErrorBox, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { addDays, fmtDay, ilParts, ilToIso, todayIL } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const TITLE = { fitting: t("מדידה לפני ההשכרה"), handover: t("מסירת השמלה"), return: t("החזרת השמלה") };
const HINT = { fitting: t("אפשר למדוד את השמלה לפני ההשכרה. הציעי תאריך, שעה ומקום."), handover: t("עוד לא נקבע. הציעי תאריך, שעה ומקום."), return: t("אפשר לקבוע כבר עכשיו, או אחרי האירוע.") };
const later = (a, b) => (a > b ? a : b);

// When and where the two sides meet: one proposes, the other confirms or proposes something else.
export default function Meetings({ r, other }) {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [edit, setEdit] = useState(null);
  const [f, setF] = useState({ day: '', time: '', place: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rental_meetings').select('stage, at, place, proposed_by, confirmed_at, updated_at').eq('rental_id', r.id);
    if (error) return setErr(errorText(error));
    setRows(data);
  }, [r.id]);
  useEffect(() => {
    load();
    const ch = supabase.channel('meetings-' + r.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rental_meetings', filter: `rental_id=eq.${r.id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [r.id, load]);

  const today = todayIL();
  // the same limits the database checks
  const limits = (stage) => (stage === 'fitting' ? { min: today, max: addDays(r.start_date, -1) } : stage === 'handover'
    ? { min: later(addDays(r.start_date, -1), today), max: r.end_date }
    : { min: later(r.start_date, today), max: addDays(later(r.end_date, today), 7) });

  function open(stage) {
    const m = rows?.find((x) => x.stage === stage);
    const p = m ? ilParts(m.at) : null;
    setF({ day: p?.day || (stage === 'fitting' ? '' : later(stage === 'handover' ? r.start_date : r.end_date, limits(stage).min)), time: p?.time || '', place: m?.place || '' });
    setErr(''); setEdit(stage);
  }

  async function propose(e) {
    e.preventDefault();
    if (!f.day || !f.time) return setErr(t("צריך לבחור תאריך ושעה."));
    if (f.place.trim().length < 2) return setErr(t("צריך לכתוב איפה נפגשות."));
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('propose_meeting', { p_rental: r.id, p_stage: edit, p_at: ilToIso(f.day, f.time), p_place: f.place.trim() });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setEdit(null); load();
  }

  async function confirm(m) {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('confirm_meeting', { p_rental: r.id, p_stage: m.stage, p_seen: m.updated_at });
    setBusy(false);
    if (error) setErr(errorText(error));
    load();
  }

  // trying the dress on: only before the rental starts, and only when the owner marked it on the dress
  const fitting = r.status === 'paid' && (rows?.some((x) => x.stage === 'fitting') || (r.listing?.try_on && today < r.start_date));
  const stages = r.status === 'paid' ? [...(fitting ? ['fitting'] : []), 'handover', 'return'] : ['return'];
  return (
    <section className="stack10" aria-label={t("תיאום מסירה והחזרה")}>
      <h2 className="h2">{t("תיאום מסירה והחזרה")}</h2>
      {rows && stages.map((stage) => {
        const m = rows.find((x) => x.stage === stage);
        const p = m && ilParts(m.at);
        const mine = m?.proposed_by === user.id;
        return (
          <div key={stage} className="infobox stack8">
            <div className="row between gap8">
              <strong className="fs16">{TITLE[stage]}</strong>
              {m && <Chip tone={m.confirmed_at ? 'ok' : 'warn'}>{m.confirmed_at ? t("נקבע") : mine ? t("מחכה לאישור של {0}", [other?.first_name]) : t("מחכה לאישור שלך")}</Chip>}
            </div>
            {m ? (
              <>
                <span className="row gap8"><Icon name="clock" size={18} /> {fmtDay(p.day, { weekday: 'long', day: 'numeric', month: 'long' })}, <span dir="ltr">{p.time}</span></span>
                <span className="row gap8"><Icon name="pin" size={18} /> {m.place}</span>
              </>
            ) : <span className="muted small">{HINT[stage]}</span>}
            <div className="row gap10 wrap">
              {m && !m.confirmed_at && !mine && (stage !== 'fitting' || today < r.start_date) && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => confirm(m)}>{t("מתאים לי")}</button>}
              {(stage !== 'fitting' || today < r.start_date) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => open(stage)}>{!m ? t("הצעת מועד") : t("הצעת מועד אחר")}</button>}
            </div>
          </div>
        );
      })}
      {!edit && <ErrorBox>{err}</ErrorBox>}
      <Sheet open={!!edit} title={edit ? TITLE[edit] : ''} onClose={() => setEdit(null)}
        footer={<button type="submit" form="meeting-form" className="btn btn-primary grow" disabled={busy}>{busy ? t("שולחת…") : t("שליחת ההצעה")}</button>}>
        {edit && (
          <form id="meeting-form" onSubmit={propose} className="stack14" noValidate>
            <div className="grid2 gap10">
              <label className="field">{t("תאריך")}<input type="date" value={f.day} min={limits(edit).min} max={limits(edit).max} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
              <label className="field">{t("שעה")}<input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
            </div>
            <label className="field">{t("איפה נפגשות")}
              <input value={f.place} maxLength={200} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder={t("רחוב ומספר, או מקום ציבורי")} />
              <span className="hint">{t("רק את, {0} וצוות LiDress רואים את המקום.", [other?.first_name])}</span>
            </label>
            <ErrorBox>{err}</ErrorBox>
          </form>
        )}
      </Sheet>
    </section>
  );
}
