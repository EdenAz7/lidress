// Local database check: runs every migration in supabase/migrations.txt twice (they must be safe to run
// again), then every supabase/selftest*.sql. Each self-test ends with "...SELFTEST ... OK" when all passed.
// Usage: cd tools/dbtest && npm install && node run.mjs
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SB = path.resolve(here, '../../supabase');
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
const read = (f) => fs.readFileSync(path.join(SB, f), 'utf8').replace(/create extension if not exists (pg_net|pg_cron)[^;]*;/g, '');

await db.exec(fs.readFileSync(path.join(here, 'stub.sql'), 'utf8'));
const order = fs.readFileSync(path.join(SB, 'migrations.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
for (const f of order) {
  const times = f === 'schema.sql' ? 1 : 2;
  for (let i = 0; i < times; i++) await db.exec(read(f));
  console.log('ok  ', f, times > 1 ? '(twice)' : '');
}
let failed = 0;
for (const f of fs.readdirSync(SB).filter((x) => /^selftest.*\.sql$/.test(x)).sort()) {
  try { await db.exec(read(f)); console.log('??  ', f, 'ended without the OK message'); failed++; }
  catch (e) {
    const ok = /SELFTEST.*OK/.test(e.message);
    if (!ok) failed++;
    console.log(ok ? 'PASS' : 'FAIL', f, '=>', e.message);
  }
}
process.exit(failed ? 1 : 0);
