import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { Chip, ErrorBox, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { addDays, fmtDay, ilParts, todayIL } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// When the two sides meet, set inside the chat: one proposes a day, the other approves with one tap. It is only an option
// (Eden, 28.12.2026): no hour and no address are asked for, and nothing in a booking waits for it. They meet at the
// owner's, and only she can write an address or another place (place null = at her home).
// useMeetings() holds the state for the page; the cards, the buttons, the summary and the window all take it.
const NAME = { fitting: t("מדידה"), handover: t("מסירה"), return: t("החזרה") };
const PROPOSED = { fitting: t("הצעה למועד המדידה"), handover: t("הצעה למועד המסירה"), return: t("הצעה למועד ההחזרה") };
const AGREED = { fitting: t("מועד המדידה נקבע"), handover: t("מועד המסירה נקבע"), return: t("מועד ההחזרה נקבע") };
const PLACE = { fitting: t("עודכן המקום של המדידה"), handover: t("עודכן המקום של המסירה"), return: t("עודכן המקום של ההחזרה") };
const later = (a, b) => (a > b ? a : b);

export function useMeetings(r, isOwner, onChanged) {
  const live = ['paid', 'handed_over'].includes(r?.status);
  const id = live ? r.id : null;
  const [rows, setRows] = useState([]);
  const [sheet, setSheet] = useState(null);   // { stage, what: 'time' | 'place' }
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return setRows([]);
    const { data, error } = await supabase.from('rental_meetings').select('stage, at, day_only, place, proposed_by, confirmed_at, updated_at').eq('rental_id', id);
    if (error) return setErr(errorText(error));
    setRows(data);
  }, [id]);
  useEffect(() => {
    load();
    if (!id) return undefined;
    const ch = supabase.channel('meetings-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rental_meetings', filter: `rental_id=eq.${id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);

  async function call(fn, args) {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc(fn, { p_rental: r.id, ...args });
    setBusy(false);
    if (error) setErr(errorText(error)); else setSheet(null);
    load(); onChanged?.();
  }

  const today = todayIL();
  const row = (stage) => rows.find((x) => x.stage === stage);
  // trying the dress on: only before the rental starts, and only when the owner marked it on the dress
  const fitting = r?.status === 'paid' && today < r.start_date && (!!row('fitting') || !!r.listing?.try_on);
  const stages = !live ? [] : r.status === 'paid' ? [...(fitting ? ['fitting'] : []), 'handover', 'return'] : ['return'];
  const open = (stage, what) => { setErr(''); setSheet({ stage, what }); };
  return { r, isOwner, rows, row, stages, sheet, open, close: () => { setErr(''); setSheet(null); }, err, setErr, busy, call, today };
}

const whenText = (m) => fmtDay(ilParts(m.at).day, { weekday: 'long', day: 'numeric', month: 'long' });
function When({ m }) {
  return <span className="row gap8"><Icon name="clock" size={18} /> <span>{whenText(m)}{!m.day_only && <>, <span dir="ltr">{ilParts(m.at).time}</span></>}</span></span>;
}
const homeOf = (r, isOwner) => (isOwner ? t("אצלך, {0}", [r.snapshot?.city]) : t("אצל {0}, {1}", [r.owner?.first_name, r.snapshot?.city]));
function Where({ m, r, isOwner }) {
  return <span className="row gap8"><Icon name="pin" size={18} /> <span>{m.place || homeOf(r, isOwner)}</span></span>;
}

// ------------------------------------------------------------------ in the chat
// A line of the chat about a meeting. Only the last line of each stage has buttons; the earlier ones are the record.
export function MeetingCard({ m, msgs, meet, user, other, children }) {
  const { r, isOwner, busy, call, open } = meet;
  const { stage, event } = m.meeting;
  const next = msgs.slice(msgs.indexOf(m) + 1).filter((x) => x.kind === 'meeting' && x.meeting.stage === stage);
  const now = !next.length && meet.stages.includes(stage) ? meet.row(stage) : null;
  const mine = now?.proposed_by === user.id;
  return (
    <div className={`bubble meetcard ${m.sender_id === user.id ? 'me' : 'them'}`}>
      <strong className="row gap8"><Icon name="calendar" size={18} /> {(event === 'confirmed' ? AGREED : event === 'place' ? PLACE : PROPOSED)[stage]}</strong>
      <When m={m.meeting} />
      <Where m={m.meeting} r={r} isOwner={isOwner} />
      {next.some((x) => x.meeting.event === 'proposed') && <span className="muted small">{t("יש הצעה חדשה יותר.")}</span>}
      {now && (
        <>
          {now.confirmed_at ? event !== 'confirmed' && <Chip tone="ok">{t("נקבע")}</Chip>
            : <Chip tone="warn">{mine ? t("מחכה לאישור של {0}", [other?.first_name]) : t("מחכה לאישור שלך")}</Chip>}
          <span className="row gap8 wrap">
            {!now.confirmed_at && !mine && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => call('confirm_meeting', { p_stage: stage, p_seen: now.updated_at })}>{t("מתאים לי")}</button>}
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => open(stage, 'time')}>{t("מועד אחר")}</button>
            {isOwner && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => open(stage, 'place')}>{now.place ? t("שינוי הכתובת") : t("הוספת כתובת")}</button>}
          </span>
        </>
      )}
      {children}
    </div>
  );
}

// The buttons above the line she writes in.
export function MeetingBar({ meet }) {
  if (!meet.stages.length) return null;
  return (
    <div className="stack8">
      {!meet.sheet && <ErrorBox>{meet.err}</ErrorBox>}
      <div className="row gap8 wrap" role="group" aria-label={t("הצעת מועד")}>
        <span className="muted small">{t("הצעת מועד, לא חובה:")}</span>
        {meet.stages.map((s) => <button key={s} type="button" className="pill meetpill" onClick={() => meet.open(s, 'time')}><Icon name="calendar" size={16} /> {NAME[s]}</button>)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the booking page: what was set, and the way to the chat
export function MeetingSummary({ meet, user, other, onChat }) {
  const { r, isOwner, stages } = meet;
  const set = stages.map(meet.row).filter(Boolean);
  const waits = set.some((m) => !m.confirmed_at && m.proposed_by !== user.id);
  return (
    <section className="stack10 meetsum" aria-label={t("מסירה והחזרה")}>
      <h2 className="h2">{t("מסירה והחזרה")}</h2>
      <div className="infobox stack10">
        {set.length === 0 && <span className="muted small">{t("מסכמות ביניכן מתי נפגשות, בצ׳אט או בטלפון. המקום: {0}.", [homeOf(r, isOwner)])}</span>}
        {set.map((m) => (
          <div key={m.stage} className="stack4">
            <span className="row between gap8 wrap"><strong>{NAME[m.stage]}</strong>
              <Chip tone={m.confirmed_at ? 'ok' : 'warn'}>{m.confirmed_at ? t("נקבע") : m.proposed_by === user.id ? t("מחכה לאישור של {0}", [other?.first_name]) : t("מחכה לאישור שלך")}</Chip></span>
            <When m={m} />
            <Where m={m} r={r} isOwner={isOwner} />
          </div>
        ))}
        <button type="button" className={`btn btn-sm ${waits ? 'btn-primary' : 'btn-outline'}`} style={{ alignSelf: 'flex-start' }} onClick={onChat}><Icon name="chat" size={18} /> {waits ? t("לאישור בצ׳אט") : t("לתיאום בצ׳אט")}</button>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ the window: a day, and what she wants to add to it
export function MeetingSheet({ meet, other }) {
  return meet.sheet && <MeetingForm key={meet.sheet.stage + meet.sheet.what} meet={meet} other={other} />;
}
function MeetingForm({ meet, other }) {
  const { r, isOwner, today, busy, err, sheet: { stage, what } } = meet;
  const m = meet.row(stage);
  // the same limits the database checks
  const lim = stage === 'fitting' ? { min: today, max: addDays(r.start_date, -1) } : stage === 'handover'
    ? { min: later(addDays(r.start_date, -1), today), max: r.end_date }
    : { min: later(r.start_date, today), max: addDays(later(r.end_date, today), 7) };
  const [f, setF] = useState(() => {
    const p = m && ilParts(m.at);
    return { day: p?.day || (stage === 'fitting' ? '' : later(stage === 'handover' ? r.start_date : r.end_date, lim.min)), time: p && !m.day_only ? p.time : '',
      place: (m || meet.rows.find((x) => x.place))?.place || '' };
  });
  const withPlace = isOwner && (what === 'place' || !m);

  function submit(e) {
    e.preventDefault();
    if (what === 'place') return meet.call('set_meeting_place', { p_stage: stage, p_place: f.place.trim() });
    if (!f.day) return meet.setErr(t("צריך לבחור תאריך."));
    meet.call('suggest_meeting', { p_stage: stage, p_day: f.day, p_time: f.time || null, p_place: withPlace ? f.place.trim() : null });
  }

  return (
    <Sheet open title={what === 'place' ? t("איפה נפגשות") : PROPOSED[stage]} onClose={meet.close}
      footer={<button type="submit" form="meeting-form" className="btn btn-primary grow" disabled={busy}>{busy ? t("שולחת…") : what === 'place' ? t("שמירה") : t("שליחת ההצעה")}</button>}>
      <form id="meeting-form" onSubmit={submit} className="stack14" noValidate>
        {what === 'time' && (
          <div className="grid2 gap10">
            <label className="field">{t("תאריך")}<input type="date" value={f.day} min={lim.min} max={lim.max} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
            <label className="field">{t("שעה (לא חובה)")}<input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
          </div>
        )}
        {withPlace ? (
          <label className="field">{t("כתובת (לא חובה)")}
            <input value={f.place} maxLength={200} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder={t("רחוב ומספר")} autoComplete="off" />
            <span className="hint">{t("בלי כתובת יופיע: {0}.", [homeOf(r, false)])} {t("רק את, {0} וצוות LiDress רואים את המקום.", [other?.first_name])}</span>
          </label>
        ) : (
          <div className="stack4">
            <Where m={m || { place: null }} r={r} isOwner={isOwner} />
            {!isOwner && <span className="muted small">{t("נפגשות אצל המשכירה. רק היא יכולה לשנות את המקום.")}</span>}
          </div>
        )}
        {what === 'time' && <p className="muted small" style={{ margin: 0 }}>{t("{0} תקבל את ההצעה בצ׳אט ותוכל לאשר בלחיצה, או להציע מועד אחר.", [other?.first_name])}</p>}
        <ErrorBox>{err}</ErrorBox>
      </form>
    </Sheet>
  );
}
