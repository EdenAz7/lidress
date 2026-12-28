import { t } from './i18n.js';

// The marketing consent. The database keeps with every "yes" which wording was on the screen (legal.sql), so a change
// of the text here needs a new number there. 1 = email and text messages (until 28.12.2026).
export const MARKETING_VERSION = 2;
export const MARKETING_TEXT = t("אני מסכימה לקבל מ-LiDress דברי פרסומת, כמו עדכונים ומבצעים, במייל, במסרון, בוואטסאפ ובהתראות לטלפון. לא חובה, ואפשר לבטל בכל רגע בהגדרות או בקישור שבכל הודעה.");
export const MARKETING_OLD = t("אשמח לקבל עדכונים ומבצעים במייל ובמסרון (לא חובה, אפשר לבטל בכל רגע)");
