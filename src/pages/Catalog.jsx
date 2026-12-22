import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { BottomNav, ListingCard, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import { useFilters, fetchFiltered, ActiveFilters, FilterButton, FilterSheet } from '../components/Filters.jsx';
import { PAGE_SIZE } from '../lib/api.js';
import { errorText } from '../lib/supabase.js';
import { CATEGORIES, SORTS } from '../lib/format.js';
import { pageData } from '../lib/pageData.js';
import { t } from '../lib/i18n.js';

export default function Catalog() {
  const { f, update, reset, active, key } = useFilters();
  const [q, setQ] = useState(f.q);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(() => (key ? null : pageData('/catalog')?.listings) || null);
  const given = useRef(!!items);   // these came with the page: keep them on screen until the current ones arrive
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState('');

  // typing in the search box updates the address after a short pause
  useEffect(() => {
    const t = setTimeout(() => { if (q.trim() !== f.q) update({ q: q.trim() }); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    let alive = true;
    if (!given.current) setItems(null);
    given.current = false;
    setErr(''); setPage(0);
    fetchFiltered(f, { page: 0 }).then((d) => { if (alive) { setItems(d); setMore(d.length === PAGE_SIZE); } })
      .catch((e) => alive && setErr(errorText(e)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const d = await fetchFiltered(f, { page: page + 1 });
      setItems((xs) => [...xs, ...d.filter((x) => !xs.some((y) => y.id === x.id))]);
      setPage(page + 1); setMore(d.length === PAGE_SIZE);
    } catch (e) { setErr(errorText(e)); }
    setLoadingMore(false);
  }

  return (
    <>
      <header className="catbar">
        <div className="row gap8">
          <label className="searchbox">
            <Icon name="search" size={20} />
            <input type="search" aria-label={t("חיפוש")} placeholder={t("חיפוש שמלה, צבע, מותג או בד")} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <FilterButton active={active} onClick={() => setOpen(true)} />
        </div>
        <div className="chips-row" role="tablist" aria-label={t("סוג אירוע")}>
          {['', ...CATEGORIES].map((c) => (
            <button key={c || 'all'} type="button" role="tab" aria-selected={f.cat === c} className={`pill ${f.cat === c ? 'on' : ''}`} onClick={() => update({ cat: c })}>
              {c ? t(c) : t("הכל")}
            </button>
          ))}
        </div>
      </header>
      <main className="page wide pad stack12">
        <h1 className="sr-only">{t("קטלוג שמלות להשכרה")}</h1>
        <ErrorBox>{err}</ErrorBox>
        <div className="row between gap8">
          <p className="muted small" style={{ margin: 0 }}>{items ? t("{0}{1} שמלות", [items.length, more ? '+' : '']) : ' '}</p>
          <label className="sortbox">
            <span className="sr-only">{t("מיון")}</span>
            <select value={f.sort || 'new'} onChange={(e) => update({ sort: e.target.value === 'new' ? '' : e.target.value })}>
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <ActiveFilters f={f} update={update} />
        {!items && !err && <Loader />}
        {items && items.length === 0 && (
          <Empty icon="search" title={t("לא מצאנו שמלות")} text={t("אפשר לנסות סינון רחב יותר.")}
            action={<button className="btn btn-primary" onClick={() => { setQ(''); reset(); }}>{t("איפוס הסינון")}</button>} />
        )}
        <div className="grid2 gap-cards">
          {items?.map((l) => <ListingCard key={l.id} l={l} />)}
        </div>
        {more && <button type="button" className="btn btn-outline btn-block" disabled={loadingMore} onClick={loadMore}>{loadingMore ? t("טוען…") : t("עוד שמלות")}</button>}
      </main>
      <BottomNav />
      <FilterSheet open={open} onClose={() => setOpen(false)} f={f} onApply={update} />
    </>
  );
}
