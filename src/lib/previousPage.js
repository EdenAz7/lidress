// The page of the site she was on before this one, for a support request ("in which page did it happen").
let last = null;
let before = null;
export function rememberPage(path) {
  if (path !== last) { before = last; last = path; }
}
export const previousPage = () => before;
