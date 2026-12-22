import { useId } from 'react';
import { FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL } from '../config.js';
import { t } from '../lib/i18n.js';

// An empty address in src/config.js shows the icon with "soon" and no link.
const SOCIAL = [
  { key: 'instagram', label: t('אינסטגרם'), url: INSTAGRAM_URL, handle: '@lidress.showroom' },
  { key: 'tiktok', label: t('טיקטוק'), url: TIKTOK_URL },
  { key: 'facebook', label: t('פייסבוק'), url: FACEBOOK_URL },
];

const NOTE = 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';

// The networks' own icons, in their colors.
export function SocialIcon({ name, size = 28 }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="social-ic">
      {name === 'instagram' && (
        <>
          <defs>
            <linearGradient id={`${id}a`} x1="0.9" y1="0.1" x2="0.3" y2="1">
              <stop offset="0" stopColor="#B52DC0" /><stop offset=".45" stopColor="#E1306C" />
              <stop offset=".75" stopColor="#FD5A3C" /><stop offset="1" stopColor="#FFC94D" />
            </linearGradient>
            <radialGradient id={`${id}b`} cx="0" cy="0" r=".75">
              <stop offset="0" stopColor="#3B6FD8" /><stop offset="1" stopColor="#8A35C8" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="48" height="48" rx="11" fill={`url(#${id}a)`} />
          <rect width="48" height="48" rx="11" fill={`url(#${id}b)`} />
          <rect x="8" y="8" width="32" height="32" rx="9.5" fill="none" stroke="#fff" strokeWidth="3.4" />
          <circle cx="24" cy="24" r="7.6" fill="none" stroke="#fff" strokeWidth="3.4" />
          <circle cx="33.2" cy="14.8" r="2.2" fill="#fff" />
        </>
      )}
      {name === 'tiktok' && (
        <>
          <rect width="48" height="48" rx="11" fill="#000" />
          <path d={NOTE} transform="translate(9.3 8.3) scale(1.22)" fill="#25F4EE" />
          <path d={NOTE} transform="translate(11.1 10.1) scale(1.22)" fill="#FE2C55" />
          <path d={NOTE} transform="translate(10.2 9.2) scale(1.22)" fill="#fff" />
        </>
      )}
      {name === 'facebook' && (
        <>
          <defs>
            <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1AA9FA" /><stop offset="1" stopColor="#0563E0" />
            </linearGradient>
          </defs>
          <rect width="48" height="48" rx="11" fill={`url(#${id}c)`} />
          <path d="M20.6 48V31h-6.4v-7h6.4v-4.3c0-6.7 3.4-10.3 9.9-10.3 1.6 0 3 .1 4 .3v6.4h-3.2c-2.9 0-3.9 1.3-3.9 4V24h6.9l-1.2 7h-5.7v17z" fill="#fff" />
        </>
      )}
    </svg>
  );
}

// A row of icons: footer and support page.
export function SocialRow() {
  return (
    <div className="social-row">
      {SOCIAL.map((s) => {
        return s.url
          ? <a key={s.key} href={s.url} target="_blank" rel="noreferrer"><SocialIcon name={s.key} /><span>{s.label}</span></a>
          : <span key={s.key}><SocialIcon name={s.key} /><span className="social-soon">{s.label} <span className="muted">{t('בקרוב')}</span></span></span>;
      })}
    </div>
  );
}

// Lines in the personal menu.
export function SocialMenuItems() {
  return SOCIAL.map((s) => {
    const inner = <><SocialIcon name={s.key} size={24} /><span className="grow">{s.label}</span></>;
    return s.url
      ? <a key={s.key} href={s.url} target="_blank" rel="noreferrer">{inner}{s.handle && <span className="muted small" dir="ltr">{s.handle}</span>}</a>
      : <div key={s.key} className="menu-soon">{inner}<span className="muted small">{t('בקרוב')}</span></div>;
  });
}
