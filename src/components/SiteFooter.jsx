import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { INSTAGRAM_URL, SUPPORT_EMAIL } from '../config.js';
import { t } from '../lib/i18n.js';

// Footer: how it works, support, Instagram, accessibility and terms.
export default function SiteFooter() {
  return (
    <footer className="sitefoot">
      <nav className="sitefoot-links" aria-label={t('קישורים')}>
        <Link to="/how"><Icon name="help" size={18} />{t('איך זה עובד')}</Link>
        <Link to="/support"><Icon name="mail" size={18} />{t('פנייה לתמיכה')}</Link>
        {INSTAGRAM_URL && <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer"><Icon name="camera" size={18} />{t('אינסטגרם')}</a>}
        <Link to="/accessibility"><Icon name="access" size={18} />{t('הצהרת נגישות')}</Link>
        <Link to="/terms"><Icon name="info" size={18} />{t('תנאי שימוש ופרטיות')}</Link>
      </nav>
      <p className="muted small">LiDress Showroom · <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">{SUPPORT_EMAIL}</a></p>
    </footer>
  );
}
