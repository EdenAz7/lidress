import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { t } from '../lib/i18n.js';
import { pushState, enablePush, disablePush } from '../lib/push.js';

// "Notifications on this phone": turn push on or off for this device.
export default function PushToggle({ compact }) {
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);

  async function flip() {
    setBusy(true); setErr('');
    try { setState(state === 'on' ? await disablePush() : await enablePush()); }
    catch { setErr(t('לא הצלחנו להפעיל התראות במכשיר הזה. אפשר לנסות שוב.')); }
    setBusy(false);
  }

  if (state === 'loading') return null;
  if (compact && (state === 'on' || state === 'unsupported')) return null;

  return (
    <section className="pushcard" aria-live="polite">
      <span className="quick-ic quick-ic-strong"><Icon name="bell" size={20} width={2} /></span>
      <div className="stack4 grow minw0">
        <strong>{t('התראות לטלפון')}</strong>
        {state === 'on' && <span className="muted small">{t('פעיל במכשיר הזה. נעדכן על בקשות, אישורים והודעות בצ׳אט.')}</span>}
        {state === 'off' && <span className="muted small">{t('נעדכן אותך גם כשהאתר סגור: בקשות, אישורים והודעות בצ׳אט.')}</span>}
        {state === 'denied' && <span className="muted small">{t('ההתראות חסומות בהגדרות הדפדפן. כדי לקבל אותן צריך לאפשר התראות לאתר li-dress.com.')}</span>}
        {state === 'unsupported' && <span className="muted small">{t('הדפדפן הזה לא תומך בהתראות. אפשר לנסות ב-Chrome או להתקין את האפליקציה.')}</span>}
        {state === 'install' && (
          <span className="muted small">{t('באייפון, התראות עובדות אחרי שמוסיפים את האתר למסך הבית.')} <Link to="/app" className="link-strong">{t('איך מתקינים')}</Link></span>
        )}
        {err && <span className="err small" role="alert">{err}</span>}
      </div>
      {(state === 'on' || state === 'off') && (
        <button type="button" className={`btn btn-sm ${state === 'on' ? 'btn-outline' : 'btn-primary'}`} disabled={busy} onClick={flip}>
          {busy ? t('רגע…') : state === 'on' ? t('כיבוי') : t('הפעלה')}
        </button>
      )}
    </section>
  );
}
