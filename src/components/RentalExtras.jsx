import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import Stars from './Stars.jsx';
import { ErrorBox, PhotoView, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { uploadRentalPhoto, fetchRentalPhotos } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtTime } from '../lib/format.js';
import { joined, t } from '../lib/i18n.js';

// ------------------------------------------------------------------ handover with a code
// The renter sees a 4-digit code. At pickup she gives it to the owner, who types it here.
// That is the proof that the dress was handed over. The renter can also confirm herself.
export function Handover({ r, isOwner, onDone, onReceived }) {
  const [code, setCode] = useState('');
  const [mine, setMine] = useState(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isOwner) return;
    supabase.from('rental_secrets').select('handover_code').eq('rental_id', r.id).maybeSingle()
      .then(({ data }) => setMine(data?.handover_code || ''));
  }, [r.id, isOwner]);

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    const { data, error } = await supabase.rpc('confirm_handover', { p_id: r.id, p_code: code });
    setBusy(false);
    if (error) return setErr(errorText(error));
    if (!data?.ok) return setErr(data.left > 0 ? t("הקוד לא נכון. נשארו {0} ניסיונות.", [data.left]) : t("הקוד לא נכון, ונגמרו הניסיונות. השוכרת יכולה לאשר בעצמה שקיבלה את השמלה."));
    setOpen(false); onDone?.();
  }

  if (!isOwner) {
    return (
      <section className="codebox" aria-label={t("קוד מסירה")}>
        <span className="muted small">{t("קוד המסירה שלך")}</span>
        <strong className="code" dir="ltr">{mine === null ? '····' : mine || '----'}</strong>
        <span className="small">{t("כשאת מקבלת את השמלה ובודקת שהיא תקינה, תני את הקוד למשכירה. לא לתת אותו לפני כן.")}</span>
        <button type="button" className="btn-link small" onClick={onReceived}>{t("המשכירה לא מצליחה להקליד? אפשר לאשר כאן שקיבלת")}</button>
      </section>
    );
  }
  return (
    <>
      <button type="button" className="btn btn-primary btn-block" onClick={() => { setCode(''); setErr(''); setOpen(true); }}>
        <Icon name="key" size={20} /> {t("מסירת השמלה עם קוד")}
      </button>
      <Sheet open={open} title={t("אישור מסירה")} onClose={() => setOpen(false)}
        footer={<button type="submit" form="handover-form" className="btn btn-primary grow" disabled={code.length !== 4 || busy}>{busy ? t("בודקת…") : t("אישור המסירה")}</button>}>
        <form id="handover-form" onSubmit={submit} className="stack12">
          <p className="muted" style={{ margin: 0 }}>{t("בקשי מ")}{joined(t("בקשי מ"), r.renter?.first_name) || t("השוכרת")} {t("את קוד המסירה בן 4 הספרות שמופיע אצלה בהזמנה. כדאי גם לצלם את השמלה לפני שהיא יוצאת.")}</p>
          <p className="muted small" style={{ margin: 0 }}>{t("אפשר לבקש לראות תעודה מזהה, כדי לוודא שזו מי ששכרה. לא מצלמים את התעודה ולא שומרים אותה.")}</p>
          <label className="field">{t("קוד מסירה")}
            <input className="gate-input" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={4} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} autoFocus />
          </label>
          <ErrorBox>{err}</ErrorBox>
        </form>
      </Sheet>
    </>
  );
}

// ------------------------------------------------------------------ photos at handover and return
// Private photos with the server's time on them. Only the two sides and the service team see them.
const STAGES = { handover: t("תיעוד במסירה"), return: t("תיעוד בהחזרה") };

