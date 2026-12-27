import { createContext, useContext, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import Icon from '../../components/Icon.jsx';
import { Confirm, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { useAuth } from '../../lib/auth.jsx';
import { platform } from '../../lib/install.js';
import { fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head } from './kit.jsx';

// What the database says about this sign-in (staff_gate), and a way to ask it again.
export const Gate = createContext(null);
export const useGate = () => useContext(Gate);

const left = (n) => (n === 1 ? 'נשאר ניסיון אחד' : `נשארו ${n} ניסיונות`);

// Six digits from the app. onSend answers what the database answered; a wrong code is explained here.
function CodeForm({ onSend, label = 'הקוד מהאפליקציה', button, autoFocus, children }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault();
    if (code.length !== 6) return setErr('הקוד הוא 6 ספרות.');
    setBusy(true); setErr('');
    const { data, error } = await onSend(code);
    if (error) setErr(errorText(error));
    else if (!data?.ok) {
      setCode('');
      setErr(data?.locked_until ? `אחרי 5 קודים שגויים ההקלדה ננעלה עד ${fmtDateTime(data.locked_until)}.`
        : `הקוד לא נכון.${data?.left ? ` ${left(data.left)} לפני נעילה.` : ''} כל קוד עובד פעם אחת, אז אם כבר השתמשת בו מחכים לקוד הבא. אם זה חוזר, כדאי לבדוק שהשעה בטלפון נקבעת אוטומטית.`);
    }
    setBusy(false);
  }
  return (
    <form className="stack12" onSubmit={go}>
      <label className="field">{label}
        <input className="code-input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus={autoFocus} placeholder="000000"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      </label>
      <ErrorBox>{err}</ErrorBox>
      <div className="row gap10 wrap">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'רגע…' : button}</button>
        {children}
      </div>
    </form>
  );
}

// Shown instead of the admin until this sign-in passes the second step.
export function CodeScreen({ gate, onPass, onSignOut }) {
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [locked, setLocked] = useState(gate.locked_until);

  async function verify(p_code) {
    const res = await supabase.rpc('staff_two_step_verify', { p_code });
    if (res.data?.ok) await onPass();
    if (res.data?.locked_until) setLocked(res.data.locked_until);
    return res;
  }
  async function recover(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('staff_two_step_recover', { p_code: code });
    if (error) setErr(errorText(error));
    else if (data?.ok) await onPass();
    else setErr('הקוד לא נכון, או שכבר השתמשת בו.');
    setBusy(false);
  }

  const closed = locked && new Date(locked) > new Date();
  return (
    <main className="adm-gate" dir="rtl" lang="he">
      <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" />
      <section className="adm-card stack12">
        <h1>כניסה לממשק הניהול</h1>
        {backup ? (
          <form className="stack12" onSubmit={recover}>
            <p className="muted small">אחד מקודי הגיבוי ששמרת כשהפעלת את הכניסה בשני שלבים. כל קוד גיבוי עובד פעם אחת.</p>
            <label className="field">קוד גיבוי
              <input className="code-input" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck="false" maxLength={20} autoFocus placeholder="XXXXX-XXXXX"
                value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary btn-sm" disabled={busy || code.trim().length < 10}>{busy ? 'רגע…' : 'כניסה'}</button>
          </form>
        ) : closed ? (
          <>
            <p className="errbox" role="alert">אחרי 5 קודים שגויים ההקלדה ננעלה עד {fmtDateTime(locked)}.</p>
            <p className="muted small">קוד גיבוי עובד גם בזמן הנעילה. אם הקודים השגויים לא היו אצלך, כדאי <a href={import.meta.env.BASE_URL + 'reset'}>להחליף סיסמה</a>.</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setLocked(null)}>ניסיון חוזר</button>
          </>
        ) : (
          <>
            <p className="muted small">פותחים את אפליקציית הקודים בטלפון ומקלידים את 6 הספרות שמופיעות ליד LiDress.</p>
            <CodeForm onSend={verify} button="כניסה" autoFocus />
          </>
        )}
        <hr className="divider" />
        <button type="button" className="btn-link small" onClick={() => { setBackup(!backup); setErr(''); setCode(''); }}>{backup ? 'חזרה לקוד מהאפליקציה' : 'הטלפון לא איתי: כניסה עם קוד גיבוי'}</button>
        <p className="muted small" style={{ margin: 0 }}>אין טלפון וגם אין קוד גיבוי? מנהלת אחרת יכולה לאפס לך את הכניסה במסך ״צוות״.</p>
      </section>
      <button type="button" className="btn-link muted small" onClick={onSignOut}>יציאה מהחשבון</button>
    </main>
  );
}

