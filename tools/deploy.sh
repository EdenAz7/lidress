#!/bin/bash
# Publish the site: build with src/config.js as it is, commit and push main, then publish dist/ to the
# gh-pages branch (GitHub Pages serves li-dress.com from it; public/CNAME keeps the domain).
# The preview/ folder already on gh-pages is kept.
# usage: bash tools/deploy.sh "<commit message>"   (run from the repo root)
set -e
cd "$(dirname "$0")/.."
REPO_URL=$(git remote get-url origin)
grep -q "tbqlrlnftwwufwmdmybt" src/config.js || { echo "src/config.js does not point at the live project"; exit 1; }
# The full refspec also works in a --depth 1 clone, which otherwise tracks only main and would lose preview/.
git fetch -q origin '+refs/heads/gh-pages:refs/remotes/origin/gh-pages'
npx vite build >/tmp/vite.log 2>&1 || { tail -30 /tmp/vite.log; exit 1; }
# The page files: names, content, a page for each dress. If the server can't be reached from here, what the live
# site knew last is used, and .github/workflows/pages.yml brings the rest within half an hour.
git show origin/gh-pages:seo-state.json >dist/seo-state.json 2>/dev/null || rm -f dist/seo-state.json
node tools/seo/render.mjs
node tools/seo/pages.mjs dist
touch dist/.nojekyll
git add -A
git -c user.name="EdenAz7" -c user.email="EdenAz7@users.noreply.github.com" commit -qm "$1" || true
git push -q origin HEAD:main
MAIN=$(git rev-parse --short HEAD)
rm -rf /tmp/ghp && cp -r dist /tmp/ghp
if git cat-file -e origin/gh-pages:preview 2>/dev/null; then git archive origin/gh-pages preview | tar -x -C /tmp/ghp; fi
cd /tmp/ghp
git init -q -b gh-pages
git add -A
git -c user.name="EdenAz7" -c user.email="EdenAz7@users.noreply.github.com" commit -qm "Deploy $(date -u +%FT%TZ) (main $MAIN)"
git push -q -f "$REPO_URL" gh-pages
cd - >/dev/null
git fetch -q origin '+refs/heads/gh-pages:refs/remotes/origin/gh-pages'
[ "$(git show origin/gh-pages:index.html | grep -o 'assets/index-[^"]*js')" = "$(grep -o 'assets/index-[^"]*js' dist/index.html)" ] \
  && echo "DEPLOYED main $MAIN" || { echo "gh-pages does not match the new build"; exit 1; }
