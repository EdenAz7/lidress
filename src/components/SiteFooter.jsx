import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { SocialRow } from './SocialLinks.jsx';
import { CookieLink } from './CookieNotice.jsx';
import { SUPPORT_EMAIL, CONTACT_EMAIL } from '../config.js';
import { t } from '../lib/i18n.js';

// Footer: how it works, support, contact, accessibility, terms and social networks.
export default function SiteFooter() {
  return (
    <footer className="sitefoot">
      <nav className="sitefoot-links" aria-label={t('קישורים')}>
        <Link to="/how"><Icon name="help" size={18} />{t('איך זה עובד')}</Link>
        <Link to="/faq"><Icon name="info" size={18} />{t('שאלות נפוצות')}</Link>
        <Link to="/support"><Icon name="mail" size={18} />{t('פנייה לתמיכה')}</Link>
        <Link to="/contact"><Icon name="send" size={18} />{t('יצירת קשר')}</Link>
        <Link to="/accessibility"><Icon name="access" size={18} />{t('הצהרת נגישות')}</Link>
        <Link to="/terms"><Icon name="info" size={18} />{t('תנאי שימוש ופרטיות')}</Link>
        <CookieLink />
      </nav>
      <SocialRow />
      <p className="muted small">LiDress Showroom · <span>{t('תמיכה:')} <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">{SUPPORT_EMAIL}</a></span> · <span>{t('יצירת קשר:')} <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr">{CONTACT_EMAIL}</a></span></p>
    </footer>
  );
}
