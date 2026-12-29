import { supabase } from './supabase.js';
import { t } from './i18n.js';
import { reportError } from './errors.js';

export const LISTING_FIELDS = 'id, owner_id, title, description, category, size, sizes, color, length, sleeve, modest, brand, condition, price_event, price_extra_day, deposit, cleaning, city, area_note, try_on, dress_value, promo_ok, model_height, bust, waist, hips, min_days, max_days, status, is_sample, hidden_at, hidden_reason, fix_at, fix_reason, created_at, listing_images(id, url, thumb_url, position, alt), owner:profiles!listings_owner_id_fkey(first_name, city, created_at, avatar_url)';

const like = (v) => `%${String(v).replace(/[%,()*]/g, ' ').trim()}%`;

// One value or a list of them: a dress that has any of them stays. Nothing chosen = all the dresses.
const among = (query, column, v) => (v?.length ? query.in(column, [].concat(v)) : query);

// Catalog search. Returns one page (PAGE_SIZE) and whether there are more.
export const PAGE_SIZE = 24;
export async function fetchListings({ category, sizes, city, min, max, q, ids, owner, excludeOwner, colors, length, sleeve, condition, modest, cleaning,
  height, sort = 'new', page = 0, limit } = {}) {
  const size = limit || PAGE_SIZE;
  let query = supabase.from('listings').select(LISTING_FIELDS).eq('status', 'active');
  if (sort === 'price_asc') query = query.order('price_event', { ascending: true }).order('created_at', { ascending: false });
  else if (sort === 'price_desc') query = query.order('price_event', { ascending: false }).order('created_at', { ascending: false });
  else query = query.order('created_at', { ascending: false });
  query = query.range(page * size, page * size + size - 1);
  query = among(query, 'category', category);
  if (sizes?.length) query = query.overlaps('sizes', sizes);
  query = among(query, 'city', city);
  if (min) query = query.gte('price_event', Number(min));
  if (max) query = query.lte('price_event', Number(max));
  query = among(query, 'length', length);
  query = among(query, 'sleeve', sleeve);
  query = among(query, 'condition', condition);
  if (modest) query = query.eq('modest', true);
  query = among(query, 'cleaning', cleaning);
  if (height) query = query.gte('model_height', Number(height) - 5).lte('model_height', Number(height) + 5);
  // free text and colors are each an "or"; when both are set they are joined with "and"
  const ors = [];
  if (q) ors.push(['title', 'color', 'brand', 'description'].map((c) => `${c}.ilike.${like(q)}`).join(','));
  if (colors?.length) ors.push(colors.map((c) => `color.ilike.${like(c)}`).join(','));
  if (ors.length === 1) query = query.or(ors[0]);
  if (ors.length === 2) query = query.or(`and(or(${ors[0]}),or(${ors[1]}))`);
  if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  if (owner) query = query.eq('owner_id', owner);
  if (excludeOwner) query = query.neq('owner_id', excludeOwner);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function fetchListing(id) {
  const { data, error } = await supabase.from('listings').select(LISTING_FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchBusy(listingId) {
  const { data, error } = await supabase.rpc('busy_ranges', { p_listing: listingId });
  if (error) throw error;
  return data || [];
}

export const RENTAL_FIELDS = '*, listing:listings(id, title, try_on, listing_images(url, position)), renter:profiles!rentals_renter_id_fkey(first_name, city), owner:profiles!rentals_owner_id_fkey(first_name, city)';

// Opens a photo she chose. A file the browser can't open (an iPhone HEIC photo on a computer, a damaged file) would be
// saved as a broken picture, so it stops here with an explanation. The team sees the technical reason in the error log.
export async function openImage(file) {
  try { return await createImageBitmap(file); } catch { /* older browsers: try a plain <img> */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { image: img, width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    // is it the picture itself, or doesn't the phone let the site read the file at all?
    const locked = await file.arrayBuffer().then((x) => (x.byteLength ? null : { name: 'empty file' }), (e) => e);
    reportError('promise', new Error(`Photo not opened: ${locked ? locked.name : 'not a picture this browser knows'}, ${file.type || 'no type'}, ${Math.ceil(file.size / 1e6)}MB`));
    throw new Error(locked ? t("המכשיר לא נתן לנו לקרוא את התמונה. אפשר לבחור אותה שוב. אם היא שמורה רק בענן, קודם מורידים אותה למכשיר.")
      : t("לא הצלחנו לפתוח את התמונה. אפשר לשמור אותה כ-JPG ולנסות שוב, או לבחור תמונה אחרת."));
  } finally { URL.revokeObjectURL(url); }
}
// Makes a photo small on the phone before upload: longest side 1400px, JPEG.
// A form that is sent later must call this the moment she chooses the photo, and keep only the result: a phone lets the
// site read a chosen file only for a while, so the file itself may be locked by the time she presses "publish".
export async function compressImage(file, maxSide = 1400, quality = 0.82) {
  const bmp = await openImage(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp.image || bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();   // the full photo is heavy, and a phone has little memory
  return new Promise((res, rej) => {
    canvas.toBlob((b) => (b ? res(b) : rej(new Error(t("לא הצלחנו לפתוח את התמונה. אפשר לשמור אותה כ-JPG ולנסות שוב, או לבחור תמונה אחרת.")))), 'image/jpeg', quality);
  });
}

// The path of a file in the photos bucket, from its public address.
const storagePath = (url) => decodeURIComponent((url || '').split('/listing-images/')[1] || '');

// Takes a photo that compressImage already made ready. Returns the addresses of the photo and of its small version.
export async function uploadListingImage(userId, listingId, blob) {
  const path = `${userId}/${listingId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const bucket = supabase.storage.from('listing-images');
  const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  // and a small one for the lists, so the catalog loads fast on a phone; without it the lists show the full photo
  const small = path.replace('.jpg', '_s.jpg');
  const tiny = await compressImage(blob, 800, 0.75).catch(() => null);
  const res = tiny && await bucket.upload(small, tiny, { contentType: 'image/jpeg', upsert: false });
  return { url: bucket.getPublicUrl(path).data.publicUrl, thumb_url: !res || res.error ? null : bucket.getPublicUrl(small).data.publicUrl };
}

// A photo for a support request (already made ready): private, only the team opens it. Returns its path.
export async function uploadSupportImage(userId, blob) {
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from('support-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

// Removes the files of photos she deleted (the photo and its small version), as well as possible: the dress itself is
// already updated, so a problem here is not shown. A photo that a booking shows is kept for that booking.
export async function removeListingFiles(userId, urls) {
  try {
    const paths = [...new Set(urls.filter(Boolean).map(storagePath).filter((p) => p.startsWith(`${userId}/`)))];
    if (!paths.length) return;
    const { data, error } = await supabase.from('rentals').select('snapshot').eq('owner_id', userId);
    if (error) return;
    const kept = new Set(data.map((r) => storagePath(r.snapshot?.image)));
    const gone = paths.filter((p) => !kept.has(p));
    if (gone.length) await supabase.storage.from('listing-images').remove(gone);
  } catch { /* the files stay */ }
}

// The profile photo: a small public picture in the user's own folder. Returns its address.
export async function saveAvatar(userId, file, oldUrl) {
  let url = null;
  if (file) {
    const path = `${userId}/avatar/${Date.now()}.jpg`;
    const { error } = await supabase.storage.from('listing-images').upload(path, await compressImage(file, 400), { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    url = supabase.storage.from('listing-images').getPublicUrl(path).data.publicUrl;
  }
  const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId);
  if (error) throw error;
  const old = storagePath(oldUrl);
  if (old.startsWith(`${userId}/avatar/`)) await supabase.storage.from('listing-images').remove([old]);
}

// The dresses that were saved and rented most, best first.
export async function fetchPopular(limit = 8) {
  const { data, error } = await supabase.rpc('popular_listing_ids', { p_limit: limit });
  if (error) throw error;
  const ids = (data || []).map((x) => (typeof x === 'string' ? x : x.popular_listing_ids));
  if (!ids.length) return [];
  return (await fetchListings({ ids, limit })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

// Handover and return photos: private bucket, path <rental>/<user>/<file>.
export async function uploadRentalPhoto(userId, rentalId, stage, file) {
  const blob = await compressImage(file);
  const path = `${rentalId}/${userId}/${stage}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const up = await supabase.storage.from('rental-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from('rental_photos').insert({ rental_id: rentalId, author_id: userId, stage, path });
  if (error) throw error;
}

export async function fetchRentalPhotos(rentalId) {
  const { data, error } = await supabase.from('rental_photos').select('id, author_id, stage, path, created_at').eq('rental_id', rentalId).order('created_at');
  if (error) throw error;
  if (!data.length) return [];
  const { data: signed } = await supabase.storage.from('rental-photos').createSignedUrls(data.map((p) => p.path), 3600);
  const byPath = Object.fromEntries((signed || []).map((x) => [x.path, x.signedUrl]));
  return data.map((p) => ({ ...p, url: byPath[p.path] }));
}

export async function fetchRating(userId) {
  const { data } = await supabase.rpc('rating_summary', { p_user: userId });
  return data?.[0] || null;
}

export const REVIEW_FIELDS = 'id, rental_id, listing_id, author_role, stars, body, created_at, author:profiles!reviews_author_id_fkey(first_name, city)';

// A photo in the rental's chat: private file <rental id>/<user id>/<file>, then a message that points to it.
export async function sendChatPhoto(userId, rentalId, file) {
  const blob = await compressImage(file);
  const path = `${rentalId}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const up = await supabase.storage.from('chat-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const { data, error } = await supabase.from('messages').insert({ rental_id: rentalId, sender_id: userId, image_path: path })
    .select('id, sender_id, body, kind, image_path, created_at').single();
  if (error) throw error;
  return data;
}

export async function signChatPhotos(paths) {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from('chat-images').createSignedUrls(paths, 3600);
  return Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
}
