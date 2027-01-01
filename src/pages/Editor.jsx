import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Gallery from '../components/Gallery.jsx';
import ListingDetails from '../components/ListingDetails.jsx';
import PriceDays, { daysCovered, daysExample } from '../components/PriceDays.jsx';
import Icon from '../components/Icon.jsx';
import { Loader, ErrorBox, Confirm, Sheet, TopBar } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { LISTING_FIELDS, compressImage, fetchBusy, openImage, removeListingFiles, uploadListingImage } from '../lib/api.js';
import { clearDraft, readDraft, writeDraft } from '../lib/draft.js';
import { useAuth } from '../lib/auth.jsx';
import { SIZES, LENGTHS, SLEEVES, CONDITIONS, CITIES, COLORS, ils, imgUrl, COMMISSION, todayIL, MAX_SIZES, sizeLabel, MODEL_HEIGHT, CLEANING_FREE_DAYS, BASE_DAYS, MAX_CALENDAR_DAYS, MOST_BUSINESS_DAYS, fmtHeight, includedDays, maxDays, minDays, GAP_DAYS, LATE_NOT_YET, LATE_MAX_PERCENT, dressLateFee } from '../lib/format.js';
import { typeName, useCategories } from '../lib/categories.js';
import { t, locale } from '../lib/i18n.js';
import { fetchCommitment, acceptedAt, acceptCommitment } from '../lib/commitments.js';

const STEPS = [t("תמונות"), t("פרטים"), t("מחיר ותנאים"), t("זמינות ופרסום")];
const MEASURES = [['bust', t("חזה")], ['waist', t("מותן")], ['hips', t("ירכיים")]];
const MAX_PRICE = 1500;   // the same limit as in the database (trial.sql)
const MAX_VALUE = 50000;  // legal.sql
const BLANK = {
  title: '', description: '', category: '', sizes: [], color: '', length: '', sleeve: '', modest: false, brand: '', condition: 'כמו חדשה',
  price_event: '', price_extra_day: '', deposit: '', cleaning: 'included', city: '', area_note: '', try_on: false, dress_value: '', promo_ok: false, model_height: '', bust: '', waist: '', hips: '',
  min_days: '', max_days: '',
};

// the whole form as text, to compare two moments
const form = (f, images, blocks) => JSON.stringify([f, images.map((x) => [x.id || x.preview, x.alt || '']), blocks]);

