import { lazy } from 'react';

// Pages that load only when they are opened. After a new version is published the old files are gone,
// so an open tab that asks for one of them reloads once and gets the new version.
const KEY = 'lidress_reloaded';
export const lazyPage = (load) => lazy(() => load().catch((e) => {
  let last = 0;
  try { last = Number(sessionStorage.getItem(KEY) || 0); } catch { /* storage blocked */ }
  if (navigator.onLine === false || Date.now() - last < 60000) throw e;
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { throw e; }
  window.location.reload();
  return new Promise(() => {});
}));
