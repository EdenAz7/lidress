import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, Loader, ErrorBox, Empty, Chip } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { RENTAL_FIELDS } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { STATUS, lateDays, notHandedOver, lateLabel, fmtRange, imgUrl, agorot } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const OPEN = ['pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed'];

export default function Orders() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'lend' ? 'lend' : 'rent';
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [past, setPast] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    (async () => {
      await supabase.rpc('expire_stale');
      const col = tab === 'rent' ? 'renter_id' : 'owner_id';
      const { data, error } = await supabase.from('rentals').select(RENTAL_FIELDS).eq(col, user.id).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    })().then((d) => alive && setRows(d)).catch((e) => alive && setErr(errorText(e)));
    return () => { alive = false; };
  }, [tab, user.id]);

  const shown = rows?.filter((r) => (past ? !OPEN.includes(r.status) : OPEN.includes(r.status)));

  return (
    <>
      <header className="topbar plain"><h1 className="topbar-title">{t("ההזמנות שלי")}</h1></header>
      <main className="page pad stack12">
        <div role="tablist" className="seg">
          <button type="button" role="tab" aria-selected={tab === 'rent'} onClick={() => setParams({})}>{t("שכרתי")}</button>
          <button type="button" role="tab" aria-selected={tab === 'lend'} onClick={() => setParams({ tab: 'lend' })}>{t("השכרתי")}</button>
        </div>
        <div className="row gap8">
          <button type="button" className={`pill ${!past ? 'on' : ''}`} aria-pressed={!past} onClick={() => setPast(false)}>{t("פעילות")}</button>
          <button type="button" className={`pill ${past ? 'on' : ''}`} aria-pressed={past} onClick={() => setPast(true)}>{t("עבר")}</button>
        </div>
        <ErrorBox>{err}</ErrorBox>
        {!rows && !err && <Loader />}
        {shown && shown.length === 0 && (
          tab === 'rent'
            ? <Empty icon="calendar" title={past ? t("אין הזמנות קודמות") : t("אין הזמנות פעילות")} text={t("כשתשלחי בקשה להשכרה היא תופיע כאן.")} action={<Link to="/catalog" className="btn btn-primary">{t("לקטלוג")}</Link>} />
            : <Empty icon="hanger" title={past ? t("אין השכרות קודמות") : t("אין בקשות פעילות")} text={t("כששוכרת תשלח בקשה לשמלה שלך, היא תופיע כאן.")} action={<Link to="/publish" className="btn btn-primary">{t("לפרסם שמלה")}</Link>} />
        )}
        {shown?.map((r) => {
          const st = STATUS[r.status];
          const img = r.snapshot?.image || r.listing?.listing_images?.[0]?.url;
          const other = tab === 'rent' ? r.owner?.first_name : r.renter?.first_name;
          let next = '';
          if (r.status === 'pending') next = tab === 'lend' ? t("לאשר או לדחות") : t("מחכה לתשובה");
          if (r.status === 'approved') next = tab === 'rent' ? t("לתשלום") : t("מחכה לתשלום");
          if (r.status === 'paid') next = !notHandedOver(r) ? t("לקבוע מסירה") : tab === 'lend' ? t("לסמן שהשמלה נמסרה") : t("לאשר שקיבלת את השמלה");
          const late = lateDays(r);
          return (
            <Link key={r.id} to={`/r/${r.id}`} className="ocard">
              {img ? <img src={imgUrl(img)} alt="" /> : <span className="ocard-noimg"><Icon name="dress" /></span>}
              <div className="stack4 grow minw0">
                <span className="row gap4 wrap"><Chip tone={st?.tone}>{st?.label}</Chip>{late > 0 && <Chip tone="err">{lateLabel(late)}</Chip>}</span>
                <strong>{r.snapshot?.title || r.listing?.title}</strong>
                <span className="muted small">{fmtRange(r.start_date, r.end_date)} · {other}</span>
                <span className="muted small">{tab === 'lend' ? t("נטו משוער {0}", [agorot(r.owner_net)]) : agorot(r.rent_amount)}</span>
                {next && <span className="link-strong small row gap4 go-on">{next}<Icon name="forward" size={16} /></span>}
              </div>
            </Link>
          );
        })}
      </main>
      <BottomNav />
    </>
  );
}