export function RentalPhotos({ r, isOwner }) {
  const { user } = useAuth();
  const [photos, setPhotos] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [big, setBig] = useState(null);
  const stage = r.status === 'paid' ? 'handover' : 'return';
  const canAdd = ['paid', 'handed_over', 'returned', 'disputed'].includes(r.status);

  const load = useCallback(() => fetchRentalPhotos(r.id).then(setPhotos).catch((e) => { setPhotos([]); setErr(errorText(e)); }), [r.id]);
  useEffect(() => { load(); }, [load, r.status]);

  async function add(files) {
    setErr(''); setBusy(true);
    try {
      for (const file of [...files].filter((x) => x.type.startsWith('image/')).slice(0, 6)) {
        await uploadRentalPhoto(user.id, r.id, stage, file);
      }
    } catch (e) { setErr(errorText(e)); }
    setBusy(false);
    load();
  }

  const who = (id) => (id === user.id ? t("את") : id === r.owner_id ? r.owner?.first_name : r.renter?.first_name);
  const tip = stage === 'handover'
    ? (isOwner ? t("צלמי את השמלה לפני שהיא יוצאת: חזית, גב, ופרטים כמו רוכסן ותחרה.") : t("כשאת מקבלת את השמלה, צלמי אותה. אם יש פגם, צלמי אותו מקרוב וכתבי בצ׳אט."))
    : (isOwner ? t("כשהשמלה חוזרת, צלמי אותה. אם יש נזק, צלמי אותו ודווחי על בעיה תוך 48 שעות.") : t("לפני שאת מחזירה, צלמי את השמלה. זו ההגנה שלך אם תהיה טענה על נזק."));

  if (!canAdd && !err && !photos?.length) return null;   // the rental is over and nobody took photos
  return (
    <section className="stack10" aria-label={t("תיעוד מצב השמלה")}>
      <div className="row between">
        <h2 className="h2">{t("תיעוד מצב השמלה")}</h2>
        {photos?.length > 0 && <span className="muted small">{photos.length} {t("תמונות")}</span>}
      </div>
      {canAdd && <p className="muted small" style={{ margin: 0 }}>{tip} {t("התמונות נשמרות עם התאריך והשעה, ורק את, הצד השני וצוות LiDress רואים אותן.")}</p>}
      {Object.entries(STAGES).map(([k, label]) => {
        const list = (photos || []).filter((p) => p.stage === k);
        if (!list.length && (k !== stage || !canAdd)) return null;
        return (
          <div key={k} className="stack6">
            <strong className="small">{label}</strong>
            <div className="photos">
              {list.map((p) => (
                <button key={p.id} type="button" className="photo btn-as" onClick={() => setBig(p)} aria-label={t("תמונה של {0}, {1}", [who(p.author_id), fmtTime(p.created_at)])}>
                  {p.url ? <img src={p.url} alt="" /> : <span className="noimg"><Icon name="camera" /></span>}
                  <span className="photo-stamp">{who(p.author_id)} · {fmtTime(p.created_at)}</span>
                </button>
              ))}
              {canAdd && k === stage && (
                <label className={`photo add ${busy ? 'is-busy' : ''}`}>
                  <Icon name="camera" size={26} />
                  <span>{busy ? t("מעלה…") : t("צילום / הוספה")}</span>
                  <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={busy}
                    onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>
          </div>
        );
      })}
      <ErrorBox>{err}</ErrorBox>
      {big && <PhotoView src={big.url} alt={t("תמונה של השמלה")} caption={`${STAGES[big.stage]} · ${who(big.author_id)} · ${fmtTime(big.created_at)}`} onClose={() => setBig(null)} />}
    </section>
  );
}

// ------------------------------------------------------------------ rating after the rental
export function ReviewBox({ r, isOwner, other }) {
  const { user } = useAuth();
  const [mine, setMine] = useState(undefined);
  const [starsV, setStars] = useState(0);
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from('reviews').select('id, stars, body').eq('rental_id', r.id).eq('author_id', user.id).maybeSingle()
      .then(({ data }) => setMine(data || null));
  }, [r.id, user.id]);

  async function send(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    const { data, error } = await supabase.rpc('leave_review', { p_rental: r.id, p_stars: starsV, p_body: body });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setMine(data);
  }

  if (mine === undefined) return null;
  if (mine) {
    return (
      <section className="okbox stack4" role="status">
        <span>{t("תודה! הדירוג שלך ל")}{joined(t("תודה! הדירוג שלך ל"), other?.first_name)}:</span>
        <Stars value={mine.stars} size={16} />
        {mine.body && <span className="small">{t("״{0}״", [mine.body])}</span>}
      </section>
    );
  }
  return (
    <form className="card-pad stack10" onSubmit={send}>
      <strong className="fs16">{isOwner ? t("איך היה להשכיר ל{0}?", [other?.first_name]) : t("איך היה לשכור מ{0}?", [other?.first_name])}</strong>
      <span className="muted small">{isOwner ? t("שמרה על השמלה, החזירה בזמן, תקשורת נעימה?") : t("השמלה התאימה לתמונות? המסירה הייתה נוחה?")} {t("הדירוג גלוי לכולן ואי אפשר לערוך אותו אחר כך.")}</span>
      <Stars value={starsV} size={32} onPick={setStars} label={t("בחירת דירוג")} />
      <label className="field">{t("כמה מילים (לא חובה)")}
        <textarea rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <ErrorBox>{err}</ErrorBox>
      <button className="btn btn-primary" disabled={!starsV || busy}>{busy ? t("שולחת…") : t("שליחת הדירוג")}</button>
    </form>
  );
}