// The backup codes are shown once: only their fingerprints are kept.
function BackupCodes({ codes, onDone }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = `קודי גיבוי לממשק הניהול של LiDress\nכל קוד עובד פעם אחת. לא שולחים אותם לאף אחד.\n\n${codes.join('\n')}\n`;
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' }));
    a.download = 'LiDress-backup-codes.txt';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  return (
    <section className="adm-card stack12">
      <h2>קודי גיבוי</h2>
      <p>אם הטלפון יאבד או יתחלף, נכנסים עם אחד מהקודים האלה. כל קוד עובד פעם אחת. <strong>הם מוצגים רק עכשיו</strong>, אז כדאי לשמור אותם במקום שלא תלוי בטלפון.</p>
      <ul className="backup-codes" dir="ltr">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="row gap10 wrap">
        <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } }}>{copied ? 'הועתק' : 'העתקה'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={download}>הורדה כקובץ</button>
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /><span>שמרתי את הקודים</span></label>
      <div><button type="button" className="btn btn-primary btn-sm" disabled={!saved} onClick={onDone}>סיום</button></div>
    </section>
  );
}

// Scan, type the first code, keep the backup codes. Nothing changes at sign-in before the first code is right.
export function Setup({ onDone, onCancel, change }) {
  const { user } = useAuth();
  const [secret, setSecret] = useState('');
  const [qr, setQr] = useState('');
  const [codes, setCodes] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const phone = platform() !== 'desktop';
  const link = secret && `otpauth://totp/${encodeURIComponent(`LiDress:${user.email}`)}?secret=${secret}&issuer=LiDress&algorithm=SHA1&digits=6&period=30`;

  async function start() {
    setErr('');
    const { data, error } = await supabase.rpc('staff_two_step_start');
    if (error) setErr(errorText(error)); else setSecret(data);
  }
  useEffect(() => { start(); }, []);
  useEffect(() => { if (link) QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr).catch(() => {}); }, [link]);

  async function confirm(p_code) {
    const res = await supabase.rpc('staff_two_step_confirm', { p_code });
    if (res.data?.ok) setCodes(res.data.codes);
    return res;
  }

  if (codes) return <BackupCodes codes={codes} onDone={onDone} />;
  return (
    <section className="adm-card stack16">
      <h2>{change ? 'החלפת הטלפון' : 'הפעלת כניסה בשני שלבים'}</h2>
      {change && <p className="muted small">הטלפון הקודם ממשיך לעבוד עד שמקלידים כאן קוד מהטלפון החדש.</p>}
      <ErrorBox>{err}</ErrorBox>
      {err && !secret && <div><button type="button" className="btn btn-outline btn-sm" onClick={start}>ניסיון חוזר</button></div>}
      {secret && (
        <ol className="setup-steps">
          <li>
            <strong>אפליקציית קודים בטלפון</strong>
            <p>Google Authenticator, בחינם בחנות האפליקציות. באייפון אפשר גם באפליקציה ״סיסמאות״ שכבר מותקנת בו.</p>
          </li>
          <li>
            <strong>מוסיפים בה את LiDress</strong>
            {phone && <p><a className="btn btn-outline btn-sm" href={link}>פתיחה באפליקציה בטלפון הזה</a></p>}
            <p>{phone ? 'או סורקים מטלפון אחר:' : 'לוחצים באפליקציה על הוספה (+), בוחרים בסריקת קוד QR, וסורקים:'}</p>
            {qr && <img className="setup-qr" src={qr} alt="קוד QR לסריקה באפליקציית הקודים" width={200} height={200} />}
            <details>
              <summary>אי אפשר לסרוק?</summary>
              <p>בוחרים באפליקציה ״הזנת מפתח הגדרה״, כותבים LiDress בשם החשבון, ומדביקים את המפתח:</p>
              <div className="row gap10 wrap">
                <code dir="ltr" className="setup-key">{secret.match(/.{1,4}/g).join(' ')}</code>
                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(secret); setCopied(true); } catch { setCopied(false); } }}>{copied ? 'הועתק' : 'העתקה'}</button>
              </div>
            </details>
          </li>
          <li>
            <strong>מקלידים את הקוד הראשון</strong>
            <CodeForm onSend={confirm} label="6 הספרות שמופיעות באפליקציה" button={change ? 'החלפה' : 'הפעלה'}>
              {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>ביטול</button>}
            </CodeForm>
          </li>
        </ol>
      )}
    </section>
  );
}

