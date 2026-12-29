import TermsLink from './TermsLink.jsx';
import { t } from '../lib/i18n.js';

// "Subject to the site's terms" (Eden, 2026-12-29): under every text that tells the rules of a rental. A new page like that needs it too.
// One on a page: two links to the same part of the terms would open two sheets. plain = without the link.
export default function TermsNote({ plain }) {
  const text = t("הכול בכפוף לתקנון האתר.");
  return <p className="terms-note muted small">{plain ? text : <TermsLink>{text}</TermsLink>}</p>;
}
