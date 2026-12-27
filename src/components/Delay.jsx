import { useCallback, useEffect, useState } from 'react';
import { Chip, Confirm, ErrorBox, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { fmtDay, ils, lateDays, lateFee, LATE_NOT_YET } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const day = (d) => fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' });

// Returning the dress later: the renter asks while she has it, and the owner approves or not. An approval moves the
// return date of the booking (answer_delay in the database). No answer = not approved.
export default function Delay({ r, isOwner = false, other, onChanged }) {
  const [rows, setRows] = useState(null);
  const [dates, setDates] = useState(null);     // the dates she may ask for: { first_day, last_day, booked }
  const [blocked, setBlocked] = useState(false); // the owner blocked some of these days for herself
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(null);         // the owner's answer, before she confirms it: { row, yes }
  const [f, setF] = useState({ day: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const out = r.status === 'handed_over';

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rental_delays').select('id, old_end, new_end, note, status').eq('rental_id', r.id).order('id', { ascending: false });
    if (error) return setErr(errorText(error));
    setRows(data);
    if (!out) return;
    if (!isOwner) {
      const { data: x } = await supabase.rpc('delay_dates', { p_rental: r.id });
      setDates(x?.[0] || null);
    } else if (data[0]?.status === 'pending' && r.listing_id) {
      const { data: b } = await supabase.from('blocks').select('id').eq('listing_id', r.listing_id).lte('start_date', data[0].new_end).gt('end_date', r.end_date).limit(1);
      setBlocked(!!b?.length);
    }
  }, [r.id, r.end_date, r.listing_id, out, isOwner]);
  useEffect(() => {
    load();
    const ch = supabase.channel('delays-' + r.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rental_delays', filter: `rental_id=eq.${r.id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [r.id, load]);

  async function send(e) {
    e.preventDefault();
    if (!f.day) return setErr(t("צריך לבחור תאריך."));
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('request_delay', { p_rental: r.id, p_new_end: f.day, p_note: f.note.trim() || null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setOpen(false); load();
  }
  async function answer() {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('answer_delay', { p_id: ask.row.id, p_approve: ask.yes });
    setBusy(false); setAsk(null);
    if (error) setErr(errorText(error));
    load(); onChanged?.();
  }

  if (!rows) return err ? <ErrorBox>{err}</ErrorBox> : null;
  const last = rows[0];
  const agreed = rows.filter((x) => x.status === 'approved');
  const name = other?.first_name || (isOwner ? t("השוכרת") : t("המשכירה"));

  // after the return, and for the owner between requests: only what was agreed
  if (!out || (isOwner && last?.status !== 'pending')) {
    if (!agreed.length) return err ? <ErrorBox>{err}</ErrorBox> : null;
    return (
      <>
        <p className="muted small" style={{ margin: 0 }}>{t("אושר איחור: מועד ההחזרה היה {0}, ועודכן ל-{1}.", [fmtDay(agreed.at(-1).old_end), fmtDay(agreed[0].new_end)])}</p>
        <ErrorBox>{err}</ErrorBox>
      </>
    );
  }

  if (isOwner) {
    return (
      <section className="infobox stack8" aria-label={t("בקשה להחזיר באיחור")}>
        <div className="row between gap8 wrap">
          <strong className="fs16">{t("בקשה להחזיר באיחור")}</strong><Chip tone="warn">{t("מחכה לתשובה שלך")}</Chip>
        </div>
        <span>{t("{0} מבקשת להחזיר את השמלה ב{1}, במקום ב{2}.", [name, day(last.new_end), day(last.old_end)])}</span>
        {last.note && <blockquote className="quote small">{t("״{0}״", [last.note])}</blockquote>}
        <span className="muted small">{t("אם תאשרי, עד התאריך החדש זה לא נחשב איחור. בלי תשובה שלך, האיחור לא מאושר.")}</span>
        {blocked && <span className="small"><strong>{t("שימי לב: חסמת את השמלה בחלק מהימים האלה.")}</strong></span>}
        <div className="row gap10 wrap">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => setAsk({ row: last, yes: true })}>{t("אישור האיחור")}</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setAsk({ row: last, yes: false })}>{t("לא מתאים לי")}</button>
        </div>
        <ErrorBox>{err}</ErrorBox>
        <Confirm open={!!ask} title={ask?.yes ? t("לאשר את האיחור?") : t("לא לאשר את האיחור?")}
          text={ask && (ask.yes ? t("מועד ההחזרה יעבור ל{0}. בקשות אחרות שלא מסתדרות עם התאריך החדש יידחו.", [day(ask.row.new_end)]) : t("מועד ההחזרה יישאר {0}, ו{1} תקבל עדכון.", [day(ask.row.old_end), name]))}
          confirmLabel={ask?.yes ? t("אישור האיחור") : t("לא לאשר")} busy={busy} onConfirm={answer} onCancel={() => setAsk(null)} />
      </section>
    );
  }

  const can = dates && dates.first_day <= dates.last_day;
  const pending = last?.status === 'pending';
  const fee = lateFee(r.snapshot);
  const due = lateDays(r) > 0 ? t("מועד ההחזרה היה {0}.", [day(r.end_date)]) : t("מועד ההחזרה הוא {0}.", [day(r.end_date)]);
  return (
    <section className="infobox stack8" aria-label={t("החזרה באיחור")}>
      <div className="row between gap8 wrap">
        <strong className="fs16">{t("צריכה עוד זמן?")}</strong>
        {pending && <Chip tone="warn">{t("מחכה לתשובה של {0}", [name])}</Chip>}
        {last?.status === 'approved' && <Chip tone="ok">{t("האיחור אושר")}</Chip>}
        {['declined', 'unanswered'].includes(last?.status) && <Chip tone="err">{t("האיחור לא אושר")}</Chip>}
      </div>
      {pending ? <span>{t("ביקשת להחזיר ב{0}.", [day(last.new_end)])}</span>
        : last?.status === 'approved' ? <span>{t("{0} אישרה להחזיר עד {1}. אם כבר קבעתן מועד להחזרה, כדאי לעדכן אותו.", [name, day(r.end_date)])}</span>
        : last?.status === 'unanswered' ? <span>{t("{0} לא ענתה לבקשה, ולכן האיחור לא אושר.", [name])} {due}</span>
        : <span>{due}</span>}
      {(pending || can) && <span className="muted small">{pending ? t("כל עוד {0} לא אישרה, מועד ההחזרה לא משתנה: {1}.", [name, day(r.end_date)])
        : t("אפשר לבקש מ{0} להחזיר מאוחר יותר. אם היא מאשרת, זה לא נחשב איחור. בלי תשובה, האיחור לא מאושר.", [name])}</span>}
      {dates && !can && <span className="small">{t("אי אפשר לבקש תאריך מאוחר יותר, כי השמלה כבר מוזמנת אחרי ההשכרה שלך.")}</span>}
      {can && (
        <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }}
          onClick={() => { setErr(''); setF({ day: pending && last.new_end <= dates.last_day ? last.new_end : '', note: pending ? last.note || '' : '' }); setOpen(true); }}>{pending ? t("בקשת תאריך אחר") : t("בקשת איחור")}</button>
      )}
      {!open && <ErrorBox>{err}</ErrorBox>}
      <Sheet open={open} title={t("בקשת איחור")} onClose={() => setOpen(false)}
        footer={<button type="submit" form="delay-form" className="btn btn-primary grow" disabled={busy}>{busy ? t("שולחת…") : t("שליחת הבקשה")}</button>}>
        <form id="delay-form" onSubmit={send} className="stack14" noValidate>
          <label className="field">{t("מתי תחזירי את השמלה?")}
            <input type="date" value={f.day} min={dates?.first_day} max={dates?.last_day} onChange={(e) => { setErr(''); setF({ ...f, day: e.target.value }); }} />
            {dates && <span className="hint">{dates.booked ? t("אפשר עד {0}, כי אחר כך השמלה מוזמנת.", [day(dates.last_day)]) : t("אפשר עד {0}.", [day(dates.last_day)])}</span>}
          </label>
          <label className="field">{t("למה? (לא חובה)")}
            <textarea rows={2} value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </label>
          <p className="muted small" style={{ margin: 0 }}>{t("{0} תקבל את הבקשה עכשיו. עד שהיא מאשרת, מועד ההחזרה לא משתנה.", [name])}
            {fee > 0 && <> {t("בלי אישור, המחיר שהיא קבעה הוא {0} לכל יום עסקים של איחור, עד גובה הפיקדון.", [ils(fee)])} {LATE_NOT_YET}</>}</p>
          <ErrorBox>{err}</ErrorBox>
        </form>
      </Sheet>
    </section>
  );
}