// "כניסה בשני שלבים": each team member takes care of her own.
export default function Security() {
  const { gate, reload } = useGate();
  const [mode, setMode] = useState('');   // setup, off, codes
  const [codes, setCodes] = useState(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const done = (text) => async () => { await reload(); setMode(''); setCodes(null); setOk(text); };
  async function newCodes() {
    setBusy(true); setErr(''); setOk('');
    const { data, error } = await supabase.rpc('staff_two_step_codes');
    setBusy(false); setAsk(false);
    if (error) setErr(errorText(error)); else setCodes(data);
  }
  async function turnOff(p_code) {
    const res = await supabase.rpc('staff_two_step_off', { p_code });
    if (res.data?.ok) await done('הכניסה בשני שלבים כבויה בחשבון שלך.')();
    return res;
  }

  return (
    <>
      <Head title="כניסה בשני שלבים" text="אחרי הסיסמה או Google מקלידים גם קוד מהטלפון. כך מי שגילה את הסיסמה עדיין לא נכנס לממשק הניהול." />
      <ErrorBox>{err}</ErrorBox>
      {ok && <p className="okbox" role="status">{ok}</p>}
      {codes ? <BackupCodes codes={codes} onDone={done('קודי הגיבוי הוחלפו. הקודים הקודמים כבר לא עובדים.')} />
        : mode === 'setup' ? <Setup change={gate.enabled} onCancel={() => setMode('')} onDone={done(gate.enabled ? 'הטלפון הוחלף. קודי הגיבוי הקודמים כבר לא עובדים.' : 'הכניסה בשני שלבים פעילה. מהכניסה הבאה לממשק הניהול יידרש קוד.')} />
        : (
          <section className="adm-card stack12" style={{ maxWidth: 760 }}>
            {gate.enabled ? (
              <>
                <h2 className="row gap8"><Icon name="shield" size={20} /> פעילה בחשבון שלך</h2>
                <p>מאז {fmtDate(gate.enabled_at)}. {gate.recovery_left === 1 ? 'נשאר קוד גיבוי אחד' : `נשארו ${gate.recovery_left} קודי גיבוי`}.</p>
                {gate.recovery_left < 3 && <p className="warnbox">כדאי להכין קודי גיבוי חדשים.</p>}
                <div className="row gap10 wrap">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => { setOk(''); setMode('setup'); }}>החלפת טלפון</button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk(true)}>קודי גיבוי חדשים</button>
                  {!gate.required && mode !== 'off' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOk(''); setMode('off'); }}>כיבוי</button>}
                </div>
                {gate.required && <p className="muted small">הכניסה בשני שלבים היא חובה לכל הצוות, ולכן אי אפשר לכבות אותה.</p>}
                {mode === 'off' && (
                  <CodeForm onSend={turnOff} label="כדי לכבות, מקלידים קוד מהאפליקציה" button="כיבוי" autoFocus>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('')}>ביטול</button>
                  </CodeForm>
                )}
              </>
            ) : (
              <>
                <h2>עוד לא מופעלת בחשבון שלך</h2>
                <p>ההפעלה לוקחת כ-3 דקות וצריך בשבילה את הטלפון. היא משנה רק את הכניסה לממשק הניהול, ולא את הכניסה לאתר.</p>
                <div><button type="button" className="btn btn-primary btn-sm" onClick={() => { setOk(''); setMode('setup'); }}>להפעלה</button></div>
              </>
            )}
          </section>
        )}
      <section className="adm-card stack8" style={{ maxWidth: 760 }}>
        <h2>איך זה עובד</h2>
        <ul className="steps small">
          <li>את הקוד מקלידים פעם בשבוע בכל מכשיר, ובכל כניסה חדשה לחשבון.</li>
          <li>אחרי 5 קודים שגויים ההקלדה ננעלת לרבע שעה. אם זה חוזר, היא ננעלת לשעה ואחר כך ליום. נשלחת על זה התראה לך ולמנהלות.</li>
          <li>בלי הטלפון נכנסים עם קוד גיבוי. בלי שניהם, מנהלת אחרת יכולה לאפס את הכניסה במסך ״צוות״.</li>
        </ul>
      </section>
      <Confirm open={ask} busy={busy} title="להכין קודי גיבוי חדשים?" text="הקודים הקודמים יפסיקו לעבוד." confirmLabel="קודים חדשים" onCancel={() => setAsk(false)} onConfirm={newCodes} />
    </>
  );
}
