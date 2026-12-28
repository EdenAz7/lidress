import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { SocialRow } from './SocialLinks.jsx';
import { CookieLink } from './CookieNotice.jsx';
import { t } from '../lib/i18n.js';

// Footer: how it works, support, contact, accessibility, terms, cancelling and social networks.
// The links fill two straight columns: four for help, then the legal ones (styles.css counts four rows).
// No email addresses here (Eden, 2026-12-23): each one is shown on the page of its form.
export default function SiteFooter() {
  return (
    <footer className="sitefoot">
      <nav className="sitefoot-links" aria-label={t('קישורים')}>
        <Link to="/how"><Icon name="help" size={18} />{t('איך זה עובד')}</Link>
        <Link to="/faq"><Icon name="info" size={18} />{t('שאלות נפוצות')}</Link>
        <Link to="/support"><Icon name="mail" size={18} />{t('פנייה לתמיכה')}</Link>
        <Link to="/contact"><Icon name="send" size={18} />{t('יצירת קשר')}</Link>
        <Link to="/terms"><Icon name="doc" size={18} />{t('תנאי שימוש ופרטיות')}</Link>
        <Link to="/accessibility"><Icon name="access" size={18} />{t('הצהרת נגישות')}</Link>
        <Link to="/cancel"><Icon name="close" size={18} />{t('ביטול עסקה')}</Link>
        <CookieLink />
      </nav>
      <SocialRow />
      <p className="muted small">LiDress Showroom</p>
    </footer>
  );
}