export default function Editor() {
  const { id } = useParams();
  const { user, profile } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(useLocation().state?.step || 0);   // the closet can lead straight to a step
  const [f, setF] = useState(null);
  const [status, setStatus] = useState('draft');
  const [images, setImages] = useState([]);         // {id?, url?, file?, preview, alt}
  const [removedImgs, setRemovedImgs] = useState([]);
  const [booked, setBooked] = useState([]);         // approved rentals of this dress, to warn before blocking over them
  const [blocks, setBlocks] = useState([]);         // {id?, start_date, end_date}
  const [removedBlocks, setRemovedBlocks] = useState([]);
  const [nb, setNb] = useState({ start: '', end: '' });
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState('');
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState(false);
  const [commits, setCommits] = useState([]);       // the texts to accept before publishing: { ...text, accepted: when she did, for this dress }
  const [agree, setAgree] = useState({});           // the ones she ticked now, by kind
  const createdId = useRef(null);                   // a retry after a failed save updates the same dress
  const [resumed, setResumed] = useState(false);    // the form was filled from the copy on this device
  const [leaving, setLeaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [ownDays, setOwnDays] = useState(false);    // she asked to set the rental length, and may not have chosen yet
  const opened = useRef('');                        // what the form held when it opened, to know if anything changed
  const draftKey = `dress:${user.id}`;
  const kept = useRef('');                          // the type of a saved dress stays possible also after the team turned it off
  const types = useCategories().filter((c) => c.active || c.key === kept.current);

  useEffect(() => {
    (async () => {
      const texts = (await Promise.all(['photos', 'owner'].map(fetchCommitment))).filter(Boolean);
      setCommits(await Promise.all(texts.map(async (c) => ({ ...c, accepted: id ? await acceptedAt(c, user.id, id) : null }))));
    })().catch((e) => setErr(errorText(e)));
  }, [id, user.id]);

  useEffect(() => {
    if (!id) { openNew(); return; }
    (async () => {
      const { data, error } = await supabase.from('listings').select(LISTING_FIELDS).eq('id', id).maybeSingle();
      if (error || !data) return setErr(error ? errorText(error) : t("השמלה לא נמצאה"));
      if (data.owner_id !== user.id) return setErr(t("אפשר לערוך רק שמלות שלך."));
      const { listing_images, owner, size, sizes, ...rest } = data;
      setF({ ...BLANK, ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v ?? ''])), max_days: rest.max_days < MOST_BUSINESS_DAYS ? rest.max_days || '' : '', sizes: sizes?.length ? sizes : size ? [size] : [] });
      setStatus(data.status); kept.current = data.category;
      setImages((listing_images || []).sort((a, b) => a.position - b.position).map((im) => ({ id: im.id, url: im.url, thumb_url: im.thumb_url, alt: im.alt || '', preview: imgUrl(im.url) })));
      const { data: bl } = await supabase.from('blocks').select('id, start_date, end_date').eq('listing_id', id).order('start_date');
      setBlocks(bl || []);
      fetchBusy(id).then((b) => setBooked(b.filter((x) => x.kind === 'booked'))).catch(() => {});
      setF((x) => { opened.current = form(x, listing_images || [], bl || []); return x; });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // a new dress continues from the copy on this device, if there is one
  async function openNew() {
    const blank = { ...BLANK, city: profile?.city && CITIES.includes(profile.city) ? profile.city : '' };
    const d = await readDraft(draftKey);
    opened.current = form(blank, [], []);
    if (d) {
      let up = [];
      if (d.listingId) {   // a save that stopped in the middle: go on with the same dress and its uploaded photos
        const { data } = await supabase.from('listings').select('id, listing_images(id, url, thumb_url, position, alt)').eq('id', d.listingId).eq('owner_id', user.id).maybeSingle();
        createdId.current = data?.id || null;
        up = (data?.listing_images || []).sort((a, b) => a.position - b.position).map((im) => ({ id: im.id, url: im.url, thumb_url: im.thumb_url, alt: im.alt || '', preview: imgUrl(im.url) }));
      }
      const ready = [];
      for (const [i, file] of d.files.entries()) {
        const alt = d.alts?.[i] || '';
        // a copy from before 28.12.2026 holds the phone's own file, which may not open any more
        try { if (file instanceof File) ready.push({ file: await compressImage(file), alt }); else { (await openImage(file)).close?.(); ready.push({ file, alt }); } } catch { /* counted below */ }
      }
      const lost = ready.length < d.files.length;
      setImages([...up, ...ready.map((x) => ({ ...x, preview: URL.createObjectURL(x.file) }))]);
      setBlocks(d.blocks); setStep(lost ? 0 : d.step); setResumed(true);
      if (lost) setErrs({ images: t("יש תמונות שכבר לא נפתחות, וצריך לבחור אותן שוב. כל שאר הפרטים נשמרו.") });
    }
    setF(d ? { ...blank, ...d.f } : blank);
  }
  async function startOver() {
    await clearDraft(draftKey);
    createdId.current = null;
    setImages([]); setBlocks([]); setStep(0); setErrs({}); setErr(''); setResumed(false);
    setF({ ...BLANK, city: profile?.city && CITIES.includes(profile.city) ? profile.city : '' });
  }
  const changed = !!f && opened.current !== '' && (form(f, images, blocks) !== opened.current || !!nb.start);
  const keepCopy = () => (changed ? writeDraft(draftKey, { f, step, blocks: nb.start && nb.end >= nb.start ? [...blocks, { start_date: nb.start, end_date: nb.end }] : blocks, listingId: createdId.current, files: images.map((im) => im.file).filter(Boolean), alts: images.filter((im) => im.file).map((im) => im.alt || '') }) : clearDraft(draftKey));
  useEffect(() => {
    if (id || !f || saving) return undefined;
    const wait = setTimeout(keepCopy, 500);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, images, blocks, nb, step, saving]);

  // the button is at the bottom and the mistake may be far above it: bring the first one into sight
  useEffect(() => {
    if (!Object.keys(errs).length) return;
    const el = document.querySelector('main .err-text, main .errbox:not([role="status"])');
    const at = el?.getBoundingClientRect();
    if (at && (at.top < 80 || at.bottom > window.innerHeight - 100)) el.scrollIntoView({ block: 'center' });
  }, [errs, step]);

  if (err && !f) return <><TopBar title={t("עריכת שמלה")} to="/closet" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (!f) return <Loader />;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const num = (k) => (e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) });
  // She has to write it, so nobody rents out two weeks for the price of five days by mistake; 0 = free (Eden, 2027-01-01).
  const extraError = () => (f.price_extra_day === '' ? t("חסר מחיר ליום נוסף. בלי תשלום? כותבים 0.") : Number(f.price_extra_day) > 1000 ? t("עד 1,000 ₪ ליום.") : '');

  async function addFiles(list) {
    const files = [...list].slice(0, 8 - images.length);
    let bad = 0, why = '';
    setReading(true); setErrs({});
    for (const file of files) {
      // from here on only our own small copy is used: by the time she publishes, the phone may not let us read the file again
      try {
        const ready = await compressImage(file);
        setImages((xs) => [...xs, { file: ready, alt: '', preview: URL.createObjectURL(ready) }].slice(0, 8));
      } catch (e) { bad += 1; why = e.message; }
    }
    setReading(false);
    if (bad) setErrs({ images: files.length > 1 ? `${t("{0} מתוך {1} התמונות שבחרת לא נוספו.", [bad, files.length])} ${why}` : why });
  }
  function removeImg(i) {
    const im = images[i];
    if (im.id) setRemovedImgs([...removedImgs, im]);
    setImages(images.filter((_, j) => j !== i));
  }
  function moveImg(i, by) {
    const copy = images.slice();
    [copy[i], copy[i + by]] = [copy[i + by], copy[i]];
    setImages(copy);
  }
  function makeCover(i) {
    const copy = images.slice();
    const [im] = copy.splice(i, 1);
    setImages([im, ...copy]);
  }

  function validate(s, publishing) {
    const e = {};
    if (s === 0 && publishing && images.length < 2) e.images = t("צריך לפחות 2 תמונות כדי לפרסם, למשל חזית וגב.");
    if (s === 1) {
      if (f.title.trim().length < 2) e.title = t("חסר שם לשמלה.");
      if (!types.some((c) => c.key === f.category)) e.category = t("בחרי סוג אירוע.");
      if (!f.sizes.length) e.sizes = t("בחרי לפחות מידה אחת.");
      if (MEASURES.some(([k]) => f[k] !== '' && (Number(f[k]) < 40 || Number(f[k]) > 200))) e.measures = t("היקף בס״מ, בין 40 ל-200.");
      const mh = Number(f.model_height);
      if (f.model_height !== '' && (mh < MODEL_HEIGHT.min || mh > MODEL_HEIGHT.max)) e.model_height = t("גובה בס״מ, בין {0} ל-{1}.", [MODEL_HEIGHT.min, MODEL_HEIGHT.max]);
    }
    if (s === 2) {
      const p = Number(f.price_event);
      if (!p || p < 50 || p > MAX_PRICE) e.price_event = t("מחיר בין 50 ל-1,500 ₪.");
      if (extraError()) e.price_extra_day = extraError();
      if (Number(f.deposit) > 10000) e.deposit = t("עד 10,000 ₪.");
      if (Number(f.dress_value) > MAX_VALUE) e.dress_value = t("עד 50,000 ₪.");
      if (f.min_days && f.max_days && Number(f.min_days) > Number(f.max_days)) e.days = t("המינימום גדול מהמקסימום.");
      if (!f.city) e.city = t("בחרי עיר לאיסוף.");
    }
    return e;
  }
  // The texts of a dress are public, so the server hides contact details in them. Say so before that happens.
  async function hasContact() {
    const text = [f.title, f.description, f.color, f.brand, f.area_note].join('\n');
    const late = new Promise((res) => { setTimeout(() => res({}), 3000); });   // a slow network doesn't hold her
    const { data } = await Promise.race([supabase.rpc('has_contact', { p_text: text }), late]);
    return data === true;
  }
  const CONTACT = t("אי אפשר לכתוב כאן טלפון, מייל או קישור. אחרי התשלום כל צד רואה את הטלפון של השני.");
  async function next() {
    const e = validate(step, false);
    if (step === 1 && !Object.keys(e).length) {
      setChecking(true);
      if (await hasContact()) e.contact = CONTACT;
      setChecking(false);
    }
    setErrs(e);
    if (Object.keys(e).length === 0) setStep(step + 1);
  }

  function addBlock() {
    if (!nb.start || !nb.end || nb.end < nb.start) return setErrs({ block: t("בחרי תאריך התחלה וסיום תקינים.") });
    setBlocks([...blocks, { start_date: nb.start, end_date: nb.end }]);
    setNb({ start: '', end: '' }); setErrs({});
  }
  function removeBlock(i) {
    const b = blocks[i];
    if (b.id) setRemovedBlocks([...removedBlocks, b.id]);
    setBlocks(blocks.filter((_, j) => j !== i));
  }

  async function save(publish) {
    // a paused or active listing keeps its status when saved; "publish" makes it active
    const target = publish ? 'active' : status === 'draft' ? 'draft' : status;
    for (let s = 0; s < 3; s++) {
      const e = validate(s, target === 'active');
      // a new dress that isn't complete yet waits on this device, with its photos, and the closet leads back to it
      if (Object.keys(e).length && !id && !publish && changed && await keepCopy() !== undefined) { nav('/closet', { replace: true, state: { kept: true } }); return; }
      if (Object.keys(e).length) { setErrs(e); setStep(s); return; }
    }
    if (!f.title.trim()) { setErrs({ title: t("חסר שם לשמלה.") }); setStep(1); return; }
    // dates she chose without pressing "block the dates" are blocked too
    if ((nb.start || nb.end) && (!nb.start || !nb.end || nb.end < nb.start)) { setErrs({ block: t("בחרי תאריך התחלה וסיום תקינים.") }); setStep(3); return; }
    const allBlocks = nb.start ? [...blocks, { start_date: nb.start, end_date: nb.end }] : blocks;
    const toAccept = publish ? commits.filter((c) => !c.accepted) : [];
    const unticked = toAccept.find((c) => !agree[c.kind]);
    const goesLive = target === 'active' && status !== 'active';   // appears in the catalog only once everything is saved
    if (unticked) { setErrs({ agree: unticked.kind }); setStep(3); return; }
    setErr(''); setSaving(publish ? t("מפרסמת…") : t("שומרת…"));
    try {
      if (await hasContact()) { setErrs({ contact: CONTACT }); setStep(1); setSaving(''); return; }
      const row = {
        title: f.title.trim(), description: f.description.trim(), category: f.category || 'ערב', sizes: f.sizes.length ? f.sizes : ['מידה אחת'],
        color: f.color.trim(), length: f.length || null, sleeve: f.sleeve || null, modest: !!f.modest, try_on: !!f.try_on, promo_ok: !!f.promo_ok, dress_value: Number(f.dress_value) || null, brand: f.brand.trim() || null,
        condition: f.condition, price_event: Number(f.price_event) || 50, price_extra_day: Number(f.price_extra_day) || 0,
        deposit: Number(f.deposit) || 0, cleaning: f.cleaning, city: f.city || profile?.city || 'לא צוין', area_note: f.area_note.trim() || null,
        model_height: f.model_height === '' ? null : Number(f.model_height),
        ...Object.fromEntries(MEASURES.map(([k]) => [k, f[k] === '' ? null : Number(f[k])])),
        min_days: Number(f.min_days) || null, max_days: Number(f.max_days) || null,
        status: goesLive ? status : target,
      };
      let listingId = id || createdId.current;
      if (!listingId) {
        const { data, error } = await supabase.from('listings').insert({ ...row, owner_id: user.id }).select('id').single();
        if (error) throw error;
        listingId = data.id;
        createdId.current = data.id;
      } else {
        const { error } = await supabase.from('listings').update(row).eq('id', listingId);
        if (error) throw error;
      }
      if (removedImgs.length) {
        const { error } = await supabase.from('listing_images').delete().in('id', removedImgs.map((im) => im.id));
        if (error) throw error;
        await removeListingFiles(user.id, removedImgs.flatMap((im) => [im.url, im.thumb_url]));
        setRemovedImgs([]);
      }
      for (let i = 0; i < images.length; i++) {
        const im = images[i];
        if (im.file) {
          setSaving(t("מעלה תמונה {0} מתוך {1}…", [i + 1, images.length]));
          const up = await uploadListingImage(user.id, listingId, im.file);
          const { data, error } = await supabase.from('listing_images').insert({ listing_id: listingId, ...up, position: i, alt: im.alt || null }).select('id').single();
          if (error) throw error;
          // if a later step fails, the next try doesn't upload this one again
          setImages((xs) => xs.map((x) => (x === im ? { id: data.id, ...up, alt: im.alt, preview: im.preview } : x)));
        } else {
          const { error } = await supabase.from('listing_images').update({ position: i, alt: im.alt || null }).eq('id', im.id);
          if (error) throw error;
        }
      }
      if (removedBlocks.length) {
        const { error } = await supabase.from('blocks').delete().in('id', removedBlocks);
        if (error) throw error;
      }
      const fresh = allBlocks.filter((b) => !b.id).map((b) => ({ ...b, listing_id: listingId }));
      if (fresh.length) {
        const { error } = await supabase.from('blocks').insert(fresh);
        if (error) throw error;
      }
      for (const c of toAccept) await acceptCommitment(c, listingId);
      if (goesLive) {
        const { error } = await supabase.from('listings').update({ status: target }).eq('id', listingId);
        if (error) throw error;
      }
      if (!id) await clearDraft(draftKey);
      nav(target === 'active' ? `/d/${listingId}` : '/closet', { replace: true, state: goesLive ? { published: true } : null });
    } catch (e) {
      setErr(errorText(e));
      setSaving('');
    }
  }

  const overBooked = [...blocks.filter((b) => !b.id), ...(nb.start && nb.end ? [{ start_date: nb.start, end_date: nb.end }] : [])]
    .some((b) => booked.some((r) => b.start_date <= r.end_date && b.end_date >= r.start_date));
  const longest = maxDays({ cleaning: f.cleaning });
  const included = includedDays(f);
  const limited = ownDays || !!(f.min_days || f.max_days);   // she sets the shortest or the longest rental herself
  const least = minDays(f), most = maxDays(f);
  const price = Number(f.price_event) || 0;
  const extra = Number(f.price_extra_day) || 0;
  const late = dressLateFee(f);   // less than the price of an extra day when the limit on a late day is lower
  const fee = Math.round(price * 100 * COMMISSION) / 100;

  return (
    <>
      <header className="topbar">
        <h1 className="topbar-title">{id ? t("עריכת שמלה") : t("פרסום שמלה")}</h1>
        <div className="topbar-end">
          <button type="button" className="icon-btn" aria-label={t("יציאה")} onClick={() => (changed ? setLeaving(true) : nav(-1))}><Icon name="close" /></button>
        </div>
      </header>
      <div className="progress pad">
        <div className="progress-bars" aria-hidden="true">{STEPS.map((s, i) => <span key={s} className={i <= step ? 'on' : ''} />)}</div>
        <div className="row between small">
          <span className="muted">{t("שלב")} {step + 1} {t("מתוך")} {STEPS.length}: {STEPS[step]}</span>
          {step > 0 && <button type="button" className="btn-link small" onClick={() => setStep(step - 1)}>{t("לשלב הקודם")}</button>}
        </div>
      </div>

      <main className="page pad stack16 has-footer">
        {f.fix_at && (
          <section className="errbox stack4" role="status">
            <strong>{t("צוות LiDress ביקש לתקן בשמלה הזו:")}</strong>
            <span>{f.fix_reason}</span>
            <span>{t("אחרי התיקון לוחצים על ״פרסום״ בשלב האחרון, והשמלה חוזרת מיד לקטלוג.")}</span>
          </section>
        )}
        {resumed && (
          <div className="okbox row between gap10" role="status">
            <span>{t("המשכנו מהמקום שבו עצרת.")}</span>
            <button type="button" className="btn-link small" onClick={startOver}>{t("להתחיל מחדש")}</button>
          </div>
        )}
        {step === 0 && (
          <>
            <p className="muted">{t("בין 2 ל-8 תמונות. התמונה הראשונה היא תמונת השער. כדאי לצלם באור יום: חזית, גב ופרטים.")}</p>
            <div className="photos">
              {images.map((im, i) => (
                <div key={im.id || im.preview} className="photo-cell">
                <div className="photo">
                  <img src={im.preview} alt={t("תמונה {0}", [i + 1])} />
                  {i === 0 ? <span className="photo-cover">{t("שער")}</span>
                    : <button type="button" className="photo-cover btn-as" onClick={() => makeCover(i)}>{t("לשער")}</button>}
                  <button type="button" className="photo-del" aria-label={t("מחיקת תמונה {0}", [i + 1])} onClick={() => removeImg(i)}><Icon name="trash" size={16} /></button>
                </div>
                {images.length > 1 && (
                  <div className="photo-move">
                    <button type="button" disabled={i === 0} aria-label={t("הזזת תמונה {0} קדימה", [i + 1])} onClick={() => moveImg(i, -1)}><Icon name="back" size={18} /></button>
                    <button type="button" disabled={i === images.length - 1} aria-label={t("הזזת תמונה {0} אחורה", [i + 1])} onClick={() => moveImg(i, 1)}><Icon name="forward" size={18} /></button>
                  </div>
                )}
                </div>
              ))}
              {images.length < 8 && (
                <label className="photo add">
                  <Icon name="camera" size={28} />
                  <span>{reading ? t("פותחת…") : t("הוספת תמונות")}</span>
                  <input type="file" accept="image/*" multiple disabled={reading} className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>
            <ErrorBox>{errs.images}</ErrorBox>
            <p className="muted small">{t("מעלים רק תמונות שצילמת או שיש לך רשות להשתמש בהן. תמונות מקטלוג, מחנות או ממעצבת צריכות רשות בכתב.")}</p>
            {images.length > 0 && (
              <details className="faq">
                <summary><span className="grow">{t("תיאור לתמונות (לא חובה)")}</span><Icon name="down" size={20} /></summary>
                <div className="stack10 faq-body">
                  <span className="hint">{t("כמה מילים על מה שרואים בתמונה. קורא מסך מקריא אותן לשוכרות עיוורות.")}</span>
                  {images.map((im, i) => (
                    <label key={im.id || im.preview} className="row gap10">
                      <img src={im.preview} alt="" className="thumb" />
                      <span className="field grow">{t("תמונה {0}", [i + 1])}
                        <input value={im.alt || ''} maxLength={120} placeholder={t("למשל: שמלת סאטן ורודה, מבט מהגב")} onChange={(e) => { const v = e.target.value; setImages((xs) => xs.map((x, j) => (j === i ? { ...x, alt: v } : x))); }} />
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <label className="field">{t("שם השמלה")}
              <input value={f.title} onChange={set('title')} maxLength={80} placeholder={t("למשל: שמלת ערב סאטן ורודה")} />
              {errs.title && <span className="err-text">{errs.title}</span>}
            </label>
            <label className="field">{t("תיאור")}
              <textarea rows={4} value={f.description} onChange={set('description')} maxLength={1500} placeholder={t("בד, גזרה, איך היא יושבת, כמה פעמים נלבשה")} />
              {errs.contact && <span className="err-text" role="alert">{errs.contact}</span>}
            </label>
            <div className="grid2 gap10">
              <label className="field">{t("סוג אירוע")}
                <select value={f.category} onChange={set('category')}><option value="">{t("בחירה")}</option>{types.map((c) => <option key={c.key} value={c.key}>{typeName(c.key)}</option>)}</select>
                {errs.category && <span className="err-text">{errs.category}</span>}
              </label>
              <label className="field">{t("צבע")}<input value={f.color} onChange={set('color')} maxLength={30} list="colors" placeholder={t("בחירה או הקלדה")} /></label>
              <datalist id="colors">{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
              <label className="field">{t("מותג (לא חובה)")}<input value={f.brand} onChange={set('brand')} maxLength={40} /></label>
              <label className="field">{t("אורך")}
                <select value={f.length} onChange={set('length')}><option value="">{t("לא צוין")}</option>{LENGTHS.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
              </label>
              <label className="field">{t("שרוול")}
                <select value={f.sleeve} onChange={set('sleeve')}><option value="">{t("לא צוין")}</option>{SLEEVES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
              </label>
              <label className="field">{t("מצב")}
                <select value={f.condition} onChange={set('condition')}>{CONDITIONS.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
              </label>
            </div>
            <fieldset className="field" style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
              <legend style={{ padding: 0, marginBottom: 6 }}>{t("מידות")}</legend>
              <span className="muted small">{t("אפשר לבחור כמה מידות אם השמלה מתאימה לכמה (עד")} {MAX_SIZES}).</span>
              <div className="row wrap gap8" style={{ marginTop: 8 }}>
                {SIZES.map((s) => {
                  const on = f.sizes.includes(s);
                  return (
                    <button key={s} type="button" aria-pressed={on} className={`pill sq ${on ? 'on' : ''}`}
                      disabled={!on && f.sizes.length >= MAX_SIZES}
                      onClick={() => setF({ ...f, sizes: on ? f.sizes.filter((x) => x !== s) : SIZES.filter((x) => x === s || f.sizes.includes(x)) })}>{t(s)}</button>
                  );
                })}
              </div>
              {errs.sizes && <span className="err-text">{errs.sizes}</span>}
            </fieldset>
            <fieldset className="field plain-fs">
              <legend>{t("היקפי השמלה בס״מ (לא חובה)")}</legend>
              <div className="grid3 gap10">
                {MEASURES.map(([k, label]) => (
                  <label key={k} className="field small">{label}<input inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
                ))}
              </div>
              <span className="hint">{t("מודדים סביב השמלה כשהיא סגורה. זה עוזר לשוכרות לבחור נכון.")}</span>
              {errs.measures && <span className="err-text">{errs.measures}</span>}
            </fieldset>
            <label className="field">{t("הגובה של מי שמצולמת בשמלה (לא חובה)")}
              <span className="money"><input inputMode="numeric" value={f.model_height} placeholder={t("למשל 165")} onChange={(e) => setF({ ...f, model_height: e.target.value.replace(/\D/g, '').slice(0, 3) })} /><span>{t("ס״מ")}</span></span>
              <span className="hint">{t("עוזר לשוכרות להבין איך השמלה תיפול עליהן, למשל אם היא תגיע עד הרצפה")}{f.model_height ? t(". יוצג: \"בתמונות: אישה בגובה {0}\"", [fmtHeight(Number(f.model_height))]) : ''}.</span>
              {errs.model_height && <span className="err-text">{errs.model_height}</span>}
            </label>
            <label className="check"><input type="checkbox" checked={!!f.modest} onChange={set('modest')} /><span>{t("מתאימה לסגנון צנוע")}</span></label>
          </>
        )}

        {step === 2 && (
          <>
            <fieldset className="fs">
              <legend>{t("מי דואגת לניקוי השמלה?")}</legend>
              {[['included', t("אני, והניקוי כלול במחיר. המחיר לאירוע הוא ל-{0} ימי עסקים.", [BASE_DAYS])], ['renter', t("השוכרת, בניקוי יבש לפני ההחזרה. המחיר לאירוע הוא ל-{0} ימי עסקים.", [BASE_DAYS + CLEANING_FREE_DAYS])]].map(([v, label]) => (
                <label key={v} className={`radio ${f.cleaning === v ? 'on' : ''}`}>
                  <input type="radio" name="clean" checked={f.cleaning === v} onChange={() => setF({ ...f, cleaning: v })} />{label}
                </label>
              ))}
            </fieldset>
            <label className="field">{t("מחיר לאירוע, ל-{0} ימי עסקים", [included])}
              <span className="money"><input inputMode="numeric" value={f.price_event} onChange={num('price_event')} /><span>₪</span></span>
              {(errs.price_event || price > MAX_PRICE) && <span className="err-text" role="alert">{errs.price_event || t("מחיר בין 50 ל-1,500 ₪.")}</span>}
            </label>
            {price <= MAX_PRICE && (
              <section className="sumbox" aria-live="polite">
                <div className="sumrow"><span>{t("מחיר לשוכרת")}</span><span>{ils(price)}</span></div>
                <div className="sumrow muted"><span>{t("עמלת LiDress (18%)")}</span><span>‎−{ils(fee)}</span></div>
                <div className="sumrow total"><span>{t("נטו משוער לך")}</span><span>{ils(price - fee)}</span></div>
              </section>
            )}
            <label className="field">{t("מחיר ליום עסקים נוסף או ליום איחור")}
              <span className="money"><input inputMode="numeric" value={f.price_extra_day} onChange={num('price_extra_day')} aria-describedby="extra-hint" /><span>₪</span></span>
              <span className="hint" id="extra-hint">{t("על כל יום מעבר ל-{0} ימי העסקים שבמחיר: יום נוסף שהוזמן מראש, או יום איחור שלא אישרת. מי שלא רוצה לגבות כותבת 0.", [included])}<br />
                {t("כשהשמלה חוזרת באיחור יש לך 48 שעות לוותר, ואם לא ויתרת, השוכרת מחויבת.")}<br />
                {t("על איחור אין עמלה, והתשלום הוא עד גובה הפיקדון.")} {LATE_NOT_YET}</span>
              {price >= 50 && price <= MAX_PRICE && late < extra && <span className="hint" role="status"><strong>{t("המחיר ליום איחור יהיה {0}, כי הוא לכל היותר {1}% מהמחיר לאירוע.", [ils(late), LATE_MAX_PERCENT])}</strong></span>}
              {errs.price_extra_day && extraError() && <span className="err-text">{extraError()}</span>}
            </label>
            <fieldset className="fs">
              <legend>{t("לכמה ימים אפשר לשכור ממך את השמלה?")}</legend>
              <label className={`radio ${limited ? '' : 'on'}`}>
                <input type="radio" name="length" checked={!limited} onChange={() => { setOwnDays(false); setF({ ...f, min_days: '', max_days: '' }); }} />{t("לכל משך שהשוכרת צריכה, עד {0} ימי עסקים", [longest])}
              </label>
              <label className={`radio ${limited ? 'on' : ''}`}>
                <input type="radio" name="length" checked={limited} onChange={() => setOwnDays(true)} />{t("אני רוצה לקבוע מינימום או מקסימום ימים")}
              </label>
              {limited && (
                <div className="grid2 gap10">
                  <label className="field">{t("מינימום")}
                    <select value={f.min_days} onChange={set('min_days')}><option value="">{t("יום אחד")}</option>{[2, 3, 4, 5].map((n) => <option key={n} value={n}>{t("{0} ימים", [n])}</option>)}</select>
                  </label>
                  <label className="field">{t("מקסימום")}
                    <select value={f.max_days} onChange={set('max_days')}>{Array.from({ length: longest - 2 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{t("{0} ימים", [n])}</option>)}<option value="">{t("{0} ימים", [longest])}</option></select>
                  </label>
                </div>
              )}
              {limited && (most < least
                ? <span className="err-text" role="alert">{t("המינימום גדול מהמקסימום.")}</span>
                : <strong className="small" role="status">{least === most ? t("השוכרת תוכל לבקש את השמלה ל-{0} ימי עסקים בדיוק.", [most])
                  : least > 1 ? t("השוכרת תוכל לבקש את השמלה ל-{0} עד {1} ימי עסקים.", [least, most]) : t("השוכרת תוכל לבקש את השמלה לעד {0} ימי עסקים.", [most])}</strong>)}
              <span className="hint">{t("ההשכרה הארוכה ביותר היא {0} ימים, כולל שישי ושבת.", [MAX_CALENDAR_DAYS])}</span>
            </fieldset>
            {price >= 50 && price <= MAX_PRICE && most >= least && (
              <section className="infobox stack4" aria-live="polite" aria-label={t("כך השוכרת תראה את המחיר")}>
                <span className="small muted">{t("כך השוכרת תראה את המחיר")}</span>
                <strong>{ils(price)} {daysCovered(f)}</strong>
                {f.price_extra_day === '' ? <p className="small"><strong>{t("עוד חסר המחיר ליום נוסף.")}</strong></p> : <PriceDays l={f} />}
                {daysExample(f) && <p className="small muted">{daysExample(f)}</p>}
                {f.price_extra_day !== '' && !extra && <p className="small"><strong>{t("שימי לב: כתבת 0, ולכן השוכרת לא תשלם על ימים נוספים, וגם לא על איחור.")}</strong></p>}
              </section>
            )}
            <label className="field">{t("פיקדון")}
              <span className="money"><input inputMode="numeric" value={f.deposit} onChange={num('deposit')} aria-describedby="deposit-hint" /><span>₪</span></span>
              <span className="hint" id="deposit-hint">{t("נתפס כמסגרת באשראי של השוכרת לפני המסירה, ולא חיוב.")}</span>
              {Number(f.price_event) > 0 && !Number(f.deposit) && <span className="hint" role="status"><strong>{t("שימי לב: בלי פיקדון לא יהיה ממה לגבות באתר על נזק או על איחור.")}</strong></span>}
              {errs.deposit && <span className="err-text">{errs.deposit}</span>}
            </label>
            <label className="field">{t("השווי האמיתי של השמלה (לא חובה)")}
              <span className="money"><input inputMode="numeric" value={f.dress_value} onChange={num('dress_value')} aria-describedby="value-hint" /><span>₪</span></span>
              <span className="hint" id="value-hint">{t("כמה היא שווה היום. השוכרת רואה את הסכום לפני ההזמנה, והוא עוזר לצוות להחליט אם יש מחלוקת על נזק.")}</span>
              {errs.dress_value && <span className="err-text">{errs.dress_value}</span>}
            </label>
            <div className="grid2 gap10">
              <label className="field">{t("עיר לאיסוף")}
                <select value={f.city} onChange={set('city')}><option value="">{t("בחירה")}</option>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
                {errs.city && <span className="err-text">{errs.city}</span>}
              </label>
              <label className="field">{t("אזור כללי (לא חובה)")}<input value={f.area_note} onChange={set('area_note')} maxLength={40} placeholder={t("למשל: צפון העיר")} /></label>
            </div>
            <p className="muted small">{t("הכתובת המדויקת לא מוצגת. תשלחי אותה בצ׳אט אחרי שהשוכרת שילמה.")}</p>
            <label className="check"><input type="checkbox" checked={!!f.try_on} onChange={set('try_on')} />
              <span>{t("אפשר למדוד אצלי את השמלה לפני ההשכרה")}<br /><span className="muted small">{t("רק אחרי שהשוכרת שילמה מקדמה. מסכמות ביניכן מתי, בצ׳אט או בטלפון.")}</span></span></label>
          </>
        )}

        {step === 3 && (
          <>
            <section className="infobox stack4 small">
              <strong className="fs16">{t("{0} ימי עסקים בין הזמנה להזמנה", [GAP_DAYS])}</strong>
              <span>{t("אחרי כל השכרה האתר שומר את השמלה פנויה להכנה ולניקוי. שישי ושבת לא נספרים. אם צריך יותר זמן, אפשר לחסום תאריכים כאן למטה.")}</span>
            </section>
            <fieldset className="fs">
              <legend>{t("תאריכים שהשמלה לא זמינה")}</legend>
              {blocks.length === 0 && <p className="muted small">{t("אין חסימות.")}</p>}
              {blocks.map((b, i) => (
                <div key={b.id || b.start_date + i} className="row between blockrow">
                  <span>{b.start_date === b.end_date ? b.start_date.split('-').reverse().join('.') : `${b.start_date.split('-').reverse().join('.')} – ${b.end_date.split('-').reverse().join('.')}`}</span>
                  <button type="button" className="btn-link" onClick={() => removeBlock(i)}>{t("הסרה")}</button>
                </div>
              ))}
              <div className="grid2 gap10">
                <label className="field">{t("מתאריך")}<input type="date" min={todayIL()} value={nb.start} onChange={(e) => setNb({ ...nb, start: e.target.value, end: nb.end || e.target.value })} /></label>
                <label className="field">{t("עד תאריך")}<input type="date" min={nb.start || todayIL()} value={nb.end} onChange={(e) => setNb({ ...nb, end: e.target.value })} /></label>
              </div>
              <ErrorBox>{errs.block}</ErrorBox>
              {overBooked && <p className="infobox small" role="status">{t("בתאריכים האלה כבר יש השכרה שאושרה. החסימה לא מבטלת אותה.")}</p>}
              <button type="button" className="btn btn-outline btn-sm" onClick={addBlock}>{t("חסימת התאריכים")}</button>
            </fieldset>
            <section className="infobox small stack4">
              <strong className="fs16">{t("לפני הפרסום")}</strong>
              <span>{f.title || t("בלי שם")} · {sizeLabel(f)} · {ils(Number(f.price_event) || 0)} {t("לאירוע · פיקדון")} {ils(Number(f.deposit) || 0)}</span>
              <span>{images.length} {t("תמונות · איסוף ב")}{f.city || '?'}</span>
              <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={() => setPreview(true)}>{t("איך השמלה תיראה באתר")}</button>
            </section>
            {commits.map((c) => (
              <section key={c.kind} className="infobox commit stack8 small" aria-labelledby={`commit-${c.kind}`}>
                <strong className="fs16" id={`commit-${c.kind}`}>{c.title}</strong>
                <dl>{c.clauses.map((x) => <div key={x.head}><dt>{x.head}</dt><dd>{x.text}</dd></div>)}</dl>
                {c.accepted
                  ? <p className="okbox">{t("אישרת את זה לשמלה הזו ב-{0}.", [new Date(c.accepted).toLocaleDateString(locale)])}</p>
                  : (
                    <label className="check commit-check">
                      <input type="checkbox" checked={!!agree[c.kind]} aria-invalid={errs.agree === c.kind} aria-describedby={errs.agree === c.kind ? 'commit-err' : undefined}
                        onChange={(e) => { setAgree({ ...agree, [c.kind]: e.target.checked }); setErrs({}); }} />
                      <span>{c.checkbox}</span>
                    </label>
                  )}
                {errs.agree === c.kind && <span className="err-text" id="commit-err" role="alert">{t("כדי לפרסם צריך לקרוא ולאשר את זה.")}</span>}
                {c.kind === 'photos' && (
                  <label className="check"><input type="checkbox" checked={!!f.promo_ok} onChange={set('promo_ok')} />
                    <span>{t("מותר ל-LiDress להשתמש בתמונות השמלה ברשתות החברתיות ובפרסומות. לא חובה, ואפשר לבטל בכל זמן.")}</span></label>
                )}
              </section>
            ))}
          </>
        )}
        <ErrorBox>{err}</ErrorBox>
      </main>

      <Sheet open={preview} title={t("תצוגה מקדימה")} onClose={() => setPreview(false)}
        footer={<button type="button" className="btn btn-primary grow" onClick={() => setPreview(false)}>{t("חזרה לעריכה")}</button>}>
        <Gallery className="preview-gallery" photos={images.map((im, i) => ({ key: im.id || im.preview, src: im.preview, alt: im.alt || t("תמונה {0}", [i + 1]) }))} />
        <ListingDetails l={{ ...f, title: f.title || t("בלי שם"), city: f.city || '?' }} preview />
      </Sheet>
      <Confirm open={leaving} title={id ? t("לצאת בלי לשמור?") : t("לצאת מהפרסום?")}
        text={id ? t("השינויים שעשית בשמלה לא יישמרו.") : t("מה שמילאת נשמר במכשיר הזה, ואפשר להמשיך מאותו מקום בפעם הבאה.")}
        confirmLabel={t("יציאה")} onConfirm={async () => { if (!id) await keepCopy(); nav(-1); }} onCancel={() => setLeaving(false)} />
      <footer className="actionbar">
        <button type="button" className="btn btn-outline" disabled={!!saving || reading} onClick={() => save(false)}>{status === 'draft' ? t("שמירת טיוטה") : t("שמירה")}</button>
        {step < STEPS.length - 1
          ? <button type="button" className="btn btn-primary grow" disabled={checking || reading} onClick={next}>{t("המשך:")} {STEPS[step + 1]}</button>
          : <button type="button" className="btn btn-primary grow" disabled={!!saving || reading} onClick={() => save(true)}>{saving || (status === 'active' ? t("שמירה ופרסום") : t("פרסום"))}</button>}
      </footer>
    </>
  );
}
