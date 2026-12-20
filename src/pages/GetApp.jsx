import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import Icon from '../components/Icon.jsx';
import { TopBar } from '../components/ui.jsx';
import { useInstall } from '../lib/install.js';
import { APP_STORE_URL, PLAY_STORE_URL } from '../config.js';
import { t } from '../lib/i18n.js';

const PERKS = [
  ['bell', t("עדכון ברגע שמאשרות לך שמלה"), t("בלי לפספס בקשה, אישור או הודעה בצ׳אט.")],
  ['cards', t("Swipe בכל רגע פנוי"), t("מגלים שמלות חדשות בהחלקה, ישר מהמסך הראשי.")],
  ['camera', t("מצלמים במסירה בלחיצה"), t("תיעוד מצב השמלה נשמר עם התאריך והשעה, ומגן עלייך.")],
  ['key', t("נשארים מחוברות"), t("לא צריך להתחבר כל פעם מחדש.")],
];

// Marketing page for the app, with the right way to install on each device.
export default function GetApp() {
  const { installed, canPrompt, platform, prompt } = useInstall();
  const [qr, setQr] = useState('');
  const [done, setDone] = useState(false);
  const siteUrl = window.location.origin + window.location.pathname;

  useEffect(() => {
    if (platform === 'desktop') QRCode.toDataURL(siteUrl + '#/app', { margin: 1, width: 220, color: { dark: '#5C1A35', light: '#FFFFFF' } }).then(setQr).catch(() => {});
  }, [platform, siteUrl]);

  const stores = (APP_STORE_URL || PLAY_STORE_URL) && (
    <div className="row gap10 wrap center-row">
      {APP_STORE_URL && <a className="btn btn-primary" href={APP_STORE_URL} target="_blank" rel="noreferrer">{t("להורדה ב-App Store")}</a>}
      {PLAY_STORE_URL && <a className="btn btn-primary" href={PLAY_STORE_URL} target="_blank" rel="noreferrer">{t("להורדה ב-Google Play")}</a>}
    </div>
  );

  return (
    <>
      <TopBar title={t("האפליקציה של LiDress")} />
      <main className="page pad stack18">
        <section className="app-hero">
          <img src={import.meta.env.BASE_URL + 'brand/app-192.png'} alt="" className="app-hero-icon" />
          <h1 className="h1">{t("כל הארון של ישראל, בכיס שלך")}</h1>
          <p className="muted" style={{ margin: 0 }}>{t("האפליקציה חינמית, תופסת מעט מקום ונפתחת ישר מהמסך הראשי.")}</p>
        </section>

        {installed || done ? (
          <p className="okbox" role="status">{t("האפליקציה כבר מותקנת אצלך. אפשר לפתוח אותה מהמסך הראשי.")}</p>
        ) : stores ? stores : platform === 'ios' ? (
          <section className="card-pad stack10">
            <strong className="fs16">{t("התקנה באייפון, בשלושה צעדים")}</strong>
            <ol className="steps">
              <li>{t("לפתוח את האתר ב-Safari.")}</li>
              <li>{t("ללחוץ על כפתור השיתוף")} <Icon name="share" size={16} /> {t("בתחתית המסך.")}</li>
              <li>{t("לבחור ״הוספה למסך הבית״, ואז ״הוסף״.")}</li>
            </ol>
          </section>
        ) : canPrompt ? (
          <button type="button" className="btn btn-primary btn-block" onClick={async () => setDone(await prompt())}>
            <Icon name="plus" size={20} /> {t("התקנת האפליקציה")}
          </button>
        ) : platform === 'android' ? (
          <section className="card-pad stack10">
            <strong className="fs16">{t("התקנה באנדרואיד")}</strong>
            <ol className="steps">
              <li>{t("לפתוח את האתר ב-Chrome.")}</li>
              <li>{t("ללחוץ על שלוש הנקודות למעלה.")}</li>
              <li>{t("לבחור ״התקנת אפליקציה״ או ״הוספה למסך הבית״.")}</li>
            </ol>
          </section>
        ) : (
          <section className="card-pad row gap14 wrap app-desktop">
            {qr && <img src={qr} alt={t("קוד QR לפתיחת האתר בטלפון")} width="150" height="150" />}
            <div className="stack6 grow">
              <strong className="fs16">{t("סורקים עם המצלמה של הטלפון")}</strong>
              <span className="muted small">{t("הקוד פותח את LiDress בטלפון, ושם מתקינים בלחיצה. אפשר גם להיכנס ל-")}<b dir="ltr">li-dress.com</b> {t("מהטלפון.")}</span>
            </div>
          </section>
        )}

        <section className="perks">
          {PERKS.map(([icon, title, text]) => (
            <div key={title} className="perk">
              <span className="quick-ic"><Icon name={icon} size={18} /></span>
              <div className="stack2"><strong>{title}</strong><span className="muted small">{text}</span></div>
            </div>
          ))}
        </section>
        <Link to="/catalog" className="btn btn-outline btn-block">{t("בינתיים, לקטלוג באתר")}</Link>
      </main>
    </>
  );
}

// A small call to action on the home page. Hidden once installed or dismissed.
export function AppPromo() {
  const { installed } = useInstall();
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('lidress.appPromo') === 'off'; } catch { return false; } });
  if (installed || hidden) return null;
  return (
    <section className="app-promo">
      <img src={import.meta.env.BASE_URL + 'brand/app-192.png'} alt="" />
      <div className="stack2 grow minw0">
        <strong>{t("יש לנו אפליקציה!")}</strong>
        <span className="small">{t("התראות על אישורים והודעות, ו-Swipe מהמסך הראשי.")}</span>
      </div>
      <Link to="/app" className="btn btn-primary btn-sm">{t("להורדה")}</Link>
      <button type="button" className="icon-btn app-promo-x" aria-label={t("הסתרה")} onClick={() => { try { localStorage.setItem('lidress.appPromo', 'off'); } catch { /* */ } setHidden(true); }}>
        <Icon name="close" size={18} />
      </button>
    </section>
  );
}
