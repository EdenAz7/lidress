// Dresses that tools/seo/pages.mjs already wrote into the page file, so the first page shows them at once
// instead of a spinner. The page still asks the server for the current ones.
let data;
function read() {
  if (data !== undefined) return data;
  data = null;
  try { data = JSON.parse(document.getElementById('page-data').textContent); } catch { /* a page without data */ }
  return data;
}
export const pageData = (path) => { const d = read(); return d?.path === path ? d : null; };
