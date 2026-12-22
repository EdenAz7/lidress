import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useDialog } from '../lib/dialog.js';
import { t } from '../lib/i18n.js';

// Three short slides on the first visit (spec, screen 02). Remembered on this device.
const KEY = 'lidress_intro';
const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
const SLIDES = [
  ['dress', t('מצאי שמלה לאירוע'), t('שמלות ערב, כלה, בת מצווה ושושבינה מהארון של נשים אחרות. מסננות לפי מידה, עיר, מחיר ותאריך.')],
  ['hanger', t('השכירי מהארון שלך'), t('יש לך שמלה שמחכה בארון? מפרסמות אותה בכמה דקות, ואת מחליטה למי להשכיר ומתי.')],
  ['shield', t('הזמיני בראש שקט'), t('המשכירה מאשרת כל בקשה, המסירה נעשית עם קוד אישי, ומצב השמלה מצולם לפני ואחרי.')],
];

function Slides({ onDone }) {
  const [i, setI] = useState(0);
  const box = useRef(null);
  useDialog(box, onDone);
  const [icon, title, text] = SLIDES[i];
  const last = i === SLIDES.length - 1;
  return (
    <section className="intro" role="dialog" aria-modal="true" aria-label={t('היכרות עם LiDress')} ref={box} tabIndex={-1}>
      <div className="intro-in">
        <button type="button" className="btn-link intro-skip" onClick={onDone}>{t('דילוג')}</button>
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="intro-logo" />
        <div className="intro-slide" aria-live="polite">
          <span className="intro-ic" aria-hidden="true"><Icon name={icon} size={52} width={1.4} /></span>
          <h1 className="h1">{title}</h1>
          <p className="body muted">{text}</p>
        </div>
        <div className="intro-dots" role="img" aria-label={t('שקף {0} מתוך {1}', [i + 1, SLIDES.length])}>{SLIDES.map((s, k) => <span key={s[0]} className={k === i ? 'on' : ''} />)}</div>
        <div className="stack10 intro-foot">
          <button type="button" className="btn btn-primary btn-block" onClick={() => (last ? onDone() : setI(i + 1))}>{last ? t('להתחיל') : t('הבא')}</button>
          {last && <Link to="/login?mode=signup" className="link-strong" onClick={onDone}>{t('להרשמה')}</Link>}
        </div>
      </div>
    </section>
  );
}

export default function Intro() {
  const { user, ready } = useAuth();
  const [done, setDone] = useState(seen);
  if (!ready || user || done) return null;
  return <Slides onDone={() => { try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ } setDone(true); }} />;
}
