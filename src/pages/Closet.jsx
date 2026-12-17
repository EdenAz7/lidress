import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, ErrorBox, Empty, Chip, Confirm } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { LISTING_FIELDS } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { LISTING_STATUS, ils, imgUrl, sizeLabel } from '../lib/format.js';

export default function Closet() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('listings').select(LISTING_FIELDS).eq('owner_id', user.id).neq('status', 'removed').order('created_at', { ascending: false });
    if (error) return setErr(errorText(error));
    setRows(data);
  }, [user.id]);
  useEffect(() => { load(); }, [load]);

  async function setStatus(l, status) {
    setErr('');
    const { error } = await supabase.from('listings').update({ status }).eq('id', l.id);
    if (error) return setErr(errorText(error));
    load();
  }
  async function remove() {
    setBusy(true); setErr('');
    const { error } = await supabase.from('listings').delete().eq('id', del.id);
    setBusy(false); setDel(null);
    if (error) {
      // a dress with rental history cannot be deleted; hide it instead
      if (/foreign key|rentals/i.test(error.message)) { await setStatus(del, 'removed'); return; }
      return setErr(errorText(error));
    }
    load();
  }

  return (
    <>
      <TopBar title="הארון שלי" to="/me" end={<Link to="/publish" className="btn btn-sm btn-primary"><Icon name="plus" size={16} width={2.2} />הוספה</Link>} />
      <main className="page wide pad stack12">
        <ErrorBox>{err}</ErrorBox>
        {!rows && !err && <Loader />}
        {rows && rows.length === 0 && (
          <Empty icon="hanger" title="הארון שלך ריק" text="פרסמי שמלה ותתחילי להרוויח ממנה." action={<Link to="/publish" className="btn btn-primary">לפרסם שמלה</Link>} />
        )}
        {rows?.map((l) => {
          const img = l.listing_images?.slice().sort((a, b) => a.position - b.position)[0]?.url;
          const st = LISTING_STATUS[l.status];
          return (
            <article key={l.id} className="ocard">
              <Link to={`/d/${l.id}`} aria-label={l.title}>
                {img ? <img src={imgUrl(img)} alt="" /> : <span className="ocard-noimg"><Icon name="camera" /></span>}
              </Link>
              <div className="stack4 grow minw0">
                {l.hidden_at ? <Chip tone="err">הוסתרה ע״י הצוות</Chip> : <Chip tone={st?.tone}>{st?.label}</Chip>}
                <strong>{l.title}</strong>
                {l.hidden_at && <span className="small" style={{ color: 'var(--red)' }}>הסיבה: {l.hidden_reason}. לשאלות אפשר לפנות לשירות.</span>}
                <span className="muted small">{ils(l.price_event)} לאירוע · {sizeLabel(l)}</span>
                <div className="row gap14 small wrap">
                  <Link to={`/publish/${l.id}`} className="link-strong">עריכה</Link>
                  {!l.hidden_at && l.status === 'active' && <button type="button" className="btn-link" onClick={() => setStatus(l, 'paused')}>השהיה</button>}
                  {!l.hidden_at && l.status === 'paused' && <button type="button" className="btn-link" onClick={() => setStatus(l, 'active')}>החזרה לפרסום</button>}
                  <button type="button" className="btn-link muted" onClick={() => setDel(l)}>מחיקה</button>
                </div>
              </div>
            </article>
          );
        })}
        {rows?.length > 0 && <p className="muted small center">השהיה לא מבטלת הזמנות קיימות.</p>}
      </main>
      <Confirm open={!!del} title="למחוק את השמלה?" text="אם יש לשמלה היסטוריית הזמנות, היא תוסתר במקום להימחק." confirmLabel="מחיקה"
        busy={busy} onConfirm={remove} onCancel={() => setDel(null)} />
    </>
  );
}
