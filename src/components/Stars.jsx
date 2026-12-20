import Icon from './Icon.jsx';
import { t } from '../lib/i18n.js';

// Shows a rating (read only), or lets the user pick 1-5 when onPick is given.
export default function Stars({ value = 0, size = 18, onPick, label = t("דירוג") }) {
  const v = Math.round(Number(value) || 0);
  if (!onPick) {
    return (
      <span className="stars" role="img" aria-label={t("{0} מתוך 5 כוכבים", [Number(value) || 0])}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Icon key={i} name="star" size={size} width={1.5} fill={i <= v ? '#C8913A' : 'none'} stroke={i <= v ? '#C8913A' : '#B0A9B4'} />
        ))}
      </span>
    );
  }
  return (
    <span className="stars pick" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={v === i} aria-label={t("{0} כוכבים", [i])} onClick={() => onPick(i)}>
          <Icon name="star" size={size} width={1.5} fill={i <= v ? '#C8913A' : 'none'} stroke={i <= v ? '#C8913A' : '#8A838E'} />
        </button>
      ))}
    </span>
  );
}
