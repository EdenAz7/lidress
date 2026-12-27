import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { CATEGORIES } from './format.js';
import { lang, t } from './i18n.js';

// The event types, which the team manages in the admin (table categories). A dress and the address of the catalog keep
// the key; women read the name. Until the list arrives, the last one this device saw is used, or the first four.
const KEY = 'lidress_types';
let list = CATEGORIES.map((key) => ({ key, name: key, active: true }));
try { list = JSON.parse(localStorage.getItem(KEY)) || list; } catch { /* no storage, or the page is being written for Google */ }

const watchers = new Set();
let asked = null;
async function load() {
  const { data } = await supabase.from('categories').select('key, name, name_en, name_fr, active').order('position').order('key');
  if (!data?.length) { asked = null; return; }   // the next page asks again
  list = data;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage blocked */ }
  watchers.forEach((tell) => tell(list));
}
// After a change in the admin.
export const reloadCategories = () => (asked = load());

// All the types in their order, also those that are off: { key, name, active }.
export function useCategories() {
  const [all, setAll] = useState(list);
  useEffect(() => {
    watchers.add(setAll);
    setAll(list);
    asked ||= load();
    return () => { watchers.delete(setAll); };
  }, []);
  return all;
}

export function typeName(key) {
  const c = list.find((x) => x.key === key);
  return (c && lang !== 'he' && c[`name_${lang}`]) || (c && c.name !== key ? c.name : t(key));
}
