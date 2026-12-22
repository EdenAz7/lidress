import { useCallback, useEffect, useState } from 'react';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { ERROR_KIND, fmtDateTime } from '../../lib/admin.js';
import { Head, Seg, ListState, Drawer, rowProps } from './kit.jsx';

// Which phone or computer, in a few words.
function device(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'אייפון' : /Android/.test(ua) ? 'אנדרואיד' : /Mac OS/.test(ua) ? 'מק' : /Windows/.test(ua) ? 'ווינדוס' : 'אחר';
  const app = /Instagram/.test(ua) ? 'אינסטגרם' : /FBAN|FBAV/.test(ua) ? 'פייסבוק' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, app].filter(Boolean).join(' · ');
}

// Errors that happened to visitors, equal ones together. One that was marked as fixed and happens again opens by itself.
export default function Errors() {
  const [open, setOpen] = useState('open');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [id, setId] = useState(null);

  const load = useCallback(async () => {
    setErr('');
    const { data, error } = await supabase.rpc('admin_errors', { p_open: open === 'open' });
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data);
  }, [open]);
  useEffect(() => { load(); }, [load]);

  async function mark(fixed) {
    const { error } = await supabase.rpc('admin_error_fixed', { p_id: id, p_fixed: fixed });
    if (error) return setErr(errorText(error));
    setId(null); load();
  }

  const e = rows?.find((x) => x.id === id);
  return (
    <>
      <Head title="תקלות באתר" text="תקלות שקרו למבקרות באתר, בלי פרטים מזהים. תקלות זהות נספרות יחד. את הטיפול אפשר לבקש מ-Claude: מספיק להעתיק לו את הטקסט של התקלה.">
        <Seg label="סינון" value={open} onChange={setOpen} options={[['open', 'פתוחות'], ['fixed', 'טופלו']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText={open === 'open' ? 'אין תקלות פתוחות' : 'עוד לא סומנו תקלות שטופלו'} />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>תקלה</th><th>עמוד</th><th>כמה פעמים</th><th>פעם אחרונה</th><th>מכשיר</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} {...rowProps(() => setId(x.id))}>
                  <td><Chip tone={ERROR_KIND[x.kind].tone}>{ERROR_KIND[x.kind].label}</Chip><span className="sub" dir="auto">{x.message.slice(0, 90)}</span></td>
                  <td dir="ltr" style={{ textAlign: 'right' }}>{x.page}</td>
                  <td className="num">{x.hits}</td>
                  <td className="nowrap">{fmtDateTime(x.last_at)}</td>
                  <td>{device(x.user_agent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {e && (
        <Drawer title="פרטי התקלה" onClose={() => setId(null)}
          footer={<button type="button" className="btn btn-sm btn-primary" onClick={() => mark(!e.fixed_at)}>{e.fixed_at ? 'פתיחה מחדש' : 'סימון כטופלה'}</button>}>
          <Chip tone={ERROR_KIND[e.kind].tone}>{ERROR_KIND[e.kind].label}</Chip>
          <dl className="dl">
            <dt>עמוד</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{e.page}</dd>
            <dt>כמה פעמים</dt><dd>{e.hits}</dd>
            <dt>פעם ראשונה</dt><dd>{fmtDateTime(e.first_at)}</dd>
            <dt>פעם אחרונה</dt><dd>{fmtDateTime(e.last_at)}</dd>
            <dt>מכשיר</dt><dd>{device(e.user_agent)}</dd>
            <dt>גרסת האתר</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{e.version || '—'}</dd>
          </dl>
          <pre className="quote small" dir="ltr" tabIndex={0} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left' }}>{e.message}{e.stack ? `\n\n${e.stack}` : ''}</pre>
        </Drawer>
      )}
    </>
  );
}
