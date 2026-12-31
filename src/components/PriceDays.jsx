import { ils, eventDays, includedDays, maxDays, priceForDays, MOST_BUSINESS_DAYS } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// What the price covers and what every further day costs (Eden, 2027-01-01). The same words for the owner when she sets
// the price, on the dress page and before a request, so nobody thinks that two weeks cost the same as five days.
export const daysCovered = (l) => t("ל-{0} ימי עסקים", [eventDays(l)]);

export function daysExample(l) {
  const most = maxDays(l);
  if (!Number(l.price_extra_day) || most <= includedDays(l)) return null;
  const price = ils(priceForDays(l, most));
  return most === MOST_BUSINESS_DAYS ? t("לדוגמה, שבועיים (10 ימי עסקים): {0}", [price]) : t("לדוגמה, {0} ימי עסקים: {1}", [most, price]);
}

export default function PriceDays({ l }) {
  const most = maxDays(l), more = most > includedDays(l), extra = Number(l.price_extra_day) || 0;
  return (
    <p className="small price-days">
      <strong>{!more ? t("אפשר לשכור עד {0} ימי עסקים.", [most]) : extra ? t("כל יום עסקים נוסף: {0}.", [ils(extra)])
        : t("אותו מחיר גם לימים נוספים, עד {0} ימי עסקים.", [most])}</strong>{' '}
      <span className="muted">{t("שישי ושבת לא נספרים.")}</span>
    </p>
  );
}
