import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { LANGS, lang, setLang, t } from '../lib/i18n.js';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';

// The globe: Hebrew, English or French. The choice is kept on the device and on the account
// (emails and phone notifications follow it).
export default function LangSwitch() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // keep the account's language in step with the site's
  useEffect(() => { if (user) supabase.rpc('set_my_lang', { p_lang: lang }).then(() => {}, () => {}); }, [user]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', onKey); };
  }, [open]);

  async function choose(code) {
    setOpen(false);
    if (user) await supabase.rpc('set_my_lang', { p_lang: code }).then(() => {}, () => {});
    setLang(code);
  }

  const cur = LANGS.find((l) => l.code === lang);
  return (
    <div className="langsw" ref={ref}>
      <button type="button" className="icon-btn langsw-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={t('שפה: {name}', { name: cur.label })} onClick={() => setOpen(!open)}>
        <Icon name="globe" size={22} />
        <span className="langsw-code" aria-hidden="true">{cur.short}</span>
      </button>
      {open && (
        <ul className="langsw-menu" role="menu">
          {LANGS.map((l) => (
            <li key={l.code} role="none">
              <button type="button" role="menuitemradio" aria-checked={l.code === lang} lang={l.code}
                className={l.code === lang ? 'on' : ''} onClick={() => choose(l.code)}>
                <b className="langsw-short" aria-hidden="true">{l.short}</b>{l.label}{l.code === lang && <Icon name="check" size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
