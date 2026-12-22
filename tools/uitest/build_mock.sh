#!/bin/bash
# Builds the site with a test Supabase address into /tmp/mockdist (the real src/config.js is restored after).
set -e
cd "$(dirname "$0")/../.."
cp src/config.js /tmp/config.real.js
trap 'cp /tmp/config.real.js src/config.js' EXIT
sed -i "s#^export const SUPABASE_URL = .*#export const SUPABASE_URL = 'https://test.supabase.co';#; s#^export const SUPABASE_KEY = .*#export const SUPABASE_KEY = 'test-key';#; s#^export const GA_ID = .*#export const GA_ID = 'G-TEST000000';#" src/config.js
npx vite build --outDir /tmp/mockdist --emptyOutDir >/tmp/vite_mock.log 2>&1 || { tail -20 /tmp/vite_mock.log; exit 1; }
node tools/seo/render.mjs /tmp/mockdist
node tools/seo/pages.mjs /tmp/mockdist
mkdir -p /tmp/mockdist/samples
python3 - <<'PY'
from PIL import Image, ImageDraw
for n, c in [('d_pink', (214, 90, 140)), ('d_silver', (170, 170, 185)), ('d_champ', (222, 200, 160)), ('d_mauve', (150, 110, 120)), ('chat1', (120, 150, 190))]:
    im = Image.new('RGB', (600, 800), c); d = ImageDraw.Draw(im)
    d.polygon([(300, 120), (220, 330), (150, 760), (450, 760), (380, 330)], fill=tuple(min(255, x + 40) for x in c))
    im.save(f'/tmp/mockdist/samples/{n}.jpg', quality=80)
PY
# the same site as it looks once it is open to all, with a page for each dress
rm -rf /tmp/mockdist_open && cp -r /tmp/mockdist /tmp/mockdist_open
node tools/seo/pages.mjs /tmp/mockdist_open --data tools/uitest/open.json
echo "mock build ready in /tmp/mockdist and /tmp/mockdist_open"
