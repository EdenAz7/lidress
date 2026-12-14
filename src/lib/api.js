import { supabase } from './supabase.js';

export const LISTING_FIELDS = 'id, owner_id, title, description, category, size, sizes, color, length, sleeve, modest, brand, condition, price_event, price_extra_day, deposit, cleaning, city, area_note, buffer_days, status, is_sample, hidden_at, hidden_reason, created_at, listing_images(id, url, position), owner:profiles!listings_owner_id_fkey(first_name, city, created_at)';

export async function fetchListings({ category, sizes, city, min, max, q, ids, excludeOwner, limit = 60 } = {}) {
  let query = supabase.from('listings').select(LISTING_FIELDS).eq('status', 'active').order('created_at', { ascending: false }).limit(limit);
  if (category) query = query.eq('category', category);
  if (sizes?.length) query = query.overlaps('sizes', sizes);
  if (city) query = query.eq('city', city);
  if (min) query = query.gte('price_event', Number(min));
  if (max) query = query.lte('price_event', Number(max));
  if (q) query = query.or(`title.ilike.%${q.replace(/[%,()]/g, ' ')}%,color.ilike.%${q.replace(/[%,()]/g, ' ')}%,brand.ilike.%${q.replace(/[%,()]/g, ' ')}%`);
  if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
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

export const RENTAL_FIELDS = '*, listing:listings(id, title, listing_images(url, position)), renter:profiles!rentals_renter_id_fkey(first_name, city), owner:profiles!rentals_owner_id_fkey(first_name, city)';

// Compress a photo on the phone before upload: longest side 1400px, JPEG.
export async function compressImage(file, maxSide = 1400, quality = 0.82) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b || file), 'image/jpeg', quality));
}

export async function uploadListingImage(userId, listingId, file) {
  const blob = await compressImage(file);
  const path = `${userId}/${listingId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from('listing-images').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from('listing-images').getPublicUrl(path).data.publicUrl;
}
