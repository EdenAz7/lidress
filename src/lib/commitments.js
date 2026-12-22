import { supabase } from './supabase.js';
import { lang } from './i18n.js';

// The commitment texts (and their translations) are kept in the database, versioned: what a user accepted
// is exactly what was shown to her. No active text = nothing to show and nothing required.
export async function fetchCommitment(kind) {
  const { data, error } = await supabase.from('commitment_texts').select('*').eq('kind', kind).eq('active', true).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const pick = (k) => (lang !== 'he' && data[`${k}_${lang}`]) || data[k];
  const clauses = pick('body').split('\n').filter(Boolean).map((line) => {
    const i = line.indexOf(':');
    return { head: line.slice(0, i).trim(), text: line.slice(i + 1).trim() };
  });
  return { kind, version: data.version, title: pick('title'), checkbox: pick('checkbox'), clauses };
}

// When this user accepted this version for this dress, or null.
export async function acceptedAt(c, userId, listingId) {
  const { data, error } = await supabase.from('commitments').select('accepted_at')
    .eq('user_id', userId).eq('kind', c.kind).eq('version', c.version).eq('listing_id', listingId).maybeSingle();
  if (error) throw error;
  return data?.accepted_at || null;
}

export async function acceptCommitment(c, listingId) {
  const { error } = await supabase.rpc('accept_commitment', { p_kind: c.kind, p_version: c.version, p_listing: listingId, p_lang: lang });
  if (error) throw error;
}
