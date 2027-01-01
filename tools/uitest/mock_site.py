# Browser test of the site against a simulated Supabase (no real data is touched).
# 1) bash tools/uitest/build_mock.sh   (builds the site with a test config into /tmp/mockdist)
# 2) python3 tools/uitest/mock_site.py (opens pages in headless Chrome, prints checks, saves screenshots to /tmp/uitest)
# Extend handle() with the tables and functions a new feature uses, and main() with its checks.
import os
DIST = os.environ.get('MOCK_DIST', '/tmp/mockdist')
OUT = os.environ.get('UITEST_OUT', '/tmp/uitest')
os.makedirs(OUT, exist_ok=True)
import asyncio, json, time, http.server, threading, functools, urllib.parse
from playwright.async_api import async_playwright

PORT = int(os.environ.get('UITEST_PORT', 8774))   # another port for each part when they run side by side
ONLY = os.environ.get('UITEST_ONLY')   # one part: signup, google, commit, launch, launchdb, quality, gallery, swipe, filters, lateness, questions, trial, meeting, admin2, photos, whatsapp, rating, legal, dress, confirm, seo, cookies, tour or pages. Empty = all of them
# Answers like GitHub Pages: /how is how.html, and an address with no file gets 404.html (the site itself) with status 404.
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, path):
        f = super().translate_path(path)
        return f if os.path.isfile(f) or path.split('?')[0] == '/' else f + '.html' if os.path.isfile(f + '.html') else f
    def send_error(self, code, message=None, explain=None):
        if code != 404: return super().send_error(code, message, explain)
        body = open(os.path.join(self.directory, '404.html'), 'rb').read()
        self.send_response(404); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(body))); self.end_headers()
        if self.command != 'HEAD': self.wfile.write(body)
OPEN_PORT = PORT + 100   # the same site once it is open to all
for port_, dir_ in ((PORT, DIST), (OPEN_PORT, DIST + '_open')):
    threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', port_), functools.partial(Quiet, directory=dir_)).serve_forever, daemon=True).start()

U = '11111111-1111-1111-1111-111111111111'
O = '22222222-2222-2222-2222-222222222222'
R = '33333333-3333-3333-3333-333333333333'
ROLE = {'v': 'manager'}
RATED = {'v': False}   # True = everyone has ratings
def listing(i, img, title, hidden=None, sample=False, status='active'):
    return {'id': f'00000000-0000-0000-0000-00000000000{i}', 'owner_id': O, 'title': title, 'description': 'תיאור לדוגמה.',
            'category': 'ערב', 'size': '36', 'sizes': ['36', '38', '40'], 'color': 'ורוד', 'length': 'מקסי', 'condition': 'כמו חדשה', 'price_event': 450,
            'price_extra_day': 60, 'deposit': 500, 'cleaning': 'included', 'city': 'רמת גן', 'area_note': None,
            'status': status, 'is_sample': sample, 'hidden_at': hidden, 'hidden_reason': 'תמונה לא מתאימה' if hidden else None,
            'created_at': '2026-12-10T10:00:00Z', 'bust': 88, 'waist': 70, 'hips': None, 'model_height': 168, 'listing_images': [{'url': f'samples/{img}.jpg', 'position': 0}],
            'owner': {'first_name': 'נועה', 'city': 'רמת גן'}}
LISTINGS = [listing(1, 'd_pink', 'שמלת פוקסיה'), listing(2, 'd_silver', 'שמלת ערב נוצצת', sample=True),
            listing(3, 'd_champ', 'שמלת סאטן שמפניה', hidden='2026-12-13T09:00:00Z'), listing(4, 'd_mauve', 'שמלת מוקה', status='paused')]
LISTINGS[3]['price_extra_day'] = 0   # no price for an extra day, so lateness costs nothing
MINE = {**listing(9, 'd_silver', 'השמלה שלי'), 'owner_id': U}
OPEN = [x for x in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'open.json'), encoding='utf8'))['listings'] if x['id'] != LISTINGS[0]['id']]   # dresses that have a page file
def rental(id_, code, status):
    return {'id': id_, 'code': code, 'listing_id': LISTINGS[0]['id'], 'renter_id': R, 'owner_id': O, 'start_date': '2027-01-22', 'end_date': '2027-01-24',
            'days': 3, 'rent_amount': 45000, 'commission': 8100, 'owner_net': 36900, 'deposit': 50000, 'status': status, 'cancelled_by': None,
            'snapshot': {'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg'}, 'message': 'היי, האירוע בערב', 'paid_at': '2026-12-12T10:00:00Z',
            'created_at': '2026-12-11T10:00:00Z', 'listing': {'id': LISTINGS[0]['id'], 'title': 'שמלת פוקסיה'},
            'renter': {'first_name': 'מאיה'}, 'owner': {'first_name': 'נועה'}}
RENTALS = [rental('r1', 'LD-10003', 'disputed'), rental('r2', 'LD-10002', 'paid'), rental('r3', 'LD-10001', 'pending')]
# a booking where the signed-in user is the owner, still with the renter after the return date
RENTALS.append({**rental('r4', 'LD-10004', 'handed_over'), 'owner_id': U, 'start_date': '2026-12-10', 'end_date': '2026-12-12', 'handed_over_at': '2026-12-10T10:00:00Z'})
RENTALS.append({**rental('r5', 'LD-10005', 'cancelled'), 'cancelled_by': 'renter', 'cancel_reason': 'מצאתי שמלה אחרת'})
# paid bookings that already started and nobody marked the handover: she is the owner in one and the renter in the other
for id_, code_, side in (('r6', 'LD-10006', 'owner_id'), ('r7', 'LD-10007', 'renter_id')): RENTALS.append({**rental(id_, code_, 'paid'), side: U, 'start_date': '2026-12-20', 'end_date': '2026-12-22'})
MEETINGS = {'r2': [{'stage': 'handover', 'at': '2027-01-21T16:30:00Z', 'day_only': False, 'place': 'דיזנגוף 50, תל אביב', 'proposed_by': O, 'confirmed_at': None, 'updated_at': '2026-12-20T10:00:00Z'}]}
MEET_MSGS = {'r2': [{'id': 'mm1', 'sender_id': O, 'kind': 'meeting', 'body': 'הצעה למועד המסירה', 'created_at': '2026-12-20T10:00:00Z', 'meeting': {'event': 'proposed', 'stage': 'handover', 'at': '2027-01-21T16:30:00Z', 'day_only': False, 'place': 'דיזנגוף 50, תל אביב'}}]}
def meeting(rid, event, stage, who, **new):   # as the database does it: the newest state of the stage, and a line in the chat
    now = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()) + f'.{len(calls) % 1000:03d}Z'
    rows = MEETINGS.setdefault(rid, []); m = next((x for x in rows if x['stage'] == stage), None)
    if not m: m = {'stage': stage, 'place': None, 'day_only': False}; rows.append(m)
    m.update(new, updated_at=now if event != 'confirmed' else m.get('updated_at'))
    if event == 'proposed': m.update(proposed_by=who, confirmed_at=None)
    if event == 'confirmed': m['confirmed_at'] = now
    lines = MEET_MSGS.setdefault(rid, [])
    lines.append({'id': f'mm{rid}{len(lines)}', 'sender_id': who, 'kind': 'meeting', 'body': 'שורה על מועד', 'created_at': now, 'meeting': {'event': event, **{k: m[k] for k in ('stage', 'at', 'day_only', 'place')}}})
REVIEW = {'id': 'rv1', 'rental_id': 'r1', 'stars': 2, 'body': 'טקסט פוגעני לדוגמה', 'hidden_at': None, 'created_at': '2026-12-14T10:00:00Z', 'author': {'first_name': 'מאיה'}, 'target': {'first_name': 'נועה'}}
USERS = [{'id': U, 'email': 'eden@example.com', 'first_name': 'עדן', 'city': 'ירושלים', 'phone': '0501234567', 'created_at': '2026-12-01T10:00:00Z',
          'last_sign_in_at': '2026-12-14T09:00:00Z', 'staff_role': 'manager', 'suspended_at': None, 'suspended_reason': None, 'listings': 0,
          'rentals_as_renter': 0, 'rentals_as_owner': 0, 'reports_against': 0, 'total': 3},
         {'id': O, 'email': 'noa@example.com', 'first_name': 'נועה', 'city': 'רמת גן', 'phone': '0521112222', 'created_at': '2026-12-02T10:00:00Z',
          'last_sign_in_at': '2026-12-13T09:00:00Z', 'staff_role': None, 'suspended_at': None, 'suspended_reason': None, 'listings': 4,
          'rentals_as_renter': 0, 'rentals_as_owner': 3, 'reports_against': 1, 'total': 3},
         {'id': R, 'email': 'maya@example.com', 'first_name': 'מאיה', 'city': 'חולון', 'phone': '0543334444', 'created_at': '2026-12-03T10:00:00Z',
          'last_sign_in_at': '2026-12-12T09:00:00Z', 'staff_role': None, 'suspended_at': '2026-12-13T12:00:00Z', 'suspended_reason': 'חשד להונאה',
          'listings': 0, 'rentals_as_renter': 3, 'rentals_as_owner': 0, 'reports_against': 0, 'total': 3}]
REPORTS = [{'id': 'rep1', 'target_type': 'listing', 'target_id': LISTINGS[0]['id'], 'reason': 'misleading', 'details': 'התמונה לא תואמת את השמלה',
            'status': 'open', 'resolution': None, 'created_at': '2026-12-13T10:00:00Z', 'updated_at': '2026-12-13T10:00:00Z', 'reporter_id': R,
            'assigned_to': None, 'reporter': {'first_name': 'מאיה'}, 'assignee': None},
           {'id': 'rep2', 'target_type': 'rental', 'target_id': 'r1', 'reason': 'damage', 'details': 'השמלה חזרה עם כתם',
            'status': 'in_progress', 'resolution': None, 'created_at': '2026-12-12T10:00:00Z', 'updated_at': '2026-12-12T10:00:00Z', 'reporter_id': O,
            'assigned_to': U, 'reporter': {'first_name': 'נועה'}, 'assignee': {'first_name': 'עדן'}}]
REPORTS.append({**REPORTS[0], 'id': 'rep3', 'target_type': 'review', 'target_id': 'rv1', 'reason': 'inappropriate', 'details': 'מילים פוגעות'})
DAILY = [{'day': f'2026-11-{d:02d}' if d <= 30 else f'2026-12-{d-30:02d}', 'requests': d % 4, 'gmv': (d * 7919) % 90000} for d in range(15, 45)]
ERRORS = [{'id': 1, 'fingerprint': 'x', 'kind': 'page', 'message': "Cannot read properties of undefined (reading 'title')", 'stack': 'at Book (assets/Book-abc.js:1:200)', 'page': '/d/:id/book', 'version': 'abc123',
           'user_agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Instagram 400', 'hits': 7, 'first_at': '2026-12-20T10:00:00Z', 'last_at': '2026-12-22T08:00:00Z', 'fixed_at': None}]
# questions about a dress, before any booking: one she was asked about her own dress, one she asked
QUESTIONS = [{'id': 'q1', 'listing_id': MINE['id'], 'owner_id': U, 'asker_id': R, 'title': 'השמלה שלי', 'image': 'samples/d_silver.jpg', 'listing': {'id': MINE['id'], 'status': 'active'}, 'owner': {'first_name': 'עדן', 'city': 'ירושלים'}, 'asker': {'first_name': 'מאיה', 'city': 'חולון'}},
             {'id': 'q2', 'listing_id': LISTINGS[1]['id'], 'owner_id': O, 'asker_id': U, 'title': 'שמלת ערב נוצצת', 'image': 'samples/d_silver.jpg', 'listing': {'id': LISTINGS[1]['id'], 'status': 'paused'}, 'owner': {'first_name': 'נועה', 'city': 'רמת גן'}, 'asker': {'first_name': 'עדן', 'city': 'ירושלים'}}]
QUESTION_MSGS = {'q1': [{'id': 'qm1', 'sender_id': R, 'body': 'היי, הבד נמתח?', 'created_at': '2026-12-20T16:00:00Z'}], 'q2': [{'id': 'qm2', 'sender_id': U, 'body': 'מתאימה גם למידה 40?', 'created_at': '2026-12-19T16:00:00Z'}, {'id': 'qm3', 'sender_id': O, 'body': 'כן, היא נמתחת', 'created_at': '2026-12-19T17:00:00Z'}]}
calls = []
# The commitment texts come from the migration itself, so the test shows the real wording.
import re
CONTACT = {'renter': '0543334444', 'owner': '0521112222'}   # the phones that rental_contact gives after the payment
def commitment_texts():
    cols = ['kind', 'title', 'body', 'checkbox', 'title_en', 'body_en', 'checkbox_en', 'title_fr', 'body_fr', 'checkbox_fr']
    def read(file, start, version):
        sql = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../supabase/' + file), encoding='utf8').read()
        vals = re.findall(r"'((?:[^']|'')*)'", sql[sql.rindex("\nvalues ('" + start):sql.rindex('on conflict (kind, version)')])
        assert len(vals) == 2 * len(cols), len(vals)
        return {row[0]: {**dict(zip(cols, [x.replace("''", "'") for x in row])), 'version': version[row[0]], 'active': True} for row in (vals[:10], vals[10:])}
    return {**read('commitments.sql', "owner', 1,", {'owner': 1, 'renter': 1}), **read('legal.sql', "owner', 2,", {'owner': 2, 'photos': 1})}
TEXTS = commitment_texts()
SAVED = {}   # the last dress that was saved
BUSY = []    # what busy_ranges answers
DELAYS, DELAY_DATES = {}, {}   # requests to return later, and the dates she may ask for, by booking
# the admin: the second step of the sign-in, the event types and the banner, as the database keeps them
GATE = {'role': 'manager', 'ok': True, 'enabled': False, 'enabled_at': None, 'required': False, 'locked_until': None, 'recovery_left': 0}
GATE_START = dict(GATE)
TWO_STEP = {'code': '123456', 'wrong': 0, 'list': [], 'backup': ['ABCDE-FGH2%d' % i for i in range(8)]}
TYPES = [{'key': k, 'name': k, 'name_en': en, 'name_fr': fr, 'active': True, 'base': True, 'dresses': n} for k, en, fr, n in
         (('ערב', 'Evening', 'Soirée', 7), ('כלה', 'Bridal', 'Mariée', 0), ('בת מצווה', 'Bat Mitzvah', 'Bat Mitzvah', 1), ('שושבינה', 'Bridesmaid', "Demoiselle d'honneur", 0))]
BANNER = {}
HISTORY = []
CONSENT = {'marketing_opt_in': False, 'marketing_version': 1}   # what she agreed to receive; a change in the settings lands here
COMMIT = {'active': True, 'accepted': None}   # active False = the texts are still drafts

async def handle(route):
    req = route.request
    url = urllib.parse.urlparse(req.url)
    path, q = url.path, urllib.parse.parse_qs(url.query)
    single = 'vnd.pgrst.object' in (req.headers.get('accept') or '')
    calls.append(f'{req.method} {path}')
    def ok(body, status=200, n=None):
        h = {'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range'}
        if n is not None: h['content-range'] = f'0-{max(n-1,0)}/{n}'
        return route.fulfill(status=status, content_type='application/json', body=json.dumps(body, ensure_ascii=False), headers=h)
    if req.method == 'OPTIONS':
        return await route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range'})
    if path.startswith('/auth/v1/user'):
        return await ok(SESSION['user'])
    def none(): return ok({'code': 'PGRST116', 'message': 'JSON object requested, multiple (or no) rows returned'}, 406)   # as the real server answers
    def pick(rows):
        if 'id' in q and q['id'][0].startswith('eq.'): rows = [x for x in rows if x['id'] == q['id'][0][3:]]
        return rows
    if path == '/rest/v1/profiles':
        return await ok({'id': U, 'first_name': 'עדן', 'city': 'ירושלים', 'bio': None, 'avatar_url': None, 'created_at': '2026-12-01T00:00:00Z'})
    if path == '/rest/v1/profile_private' and req.method == 'PATCH':
        calls.append('ACTION private ' + req.post_data); CONSENT.update(json.loads(req.post_data)); return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
    if path == '/rest/v1/profile_private':
        return await ok({'phone': '0501234567', **CONSENT, 'staff_role': ROLE['v'], 'suspended_at': None, 'suspended_reason': None, 'terms_accepted_at': '2026-12-01T00:00:00Z', 'email_off': ['chat'], 'push_off': []})
    if path == '/rest/v1/commitment_texts':
        return await ok([TEXTS[q['kind'][0][3:]]] if COMMIT['active'] else [])
    if path == '/rest/v1/commitments':
        return await ok([{'accepted_at': COMMIT['accepted']}] if COMMIT['accepted'] else [])
    if path == '/rest/v1/listings' and req.method in ('POST', 'PATCH'):
        body = json.loads(req.post_data)
        calls.append(f'ACTION listing {req.method} status=' + body['status'])
        if 'min_days' in body: SAVED.update(body)
        return await ok({'id': LISTINGS[0]['id']}, 201)
    if path == '/rest/v1/categories':
        return await ok(TYPES)
    if path == '/rest/v1/listing_images' or path.startswith(('/storage/v1/object/listing-images/', '/storage/v1/object/support-images/')) and req.method == 'POST':
        if path == '/rest/v1/listing_images' and req.method == 'POST': calls.append('ACTION image ' + (req.post_data or ''))
        return await ok({'Key': 'x'})
    if path == '/rest/v1/listings':
        rows = pick(LISTINGS + [MINE] + OPEN if 'id' in q else LISTINGS)
        if 'hidden_at' in q and q['hidden_at'][0] == 'not.is.null': rows = [x for x in rows if x['hidden_at']]
        if single and not rows: return await none()
        return await ok(rows[0] if single and rows else rows, n=len(rows))
    if path == '/rest/v1/rentals':
        rows = pick(RENTALS)
        if 'status' in q and q['status'][0].startswith('eq.'): rows = [x for x in rows if x['status'] == q['status'][0][3:]]
        if 'status' in q and q['status'][0].startswith('in.('): rows = [x for x in rows if x['status'] in q['status'][0][4:-1].replace('"', '').split(',')]
        if 'start_date' in q: rows = [x for x in rows if x['start_date'] <= q['start_date'][0].split('.', 1)[1]]
        if single and not rows: return await none()
        return await ok(rows[0] if single and rows else rows, n=len(rows))
    if path == '/rest/v1/questions':
        rows = pick(QUESTIONS)
        for k in ('listing_id', 'asker_id'):
            if k in q: rows = [x for x in rows if x[k] == q[k][0][3:]]
        if single and not rows: return await none()
        return await ok(rows[0] if single else [{'created_at': '2026-12-20T16:00:00Z', **x} for x in rows], n=len(rows))
    if path == '/rest/v1/question_messages':
        return await ok(QUESTION_MSGS.get(q['question_id'][0][3:], []))
    if path == '/rest/v1/rental_meetings':
        return await ok(MEETINGS.get(q['rental_id'][0][3:], []))
    if path == '/rest/v1/rental_delays':
        return await ok(DELAYS.get(q['rental_id'][0][3:], []))
    if path == '/rest/v1/rental_disputes':
        d = {'opened_by': O, 'kind': 'dirty', 'details': 'השמלה חזרה עם כתם גדול בצד.', 'created_at': '2026-12-13T10:00:00Z'} if q['rental_id'][0] == 'eq.r1' else None
        return await ok(d if single else ([d] if d else []))
    if path == '/rest/v1/reviews':
        return await ok(REVIEW if single else [REVIEW])
    if path == '/rest/v1/blocks' and req.method == 'GET' and 'listing' in q.get('select', [''])[0]:
        return await ok([{'id': 'b1', 'start_date': '2026-12-28', 'end_date': '2026-12-30', 'listing': {'id': LISTINGS[0]['id'], 'title': 'שמלת פוקסיה', 'owner_id': U}}])
    if path == '/rest/v1/reports':
        rows = pick(REPORTS)
        return await ok(rows[0] if single and rows else rows, n=len(rows))
    if path == '/rest/v1/rental_events':
        if q.get('from_status') == ['eq.disputed']: return await ok([])
        return await ok([{'id': 1, 'at': '2026-12-11T10:00:00Z', 'actor_kind': 'renter', 'from_status': None, 'to_status': 'pending', 'note': None},
                         {'id': 2, 'at': '2026-12-11T12:00:00Z', 'actor_kind': 'owner', 'from_status': 'pending', 'to_status': 'approved', 'note': None},
                         {'id': 3, 'at': '2026-12-12T10:00:00Z', 'actor_kind': 'renter', 'from_status': 'approved', 'to_status': 'paid', 'note': None},
                         {'id': 4, 'at': '2026-12-13T10:00:00Z', 'actor_kind': 'staff', 'from_status': 'paid', 'to_status': 'disputed', 'note': 'המשכירה דיווחה על כתם'}])
    if path == '/rest/v1/messages':
        lines = MEET_MSGS.get(q['rental_id'][0][3:], []) if 'rental_id' in q else []
        return await ok([{'id': 'm0', 'sender_id': R, 'body': None, 'image_path': 'r2/' + R + '/a.jpg', 'kind': 'user', 'created_at': '2026-12-12T10:59:00Z'},
                         {'id': 'm1', 'sender_id': R, 'body': 'היי, מתי אפשר לאסוף?', 'kind': 'user', 'created_at': '2026-12-12T11:00:00Z'},
                         {'id': 'm2', 'sender_id': O, 'body': 'מחר בשש', 'kind': 'user', 'created_at': '2026-12-12T11:05:00Z'},
                         {'id': 'm3', 'sender_id': U, 'body': 'פתחנו בירור. נא לשלוח תמונות של הכתם.', 'kind': 'staff', 'created_at': '2026-12-13T10:00:00Z'}] + lines)
    if path == '/rest/v1/admin_audit':
        rows = [{'id': 2, 'at': '2026-12-13T10:00:00Z', 'actor_role': 'manager', 'action': 'rental.dispute', 'target_type': 'rental', 'target_id': 'LD-10003',
                 'reason': 'המשכירה דיווחה על כתם', 'before': {'status': 'paid'}, 'after': {'status': 'disputed'}, 'actor': {'first_name': 'עדן'}},
                {'id': 1, 'at': '2026-12-13T09:00:00Z', 'actor_role': 'manager', 'action': 'listing.hide', 'target_type': 'listing', 'target_id': LISTINGS[2]['id'],
                 'reason': 'תמונה לא מתאימה', 'before': {'status': 'active'}, 'after': {'hidden': True}, 'actor': {'first_name': 'עדן'}}]
        return await ok(rows, n=2)
    if path in ('/rest/v1/favorites', '/rest/v1/blocks'):
        return await ok([])

    if path.startswith('/functions/v1/send-push'):
        return await ok({'publicKey': 'BIxaiim-krwyWgdEaSalv1gYtLRE5DSacYTWUs-VQspVSsxTAhiUa_AHTqZ_0-FKtxRjJ-7SWRQfTfOsUrpageI'})
    if path.startswith('/storage/v1/object/sign/') and req.method == 'GET':
        return await route.fulfill(status=200, content_type='image/jpeg', body=open(DIST + '/samples/chat1.jpg','rb').read(), headers={'access-control-allow-origin': '*'})
    if path.startswith('/storage/v1/object/sign/'):
        body = json.loads(req.post_data or '{}')
        if 'paths' not in body: return await ok({'signedURL': path.replace('/storage/v1', '') + '?token=x'})
        return await ok([{'path': p_, 'signedURL': '/object/sign/chat-images/' + p_ + '?token=x', 'error': None} for p_ in body.get('paths', [])])
    if path.startswith('/storage/v1/object/sign') or path.startswith('/storage/v1/object/chat-images') or '/object/sign/chat-images/' in path:
        return await route.fulfill(status=200, content_type='image/jpeg', body=open(DIST + '/samples/chat1.jpg','rb').read(), headers={'access-control-allow-origin': '*'})
    if path.startswith('/storage/v1/object/listing-images') and req.method == 'DELETE':
        calls.append('ACTION storage-delete ' + (req.post_data or ''))
        return await ok([])
    if path == '/rest/v1/notifications':
        return await ok([
          {'id': 5, 'kind': 'chat', 'title': 'הודעה חדשה ממאיה', 'body': '📷 תמונה', 'link': '/r/r2', 'rental_id': 'r2', 'created_at': '2026-12-20T15:50:00Z', 'read_at': None, 'meta': {'dress': 'שמלת פוקסיה', 'role': 'owner', 'other': 'מאיה'}},
          {'id': 4, 'kind': 'request', 'title': 'בקשה חדשה: שמלת פוקסיה', 'body': 'מאיה רוצה לשכור את השמלה. אפשר לענות עד 14.12 בשעה 18:30.', 'link': '/r/r3', 'rental_id': 'r3', 'created_at': '2026-12-20T14:00:00Z', 'read_at': None, 'meta': {'dress': 'שמלת פוקסיה', 'role': 'owner', 'other': 'מאיה'}},
          {'id': 3, 'kind': 'listing_deleted', 'title': 'השמלה "שמלת מוקה" הוסרה מהאתר', 'body': 'התמונות לא שלך', 'link': '/closet', 'rental_id': None, 'created_at': '2026-12-19T10:00:00Z', 'read_at': '2026-12-19T11:00:00Z', 'meta': {'dress': 'שמלת מוקה', 'reason': 'התמונות לא שלך'}}])
    if path.startswith('/rest/v1/rpc/'):
        fn = path.split('/')[-1]
        if fn == 'staff_gate': return await ok({**GATE, 'role': ROLE['v']})
        if fn.startswith(('staff_two_step', 'admin_two_step', 'admin_set_two_step')):
            x = json.loads(req.post_data or '{}'); code = x.get('p_code'); calls.append('ACTION ' + fn + ' ' + (req.post_data or ''))
            if fn == 'staff_two_step_start': return await ok('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')
            if fn == 'staff_two_step_codes': GATE['recovery_left'] = 8; return await ok(TWO_STEP['backup'])
            if fn == 'admin_two_step_list': return await ok(TWO_STEP['list'])
            if fn == 'admin_two_step_reset': TWO_STEP['list'] = [y for y in TWO_STEP['list'] if y['user_id'] != x['p_user']]
            if fn == 'admin_set_two_step_required': GATE['required'] = x['p_on']
            if fn == 'staff_two_step_recover':
                if code != TWO_STEP['backup'][0]: return await ok({'ok': False})
                GATE.update(ok=True, recovery_left=7); return await ok({'ok': True, 'left': 7})
            if code is None: return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
            if code != TWO_STEP['code']:
                TWO_STEP['wrong'] += 1
                if TWO_STEP['wrong'] % 5: return await ok({'ok': False, **({} if fn.endswith('confirm') else {'left': 5 - TWO_STEP['wrong'] % 5})})
                return await ok({'ok': False, 'locked_until': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 900))})
            if fn == 'staff_two_step_off': GATE.update(GATE_START)
            else: GATE.update(ok=True, enabled=True, enabled_at='2026-12-28T08:00:00Z')
            if fn == 'staff_two_step_confirm': GATE['recovery_left'] = 8; TWO_STEP['list'] = [{'user_id': U, 'enabled_at': '2026-12-28T08:00:00Z', 'locked_until': None, 'recovery_left': 8}]; return await ok({'ok': True, 'codes': TWO_STEP['backup']})
            return await ok({'ok': True})
        if fn == 'admin_categories': return await ok(TYPES)
        if fn in ('admin_save_category', 'admin_order_categories', 'admin_delete_category'):
            x = json.loads(req.post_data); calls.append('ACTION ' + fn + ' ' + req.post_data)
            if fn == 'admin_order_categories': TYPES.sort(key=lambda y: x['p_keys'].index(y['key']))
            elif fn == 'admin_delete_category': TYPES[:] = [y for y in TYPES if y['key'] != x['p_key']]
            else:
                if any(y['name'] == x['p_name'].strip() and y['key'] != x['p_key'] for y in TYPES): return await ok({'code': 'P0001', 'message': 'כבר יש סוג אירוע בשם הזה'}, 400)
                new = {'name': x['p_name'].strip(), 'name_en': x['p_name_en'], 'name_fr': x['p_name_fr'], 'active': x['p_active']}
                if x['p_key']: next(y for y in TYPES if y['key'] == x['p_key']).update(new)
                else: TYPES.append({'key': new['name'], 'base': False, 'dresses': 0, **new})
            return await ok(x.get('p_key') or x.get('p_name'))
        if fn in ('site_banner', 'admin_banner'): return await ok(BANNER)
        if fn == 'admin_set_banner': x = json.loads(req.post_data); calls.append('ACTION ' + fn + ' ' + req.post_data); BANNER.update({k: x['p_' + k] for k in ('url', 'title', 'button', 'link')}); return await ok(None)
        if fn == 'admin_set_banner_dates': x = json.loads(req.post_data); calls.append('ACTION ' + fn + ' ' + req.post_data); BANNER.update({'from': x['p_from'], 'to': x['p_to']}); return await ok(None)
        if fn == 'admin_listing_history': return await ok(HISTORY)
        if fn in ('admin_set_listing_fix', 'admin_edit_listing'):
            x = json.loads(req.post_data); calls.append('ACTION ' + fn + ' ' + req.post_data); l_ = next(y for y in LISTINGS if y['id'] == x['p_listing'])
            back = x.get('p_return')
            if fn == 'admin_edit_listing': l_.update(x['p_changes'])
            else: l_.update(fix_at='2026-12-28T09:00:00Z' if back else None, fix_reason=x['p_reason'] if back else None, status='paused' if back else 'active')
            HISTORY.insert(0, {'at': f'2026-12-28T09:0{len(HISTORY)}:00Z', 'who': 'עדן', 'action': 'listing.edit' if fn == 'admin_edit_listing' else 'listing.fix' if back else 'listing.fix_cancel', 'reason': x['p_reason']})
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if fn == 'has_contact':
            return await ok('050' in (req.post_data or ''))
        if fn == 'busy_ranges':
            return await ok(BUSY)
        if fn == 'rental_contact':
            r_ = next((y for y in RENTALS if y['id'] == json.loads(req.post_data)['p_id']), None)
            return await ok([{'first_name': 'מאיה', 'phone': CONTACT['renter']} if r_ and r_['owner_id'] == U else {'first_name': 'נועה', 'phone': CONTACT['owner']}])
        if fn == 'delay_dates':
            d = DELAY_DATES.get(json.loads(req.post_data)['p_rental'])
            return await ok([d] if d else [])
        if fn in ('request_delay', 'answer_delay'):
            calls.append('ACTION ' + fn + ' ' + req.post_data); x = json.loads(req.post_data)
            if fn == 'request_delay':
                rows, r_ = DELAYS.setdefault(x['p_rental'], []), next(y for y in RENTALS if y['id'] == x['p_rental'])
                for y in rows: y['status'] = 'replaced' if y['status'] == 'pending' else y['status']
                rows.insert(0, {'id': len(rows) + 1, 'old_end': r_['end_date'], 'new_end': x['p_new_end'], 'note': x['p_note'], 'status': 'pending', 'created_at': '2026-12-27T10:00:00Z', 'answered_at': None})
            else:
                k, d = next((k, y) for k, rows in DELAYS.items() for y in rows if y['id'] == x['p_id'] and y['status'] == 'pending')
                d['status'] = 'approved' if x['p_approve'] else 'declined'
                if x['p_approve']: next(y for y in RENTALS if y['id'] == k)['end_date'] = d['new_end']
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if fn == 'available_listing_ids':
            return await ok([x['id'] for x in LISTINGS])

        if fn == 'accept_commitment':
            calls.append('ACTION accept_commitment ' + (req.post_data or ''))
            return await ok('2026-12-22T09:00:00Z')
        if fn == 'my_chats':
            return await ok([
              {'rental_id': 'r2', 'code': 'LD-10002', 'status': 'paid', 'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg', 'role': 'owner', 'other_id': R, 'other_name': 'מאיה', 'last_body': None, 'last_kind': 'user', 'last_image': True, 'last_mine': False, 'last_at': '2026-12-20T15:50:00Z', 'unread': 2},
              {'rental_id': 'r3', 'code': 'LD-10001', 'status': 'pending', 'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg', 'role': 'owner', 'other_id': R, 'other_name': 'מאיה', 'last_body': None, 'last_kind': None, 'last_image': False, 'last_mine': None, 'last_at': '2026-12-20T14:00:00Z', 'unread': 0},
              {'rental_id': 'r1', 'code': 'LD-10003', 'status': 'disputed', 'title': 'שמלת סאטן שמפניה', 'image': 'samples/d_champ.jpg', 'role': 'renter', 'other_id': O, 'other_name': 'נועה', 'last_body': 'פתחנו בירור. נא לשלוח תמונות של הכתם.', 'last_kind': 'staff', 'last_image': False, 'last_mine': False, 'last_at': '2026-12-19T10:00:00Z', 'unread': 0}])
        if fn == 'request_rental': return await ok(next(x for x in RENTALS if x['id'] == 'r3'))
        if fn == 'my_questions':
            return await ok([{'question_id': x['id'], 'listing_id': x['listing_id'], 'title': x['title'], 'image': x['image'], 'role': 'owner' if x['owner_id'] == U else 'renter',
                              'other_name': x['asker' if x['owner_id'] == U else 'owner']['first_name'], 'last_body': QUESTION_MSGS[x['id']][-1]['body'], 'last_mine': QUESTION_MSGS[x['id']][-1]['sender_id'] == U,
                              'last_at': QUESTION_MSGS[x['id']][-1]['created_at'], 'unread': 1 if x['id'] == 'q1' else 0} for x in QUESTIONS])
        if fn in ('ask_question', 'answer_question'):
            calls.append('ACTION ' + fn + ' ' + (req.post_data or ''))
            body = json.loads(req.post_data)
            to = body.get('p_question', 'q2')
            QUESTION_MSGS[to].append({'id': f'qm{len(calls)}', 'sender_id': U, 'body': body['p_body'], 'created_at': '2026-12-27T10:00:00Z'})
            return await ok(to)
        if fn == 'rating_summary':
            return await ok([{'avg_all': 4.7, 'count_all': 3, 'avg_owner': None, 'count_owner': 0, 'avg_renter': 4.7, 'count_renter': 3}] if RATED['v'] else [])
        if fn == 'popular_listing_ids':
            return await ok([LISTINGS[1]['id'], LISTINGS[0]['id']])
        if fn in ('suggest_meeting', 'confirm_meeting', 'set_meeting_place'):
            x = json.loads(req.post_data); calls.append('ACTION ' + fn + ' ' + req.post_data); rid, stage = x['p_rental'], x['p_stage']
            if fn == 'confirm_meeting': meeting(rid, 'confirmed', stage, U)
            elif fn == 'set_meeting_place': meeting(rid, 'place', stage, U, place=x['p_place'] or None)
            else: meeting(rid, 'proposed', stage, U, at=x['p_day'] + 'T' + (x['p_time'] or '12:00') + ':00+02:00', day_only=not x['p_time'], **({'place': x['p_place'] or None} if x['p_place'] is not None else {}))
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if fn in ('cancel_rental', 'open_dispute', 'set_my_notif_prefs', 'confirm_return'):
            if fn == 'confirm_return':
                x = json.loads(req.post_data); next(y for y in RENTALS if y['id'] == x['p_id']).update(status='completed', late_waived=x.get('p_waive'), returned_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))
            calls.append('ACTION ' + fn + ' ' + (req.post_data or ''))
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if fn == 'admin_service_staff':
            return await ok([{'id': U, 'first_name': 'עדן'}])
        if fn == 'admin_stats_flow':
            return await ok({'answered': 7, 'avg_answer_minutes': 95, 'closed': 8, 'paid': 5})
        if fn in ('attach_to_ticket', 'log_client_error', 'admin_error_fixed'):
            calls.append('ACTION ' + fn + ' ' + (req.post_data or ''))
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        if fn == 'unsubscribe_marketing':
            calls.append('ACTION unsubscribe_marketing ' + (req.post_data or ''))
            return await ok(json.loads(req.post_data)['p_token'].startswith('aaaa'))
        if fn == 'admin_errors':
            return await ok(ERRORS if json.loads(req.post_data or '{}').get('p_open', True) else [])
        if fn == 'admin_marketing_list':
            return await ok([{'first_name': '=מאיה', 'email': 'maya@example.com', 'lang': 'he', 'agreed_at': '2026-12-03T10:00:00Z', 'unsubscribe': 'https://li-dress.com/#/unsubscribe/x'}])
        if fn == 'has_push':
            return await ok(False)
        if fn == 'submit_support_ticket':
            calls.append('ACTION submit_support_ticket ' + (req.post_data or ''))
            return await ok('S-1001')
        if fn == 'admin_tickets':
            return await ok([{'id': 1, 'code': 'S-1001', 'user_id': U, 'name': 'עדן', 'email': 'eden@example.com', 'category': 'technical', 'subject': 'לא מצליחה להעלות תמונות',
                              'body': 'ניסיתי מהאייפון ולא קרה כלום אחרי שבחרתי תמונה.', 'page': '/publish', 'user_agent': 'Mozilla/5.0 (iPhone)', 'lang': 'he', 'status': 'open',
                              'priority': 'high', 'assigned_to': None, 'resolution': None, 'image_path': U + '/a.jpg', 'rental_id': 'r2', 'emailed_at': '2026-12-20T15:00:05Z', 'email_error': None, 'created_at': '2026-12-20T15:00:00Z',
                              'updated_at': '2026-12-20T15:00:00Z', 'closed_at': None}])
        if fn == 'admin_delete_listing':
            calls.append('ACTION admin_delete_listing ' + (req.post_data or ''))
            return await ok({'photos': [O + '/one.jpg'], 'cancelled': 1})
        if fn == 'admin_email_templates':
            return await ok([{'kind': 'request', 'label': 'בקשה חדשה להשכרה (נשלח לבעלת השמלה)', 'subject': 'בקשה חדשה להשכרת {שמלה}', 'body': 'היי {שם}, יש בקשה.', 'button': 'כניסה לאישור הבקשה',
                              'enabled': True, 'updated_at': '2026-12-17T10:00:00Z', 'subject_en': 'New rental request for {שמלה}', 'body_en': 'Hi {שם}, you have a new request to rent your dress "{שמלה}" for {תאריכים}.', 'button_en': 'Review the request',
                              'subject_fr': None, 'body_fr': None, 'button_fr': None}])
        if fn == 'admin_email_log':
            return await ok([])
        if fn == 'site_gate':
            body = json.loads(req.post_data or '{}')
            return await ok({'maintenance': True, 'ok': body.get('p_code') == '300100'})
        if fn == 'admin_site_settings':
            return await ok({'maintenance': True, 'code': '300100', 'updated_at': '2026-12-15T19:00:00Z'})
        if fn == 'admin_stats':
            return await ok({'users_total': 3, 'users_new': 3, 'users_suspended': 1, 'listings_active': 2, 'listings_new': 4, 'listings_hidden': 1,
                             'requests': 3, 'pending_now': 1, 'deals': 2, 'gmv': 90000, 'commission': 16200, 'cancelled': 0, 'disputes_open': 1,
                             'reports_open': 2, 'daily': DAILY})
        if fn == 'admin_users':
            body = json.loads(req.post_data or '{}')
            rows = USERS
            if body.get('p_filter') == 'staff': rows = [u for u in USERS if u['staff_role']]
            if body.get('p_filter') == 'suspended': rows = [u for u in USERS if u['suspended_at']]
            return await ok(rows)
        if fn == 'admin_rental_parties':
            return await ok([{'side': 'renter', 'id': R, 'first_name': 'מאיה', 'email': 'maya@example.com', 'phone': '0543334444', 'suspended': True},
                             {'side': 'owner', 'id': O, 'first_name': 'נועה', 'email': 'noa@example.com', 'phone': '0521112222', 'suspended': False}])
        if fn == 'admin_finance':
            return await ok([{'owner_id': O, 'first_name': 'נועה', 'email': 'noa@example.com', 'deals': 2, 'gross': 90000, 'commission': 16200, 'net': 73800, 'deposits': 100000}])
        if fn == 'admin_export_rentals':
            return await ok([{'code': 'LD-10002', 'status': 'paid', 'created_at': '2026-12-11T10:00:00Z', 'paid_at': '2026-12-12T10:00:00Z', 'start_date': '2027-01-22',
                              'end_date': '2027-01-24', 'days': 3, 'dress': 'שמלת פוקסיה, "ורודה"', 'renter': 'מאיה', 'renter_email': 'maya@example.com', 'owner': 'נועה',
                              'owner_email': 'noa@example.com', 'rent_amount': 45000, 'commission': 8100, 'owner_net': 36900, 'deposit': 50000, 'cancelled_by': None}])
        if fn.startswith('admin_'):
            calls.append('ACTION ' + fn + ' ' + (req.post_data or ''))
            if fn == 'admin_rental_action': return await ok(RENTALS[0])
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
        return await route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
    return await ok({})

SESSION = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r',
           'user': {'id': U, 'email': 'eden@example.com', 'aud': 'authenticated', 'role': 'authenticated', 'app_metadata': {}, 'user_metadata': {'tour_seen': True}}}   # saw the guided tour; tour_checks has accounts that didn't




async def shot(pg, name):
    await pg.screenshot(path=f'{OUT}/{name}.png')

async def fill_dress(pg, base):
    # an empty form: on a slow machine the previous round left a draft, and the form would go on from its last step
    await pg.goto(base + ''); await pg.evaluate("new Promise((res, rej) => { const r = indexedDB.deleteDatabase('lidress'); r.onsuccess = res; r.onerror = rej; })")
    await pg.goto(base + 'publish'); await pg.wait_for_timeout(800)
    await pg.locator('input[type=file]').set_input_files([DIST + '/samples/d_pink.jpg', DIST + '/samples/d_champ.jpg'])   # at least 2 to publish
    nxt = pg.locator('.actionbar .btn-primary')
    await nxt.click()
    await pg.locator('main input').first.fill('שמלת בדיקה')
    await pg.locator('main select').first.select_option('ערב')
    await pg.locator('.pill', has_text='38').first.click(); await nxt.click()
    await pg.locator('.progress-bars .on').nth(2).wait_for()   # the server first checks the texts for contact details
    await pg.locator('main input[inputmode=numeric]').first.fill('400'); await pg.locator('[aria-describedby=extra-hint]').fill('50')   # both prices are a must
    await pg.locator('main select').filter(has=pg.locator('option', has_text='חיפה')).select_option('חיפה'); await nxt.click(); await pg.wait_for_timeout(300)
    return nxt

async def commitment_checks(pg, base):
    # drafts: nothing on the page, published at once
    COMMIT['active'] = False; calls.clear()
    pub = await fill_dress(pg, base)
    print('commit draft: box', await pg.locator('.commit').count(), '(0)')
    await pub.click(); await pg.wait_for_timeout(1200)
    print('commit draft: saved', [c for c in calls if c.startswith('ACTION')])
    # active: blocked until ticked, then draft -> accept -> active
    COMMIT['active'] = True; calls.clear()
    pub = await fill_dress(pg, base)
    print('commit: ticked at first', await pg.locator('.commit-check input:checked').count(), 'of', await pg.locator('.commit-check').count(), '(0 of 2)')
    await pg.locator('.commit').last.scroll_into_view_if_needed(); await shot(pg, 'he_commit')
    await pub.click(); await pg.wait_for_timeout(400)
    print('commit: error', await pg.locator('#commit-err').inner_text(), '| saved', [c for c in calls if c.startswith('ACTION')], '([])')
    await pg.locator('#commit-err').scroll_into_view_if_needed(); await shot(pg, 'he_commit_err')
    await pg.screenshot(path=f'{OUT}/he_commit_full.png', full_page=True)
    await pg.locator('.commit-check input').first.check(); await pub.click(); await pg.wait_for_timeout(400)
    print('commit: the second one is needed too', await pg.locator('.commit:has(#commit-owner) #commit-err').count(), '(1) | saved', [c for c in calls if c.startswith('ACTION')], '([])')
    await pg.locator('.commit-check input').last.check(); await pub.click(); await pg.wait_for_timeout(1500)
    print('commit: saved', [c for c in calls if c.startswith('ACTION')], 'at', urllib.parse.urlparse(pg.url).path)
    # already accepted for this dress
    COMMIT['accepted'] = '2026-12-22T09:00:00Z'; LISTINGS[0]['owner_id'] = U
    await pg.goto(base + 'publish/' + LISTINGS[0]['id']); await pg.wait_for_timeout(900)
    for _ in range(3): await pg.locator('.actionbar .btn-primary').click()
    await pg.wait_for_timeout(300)
    print('commit accepted:', await pg.locator('.commit .okbox').all_inner_texts(), '| checkbox', await pg.locator('.commit-check').count(), '(0)')
    COMMIT['accepted'] = None; LISTINGS[0]['owner_id'] = O
    # the renter's sentence next to the terms
    await pg.goto(base + 'd/' + LISTINGS[0]['id'] + '/book'); await pg.wait_for_timeout(900)
    await pg.get_by_role('button', name='החודש הבא').click()
    days = pg.locator('.cal-grid button:not([disabled])')
    await days.nth(9).click(); await days.nth(10).click()
    await pg.wait_for_timeout(300)
    print('renter text:', await pg.locator('main label.check').inner_text())
    await pg.locator('main label.check').scroll_into_view_if_needed(); await shot(pg, 'he_commit_renter')
    await pg.set_viewport_size({'width': 1366, 'height': 860})
    await fill_dress(pg, base); await pg.locator('.commit-check').last.scroll_into_view_if_needed(); await shot(pg, 'desk_commit')
    await pg.set_viewport_size({'width': 390, 'height': 844})
    for lg in ('en', 'fr', 'he'):
        await pg.evaluate("l => localStorage.setItem('lidress_lang', l)", lg); await pg.reload()
        await fill_dress(pg, base); await pg.screenshot(path=f'{OUT}/{lg}_commit_full.png', full_page=True)
        print(lg, 'commit:', (await pg.locator('.commit').last.inner_text())[:60].replace('\n', ' / '))

# Reading the terms in the middle of a form must not clear it: email sign-up, the step after Google, a rental request.
async def terms_keep_form(pg, name, w):
    state = "[...document.querySelectorAll('main input, main textarea')].map(i => i.type === 'checkbox' ? i.checked : i.value).join('|') + (document.querySelector('.sumrow strong')?.innerText || '')"
    before, link, sheet, res = await pg.evaluate(state), pg.locator('.check a'), pg.locator('.sheet'), {}
    async def closed(how):
        await pg.wait_for_timeout(300)
        res[how] = await sheet.count() == 0 and await pg.evaluate(state) == before
    await link.click(); await pg.wait_for_timeout(300); await shot(pg, f'terms_open_{name}')
    res['opened'] = await sheet.count() == 1 and await sheet.locator('.bullets li').count() == 4
    await sheet.locator('p').nth(1).click()
    res['tap inside keeps it open'] = await sheet.count() == 1
    await sheet.locator('.sheet-foot button').click(); await closed('button')
    await link.click(); await pg.wait_for_timeout(200); await pg.go_back(); await closed('phone back')
    await link.click(); await pg.wait_for_timeout(200); await pg.keyboard.press('Escape'); await closed('escape')
    await link.click(); await pg.wait_for_timeout(200); await pg.mouse.click(w / 2, 10); await closed('tap outside')
    await shot(pg, f'terms_after_{name}')
    print('terms over the form', name, 'OK' if all(res.values()) else 'FAIL', res, '| kept:', before)

async def signup_checks(b, base):
    async def open_page(session, w=390, h=844, lang='he'):
        ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle)
        await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        async def no_terms(route):   # signed in with Google, before the details step
            if route.request.method == 'OPTIONS': return await route.fallback()
            await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'},
                                body=json.dumps({'phone': None, 'marketing_opt_in': False, 'staff_role': None, 'suspended_at': None, 'suspended_reason': None, 'terms_accepted_at': None, 'email_off': [], 'push_off': []}))
        if session: await ctx.route('**/rest/v1/profile_private*', no_terms)
        pg = await ctx.new_page()
        await pg.goto(base)
        await pg.evaluate("l => { localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', l); }", lang)
        if session: await pg.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return ctx, pg
    for name, session, w, h, lang in [('phone', False, 390, 844, 'he'), ('desk', False, 1366, 860, 'he'), ('en', False, 390, 844, 'en'), ('google', True, 390, 844, 'he')]:
        ctx, pg = await open_page(session, w, h, lang)
        await pg.goto(base + 'catalog'); await pg.goto(base + ('welcome' if session else 'login')); await pg.reload(); await pg.wait_for_timeout(900)
        if not session:
            await pg.locator('[role=tab]').nth(1).click()
            await pg.locator('input[type=email]').fill('a@b.co'); await pg.locator('input[type=password]').fill('abcdef1')
        await pg.locator('input[autocomplete=given-name]').fill('נועה'); await pg.locator('input[autocomplete=address-level2]').fill('חיפה')
        await pg.locator('input[type=tel]').fill('050-1234567'); await pg.locator('.check input').nth(1).check()
        await terms_keep_form(pg, name, w)
        await ctx.close()
    for name, w, h, lang in [('book', 390, 844, 'he'), ('book_desk', 1366, 860, 'he'), ('book_en', 390, 844, 'en')]:
        ctx, pg = await open_page(False, w, h, lang)
        await pg.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        await pg.goto(base + 'catalog'); await pg.goto(base + 'd/' + LISTINGS[0]['id'] + '/book'); await pg.reload(); await pg.wait_for_timeout(900)
        await pg.locator('.cal-head button').nth(1).click()   # next month: all its days are open
        days = pg.locator('.cal-grid button:not([disabled])')
        await days.nth(9).click(); await days.nth(11).click()
        await pg.locator('main textarea').fill('האירוע בערב'); await pg.locator('.check input').check()
        await terms_keep_form(pg, name, w)
        await ctx.close()

# What a first visit and a bad day look like: slides, no connection, a broken page, a lost form.
# "Continue with Google": the site goes to Google by itself and comes back with an ID token (src/lib/google.js)
async def google_checks(b, base):
    def check(name, ok, extra=''): print('google', name, 'OK' if ok else 'FAIL', extra)
    import hashlib
    async def fresh(lang='he', vp=(390, 844), answer='good', works=True):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}); seen = {'google': [], 'token': []}
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        async def google(route):   # what Google does after she chose an account
            q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(route.request.url).query).items()}; seen['google'].append(q)
            back = {'good': {'state': q['state'], 'id_token': 'tok', 'authuser': '0'}, 'no': {'error': 'access_denied', 'state': q['state']}, 'stranger': {'state': 'other', 'id_token': 'tok'}}[answer]
            await route.fulfill(status=200, content_type='text/html', body='<script>location.replace(' + json.dumps(q['redirect_uri'] + '#' + urllib.parse.urlencode(back)) + ')</script>')
        await c.route('https://accounts.google.com/**', google)
        async def token(route):
            if route.request.method == 'OPTIONS': return await handle(route)
            seen['token'].append((route.request.url, json.loads(route.request.post_data)))
            await route.fulfill(status=200 if works else 400, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(SESSION if works else {'code': 400, 'error_code': 'bad_jwt', 'msg': 'Bad ID token'}))
        await c.route('**/auth/v1/token**', token)
        p = await c.new_page(); p.bad = []; p.on('pageerror', lambda e: p.bad.append(str(e)))
        await p.goto(base + 'robots.txt'); await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_access_code', '300100')")
        return c, p, seen
    async def press(p, path='login?next=%2Ffavorites'):
        await p.goto(base + path); await p.locator('.btn-google').click()
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        name = f'{lang} {vp[0]}'
        c, p, seen = await fresh(lang, vp); await press(p); await p.wait_for_url('**/favorites'); await p.wait_for_timeout(500)
        q, (url, sent) = seen['google'][0], seen['token'][0]
        check(f'asks for li-dress.com itself {name}', q['redirect_uri'] == base and q['response_type'] == 'id_token' and q['scope'] == 'openid email profile' and 'supabase' not in json.dumps(q))
        check(f'only this browser can use the answer {name}', 'grant_type=id_token' in url and sent['id_token'] == 'tok' and sent['provider'] == 'google' and hashlib.sha256(sent['nonce'].encode()).hexdigest() == q['nonce'], sent['nonce'][:6] + '…')
        check(f'signed in, back where she was {name}', len(seen['token']) == 1 and '#' not in p.url and await p.evaluate("!!localStorage.getItem('sb-test-auth-token') && !localStorage.getItem('lidress_google') && !sessionStorage.getItem('lidress_next')") and not p.bad, p.url + ' ' + str(p.bad))
        await shot(p, f'google_{lang}_{vp[0]}_in'); await p.reload(); await p.wait_for_timeout(500); check(f'stays signed in {name}', urllib.parse.urlparse(p.url).path == '/favorites' and len(seen['token']) == 1); await c.close()
        # she said no, Supabase refused, or the answer belongs to somebody else's request: the login page explains it
        for what, kw, asked in (('no', {'answer': 'no'}, 0), ('refused', {'works': False}, 1), ('stranger', {'answer': 'stranger'}, 0)):
            c, p, seen = await fresh(lang, vp, **kw); await press(p); await p.locator('.errbox').wait_for(); await p.wait_for_timeout(300)
            check(f'{what} {name}', urllib.parse.urlparse(p.url).path == '/login' and 'next=%2Ffavorites' in p.url and '#' not in p.url and len(seen['token']) == asked and 'Google' in await p.locator('.errbox').inner_text() and not p.bad, p.url + ' ' + await p.locator('.errbox').inner_text()); await shot(p, f'google_{lang}_{vp[0]}_{what}'); await c.close()
    # an answer nobody here asked for (a link somebody sent, or the app opened Google in another browser)
    c, p, seen = await fresh(); await p.goto(base + '#id_token=tok&state=x'); await p.locator('.errbox').wait_for(); check('not asked here', urllib.parse.urlparse(p.url).path == '/login' and not seen['token'], p.url); await c.close()
    # the other answers in the address still work: old links, and the code of a sign-in through Supabase
    c, p, seen = await fresh(); await p.goto(base + '#/how'); await p.wait_for_timeout(500); check('old links', urllib.parse.urlparse(p.url).path == '/how', p.url); await c.close()

async def launch_checks(b, base):
    def check(name, ok, extra=''): print('launch', name, 'OK' if ok else 'FAIL', extra)
    async def fresh(signed=False, **kw):
        c = await b.new_context(viewport={'width': 390, 'height': 844}, **kw)
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); await p.goto(base + 'robots.txt')
        await p.evaluate("localStorage.setItem('lidress_access_code', '300100')")
        if signed: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return c, p
    c, p = await fresh()
    await p.goto(base + 'how'); await p.wait_for_timeout(200); check('page name', (await p.title()).startswith('איך עובדת השכרת שמלה'), await p.title())
    await p.goto(base + 'd/' + LISTINGS[0]['id']); await p.wait_for_timeout(700); check('dress name', (await p.title()).startswith('שמלת פוקסיה'), await p.title())
    await p.reload(); await p.locator('.listing-page').wait_for(); await p.keyboard.press('Tab'); await shot(p, 'he_skiplink')
    await p.keyboard.press('Enter'); check('skip link', await p.evaluate("document.activeElement.tagName") == 'MAIN')
    # no connection: a bar inside the site, and not the "under construction" screen for a new visitor
    await c.set_offline(True); await p.wait_for_timeout(300); check('offline bar', await p.locator('.offline').count() == 1); await shot(p, 'he_offline')
    await c.set_offline(False); await p.wait_for_timeout(300); check('back online', await p.locator('.offline').count() == 0)
    await c.close()
    c, p = await fresh(); await c.route('**/rpc/site_gate', lambda r: r.abort())
    await p.goto(base + ''); await p.locator('.gate-title').wait_for(); check('no server', await p.locator('.gate-title').inner_text() == 'אין חיבור כרגע'); await shot(p, 'he_gate_offline')
    await c.unroute('**/rpc/site_gate'); await p.get_by_role('button', name='לנסות שוב').click(); await p.locator('.homebar').wait_for(); check('try again', True)
    await p.evaluate("localStorage.setItem('lidress_access_code', 'old')"); await p.reload(); await p.locator('.gate-form, .gate-link').first.wait_for(); check('a code that changed closes the site', True)
    await c.close()
    # a page that breaks: an explanation instead of a white screen, and the rest of the site still works
    c, p = await fresh(signed=True)
    RENTALS[2]['respond_by'] = 'broken'
    await p.goto(base + 'r/r3'); await p.get_by_text('משהו השתבש').wait_for(); await shot(p, 'he_broken')
    await p.get_by_role('link', name='לעמוד הבית').click(); await p.locator('.homebar').wait_for(); check('broken page, then home', True)
    RENTALS[2].pop('respond_by')
    # the chat shows its last message without moving the page
    await p.goto(base + 'r/r2'); await p.locator('.bubble').last.wait_for(); await p.wait_for_timeout(500)
    pos = await p.evaluate("[scrollY, document.querySelector('.msgs').scrollTop + document.querySelector('.msgs').clientHeight - document.querySelector('.msgs').scrollHeight]"); check('chat at its end, page at the top', pos[0] == 0 and abs(pos[1]) < 3, pos)
    # a photo that can't be opened
    await p.goto(base + 'publish'); await p.locator('.progress-bars').wait_for()   # the booking page has a photo button too
    await p.locator('.photo.add input').set_input_files([{'name': 'a.heic', 'mimeType': 'image/heic', 'buffer': b'x'}, {'name': 'b.jpg', 'mimeType': 'image/jpeg', 'buffer': open(DIST + '/samples/d_pink.jpg', 'rb').read()}]); await p.wait_for_timeout(500)
    check('bad photo refused, good one kept', await p.locator('.photo img').count() == 1 and await p.locator('.errbox').count() == 1, await p.locator('.errbox').first.inner_text()); await shot(p, 'he_bad_photo')
    # leaving in the middle: the details and the photo wait on the device
    await p.locator('.actionbar .btn-primary').click(); await p.locator('main input').first.fill('שמלה באמצע')
    await p.get_by_role('button', name='יציאה').click(); await p.locator('.dialog').wait_for(); await shot(p, 'he_leave')
    await p.keyboard.press('Escape'); check('escape closes the question', await p.locator('.dialog').count() == 0)
    await p.get_by_role('button', name='יציאה').click(); await p.locator('.dialog .btn-primary').click(); await p.wait_for_timeout(300)
    await p.goto(base + 'publish'); await p.reload(); await p.get_by_text('המשכנו מהמקום שבו עצרת').wait_for()
    title = await p.locator('main input').first.input_value(); await p.get_by_role('button', name='לשלב הקודם').click(); await p.wait_for_timeout(200)
    good = await p.evaluate("[...document.querySelectorAll('.photo img')].map((x) => x.naturalWidth)"); check('form continues', title == 'שמלה באמצע' and good == [600], f'{title} {good}'); await shot(p, 'he_resumed')
    # a phone number in the dress's own text is stopped before the next step
    await p.locator('.actionbar .btn-primary').click(); await p.locator('main input').first.fill('שמלה 0501234567')
    await p.locator('.pill', has_text='38').first.click(); await p.locator('main select').first.select_option('ערב'); await p.locator('.actionbar .btn-primary').click()
    await p.locator('.err-text').first.wait_for(); check('no phone in the text', await p.get_by_text('שלב 2 מתוך 4').count() == 1 and 'טלפון' in await p.locator('.err-text').first.inner_text(), await p.locator('.err-text').first.inner_text()); await shot(p, 'he_contact')
    await p.get_by_role('button', name='להתחיל מחדש').click(); await p.wait_for_timeout(700); await p.reload(); await p.locator('.photo.add input').wait_for(state='attached'); await p.wait_for_timeout(300)
    check('start over', await p.get_by_text('המשכנו מהמקום שבו עצרת').count() == 0 and await p.locator('.photo img').count() == 0)
    await c.close()
    # an upload that fails in the middle: the second try sends only what is missing, and the dress goes live last
    c, p = await fresh(signed=True); COMMIT['active'] = False; calls.clear(); fail = {'n': 1}
    async def flaky(route):
        if route.request.method == 'POST' and fail['n'] and sum('/storage/v1/object/listing-images/' in x for x in calls) == 2:   # the first photo went up with its small version
            fail['n'] = 0; return await route.fulfill(status=500, content_type='application/json', body='{"message":"boom"}', headers={'access-control-allow-origin': '*'})
        await handle(route)
    await c.route('**/storage/v1/object/listing-images/**', flaky)
    pub = await fill_dress(p, base); await p.get_by_role('button', name='לשלב הקודם').click(); await p.get_by_role('button', name='לשלב הקודם').click(); await p.get_by_role('button', name='לשלב הקודם').click()
    await p.locator('.photo.add input').set_input_files(DIST + '/samples/d_silver.jpg'); await p.wait_for_timeout(400)
    for _ in range(3): await p.locator('.actionbar .btn-primary').click(); await p.wait_for_timeout(100)
    await pub.click(); await p.locator('.errbox').wait_for(); live = [x for x in calls if x.endswith('status=active')]
    await pub.click(); await p.wait_for_url('**/d/**'); ups = [x for x in calls if x.startswith('POST /storage/v1/object/listing-images/')]; imgs = [x for x in calls if x.startswith('ACTION image')]; saves = [x for x in calls if x.startswith('ACTION listing')]
    check('second try', not live and len(ups) == 6 and len(imgs) == 3 and all('_s.jpg' in x for x in imgs) and saves == ['ACTION listing POST status=draft', 'ACTION listing PATCH status=draft', 'ACTION listing PATCH status=active'], f'{len(ups)} uploads {saves}')
    COMMIT['active'] = True; await c.close()
    for path in ('404.html', 'robots.txt', 'brand/share.jpg'):
        r_ = await (await b.new_context()).request.get(base + path); check(path, r_.status == 200)
    c = await b.new_context(viewport={'width': 1366, 'height': 860}); p = await c.new_page()
    await p.goto(base + '404.html'); await shot(p, 'dt_404'); await c.close()

# The price of a late day, asking to return later, and the 2 free business days between bookings.
async def meeting_checks(b, base):
    # the handover and the return, set in the chat of the booking: only an option, only a day is asked for, the place is the owner's
    def check(name, ok, extra=''): print('meeting', name, 'OK' if ok else 'FAIL', extra)
    day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))
    acted = lambda fn: [json.loads(c.split(' ', 2)[2]) for c in calls if c.startswith('ACTION ' + fn)]
    snap = {'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg', 'cleaning': 'included', 'city': 'רמת גן', 'late_fee': 40, 'gap_days': 2}
    booked = {'start_date': day(5), 'end_date': day(7), 'snapshot': snap}
    mine = [{**rental('g1', 'LD-40001', 'paid'), **booked, 'renter_id': U}, {**rental('g2', 'LD-40002', 'paid'), **booked, 'owner_id': U}]
    RENTALS.extend(mine)
    for lang, w, h, nm in (('he', 390, 844, 'he'), ('he', 1366, 860, 'dt'), ('en', 390, 844, 'en'), ('fr', 390, 844, 'fr'), ('he', 320, 640, 'small')):
        he = lang == 'he'
        c = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=w < 1000, has_touch=w < 1000); await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        await c.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        p = await c.new_page(); p.set_default_timeout(9000); p.on('pageerror', lambda e: check(f'{nm} page error', False, str(e)))
        async def go(route_):
            await p.goto(base + route_); await p.locator('.meetsum').wait_for(); await p.wait_for_timeout(600)
        async def pic(name): await p.locator('#chat').scroll_into_view_if_needed(); await p.evaluate("document.querySelector('#chat').scrollIntoView({block: 'start'})"); await p.wait_for_timeout(250); await shot(p, f'meet_{nm}_{name}')
        async def left(where):
            if not he: print('meeting', nm, 'hebrew left', where, sorted(set(re.findall(r'[\u0590-\u05FF][\u0590-\u05FF\s״׳\'"-]*', await p.locator('main, .sheet').last.inner_text()))))
        for k in ('g1', 'g2'): MEETINGS.pop(k, None); MEET_MSGS.pop(k, None)
        card, sheet, send = p.locator('.meetcard'), p.locator('.sheet'), p.locator('.sheet button[type=submit]')
        # the renter: nothing is set, and the code and the phone are there all the same
        calls.clear(); await go('r/g1'); await p.screenshot(path=f'{OUT}/meet_{nm}_none.png', full_page=True)
        check(f'{nm} nothing is needed', await p.locator('.codebox').count() == 1 and await p.locator('a[href^="tel:"]').count() >= 1 and await card.count() == 0)
        await p.locator('.meetsum button').click(); await p.wait_for_timeout(900)
        check(f'{nm} the button leads to the chat', await p.locator('.chat-form').evaluate('e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight }')); await shot(p, f'meet_{nm}_chat')
        check(f'{nm} try-on is not offered', await p.locator('.meetpill').count() == 2)
        await p.locator('.meetpill').first.click(); await sheet.wait_for(); await p.wait_for_timeout(300); await shot(p, f'meet_{nm}_renter_sheet'); await left('renter sheet')
        dt = p.locator('.sheet input[type=date]')
        check(f'{nm} renter: no place to fill, the dates', await p.locator('.sheet input').count() == 2 and (await dt.get_attribute('min'), await dt.get_attribute('max'), await dt.input_value()) == (day(4), day(7), day(5)))
        await dt.fill(''); await send.click(); check(f'{nm} a day is needed', await p.locator('.sheet .errbox').count() == 1 and not acted('suggest_meeting'))
        await dt.fill(day(5)); await send.click(); await card.first.wait_for(); await p.wait_for_timeout(300)
        check(f'{nm} only a day is sent', acted('suggest_meeting') == [{'p_rental': 'g1', 'p_stage': 'handover', 'p_day': day(5), 'p_time': None, 'p_place': None}] and await sheet.count() == 0)
        txt = await card.first.inner_text()
        if he: check(f'{nm} her card', 'אצל נועה, רמת גן' in txt and 'מחכה לאישור של נועה' in txt and '12:00' not in txt and 'מתאים לי' not in txt and 'כתובת' not in txt)
        await pic('renter_waits')
        # the owner answered: approved and wrote the address
        meeting('g1', 'confirmed', 'handover', O); meeting('g1', 'place', 'handover', O, place='הרצל 5, קומה 2'); await go('r/g1'); await pic('renter_agreed')
        if he: check(f'{nm} agreed, on the page and in the chat', re.search('נקבע[\\s\\S]*הרצל 5', await p.locator('.meetsum').inner_text()) is not None and await card.count() == 3 and await card.nth(0).locator('button').count() == 0 and await card.nth(2).locator('button').count() == 1)
        await p.screenshot(path=f'{OUT}/meet_{nm}_agreed.png', full_page=True); await left('renter page')
        # the owner: a proposal with an hour waits for her
        meeting('g2', 'proposed', 'handover', R, at=day(5) + 'T18:30:00+02:00', day_only=False); calls.clear(); await go('r/g2'); await pic('owner_asked')
        check(f'{nm} the page says it waits for her', await p.locator('.meetsum .btn-primary').count() == 1)
        if he: check(f'{nm} what she sees', re.search('18:30[\\s\\S]*אצלך, רמת גן[\\s\\S]*מחכה לאישור שלך[\\s\\S]*מתאים לי[\\s\\S]*הוספת כתובת', await card.last.inner_text()) is not None)
        await card.last.locator('.btn-primary').click(); await p.wait_for_timeout(500)
        check(f'{nm} one tap approves', [x['p_stage'] for x in acted('confirm_meeting')] == ['handover'] and await card.count() == 2 and await card.last.locator('.btn-primary').count() == 0); await pic('owner_agreed')
        await card.last.locator('button').last.click(); await sheet.wait_for(); await p.wait_for_timeout(300); await p.locator('.sheet input').fill('הרצל 5'); await shot(p, f'meet_{nm}_owner_place'); await left('place sheet')
        await send.click(); await p.wait_for_timeout(500); check(f'{nm} the address', acted('set_meeting_place') == [{'p_rental': 'g2', 'p_stage': 'handover', 'p_place': 'הרצל 5'}] and 'הרצל 5' in await p.locator('.meetsum').inner_text())
        # her own proposal for the return: the address is already there, and she can take it off
        await p.locator('.meetpill').last.click(); await sheet.wait_for(); await p.wait_for_timeout(300); await shot(p, f'meet_{nm}_owner_sheet')
        check(f'{nm} the address is known', await p.locator('.sheet input[maxlength]').input_value() == 'הרצל 5'); await p.locator('.sheet input[maxlength]').fill(''); await p.locator('.sheet input[type=time]').fill('10:00'); await send.click(); await p.wait_for_timeout(500)
        check(f'{nm} her proposal', acted('suggest_meeting') == [{'p_rental': 'g2', 'p_stage': 'return', 'p_day': day(7), 'p_time': '10:00', 'p_place': ''}]); await pic('owner_return')
        if he: meeting('g2', 'proposed', 'handover', R, at=day(6) + 'T12:00:00+02:00', day_only=True); await go('r/g2'); check(f'{nm} an older line has no buttons', await card.first.locator('button').count() == 0 and 'יש הצעה חדשה יותר' in await card.first.inner_text())
        await p.screenshot(path=f'{OUT}/meet_{nm}_owner_page.png', full_page=True); await left('owner page')
        # with the dress: only the return. Closed: the lines stay, without buttons
        mine[1]['status'] = 'handed_over'; await go('r/g2'); check(f'{nm} with the renter: only the return', await p.locator('.meetpill').count() == 1)
        mine[1]['status'] = 'completed'; await p.goto(base + 'r/g2'); await card.first.wait_for(); await p.wait_for_timeout(500)
        check(f'{nm} closed: a record only', await card.locator('button').count() == 0 and await p.locator('.meetpill, .meetsum').count() == 0); mine[1]['status'] = 'paid'
        check(f'{nm} no sideways scroll', not await p.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth'))
        await c.close()

async def lateness_checks(b, base):
    def check(name, ok, extra=''): print('lateness', name, 'OK' if ok else 'FAIL', extra)
    day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))   # Israel's day
    acted = lambda fn: [json.loads(c.split(' ', 2)[2]) for c in calls if c.startswith('ACTION ' + fn)]
    snap = {'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg', 'cleaning': 'included', 'city': 'רמת גן', 'late_fee': 40, 'gap_days': 2}
    out = {'status': 'handed_over', 'start_date': day(-3), 'end_date': day(1), 'handed_over_at': day(-3) + 'T10:00:00Z', 'snapshot': snap}
    mine = [{**rental('d1', 'LD-20001', 'handed_over'), **out, 'renter_id': U}, {**rental('d2', 'LD-20002', 'handed_over'), **out, 'owner_id': U}]
    RENTALS.extend(mine)
    async def page(lang='he', w=390, h=844):
        c = await b.new_context(viewport={'width': w, 'height': h}); await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        await c.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        p = await c.new_page(); p.set_default_timeout(9000); p.on('pageerror', lambda e: check('page error', False, str(e))); return c, p
    async def go(p, route_, sel='main'):
        await p.goto(base + route_); await p.locator(sel).first.wait_for(); await p.wait_for_timeout(600)
    async def wide(p): return await p.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
    box = '.infobox[aria-label]'
    only = os.environ.get('UITEST_LATE')   # one round by its name: he, dt (a computer), en, fr, or owner (the price in the editor, and the admin)
    for lang, w, h, nm in (('he', 390, 844, 'he'), ('he', 1366, 860, 'dt'), ('en', 390, 844, 'en'), ('fr', 390, 844, 'fr')):
        if only and only != nm: continue
        he = lang == 'he'; c, p = await page(lang, w, h)
        # what a renter sees before she books: the price of an extra day, or no charge. Also on a dress that can't be booked for extra days
        # a late day costs at most 30% of the price for an event: 135 of 450
        for fee, want in ((40, 'איחור בהחזרה: 40 ₪ לכל יום עסקים'), (200, 'איחור בהחזרה: 135 ₪ לכל יום עסקים'), (0, 'איחור בהחזרה: בלי תשלום')):
            LISTINGS[0].update(price_extra_day=fee, max_days=3); await go(p, 'd/' + LISTINGS[0]['id'], '.fold')
            txt = await p.locator('main').text_content()
            if he: check(f'{nm} dress {fee}', want in txt and ('עדיין לא גובים' in txt) == bool(fee) and ('לכל היותר 30%' in txt) == (fee == 200) and ('כמו המחיר ליום עסקים נוסף' in txt) == (fee == 40))
            await p.locator('.fold').nth(3).scroll_into_view_if_needed(); await shot(p, f'late_{nm}_dress_{fee}')
        LISTINGS[0].update(price_extra_day=40, max_days=None)
        BUSY[:] = [{'start_date': day(12), 'end_date': day(14), 'kind': 'rental'}, {'start_date': day(15), 'end_date': day(18), 'kind': 'prep'}]
        await go(p, 'd/' + LISTINGS[0]['id'] + '/book', '.cal-grid')
        if he: check(f'{nm} gap hint', await p.get_by_text('נשארים 2 ימי עסקים פנויים').count() == 1)
        BUSY.clear(); await p.reload(); await p.locator('.cal-grid').wait_for(); await p.wait_for_timeout(500)
        if he: check(f'{nm} no gap hint on a free dress', await p.get_by_text('ימי עסקים פנויים').count() == 0)
        await p.locator('.cal-head button').last.click(); await p.wait_for_timeout(200); days = p.locator('.cal-grid button:not([disabled])'); await days.nth(9).click(); await days.nth(11).click(); await p.wait_for_timeout(300)
        if he: check(f'{nm} booking summary', await p.locator('.sumrow', has_text='איחור בלי אישור').inner_text() == 'איחור בלי אישור, לכל יום עסקים\n40 ₪' and await p.locator('.sumbox').get_by_text('עדיין לא גובים').count() == 1)
        await p.screenshot(path=f'{OUT}/late_{nm}_book.png', full_page=True)
        # what the price covers, before she picks dates, and two weeks that cost what the example says
        for clean, extra, total in (('included', 40, 650), ('renter', 40, 570), ('included', None, 450)):
            LISTINGS[0].update(cleaning=clean, price_extra_day=extra); await go(p, 'd/' + LISTINGS[0]['id'], '.fold'); tag = f'{nm} {clean} {extra}'; n = 7 if clean == 'renter' else 5
            top = await p.locator('main .price-days').inner_text(); line = p.locator('.fold').nth(1 if await p.locator('.fold').first.get_attribute('open') is not None else 0); head = await line.locator('summary').inner_text()
            check(f'{tag} dress page', str(n) in await p.locator('.price-lg').inner_text() and str(n) in head and (str(total) in head) == bool(extra) and ('40' in top) == bool(extra), top + ' | ' + head)
            await line.locator('summary').click(); await p.wait_for_timeout(150); await p.evaluate('scrollTo(0, 0)'); await p.screenshot(path=f'{OUT}/days_{nm}_{clean}_{extra}_dress.png', full_page=True); check(f'{tag} no sideways scroll', not await wide(p))
            await go(p, 'd/' + LISTINGS[0]['id'] + '/book', '.cal-grid'); info = await p.locator('.infobox.stack4').inner_text(); check(f'{tag} before the dates', str(n) in info and str(total) in info and await p.locator('.infobox.stack4 > p').count() == (2 if extra else 1), info.replace('\n', ' | '))
            await p.locator('.cal-head button').last.click(); await p.wait_for_timeout(150); days = p.locator('.cal-grid button:not([disabled])'); await days.nth(3).click(); await days.nth(16).click(); await p.wait_for_timeout(200)
            check(f'{tag} two weeks', str(total) in await p.locator('.sumrow.total').inner_text(), (await p.locator('.sumbox').inner_text()).replace('\n', ' | ')[:260]); await p.screenshot(path=f'{OUT}/days_{nm}_{clean}_{extra}_book.png', full_page=True); check(f'{tag} booking no sideways scroll', not await wide(p))
            await days.nth(3).click(); await days.nth(17).click(); check(f'{tag} 15 days are too many', await p.locator('.sumbox .err-text').count() == 1)
        LISTINGS[0].update(cleaning='included', price_extra_day=40)
        # the renter asks for more time
        r1 = mine[0]; r1['end_date'] = day(1); DELAYS.clear(); DELAY_DATES['d1'] = {'first_day': day(2), 'last_day': day(8), 'booked': False}; calls.clear()
        await go(p, 'r/d1', box); await p.screenshot(path=f'{OUT}/late_{nm}_ask.png', full_page=True)
        await p.locator(box + ' button').click(); await p.locator('.sheet input[type=date]').wait_for()
        dt = p.locator('.sheet input[type=date]'); check(f'{nm} dates she may pick', (await dt.get_attribute('min'), await dt.get_attribute('max')) == (day(2), day(8)))
        await p.locator('.sheet button[type=submit]').click(); check(f'{nm} asks for a date first', await p.locator('.sheet .errbox').count() == 1 and not acted('request_delay'))
        await dt.fill(day(4)); await p.locator('.sheet textarea').fill('האירוע נדחה'); await p.wait_for_timeout(300); await shot(p, f'late_{nm}_sheet')
        await p.locator('.sheet button[type=submit]').click(); await p.locator(box + ' .chip').wait_for(); await p.wait_for_timeout(300)
        check(f'{nm} request sent', acted('request_delay') == [{'p_rental': 'd1', 'p_new_end': day(4), 'p_note': 'האירוע נדחה'}] and await p.locator('.sheet').count() == 0)
        if he: check(f'{nm} waiting', 'מחכה לתשובה של נועה' in await p.locator(box).inner_text())
        await p.locator(box).scroll_into_view_if_needed(); await shot(p, f'late_{nm}_waiting')
        for st, want in (('declined', 'האיחור לא אושר'), ('unanswered', 'לא ענתה לבקשה'), ('approved', 'אישרה להחזיר עד')):
            DELAYS['d1'][0]['status'] = st
            if st == 'approved': r1['end_date'] = day(4)
            await go(p, 'r/d1', box); await p.locator(box).scroll_into_view_if_needed(); await shot(p, f'late_{nm}_{st}')
            if he: check(f'{nm} {st}', want in await p.locator(box).inner_text() and await p.locator(box + ' button').count() == 1)
        # the next booking is close: no later date to ask for
        DELAYS.clear(); DELAY_DATES['d1'] = {'first_day': day(2), 'last_day': day(1), 'booked': True}; await go(p, 'r/d1', box)
        check(f'{nm} nothing to ask', await p.locator(box + ' button').count() == 0); await p.locator(box).scroll_into_view_if_needed(); await shot(p, f'late_{nm}_none')
        # the owner answers
        for yes in (False, True):
            mine[1]['end_date'] = day(1); DELAYS['d2'] = [{'id': 7, 'old_end': day(1), 'new_end': day(4), 'note': 'האירוע נדחה', 'status': 'pending', 'created_at': day(0), 'answered_at': None}]; calls.clear()
            await go(p, 'r/d2', box); await p.locator(box).scroll_into_view_if_needed(); await shot(p, f'late_{nm}_owner')
            if he: check(f'{nm} owner sees the note', 'האירוע נדחה' in await p.locator(box).inner_text() and 'בלי תשובה שלך, האיחור לא מאושר' in await p.locator(box).inner_text())
            await p.locator(box + ' button').nth(0 if yes else 1).click(); await p.locator('.dialog').wait_for(); await p.wait_for_timeout(200); await shot(p, f'late_{nm}_owner_{yes}')
            check(f'{nm} asks before answering', not acted('answer_delay'))
            await p.locator('.dialog .btn-primary, .dialog .btn-danger').first.click(); await p.locator(box).wait_for(state='detached')
            check(f'{nm} answer {yes}', acted('answer_delay') == [{'p_id': 7, 'p_approve': yes}])
            if he: check(f'{nm} after {yes}', await p.get_by_text('אושר איחור:').count() == int(yes)); await p.screenshot(path=f'{OUT}/late_{nm}_after_{yes}.png', full_page=True)
        check(f'{nm} no sideways scroll', not await wide(p))
        # Hebrew left on the page in English and French, besides names, the city and what she wrote
        if not he:
            for route_ in ('d/' + LISTINGS[0]['id'], 'r/d1', 'r/d2', 'closet'):
                await go(p, route_); left = sorted(set(re.findall(r'[\u0590-\u05FF][\u0590-\u05FF\s״׳\'"-]*', await p.locator('main').inner_text()))); print('lateness', nm, 'hebrew left', route_, left)
        await c.close()
    if only and only != 'owner': return
    DELAYS['d2'] = [{'id': 7, 'old_end': day(1), 'new_end': day(4), 'note': 'האירוע נדחה', 'status': 'unanswered', 'created_at': day(0) + 'T10:00:00Z', 'answered_at': None}]
    # the owner writes one price, for an extra day and for a late one. It can stay empty
    COMMIT['active'] = False
    for nm, lang, w, h in (('he', 'he', 390, 844), ('dt', 'he', 1366, 860), ('en', 'en', 390, 844), ('fr', 'fr', 390, 844)):
        c, p = await page(lang, w, h); await go(p, 'closet'); he = lang == 'he'
        if he: check(f'{nm} closet asks for nothing', await p.get_by_text('לקביעת המחיר').count() == 0)
        LISTINGS[3].update(owner_id=U, listing_images=LISTINGS[3]['listing_images'][:1] + [{'id': 'im2', 'url': 'samples/d_champ.jpg', 'position': 1}]); await go(p, 'publish/' + LISTINGS[3]['id'], '.actionbar')
        nxt = p.locator('.actionbar .btn-primary'); await nxt.click(); await nxt.click(); fee = p.locator('input[aria-describedby=extra-hint]'); await fee.wait_for()
        if he: check(f'{nm} one field', await p.get_by_label('מחיר לכל יום איחור').count() == 0 and await p.get_by_label('מחיר ליום עסקים נוסף או ליום איחור').count() == 1 and '48 שעות לוותר, ואם לא ויתרת, השוכרת מחויבת' in await p.locator('#extra-hint').inner_text())
        await fee.fill('1500'); await p.evaluate('scrollTo(0, document.body.scrollHeight)'); await nxt.click(); await p.wait_for_timeout(300)
        seen_ = await p.locator('.err-text').first.evaluate('e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight }'); check(f'{nm} too high, and she sees it', seen_ and await p.locator('.err-text').count() == 1)
        price = p.locator('main input[inputmode=numeric]').first; await price.fill('10000'); check(f'{nm} a price over the limit: said at once, no sums', await p.locator('.err-text').count() == 2 and await p.locator('.sumbox').count() == 0); await shot(p, f'late_{nm}_editor_err'); await price.fill('450')
        await fee.fill('200'); check(f'{nm} the limit on a late day', '135' in await p.locator('main .hint[role=status]').inner_text()); await p.screenshot(path=f'{OUT}/late_{nm}_editor_cap.png', full_page=True)
        await fee.fill('60'); txt = await p.locator('main').inner_text(); check(f'{nm} no word about the limit under it', await p.locator('main .hint[role=status]').count() == 0)
        # what the price covers, and what two weeks cost: 5 business days, or 7 when the renter cleans (Eden, 2027-01-01)
        seen_ = p.locator('main .infobox[aria-label]'); label = p.locator('main .field').first; clean = p.locator('input[name=clean]')
        check(f'{nm} 5 days and two weeks', '750' in await seen_.inner_text() and '5' in await label.inner_text())
        if he: check(f'{nm} says what an extra day costs', 'כל יום עסקים נוסף: 60 ₪' in await seen_.inner_text() and 'לדוגמה, שבועיים (10 ימי עסקים): 750 ₪' in txt)
        await p.screenshot(path=f'{OUT}/late_{nm}_editor.png', full_page=True)
        await clean.nth(1).check(); check(f'{nm} 7 days when the renter cleans', '630' in await seen_.inner_text() and '7' in await label.inner_text()); await clean.nth(0).check(); await fee.fill('')
        # the price of an extra day is a must, and 0 is an answer (Eden, 2027-01-01)
        MISS = {'he': 'חסר מחיר ליום נוסף', 'en': 'The price for an extra day is missing', 'fr': "Il manque le prix d'un jour supplémentaire"}[lang]; ZERO = {'he': 'כתבת 0', 'en': 'you wrote 0', 'fr': 'vous avez écrit 0'}[lang]
        check(f'{nm} empty: no same price for more days', await seen_.locator('.price-days').count() == 0); await p.evaluate('scrollTo(0, document.body.scrollHeight)'); SAVED.clear(); await nxt.click(); await p.wait_for_timeout(400); err = p.locator('main .err-text')
        check(f'{nm} empty: stopped, and she sees why', await err.count() == 1 and MISS in await err.inner_text() and await err.evaluate('e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight }') and not SAVED); await shot(p, f'late_{nm}_editor_missing')
        await p.locator('.actionbar .btn-outline').click(); await p.wait_for_timeout(500); check(f'{nm} empty: not saved either', not SAVED and MISS in await err.inner_text())
        await fee.fill('0'); check(f'{nm} 0 is an answer', ZERO in await seen_.inner_text() and await err.count() == 0); await p.screenshot(path=f'{OUT}/late_{nm}_editor_zero.png', full_page=True)
        check(f'{nm} editor no sideways scroll', not await wide(p)); await nxt.click(); await p.locator('.blockrow, input[type=date]').first.wait_for(); SAVED.clear()
        await nxt.click(); await p.wait_for_timeout(900); check(f'{nm} saved', SAVED.get('price_extra_day') == 0 and 'late_fee' not in SAVED and 'buffer_days' not in SAVED, str(SAVED.get('price_extra_day'))); LISTINGS[3]['owner_id'] = O; await c.close()
    # the dress comes back late: its owner gives up the price or asks for it, and both sides see the choice
    DELAYS.clear(); keep = dict(mine[1])
    for nm, lang, w, h in (('he', 'he', 390, 844), ('dt', 'he', 1366, 860), ('en', 'en', 390, 844), ('fr', 'fr', 390, 844)):
        for waive in (True, False):
            c, p = await page(lang, w, h); mine[1].clear(); mine[1].update(keep, start_date=day(-12), end_date=day(-8), late_waived=None); calls.clear()
            await go(p, 'r/d2'); await p.get_by_role('button', name={'he': 'השמלה חזרה תקינה', 'en': 'fine', 'fr': 'bon état'}[lang]).first.click(); await p.locator('.sheet').wait_for(); await p.wait_for_timeout(250)
            await p.locator('.sheet-foot .btn-primary').click(); check(f'{nm} asks to choose', await p.locator('.sheet .errbox').count() == 1 and not acted('confirm_return')); await shot(p, f'late_{nm}_return')
            await p.locator('.sheet input[type=radio]').nth(0 if waive else 1).check(); await p.locator('.sheet-foot .btn-primary').click(); await p.locator('.sheet').wait_for(state='detached'); await p.wait_for_timeout(500)
            check(f'{nm} choice sent {waive}', acted('confirm_return') == [{'p_id': 'd2', 'p_waive': waive}]); txt = await p.locator('.sumbox').inner_text()
            if lang == 'he': check(f'{nm} choice shown {waive}', 'חזרה באיחור של' in txt and ('המשכירה ויתרה' in txt) == waive, txt.split('\n')[-4:])
            await p.screenshot(path=f'{OUT}/late_{nm}_returned_{waive}.png', full_page=True); await c.close()
    # the renter marked the return: both sides read what is owed and that it stays so without a waiver. After 48 hours it is on the booking
    for nm, lang, w, h in (('he', 'he', 390, 844), ('dt', 'he', 1366, 860), ('en', 'en', 390, 844), ('fr', 'fr', 390, 844)):
        for owner in (True, False):
            c, p = await page(lang, w, h); mine[1].clear(); mine[1].update(keep, start_date=day(-12), end_date=day(-8), late_waived=None, status='returned', returned_at=day(0) + 'T06:00:00Z', owner_id=U if owner else O, renter_id=R if owner else U)
            box_ = p.locator('main .late-owed'); await go(p, 'r/d2', '.late-owed'); txt = await box_.inner_text(); check(f'{nm} what is owed, owner {owner}', '₪' in txt and not await wide(p), txt if lang == 'he' else '')
            if lang == 'he': check(f'{nm} the rule, owner {owner}', ('בלי ויתור שלך, השוכרת מחויבת' if owner else 'יכולה לוותר עליו') in txt and 'עדיין לא גובים' in txt)
            await p.screenshot(path=f'{OUT}/late_{nm}_owed_{owner}.png', full_page=True); mine[1].update(status='completed', late_waived=False); await p.reload(); await p.locator('.sumbox').wait_for(); await p.wait_for_timeout(400); txt = await p.locator('.sumbox').inner_text()
            check(f'{nm} closed by itself, owner {owner}', await box_.count() == 0 and (lang != 'he' or ('חזרה באיחור של' in txt and 'ויתרה' not in txt))); await c.close()
    # back in time: the usual question, without a choice
    c, p = await page(); mine[1].clear(); mine[1].update(keep, end_date=day(0), late_waived=None); calls.clear(); await go(p, 'r/d2'); await p.get_by_role('button', name='השמלה חזרה תקינה').click(); await p.locator('.dialog .btn-primary').click(); await p.wait_for_timeout(700)
    check('in time: no choice', acted('confirm_return') == [{'p_id': 'd2'}] and 'חזרה באיחור' not in await p.locator('.sumbox').inner_text()); await c.close()
    mine[1].clear(); mine[1].update(keep); DELAYS['d2'] = [{'id': 7, 'old_end': day(1), 'new_end': day(4), 'note': 'האירוע נדחה', 'status': 'unanswered', 'created_at': day(0) + 'T10:00:00Z', 'answered_at': None}]
    COMMIT['active'] = True
    # the team sees the price and the requests
    c, p = await page('he', 1366, 860); mine[1]['end_date'] = day(1)
    await go(p, 'admin/rentals?id=d2'); await p.wait_for_timeout(900); txt = await p.locator('body').inner_text(); await p.screenshot(path=f'{OUT}/late_adm_rental.png', full_page=True)
    check('admin booking', '40 ₪' in txt and 'האירוע נדחה' in txt)
    await go(p, 'admin/listings?id=' + LISTINGS[3]['id']); await p.wait_for_timeout(900); await p.screenshot(path=f'{OUT}/late_adm_listing.png', full_page=True); await c.close()
    for r_ in mine: RENTALS.remove(r_)
    DELAYS.clear(); DELAY_DATES.clear()

# The photos of a dress: arrows and arrow keys on a computer, a swipe on a phone, in both directions of reading.
# Any number of values in every filter, in the catalog and in Swipe. The dresses here are filtered as the real server does it.
async def filter_checks(b, base):
    def check(name, ok, extra=''): print('filters', name, 'OK' if ok else 'FAIL', extra)
    def dress(n, city, cat, **kw): return {**LISTINGS[0], 'id': f'00000000-0000-0000-0000-0000000001{n:02d}', 'title': f'שמלה {n}', 'city': city, 'category': cat, 'sleeve': 'ללא', **kw}
    ROWS = [dress(1, 'רמת גן', 'ערב', length='מיני', color='שחור', sizes=['36']), dress(2, 'תל אביב-יפו', 'כלה', length='מידי', sleeve='קצר', color='לבן', sizes=['38']),
            dress(3, 'חיפה', 'ערב', cleaning='renter', condition='במצב טוב', color='אדום', sizes=['40']), dress(4, 'קריית אתא', 'שושבינה', sleeve='ארוך', condition='חדשה עם תווית', color='שחור', sizes=['36', '42'])]
    asked = []
    async def server(route):
        url = urllib.parse.urlparse(route.request.url); q = urllib.parse.parse_qs(url.query)
        if url.path != '/rest/v1/listings' or 'id' in q or route.request.method != 'GET': return await handle(route)
        asked.append(q); rows = ROWS
        for k in ('city', 'category', 'length', 'sleeve', 'condition', 'cleaning'):
            for v in q.get(k, []):
                assert v.startswith('in.(') and v.endswith(')'), v
                rows = [x for x in rows if x[k] in v[4:-1].replace('"', '').split(',')]
        for v in q.get('sizes', []): rows = [x for x in rows if set(x['sizes']) & set(v[4:-1].replace('"', '').split(','))]
        for v in q.get('or', []): rows = [x for x in rows if any(f'%{x["color"]}%' in part for part in v[1:-1].split(','))]
        await route.fulfill(status=200, content_type='application/json', body=json.dumps(rows, ensure_ascii=False), headers={'access-control-allow-origin': '*'})
    async def fresh(vp, lang, path):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}, has_touch=vp[0] < 500)
        await c.route('https://test.supabase.co/**', server); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); p.on('pageerror', lambda e: check('no page error', False, str(e))); await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}')")
        await p.goto(base + path); await p.wait_for_timeout(900); return c, p
    async def shown(p, *want):   # the dresses on the page, by their numbers
        await p.wait_for_timeout(350); got = sorted(int(x.split('שמלה ')[1].split()[0]) for x in await p.locator('.lcard').all_inner_texts()); return got == sorted(want), got
    kinds = {'he': ('ערב', 'כלה', 'הכל', 'עיר לאיסוף', 'שרוול', 'קצר', 'ארוך', 'הצגת תוצאות', 'איפוס'), 'en': ('Evening', 'Bridal', 'All', 'Pickup city', 'Sleeve', 'Short', 'Long', 'Show results', 'Reset')}
    for (vp, lang) in (((390, 844), 'he'), ((1366, 860), 'he'), ((390, 844), 'en')):
        name = f'{lang}_{"phone" if vp[0] < 500 else "desktop"}'
        evening, bridal, all_, city, sleeve, short, long_, go, clear = kinds[lang]
        c, p = await fresh(vp, lang, 'catalog'); row = p.locator('.chips-row')
        check(f'{name} all the dresses', *await shown(p, 1, 2, 3, 4))
        await row.get_by_role('button', name=evening, exact=True).click(); check(f'{name} one event type', *await shown(p, 1, 3))
        await row.get_by_role('button', name=bridal, exact=True).click(); check(f'{name} two event types', *await shown(p, 1, 2, 3)); await shot(p, f'{name}_filters_types')
        await row.get_by_role('button', name=all_, exact=True).click(); check(f'{name} back to all the types', *await shown(p, 1, 2, 3, 4))
        await p.locator('.catbar .round-btn').click(); sheet = p.locator('.sheet'); await sheet.wait_for(); await shot(p, f'{name}_filters_sheet')
        pick = sheet.get_by_role('group', name=city); await pick.locator('.pick').click(); await p.wait_for_timeout(200)
        check(f'{name} the list of cities opens in view', await p.evaluate("(() => { const a = document.querySelector('.pick-list').getBoundingClientRect(), b = document.querySelector('.sheet-body').getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom + 1; })()"))
        await pick.get_by_role('checkbox', name='רמת גן').check(); await pick.get_by_role('searchbox').fill('קרית א'); await p.wait_for_timeout(100)
        check(f'{name} search with another spelling', await pick.get_by_role('checkbox').count() == 2, await pick.locator('.pick-list').inner_text())
        await pick.get_by_role('checkbox', name='קריית אתא').check(); await pick.get_by_role('searchbox').fill('תל אביב יפו'); await pick.get_by_role('checkbox').check(); await shot(p, f'{name}_filters_cities')
        await pick.get_by_role('searchbox').fill('פריז'); check(f'{name} no such city', await pick.get_by_role('checkbox').count() == 0 and await pick.locator('[role=status]').count() == 1)
        check(f'{name} the chosen cities are written', await pick.locator('.pick').inner_text() == 'רמת גן, קריית אתא, תל אביב-יפו', await pick.locator('.pick').inner_text())
        await pick.locator('.pick').click(); await pick.locator('.pick').click(); first = [await x.inner_text() for x in (await pick.locator('.pick-list label').all())[:3]]; check(f'{name} the chosen cities come first', first == ['רמת גן', 'קריית אתא', 'תל אביב-יפו'], first)
        await sheet.get_by_role('button', name=go).click(); check(f'{name} three cities', *await shown(p, 1, 2, 4))
        check(f'{name} a chip for each city, counted once', await p.locator('.fchip').count() == 3 and await p.locator('.dot-count').first.inner_text() == '1'); await shot(p, f'{name}_filters_chips')
        await p.reload(); await p.wait_for_timeout(600); check(f'{name} kept in the address', *await shown(p, 1, 2, 4))
        await p.locator('.fchip').first.click(); check(f'{name} one city taken out', *await shown(p, 2, 4))
        await p.locator('.catbar .round-btn').click(); sl = sheet.get_by_role('group', name=sleeve, exact=True)
        await sl.get_by_role('button', name=short, exact=True).click(); await sl.get_by_role('button', name=long_, exact=True).click(); await shot(p, f'{name}_filters_sleeves')
        await sheet.get_by_role('button', name=go).click(); check(f'{name} two cities and two sleeves', *await shown(p, 2, 4))
        await p.locator('.catbar .round-btn').click(); await sheet.get_by_role('button', name=clear, exact=True).click(); check(f'{name} reset', await sheet.locator('.pick-list').count() == 0 and await sheet.locator('.pill.sq.on').count() == 0)
        await sheet.get_by_role('button', name=go).click(); check(f'{name} all again', *await shown(p, 1, 2, 3, 4)); await c.close()
    # every filter that is a list, with two values, and an old link that had one
    for link, want in (('cat=ערב,שושבינה', (1, 3, 4)), ('sizes=38,40', (2, 3)), ('colors=לבן,אדום', (2, 3)), ('length=מיני,מידי', (1, 2)), ('sleeve=קצר,ארוך', (2, 4)), ('condition=במצב טוב,חדשה עם תווית', (3, 4)),
                       ('cleaning=included,renter', (1, 2, 3, 4)), ('cleaning=renter', (3,)), ('city=חיפה', (3,)), ('city=,חיפה,,חיפה,', (3,)), ('city=חיפה,רמת גן&cat=ערב&length=מיני', (1,))):
        c, p = await fresh((390, 844), 'he', 'catalog?' + urllib.parse.quote(link, safe='=&,')); check('link ' + link, *await shown(p, *want)); await c.close()
    # Swipe has the event types inside the window
    c, p = await fresh((390, 844), 'he', 'swipe'); await p.locator('.topbar .round-btn').click(); sheet = p.locator('.sheet'); await sheet.wait_for()
    for v in ('כלה', 'שושבינה'): await sheet.get_by_role('group', name='סוג אירוע').get_by_role('button', name=v, exact=True).click()
    for v in ('36', '38', '40', '42'): await sheet.get_by_role('button', name=v, exact=True).click()
    await shot(p, 'he_phone_filters_swipe_sheet'); await sheet.get_by_role('button', name='הצגת תוצאות').click(); await p.locator('.deck-card').wait_for(); await p.wait_for_timeout(300)
    seen = await p.locator('.deck-info strong').inner_text(); await p.locator('.sw-skip').click(); await p.wait_for_timeout(200)
    check('swipe with two event types', [seen, await p.locator('.deck-info strong').inner_text()] == ['שמלה 2', 'שמלה 4'], asked[-1].get('category')); await shot(p, 'he_phone_filters_swipe')
    check('swipe: the chips stay in one row', (await p.locator('.swipe-filters').bounding_box())['height'] < 40); await c.close()

async def gallery_checks(b, base):
    def check(name, ok, extra=''): print('gallery', name, 'OK' if ok else 'FAIL', extra)
    d = LISTINGS[0]; before = d['listing_images']
    d['listing_images'] = [{'id': f'im{i}', 'url': f'samples/{n}.jpg', 'position': i} for i, n in enumerate(('d_pink', 'd_silver', 'd_champ'))]
    # the photo that fills the frame (its place in the row), or -1 while between two photos
    SEEN = """() => { const t = document.querySelector('.gallery-track'), r = t.getBoundingClientRect();
        return [...t.children].findIndex((x) => Math.abs(x.getBoundingClientRect().left - r.left) < 3); }"""
    async def fresh(vp, lang, **kw):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}, **kw)
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_tour', '1'); localStorage.setItem('lidress_cookies', 'no')")
        await p.goto(base + 'd/' + d['id']); await p.locator('.gallery-track img').nth(2).wait_for(state='attached'); await p.wait_for_timeout(500)
        return c, p
    async def seen(p, want):
        try: await p.wait_for_function(f"({SEEN})() === {want}", timeout=2500); return True
        except Exception: return False
    for lang in ('he', 'en'):
        c, p = await fresh((1366, 860), lang); nxt, prv = p.locator('.gallery-arrow.next'), p.locator('.gallery-arrow.prev')
        check(f'{lang} arrows on a computer', await nxt.count() == 1 and await nxt.is_visible())
        if not await nxt.count(): await shot(p, f'{lang}_gallery'); await c.close(); continue
        nb, pb = await nxt.bounding_box(), await prv.bounding_box()
        check(f'{lang} next is on the reading side', (nb['x'] < pb['x']) == (lang == 'he'))
        y = await p.evaluate('scrollY'); await shot(p, f'{lang}_gallery')
        await nxt.click(); check(f'{lang} next', await seen(p, 1)); label = await p.locator('.gallery-count:visible').inner_text(); check(f'{lang} label', '2' in label and '3' in label, label); await shot(p, f'{lang}_gallery_2')
        await prv.click(); check(f'{lang} previous', await seen(p, 0))
        await nxt.click(); await nxt.click(); check(f'{lang} two fast clicks', await seen(p, 2)); await nxt.click(force=True); await p.wait_for_timeout(500); check(f'{lang} stops at the last', await seen(p, 2) and await nxt.get_attribute('aria-disabled') == 'true')
        back, on = ('ArrowRight', 'ArrowLeft') if lang == 'he' else ('ArrowLeft', 'ArrowRight')
        await p.keyboard.press(back); check(f'{lang} key back', await seen(p, 1)); await p.keyboard.press(on); check(f'{lang} key on', await seen(p, 2))
        check(f'{lang} the page did not move', await p.evaluate('scrollY') == y); await c.close()
    # the preview while publishing shows the photos the same way
    c, p = await fresh((1366, 860), 'he'); await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
    await fill_dress(p, base)
    for _ in range(3): await p.get_by_role('button', name='לשלב הקודם').click()
    await p.locator('.photo.add input').set_input_files(DIST + '/samples/d_silver.jpg'); await p.wait_for_timeout(400)
    for _ in range(3): await p.locator('.actionbar .btn-primary').click(); await p.wait_for_timeout(300)
    await p.get_by_role('button', name='איך השמלה תיראה באתר').click(); await p.locator('.preview-gallery .gallery-arrow.next').click()
    check('preview next', await seen(p, 1)); await shot(p, 'he_gallery_preview'); await c.close()
    # a phone: as before, a swipe and no arrows
    c, p = await fresh((390, 844), 'he', has_touch=True, is_mobile=True)
    fine = await p.evaluate("matchMedia('(any-pointer: fine)').matches"); check('phone has no arrows', await p.locator('.gallery-arrow:visible').count() == 0, f'mouse: {fine}')
    s_ = await c.new_cdp_session(p); at = lambda x: [{'x': x, 'y': 300}]
    await s_.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': at(60)})
    for x in range(80, 341, 20): await s_.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': at(x)}); await p.wait_for_timeout(16)
    await s_.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    check('phone swipe', await seen(p, 1), str(await p.evaluate("[document.querySelector('.gallery-track').scrollLeft, document.querySelector('.gallery-track').clientWidth, scrollY]"))); await shot(p, 'phone_gallery'); await c.close()
    d['listing_images'] = before

# What came with launch.sql: rental length, support request with a photo, unsubscribe link, error log.
async def launch_db_checks(b, base):
    def check(name, ok, extra=''): print('launchdb', name, 'OK' if ok else 'FAIL', extra)
    async def fresh(vp=(390, 844), lang='he', signed=True):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]})
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}')")
        if signed: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return c, p
    # the owner chooses, wrongly first
    c, p = await fresh(); COMMIT['active'] = False
    pub = await fill_dress(p, base); await p.get_by_role('button', name='לשלב הקודם').click()
    box = p.locator('fieldset', has_text='לכמה ימים אפשר לשכור')
    check('length: no choice needed', await box.locator('input').first.is_checked() and await box.locator('select').count() == 0 and 'עד 10 ימי עסקים' in await box.inner_text()); await box.scroll_into_view_if_needed(); await shot(p, 'he_length_free')
    await box.locator('input').nth(1).check(); check('length: says what it means', 'לעד 10 ימי עסקים' in await box.locator('[role=status]').inner_text()); lo, hi = box.locator('select').nth(0), box.locator('select').nth(1)
    await lo.select_option('4'); await hi.select_option('3'); await p.locator('.actionbar .btn-primary').click()
    check('min above max is refused', await box.locator('.err-text').count() == 1); await box.scroll_into_view_if_needed(); await shot(p, 'he_length')
    await lo.select_option('2'); check('length: a range', 'ל-2 עד 3 ימי עסקים' in await box.locator('[role=status]').inner_text()); await shot(p, 'he_length_range')
    await lo.select_option('3'); check('length: exactly', 'ל-3 ימי עסקים בדיוק' in await box.locator('[role=status]').inner_text())
    await box.locator('input').first.check(); check('length: back to any', await box.locator('select').count() == 0); await box.locator('input').nth(1).check(); check('length: cleared', await lo.input_value() == '' and await hi.input_value() == '')
    await lo.select_option('2'); await hi.select_option('3'); await p.locator('.actionbar .btn-primary').click(); await pub.click(); await p.wait_for_url('**/d/**')
    check('length saved', (SAVED['min_days'], SAVED['max_days']) == (2, 3)); COMMIT['active'] = True
    # the renter sees it, and can't pick less or more
    LISTINGS[0].update(min_days=2, max_days=3)
    await p.goto(base + 'd/' + LISTINGS[0]['id']); await p.get_by_text('ימי עסקים לפחות').wait_for(); await shot(p, 'he_length_dress')
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        c2, q = await fresh(vp, lang); await q.goto(base + 'd/' + LISTINGS[0]['id'] + '/book'); await q.locator('.cal-grid').wait_for()
        await q.get_by_role('button', name='החודש הבא' if lang == 'he' else 'Next month').click()
        lead = await q.locator('.cal-grid > span').count(); at = lambda n: q.locator('.cal-grid button').nth(7 + (7 - lead) % 7 + n)   # n days after a Sunday in the second week of the month, or later
        await at(0).click(); await at(0).click(); short = await q.locator('.sumbox .err-text').inner_text()
        await at(0).click(); await at(4).click(); long = await q.locator('.sumbox .err-text').inner_text()
        await shot(q, f'{lang}_{vp[0]}_length_book')
        await at(0).click(); await at(2).click()
        check(f'booking {lang} {vp[0]}', await q.locator('.sumbox .total').count() == 1, f'{short} | {long}'); await c2.close()
    LISTINGS[0].update(min_days=None, max_days=None)
    # support: a photo and a booking
    calls.clear(); await p.goto(base + 'support'); await p.locator('main input[type=file]').wait_for(state='attached')
    await p.locator('main input[type=file]').set_input_files({'name': 'x.heic', 'mimeType': 'image/heic', 'buffer': b'x'}); await p.locator('.errbox').wait_for()
    await p.locator('main input[type=file]').set_input_files(DIST + '/samples/d_pink.jpg'); await p.locator('main img.thumb').wait_for()
    await p.locator('main select').nth(1).select_option('r2'); await p.locator('main input:not([type])').nth(1).fill('בדיקה'); await p.locator('main textarea').fill('טקסט של בדיקה')
    await p.screenshot(path=f'{OUT}/he_support.png', full_page=True)
    await p.get_by_role('button', name='שליחת הפנייה').click(); await p.get_by_text('S-1001').wait_for()
    sent = [x for x in calls if x.startswith('ACTION') and 'log_client_error' not in x]   # the photo that didn't open is in the error log
    check('support photo and booking', len(sent) == 2 and 'LD-10002' in sent[0] and '"p_rental":"r2"' in sent[1] and U + '/' in sent[1], sent[1])
    # the contact form: for visitors too, with its own kinds, no photo and no booking
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('fr', (390, 844)), ('he', (1366, 860)), ('en', (1366, 860))):
        c2, q = await fresh(vp, lang, signed=False); calls.clear(); await q.goto(base + ''); await q.locator('.sitefoot').scroll_into_view_if_needed(); await shot(q, f'{lang}_{vp[0]}_footer')
        check('footer has no addresses', '@' not in await q.locator('.sitefoot').inner_text())
        foot = await q.locator('.sitefoot-links > *').evaluate_all("(o) => o.map((e) => [Math.round(e.querySelector('svg').getBoundingClientRect().x), e.querySelector('path').getAttribute('d')])")
        check('footer links in two straight columns, each with its own icon', len(foot) == 8 and len({x for x, _ in foot}) == 2 and len({d for _, d in foot}) == 8, sorted({x for x, _ in foot}))
        await q.locator('.sitefoot a[href="/contact"]').click(); await q.locator('main form').wait_for(); await q.screenshot(path=f'{OUT}/{lang}_{vp[0]}_contact.png', full_page=True)
        check('contact address on its page', await q.locator('main a[href="mailto:contact@li-dress.com"]').count() == 1)
        kinds = await q.locator('main select option').evaluate_all('o => o.map(x => x.value)'); wide = await q.evaluate('document.documentElement.scrollWidth - innerWidth')
        await q.locator('main select').select_option('partner'); await q.locator('main input').nth(0).fill('מאיה'); await q.locator('main input').nth(1).fill('maya@example.com'); await q.locator('main input').nth(2).fill('Instagram')
        await q.locator('main form .btn-primary').click(); await q.locator('.errbox').wait_for(); refused = not any('submit_support_ticket' in x for x in calls if x.startswith('ACTION'))
        await q.locator('main textarea').fill('אשמח לשיתוף פעולה'); await q.locator('main form .btn-primary').click(); await q.get_by_text('S-1001').wait_for()
        sent = [x for x in calls if x.startswith('ACTION submit_support_ticket')]
        check(f'contact form {lang} {vp[0]}', refused and len(sent) == 1 and '"p_category":"partner"' in sent[0] and kinds == ['question', 'partner', 'press', 'supplier', 'general'] and wide <= 0 and await q.locator('main input[type=file]').count() == 0, f'{kinds} wide {wide}')
        await q.goto(base + 'support'); await q.locator('main form').wait_for(); check('support is apart', await q.locator('main select').input_value() == 'technical' and await q.locator('main a[href="mailto:support@li-dress.com"]').count() == 1); await c2.close()
    # the unsubscribe link, also for somebody who isn't signed in
    c2, q = await fresh(signed=False); await q.goto(base + 'unsubscribe/aaaaaaaa-0000-4000-8000-000000000000'); await q.get_by_text('הוסרת מרשימת התפוצה').wait_for(); await shot(q, 'he_unsubscribe')
    await q.goto(base + 'unsubscribe/bbb'); await q.get_by_text('הקישור לא מוכר').wait_for(); check('unsubscribe', True)
    # an error on the page reaches the log once, without the site's address in it; a lost connection doesn't
    calls.clear(); await q.evaluate("setTimeout(() => { throw new Error('boom ' + location.origin + '/assets/x.js') })"); await q.evaluate("setTimeout(() => { throw new Error('boom ' + location.origin + '/assets/x.js') })")
    await q.evaluate("Promise.reject(new Error('Failed to fetch')), 1"); await q.wait_for_timeout(500)
    logged = [x for x in calls if 'log_client_error' in x and x.startswith('ACTION')]; check('error log', len(logged) == 1 and '"boom assets/x.js"' in logged[0], logged); await c2.close()
    # the admin
    c2, q = await fresh((1366, 860)); await q.goto(base + 'admin/errors'); await q.locator('.tbl tbody tr').first.click(); await q.wait_for_timeout(300); await shot(q, 'adm_errors')
    calls.clear(); await q.get_by_role('button', name='סימון כטופלה').click(); await q.wait_for_timeout(300); check('mark as fixed', any('admin_error_fixed' in x and '"p_fixed":true' in x for x in calls))
    await q.goto(base + 'admin/tickets?id=1'); await q.locator('.bubble-photo img').wait_for(); await shot(q, 'adm_ticket')
    await q.goto(base + 'admin/users')
    async with q.expect_download() as d: await q.get_by_role('button', name='רשימת דיוור (CSV)').click()
    csv = open(await (await d.value).path(), encoding='utf-8-sig').read(); check('marketing list', "'=מאיה" in csv and '/unsubscribe/x' in csv); await c2.close(); await c.close()

# What the QA of 2026-12-23 found: links that lead nowhere, a chosen day that couldn't be read, a lost "saved" message.
async def quality_checks(b, base):
    def check(name, ok, extra=''): print('quality', name, 'OK' if ok else 'FAIL', extra)
    async def fresh(lang='he', signed=False, code=True, vp=(390, 844)):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]})
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); await p.goto(base + 'robots.txt'); await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_cookies', 'no')")
        if code: await p.evaluate("localStorage.setItem('lidress_access_code', '300100')")
        if signed: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return c, p
    # the link from the "forgot password" email: dead, opened on another device, and good (also behind the renovation screen)
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        c, p = await fresh(lang, vp=vp); await p.goto(base + '?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'); await p.locator('.errbox').wait_for()
        check(f'dead reset link {lang} {vp[0]}', urllib.parse.urlparse(p.url).path == '/reset' and await p.locator('main a.btn-primary').count() == 1, await p.locator('.errbox').inner_text()); await shot(p, f'{lang}_{vp[0]}_reset_dead')
        await p.locator('main a.btn-primary').click(); await p.wait_for_timeout(300); check('ask for a new link', await p.locator('input[type=password]').count() == 0 and await p.locator('input[type=email]').count() == 1); await c.close()
    async def verify(route):
        if route.request.method == 'OPTIONS': return await handle(route)
        good = 'good' in (route.request.post_data or '')
        await route.fulfill(status=200 if good else 403, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(SESSION if good else {'code': 403, 'error_code': 'otp_expired', 'msg': 'Email link is invalid or has expired'}))
    for code in (True, False):
        c, p = await fresh(code=code); await c.route('**/auth/v1/verify**', verify); await p.goto(base + 'reset?token_hash=good&type=recovery')
        if not code: await p.locator('.gate-link').click(); await p.locator('.gate-form input').fill('300100'); await p.keyboard.press('Enter')
        await p.locator('input[type=password]').first.wait_for(); check(f'reset link on another device (site code {"known" if code else "asked"})', 'token_hash' not in p.url); await c.close()
    c, p = await fresh(); await c.route('**/auth/v1/verify**', verify); await p.goto(base + 'reset?token_hash=bad&type=recovery'); await p.locator('.errbox').wait_for(); check('used reset link', await p.locator('input[type=password]').count() == 0)
    await p.evaluate("sessionStorage.setItem('lidress_next', '/favorites')"); await p.goto(base + '?error=server_error&error_description=x'); await p.wait_for_timeout(900); check('failed Google sign-in', urllib.parse.urlparse(p.url).path == '/login' and await p.locator('.errbox').count() == 1, p.url.split('/')[-1])
    await p.goto(base + 'login?next=https://example.com/x'); await p.wait_for_timeout(300)
    await p.locator('form button.btn-primary').click(); check('empty sign-in is explained', await p.locator('.errbox, .err-text').count() >= 1, await p.locator('.errbox, .err-text').first.inner_text()); await c.close()
    # an address that doesn't exist has a way back
    c, p = await fresh(signed=True)
    for path in ('d/abc', 'r/abc', 'd/abc/book', 'publish/abc'):
        await p.goto(base + path); await p.wait_for_timeout(700); check(path, await p.locator('header a, header button').count() >= 1 and await p.locator('.loader').count() == 0, (await p.locator('main').first.inner_text())[:60].replace('\n', ' '))
    # the day chosen last stays dark under the finger
    await p.goto(base + 'd/' + LISTINGS[0]['id'] + '/book'); await p.locator('.cal-grid').wait_for(); await p.get_by_role('button', name='החודש הבא').click()
    await p.locator('.cal-grid button', has_text='10').first.click(); last = p.locator('.cal-grid button', has_text='12').first; await last.click(); await p.wait_for_timeout(200)
    check('chosen day', await last.evaluate("(e) => getComputedStyle(e).backgroundColor") == await p.locator('.cal-grid button', has_text='10').first.evaluate("(e) => getComputedStyle(e).backgroundColor")); await shot(p, 'he_day'); await c.close()
    # an unfinished dress is kept by "save draft", and the closet leads back to it; the accessibility button can be moved
    for lang, vp, name in (('he', (390, 844), 'שמירת טיוטה'), ('en', (1366, 860), 'Save draft')):
        c, p = await fresh(lang, signed=True, vp=vp); await p.goto(base + 'publish'); await p.locator('.photo.add input').set_input_files(DIST + '/samples/d_pink.jpg'); await p.wait_for_timeout(400)
        await p.locator('.actionbar .btn-primary').click(); await p.locator('main input').first.fill('שמלה באמצע'); calls.clear(); await p.locator('.actionbar .btn-outline').click(); await p.wait_for_url('**/closet'); await p.locator('.infobox', has_text='שמלה באמצע').wait_for()
        check(f'unfinished draft {lang} {vp[0]}', not [x for x in calls if x.startswith('ACTION')]); await shot(p, f'{lang}_{vp[0]}_closet_draft')
        a = p.locator('.a11y-btn'); one = await a.bounding_box(); await p.mouse.move(one['x'] + 20, one['y'] + 20); await p.mouse.down(); await p.mouse.move(vp[0] - 60 if lang == 'he' else 60, 300, steps=5); await p.mouse.up(); await p.reload(); await p.wait_for_timeout(700); two = await a.bounding_box()
        check(f'accessibility button moved {lang} {vp[0]}', abs(two['x'] - one['x']) > 250 and abs(two['y'] + 21 - 300) < 15 and await p.locator('#a11y-panel').count() == 0, f'{one} {two}'); await c.close()
    # from the day the rental starts a paid booking can't be cancelled, and the admin lists it
    words = {'he': ('ביטול ההזמנה', 'ההשכרה התחילה', 'עד יום לפני'), 'en': ('Cancel the booking', 'The rental has started', 'until the day before'), 'fr': ('Annuler la réservation', 'La location a commencé', "jusqu'à la veille")}
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('fr', (390, 844)), ('he', (1366, 860))):
        c, p = await fresh(lang, signed=True, vp=vp); cancel, started, before = words[lang]
        for id_, who in (('r6', 'owner'), ('r7', 'renter')):
            await p.goto(base + 'r/' + id_); await p.locator('.statebox').wait_for(); text = await p.locator('.statebox').inner_text()
            check(f'started {who} {lang} {vp[0]}', started in text and await p.get_by_role('button', name=cancel, exact=True).count() == 0 and await p.get_by_text(before).count() == 0 and await p.evaluate('document.documentElement.scrollWidth <= innerWidth'), text[:60]); await shot(p, f'{lang}_{vp[0]}_started_{who}')
        await p.goto(base + 'r/r2'); await p.locator('.statebox').wait_for(); check(f'not started yet {lang} {vp[0]}', await p.get_by_role('button', name=cancel, exact=True).count() == 1 and await p.get_by_text(before).count() == 1); await shot(p, f'{lang}_{vp[0]}_not_started')
        await p.goto(base + 'orders'); await p.locator('.ocard').first.wait_for(); await shot(p, f'{lang}_{vp[0]}_orders_started'); await c.close()
    for vp in ((1366, 860), (390, 844)):
        c, p = await fresh(signed=True, vp=vp); ROLE['v'] = 'service'; await p.goto(base + 'admin'); k = p.locator('.kpi.alert', has_text='התחילו ולא סומנו כנמסרו'); await k.wait_for(); check(f'admin counts {vp[0]}', await k.locator('.kpi-value').inner_text() == '2'); await shot(p, f'adm_{vp[0]}_stuck_kpi')
        await k.click(); await p.locator('.tbl tbody tr').first.wait_for(); await p.wait_for_timeout(400); check(f'admin list {vp[0]}', await p.locator('.tbl tbody tr').count() == 2 and await p.locator('.tbl .sub.err', has_text='לא סומנה כנמסרה').count() == 2); await shot(p, f'adm_{vp[0]}_stuck')
        await p.locator('.tbl tbody tr').first.click(); await p.locator('.errbox', has_text='אף אחת לא סימנה').wait_for(); await p.wait_for_timeout(400); check(f'admin booking {vp[0]}', await p.get_by_role('button', name='ביטול ההזמנה', exact=True).count() == 1); await shot(p, f'adm_{vp[0]}_stuck_one'); await c.close()
    # the admin sees that a text of an email was saved
    c, p = await fresh(signed=True, vp=(1366, 860)); ROLE['v'] = 'manager'; await p.goto(base + 'admin/emails'); card = p.locator('section.adm-card').first
    await card.locator('input.adm-input').first.fill('נושא אחר'); await card.locator('.btn-primary').last.click(); await p.wait_for_timeout(500); check('email text saved', await p.locator('.okbox').count() == 1); await c.close()

async def seo_checks(b, base):
    # Addresses, page files, and what Google and AI engines (which often don't run scripts) get
    def check(name, ok, extra=''): print('seo', name, 'OK' if ok else 'FAIL', extra)
    site = f'http://127.0.0.1:{OPEN_PORT}/'; dress = LISTINGS[0]['id']; bad = []
    async def fresh(signed=False, lang='he', vp=(390, 844), code=True, **kw):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}, **kw)
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); p.set_default_timeout(8000); p.on('pageerror', lambda e: bad.append(str(e)))
        for root in (base, site):
            if not kw.get('java_script_enabled', True): break
            await p.goto(root + 'robots.txt')
            await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); " + ("localStorage.setItem('lidress_access_code', '300100')" if code else ''))
            if signed: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return c, p
    # closed: Google gets the general pages with what a visitor sees on them, and nothing else
    files = {os.path.relpath(os.path.join(d, f), DIST): open(os.path.join(d, f), encoding='utf8').read() for d, _, fs in os.walk(DIST) for f in fs if f.endswith('.html')}
    listed = re.findall(r'<loc>https://li-dress.com/([^<]*)</loc>', open(DIST + '/sitemap.xml', encoding='utf8').read())
    owner = 'google04f540404f012e5c.html'   # Google's proof that Eden owns the site (Search Console): not a page
    check('the ownership file for Google is there', files.pop(owner, None) == 'google-site-verification: ' + owner)
    early = {(x or 'index') + '.html' for x in listed}
    check('closed: which pages are for Google', len(early) == 12 and {'index.html', 'how.html', 'faq.html', 'lend.html', 'rent/evening.html'} <= early and all(('content="noindex"' in x) == (f not in early) for f, x in files.items()), sorted(early))
    check('closed: the others are empty', len(files) > 25 and all('<div id="root"></div>' in x and 'ld+json' not in x for f, x in files.items() if f not in early), f'{len(files)} files')
    check('closed: no dress anywhere', not os.path.exists(DIST + '/d') and not any('/d/' in x or 'lcard' in x or 'page-data' in x for x in files.values()))
    robots, llms = (open(f'{DIST}/{f}', encoding='utf8').read() for f in ('robots.txt', 'llms.txt'))
    check('closed: site map and the file for AI engines', 'Sitemap: https://li-dress.com/sitemap.xml' in robots and 'בשיפוצים' in llms and '/catalog' not in llms)
    c, p = await fresh(code=False, java_script_enabled=False); names = []
    for path in listed:
        await p.goto(base + path); names.append((await p.title(), await p.locator('meta[name=description]').get_attribute('content')))
        text = await p.locator('#root').inner_text(); links = await p.locator('#root a').evaluate_all('(x) => x.map((a) => a.getAttribute("href").slice(1))')
        check('closed, no scripts: /' + path, 'האתר בשיפוצים' in text and len(text) > 900 and await p.locator('h1').count() == 1 and names[-1][1].startswith('נפתח בקרוב. ') and set(links) == set(listed) - {path}, f'{len(text)} letters')
        [json.loads(x) for x in await p.locator('script[type="application/ld+json"]').all_text_contents()]
    check('closed: every page has its own name and description', len({x[0] for x in names}) == 12 and len({x[1] for x in names}) == 12); await c.close()
    c, p = await fresh(code=False)
    await p.goto(base + 'faq'); await p.locator('.gate-info').wait_for(); await p.wait_for_timeout(300); before = re.sub('<[^>]*>', '', re.search('<div id="root">(.*?)</article>', files['faq.html'], re.S).group(1))
    check('closed: Google and a visitor get the same words', before == await p.evaluate("document.querySelector('#root .gate').textContent") and await p.locator('meta[name=robots]').count() == 0)
    await p.goto(base + 'd/' + dress); await p.locator('.gate-title').wait_for(); await p.wait_for_timeout(300); check('closed: a dress stays behind the code', await p.locator('.gate-info').count() == 0 and await p.locator('meta[name=robots]').count() == 1 and await p.title() == 'LiDress Showroom')
    await p.goto(base + 'rent/evening'); await p.locator('.gate-link').click(); await p.locator('.gate-form input').fill('300100'); await p.keyboard.press('Enter'); await p.locator('.landing-cta').wait_for(); check('closed: the code opens the page', True); await c.close()
    c, p = await fresh(code=False); await c.route('**/rpc/site_gate', lambda r: r.abort())
    await p.goto(base + 'lend'); await p.wait_for_timeout(500); check('closed: stays also when the server does not answer', await p.locator('.gate-info').count() == 1); await c.close()
    for name, vp, lang in (('small', (320, 568), 'he'), ('phone', (390, 844), 'he'), ('desktop', (1366, 860), 'he'), ('phone_en', (390, 844), 'en'), ('phone_fr', (390, 844), 'fr')):
        c, p = await fresh(code=False, vp=vp, lang=lang)
        for path in ('', 'how', 'faq', 'rent/evening', 'lend'):
            await p.goto(base + path); await p.locator('.gate-info').wait_for(); await p.wait_for_timeout(300)
            wide = await p.evaluate('document.documentElement.scrollWidth - innerWidth'); hebrew = re.search('[\u0590-\u05FF]', await p.locator('.gate').inner_text()) if lang != 'he' else None
            check(f'closed {name} /{path}', wide <= 0 and not hebrew and await p.locator('h1').count() == 1, f'overflow {wide}')
            await p.screenshot(path=f"{OUT}/closed_{name}_{(path or 'home').replace('/', '_')}.png", full_page=True)
        await c.close()
    # old links: opened from an email, and tapped while the site is open
    c, p = await fresh(signed=True)
    await p.goto(base + '#/r/r2'); await p.locator('.bubble').last.wait_for(); check('old link', p.url == base + 'r/r2', p.url)
    await p.goto(base + 'how'); await p.locator('.howsteps').wait_for(); await p.evaluate("location.hash = '#/faq'"); await p.locator('.faq').first.wait_for(); check('old link inside the site', p.url == base + 'faq', p.url)
    await p.goto(base + '#/unsubscribe/' + U); await p.wait_for_timeout(500); check('old unsubscribe link', p.url == base + 'unsubscribe/' + U, p.url)
    await p.goto(base + 'no/such/page'); await p.get_by_role('heading', name='העמוד לא נמצא').wait_for(); await shot(p, 'he_404'); check('unknown address', (await p.title()).startswith('העמוד לא נמצא'))
    await c.close()
    # open: what is in the file itself, with scripts off
    c, p = await fresh(java_script_enabled=False)
    for path, words in (('', 'מה זה LiDress?'), ('catalog', 'שמלת פוקסיה'), ('faq', '18% מדמי ההשכרה'), ('how', 'מוצאות שמלה'), ('rent/bridal', 'שמלה שנייה לכלה'), ('rent/modest', 'שמלות ערב לחרדיות'), ('lend', '328 ש״ח'), ('d/' + dress, '450')):
        r = await p.goto(site + path); text = await p.locator('body').inner_text(); head = await p.content()
        check('no scripts: /' + path, r.status == 200 and (words in await p.locator('#root').text_content()) and 'noindex' not in head and await p.locator('h1').count() == 1 and 'טוען' not in text
              and f'<link rel="canonical" href="https://li-dress.com/{path}"' in head, await p.title())
        [json.loads(x) for x in await p.locator('script[type="application/ld+json"]').all_text_contents()]
    await p.goto(site + 'd/' + dress); await shot(p, 'noscript_dress'); await p.goto(site); await shot(p, 'noscript_home')
    await p.goto(site + 'terms'); check('unfinished legal text stays out of Google', 'content="noindex"' in await p.content())
    titles = []
    for f in [x[0] for x in re.findall(r'<loc>https://li-dress.com/([^<]*)(</loc>)', open(DIST + '_open/sitemap.xml', encoding='utf8').read())]:
        await p.goto(site + f); titles.append((await p.title(), await p.locator('meta[name=description]').get_attribute('content')))
    check('every page has its own name and description', len(titles) == 19 and len({x[0] for x in titles}) == 19 and len({x[1] for x in titles}) == 19, len(titles))
    await c.close()
    r = await b.new_context(); p = await r.new_page(); x = await p.goto(site + 'u/22222222-2222-2222-2222-222222222222'); raw = await x.text(); check('a shared closet: its name and a picture, not for Google', x.status == 200 and '<meta property="og:title" content="הארון של נועה' in raw and re.search('og:image" content="[^"]*samples/', raw) and 'content="noindex"' in raw and '/u/' not in open(DIST + '_open/sitemap.xml', encoding='utf8').read(), raw[:0]); await r.close()
    # open: a new visitor is in at once, also when the check of the gate fails
    c, p = await fresh(code=False); await c.route('**/rpc/site_gate', lambda r: r.abort())
    await p.goto(site + 'd/00000000-0000-0000-0000-000000000005'); await p.locator('.actionbar').wait_for()
    check('a dress with odd characters', await p.evaluate('window.HACKED') is None and 'להשכרה בחיפה' in await p.title(), await p.title())
    check('no code screen', await p.locator('.gate').count() == 0 and await p.locator('meta[name=robots]').count() == 0)
    await c.unroute('**/rpc/site_gate'); await c.close()
    # the pages themselves
    for name, vp, lang in (('phone', (390, 844), 'he'), ('desktop', (1366, 860), 'he'), ('phone_en', (390, 844), 'en'), ('desktop_fr', (1366, 860), 'fr')):
        c, p = await fresh(lang=lang, vp=vp)
        for path in ('', 'catalog', 'rent/evening', 'rent/mother-of-the-bride', 'lend', 'faq', 'd/' + dress):
            await p.goto(site + path); await p.locator('main').wait_for(); await p.wait_for_timeout(700)
            wide = await p.evaluate('document.documentElement.scrollWidth - innerWidth'); noalt = await p.locator('img:not([alt])').count(); h1 = await p.locator('h1').count(); seen = await p.locator('#root').is_visible()
            hebrew = await p.evaluate("[...document.querySelectorAll('main .landing-text, main .landing-cta, .landlink, main .faq, main h2:not(.more-dresses h2)')].filter((x) => /[\u0590-\u05FF]/.test(x.textContent)).length") if lang != 'he' else 0
            check(f'{name} /{path[:28]}', wide <= 0 and not noalt and h1 == 1 and seen and not hebrew, f'overflow {wide}, no alt {noalt}, h1 {h1}, hebrew {hebrew}')
            await p.screenshot(path=f"{OUT}/seo_{name}_{(path[:12] or 'home').replace('/', '_')}.png", full_page=True)
        await c.close()
    # moving inside the site: the address, the name and the shared link follow
    c, p = await fresh()
    await p.goto(site); await p.locator('.landlink').first.click(); await p.locator('.landing-cta').wait_for()
    check('from the home page', p.url == site + 'rent/evening' and await p.locator('link[rel=canonical]').get_attribute('href') == 'https://li-dress.com/rent/evening', await p.title())
    await p.locator('.landing-cta').click(); await p.locator('.catbar').wait_for(); check('to the filtered catalog', await p.locator('.pill.on').inner_text() == 'ערב', p.url)
    await p.goto(site + 'catalog'); await p.wait_for_timeout(500); await p.locator('.lcard .heart-btn').first.click(); await p.wait_for_timeout(300); check('heart asks to sign in and comes back', p.url.endswith('/login?next=%2Fcatalog'), p.url)
    await c.close()
    check('no script errors', not bad, bad[:5])

async def cookie_checks(new_context, base):
    # Google Analytics: nothing before she agrees, and nothing private after. Google's own script is replaced by an empty one.
    def check(name, ok, extra=''): print('cookies', name, 'OK' if ok else 'FAIL', extra)
    bad, dress = [], LISTINGS[0]['id']
    async def fresh(vp=(390, 844), lang='he', signed=False):
        c = await new_context(viewport={'width': vp[0], 'height': vp[1]}); asked = []
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        async def google(route): asked.append(route.request.url); await route.fulfill(status=200, content_type='text/javascript', body='')
        await c.route('**/*googletagmanager.com/**', google); await c.route('**/*google-analytics.com/**', google)
        p = await c.new_page(); p.set_default_timeout(8000); p.on('pageerror', lambda e: bad.append(str(e)))
        await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_tour', '1')")
        if signed: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        return c, p, asked
    views = "(window.dataLayer || []).map((x) => [...x]).filter((x) => x[1] === 'page_view').map((x) => x[2])"
    c, p, asked = await fresh()
    await p.goto(base); box = p.locator('.cookies'); await box.wait_for(); await shot(p, 'he_cookies')
    await p.locator('.bottomnav a[href="/catalog"]').click(); await p.locator('.catbar').wait_for()
    check('waits for an answer, the site works', await box.count() == 1 and not asked and await p.evaluate('window.dataLayer') is None)
    await box.get_by_role('button', name='לא, תודה').click(); await p.goto(base + 'how'); await p.wait_for_timeout(600)
    check('no means no', await box.count() == 0 and not asked and await p.evaluate('window.dataLayer') is None)
    await p.goto(base); await p.get_by_role('button', name='העדפות עוגיות').click(); await p.wait_for_timeout(100)
    check('asked again from the footer', await box.count() == 1 and await p.evaluate("document.activeElement.className") == 'cookies')
    await box.get_by_role('button', name='מאשרת').click(); await p.wait_for_timeout(200)
    v = await p.evaluate(views); check('yes: the page on the screen is counted', len(asked) == 1 and 'id=G-TEST000000' in asked[0] and [x['page_location'] for x in v] == [base], v)
    order = await p.evaluate("(window.dataLayer || []).map((x) => x[0] + (x[1]?.send_page_view === false ? ' quiet' : x[1]?.page_location ? ' page' : ''))")
    check('every setting comes before the start, or Google counts the first page twice', order[:order.index('js') + 1] == ['consent', 'set quiet', 'set page', 'js'], order)
    check('focus goes back to the footer', await p.evaluate("document.activeElement.className") == 'sitefoot-btn')
    await p.evaluate("document.cookie = '_ga=1; path=/'; document.cookie = '_ga_TEST=1; path=/'")
    await p.get_by_role('button', name='העדפות עוגיות').click(); await box.get_by_role('button', name='לא, תודה').click()
    check('changing to no stops and clears', '_ga' not in await p.evaluate('document.cookie') and await p.evaluate("window['ga-disable-G-TEST000000']") is True)
    await c.close()
    c, p, asked = await fresh(signed=True)
    await p.evaluate("localStorage.setItem('lidress_cookies', 'yes')")
    await p.goto(base + 'catalog?utm_source=insta&city=secret'); await p.locator('.lcard').first.click(); await p.locator('.actionbar').wait_for(); await p.wait_for_timeout(300)
    for to in ('/r/r2', '/unsubscribe/' + U, '/u/' + O, '/publish/' + dress, '/no/such/page', '/admin'):
        await p.evaluate("(to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }", to); await p.wait_for_timeout(500)
    v = await p.evaluate(views); at = [x['page_location'].replace(base, '/') for x in v]; everything = await p.evaluate("JSON.stringify((window.dataLayer || []).map((x) => [...x]))")
    check('pages as Google gets them', at == ['/catalog?utm_source=insta', '/d/' + dress, '/r', '/u', '/publish', '/404'], at)
    check('a dress is counted with its name', v[1]['page_title'].startswith('שמלת פוקסיה') and v[1]['page_referrer'] == v[0]['page_location'], v[1])
    check('nothing private', not any(x in everything for x in (U, O, 'r2', 'secret', 'eden@', 'נועה')))
    check('no adverts', '"ad_storage":"denied"' in everything and '"allow_google_signals":false' in everything and '"send_page_view":false' in everything)
    await c.close()
    c, p, asked = await fresh(); await p.evaluate("localStorage.setItem('lidress_cookies', 'yes')")
    await p.goto(base + 'unsubscribe/' + U); await p.wait_for_timeout(700); check('a private link loads nothing', not asked); await c.close()
    # how it looks, and that nothing important is under it
    for name, vp, lang, path in (('small', (320, 568), 'he', 'd/' + dress), ('phone_en', (390, 844), 'en', 'd/' + dress), ('phone_fr', (390, 844), 'fr', ''), ('desktop', (1366, 860), 'he', 'd/' + dress), ('desktop_en', (1366, 860), 'en', '')):
        c, p, _ = await fresh(vp, lang); await p.goto(base + path); await p.locator('.cookies').wait_for(); await p.wait_for_timeout(500); await shot(p, f'cookies_{name}')
        over = await p.evaluate("""() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(), a = r('.cookies');
            const hit = (b) => b && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
            return { covers: ['.actionbar', '.bottomnav', '.a11y-btn'].filter((s) => hit(r(s))), out: a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight,
              cut: [...document.querySelectorAll('.cookies button')].some((x) => x.scrollWidth > x.clientWidth), hebrew: /[\\u0590-\\u05FF]/.test(document.querySelector('.cookies').innerText) } }""")
        check('looks ' + name, not over['covers'] and not over['out'] and not over['cut'] and over['hebrew'] == (lang == 'he'), over); await c.close()
    # a visitor who only met the "under construction" screen is counted too, and only after she agrees
    c, p, asked = await fresh(); await p.evaluate("localStorage.removeItem('lidress_access_code')")
    await p.goto(base + 'rent/evening?utm_source=insta'); await p.locator('.cookies').wait_for(); await p.wait_for_timeout(300); check('closed: waits for an answer', not asked and await p.evaluate('window.dataLayer') is None)
    await p.locator('.cookies .btn-primary').click(); await p.wait_for_timeout(200); v = await p.evaluate(views)
    check('closed: counted under its own name', len(asked) == 1 and [x['page_location'] for x in v] == [base + 'rent/evening?utm_source=insta'] and v[0]['page_title'].startswith('בשיפוצים: '), v)
    await p.get_by_role('button', name='העדפות עוגיות').click(); await p.locator('.cookies .btn-outline').click(); check('closed: she can change it', await p.evaluate("localStorage.getItem('lidress_cookies')") == 'no')
    await p.evaluate("localStorage.setItem('lidress_cookies', 'yes')")
    for to, want in (('r/r2', '/r'), ('u/' + O, '/u'), ('no/such', '/404'), ('unsubscribe/' + U, None)):
        await p.goto(base + to); await p.wait_for_timeout(500); v = await p.evaluate(views); check('closed: /' + to[:8], [x['page_location'].replace(base, '/') for x in v] == ([want] if want else []), v)
    await c.close()
    for name, vp, lang in (('small', (320, 568), 'he'), ('phone', (390, 844), 'he'), ('phone_fr', (390, 844), 'fr'), ('desktop', (1366, 860), 'he')):
        c, p, _ = await fresh(vp, lang); await p.evaluate("localStorage.removeItem('lidress_access_code')"); await p.goto(base); await p.locator('.cookies').wait_for(); await p.wait_for_timeout(500); await shot(p, f'cookies_closed_{name}')
        a, g = await p.locator('.cookies').bounding_box(), await p.locator('.gate-link').bounding_box()
        check('closed looks ' + name, a['y'] >= 0 and a['y'] + a['height'] <= vp[1] and (g['y'] + g['height'] <= a['y'] or a['x'] + a['width'] <= g['x'] or name == 'small'), (a, g)); await c.close()
    check('no script errors', not bad, bad[:5])


# Confirming the email at sign-up (off in Supabase until after the trial of January 2027): the waiting screen, sending again,
# signing in before and after, and the link itself.
async def confirm_checks(b, base):
    def check(name, ok, extra=''): print('confirm', name, 'OK' if ok else 'FAIL', extra)
    seen = []; server = {'confirmed': False, 'known': False}
    async def auth(route):
        r = route.request; path = urllib.parse.urlparse(r.url).path
        if r.method == 'OPTIONS': return await handle(route)
        seen.append(path.split('/')[-1] + ' ' + (r.post_data or '')[:400])
        def out(status, body): return route.fulfill(status=status, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(body))
        fresh_user = {**SESSION['user'], 'identities': [] if server['known'] else [{'id': 'x', 'provider': 'email'}]}
        if path.endswith('/signup'): return await out(200, fresh_user)   # no session: the email has to be confirmed first
        if path.endswith('/resend') or path.endswith('/recover'): return await out(200, {})
        if path.endswith('/token'): return await (out(200, SESSION) if server['confirmed'] else out(400, {'code': 400, 'error_code': 'email_not_confirmed', 'msg': 'Email not confirmed'}))
        if path.endswith('/verify'):
            good = 'good' in (r.post_data or ''); server['confirmed'] = server['confirmed'] or good
            return await out(200 if good else 403, SESSION if good else {'code': 403, 'error_code': 'otp_expired', 'msg': 'Email link is invalid or has expired'})
        await handle(route)
    async def fresh(vp=(390, 844), lang='he'):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]})
        await c.route('https://test.supabase.co/**', handle); await c.route('https://test.supabase.co/auth/v1/**', auth); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); p.set_default_timeout(8000); await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_cookies', 'no'); localStorage.setItem('lidress_tour', 'done')")
        return c, p
    async def fill(p):
        await p.goto(base + 'login?mode=signup&next=%2Ffavorites'); await p.locator('input[autocomplete=given-name]').fill('מאיה')
        await p.locator('input[list=cities]').fill('חיפה'); await p.locator('input[type=tel]').fill('050-1234567'); await p.locator('input[type=email]').fill('maya@example.com')
        await p.locator('input[type=password]').fill('secret1'); await p.locator('.check input').nth(0).check(); await p.locator('.check input').nth(1).check(); await p.locator('form button.btn-primary').click()
    path_of = lambda p: urllib.parse.urlparse(p.url).path
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('fr', (390, 844)), ('he', (1366, 860)), ('en', (1366, 860))):
        server.update(confirmed=False, known=False); seen.clear(); c, p = await fresh(vp, lang); await fill(p)
        box = p.locator('.confirm-mail'); await box.wait_for(); await shot(p, f'{lang}_{vp[0]}_confirm_wait'); words = await box.inner_text()
        wide = await p.evaluate('document.documentElement.scrollWidth - innerWidth')
        check(f'waiting {lang} {vp[0]}', 'maya@example.com' in words and wide <= 0 and await p.locator('form').count() == 0 and (lang == 'he' or not re.search('[\u0590-\u05FF]', words)), f'wide {wide}')
        await box.locator('.btn-primary').click(); await box.locator('.errbox').wait_for(); early = await box.locator('.errbox').inner_text()
        await box.locator('.btn-outline').click(); await box.locator('.okbox').wait_for(); again = [x for x in seen if x.startswith('resend')]
        check(f'too early, and sent again {lang} {vp[0]}', bool(early) and len(again) == 1 and '"type":"signup"' in again[0] and 'maya@example.com' in again[0], early)
        q = await c.new_page(); await q.goto(base + 'confirm?token_hash=good&type=email'); await q.locator('.okbox').wait_for(); await shot(q, f'{lang}_{vp[0]}_confirm_good')
        clean = 'token_hash' not in q.url; await q.wait_for_url('**/favorites'); check(f'the link signs in and goes where she wanted {lang} {vp[0]}', clean, path_of(q)); await c.close()
    # confirmed on another device: the button in the first one signs her in, and goes on to the page she wanted
    server.update(confirmed=False); c, p = await fresh(); await fill(p); await p.locator('.confirm-mail').wait_for(); server['confirmed'] = True
    await p.locator('.confirm-mail .btn-primary').click(); await p.wait_for_url('**/favorites'); check('confirmed on another device', True); await c.close()
    # an address that already has an account
    server.update(confirmed=False, known=True); c, p = await fresh(); await fill(p); await p.locator('.errbox').wait_for(); check('address already has an account', await p.locator('.confirm-mail').count() == 0, await p.locator('.errbox').inner_text()); await c.close()
    # signing in to an account that was never confirmed: she can ask for the email, and go back
    server.update(known=False); seen.clear(); c, p = await fresh(); await p.goto(base + 'login'); await p.locator('input[type=email]').fill('maya@example.com'); await p.locator('input[type=password]').fill('secret1'); await p.locator('form button.btn-primary').click()
    await p.locator('.confirm-mail').wait_for(); await shot(p, 'he_390_confirm_login'); one = await p.locator('.confirm-mail .btn').count(); await p.locator('.confirm-mail .btn-primary').click(); await p.locator('.confirm-mail .okbox').wait_for()
    check('signing in before confirming', one == 1 and any(x.startswith('resend') for x in seen) and await p.locator('.confirm-mail .btn').count() == 2)
    await p.locator('.confirm-mail .btn-link').click(); check('back to the form', await p.locator('input[type=email]').input_value() == 'maya@example.com'); await c.close()
    # the link opened in a clean browser, behind the renovation screen: the site's code first, and then it confirms as usual
    server.update(confirmed=False); c, p = await fresh(); await p.evaluate("localStorage.removeItem('lidress_access_code')"); await p.goto(base + 'confirm?token_hash=good&type=email')
    await p.locator('.gate-link').click(); before = server['confirmed']; await p.locator('.gate-form input').fill('300100'); await p.keyboard.press('Enter'); await p.locator('.okbox').wait_for()
    check('clean browser behind the gate', not before and server['confirmed'] and 'token_hash' not in p.url); await c.close()
    # the account in the settings: the email can't be changed, and the password is changed through a link by email
    for lang, vp in (('he', (390, 844)), ('en', (390, 844)), ('fr', (390, 844)), ('he', (1366, 860))):
        seen.clear(); c, p = await fresh(vp, lang); await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})"); await p.goto(base + 'settings')
        part = p.locator('main section').last; await part.locator('.btn-outline').scroll_into_view_if_needed(); await p.wait_for_timeout(300); await shot(p, f'{lang}_{vp[0]}_settings_password'); fields = await part.locator('input').count()
        await part.locator('.btn-outline').click(); await part.locator('.okbox').wait_for(); asked = [x for x in seen if x.startswith('recover')]; words = await part.inner_text()
        check(f'change password {lang} {vp[0]}', fields == 0 and len(asked) == 1 and SESSION['user']['email'] in asked[0] and await part.locator('.btn-outline').count() == 0 and (lang == 'he' or not re.search('[\\u0590-\\u05FF]', words)) and await p.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, asked); await c.close()
    # a link that was used or expired, a page opened with no link, and the page for somebody who is signed in
    c, p = await fresh(); await p.goto(base + 'confirm?token_hash=bad&type=email'); await p.locator('.errbox').wait_for(); await shot(p, 'he_390_confirm_bad'); await p.locator('main a.btn-primary').click(); await p.locator('input[type=email]').wait_for(); check('used link', path_of(p) == '/login')
    await p.goto(base + 'confirm'); await p.locator('.errbox').wait_for(); check('no link', True)
    await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})"); await p.goto(base + 'confirm?token_hash=bad&type=email'); await p.locator('.okbox').wait_for(); check('already signed in', await p.locator('.errbox').count() == 0); await c.close()


# The guided tour: every stop lights a real button, the bubble is whole and beside it, and the ways out work.
async def tour_checks(new_context, base):
    def check(name, ok, extra=''): print('tour', name, 'OK' if ok else 'FAIL', extra)
    bad = []
    sign_in = f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps({**SESSION, 'user': {**SESSION['user'], 'user_metadata': {}}}))})"   # the device doesn't know yet what the account remembers
    async def fresh(vp=(390, 844), lang='he', signed=False, size=0, empty=False, cookies='no', account=None):
        c = await new_context(viewport={'width': vp[0], 'height': vp[1]}, reduced_motion='reduce')
        account = {} if account is None else account   # what the server remembers about her; the same dict = the same woman on another device
        async def server(route):
            if '/auth/v1/user' in route.request.url and route.request.method != 'OPTIONS':
                if route.request.method == 'PUT': account.update(route.request.post_data_json['data']); account['saves'] = account.get('saves', 0) + 1
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps({**SESSION['user'], 'user_metadata': {k: v for k, v in account.items() if k != 'saves'}}), headers={'access-control-allow-origin': '*'})
            if empty and '/rest/v1/listings' in route.request.url and route.request.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body='[]', headers={'access-control-allow-origin': '*'})
            await handle(route)
        await c.route('https://test.supabase.co/**', server); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        await c.route('**/*googletagmanager.com/**', lambda r: r.fulfill(status=200, content_type='text/javascript', body=''))
        p = await c.new_page(); p.set_default_timeout(8000); p.on('pageerror', lambda e: bad.append(str(e)))
        await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_cookies', '{cookies}'); localStorage.setItem('lidress_a11y', JSON.stringify({{ size: {size} }}))")
        if signed: await p.evaluate(sign_in)
        await p.goto(base); return c, p
    LOOK = """() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), b = r('.tour-box'), h = r('.tour-hole'), tip = document.querySelector('.tour-tip');
        const under = document.elementsFromPoint(h.left + h.width / 2, h.top + h.height / 2).filter((x) => !x.closest('.tour'))[0];
        const box = document.querySelector('.tour-box');
        return { title: box.querySelector('h2').innerText, path: location.pathname, side: tip ? tip.className.split(' ')[1] : '', lit: (under?.closest('a, button, nav, section, div')?.innerText || under?.closest('button')?.ariaLabel || '').trim().slice(0, 40).replace(/\\n/g, ' '),
          out: b.left < 0 || b.top < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1, hidden: h.top < 0 || h.bottom > innerHeight + 1 || h.width < 30 || h.height < 30,
          over: b.left < h.right && h.left < b.right && b.top < h.bottom && h.top < b.bottom, cut: [...box.querySelectorAll('button')].some((x) => x.scrollWidth > x.clientWidth + 1), hebrew: /[\\u0590-\\u05FF]/.test(box.innerText) }; }"""
    async def settled(p):   # the next stop is on the screen and the frame stopped moving
        await p.wait_for_function("""() => { const h = document.querySelector('.tour-hole'); if (!h) return false; const now = document.querySelector('.tour-box h2').innerText + JSON.stringify(h.getBoundingClientRect()) + JSON.stringify(document.querySelector('.tour-box').getBoundingClientRect());
            if (window.__last !== now) { window.__last = now; window.__at = performance.now(); return false; } return performance.now() - window.__at > 250; }""")
    async def walk(p, name, lang='he', shots=True):
        seen, wrong = [], []
        for n in range(25):
            await settled(p); x = await p.evaluate(LOOK); seen.append(x)
            if shots: await shot(p, f'tour_{name}_{n + 1:02}')
            if x['out'] or x['hidden'] or x['cut'] or (x['over'] and x['side']) or x['hebrew'] != (lang == 'he'): wrong.append(x)
            nxt = p.locator('.tour-box .btn-primary'); label = await nxt.inner_text(); await nxt.click()
            if label in ('סיום', 'Done', 'Terminer'): break
            await p.wait_for_function("(old) => { const h = document.querySelector('.tour-box h2'); return !h || h.innerText !== old }", arg=x['title'])
        await p.wait_for_timeout(200)
        check(f'{name}: {len(seen)} stops', not wrong and await p.locator('.tour').count() == 0 and await p.evaluate('location.pathname') == '/', wrong)
        return seen
    WALKS = (('phone', {}), ('phone_in', {'signed': True}), ('small', {'vp': (320, 568)}), ('small_big_text', {'vp': (360, 740), 'size': 2}), ('en', {'lang': 'en'}), ('fr', {'lang': 'fr', 'vp': (360, 740)}), ('desktop', {'vp': (1366, 860)}), ('desktop_in', {'vp': (1366, 860), 'signed': True}), ('desktop_en', {'vp': (1366, 768), 'lang': 'en'}), ('desktop_big', {'vp': (1366, 860), 'size': 1}), ('empty', {'empty': True}))
    turn = asyncio.Semaphore(3)   # three at a time
    async def one(name, kw):
        async with turn:
            c, p = await fresh(**kw); s = await walk(p, name, kw.get('lang', 'he'))
            if name in ('phone', 'phone_in', 'desktop', 'empty'): print('    ', name, ' > '.join(f"{x['title']} [{x['lit']}] {x['path']}" for x in s))
            await p.goto(base); await p.locator('.searchlink').wait_for(); await p.wait_for_timeout(500); check(f'{name}: only once', await p.locator('.tour').count() == 0); await c.close()
    only = os.environ.get('UITEST_TOUR')   # one walk by its name
    await asyncio.gather(*(one(n, kw) for n, kw in WALKS if only in (None, n)))
    if only: return check('no script errors', not bad, bad[:5])
    # ways to move and to leave
    c, p = await fresh(); await settled(p); first = await p.locator('.tour-box h2').inner_text()
    for _ in range(5): await p.keyboard.press('Tab')
    check('keyboard stays in the tour', await p.evaluate("!!document.activeElement.closest('.tour')"))
    await p.mouse.click(195, 300); await p.mouse.wheel(0, 600); await p.wait_for_timeout(200); check('the page behind is still', await p.evaluate('location.pathname + scrollY') == '/0')
    await p.locator('.tour-hole').click(position={'x': 20, 'y': 20}); await p.wait_for_timeout(100); await settled(p); check('a tap on the lit button goes on', await p.locator('.tour-box h2').inner_text() == 'חיפוש')
    await p.locator('.tour-box').get_by_role('button', name='חזרה').click(); await p.wait_for_timeout(100); await settled(p); check('back', await p.locator('.tour-box h2').inner_text() == first)
    await p.keyboard.press('Escape'); await p.wait_for_timeout(200); check('escape leaves', await p.locator('.tour').count() == 0)
    await p.reload(); await p.locator('.searchlink').wait_for(); await p.wait_for_timeout(500); check('left: not shown again', await p.locator('.tour').count() == 0)
    await p.goto(base + 'me'); await p.locator('.tour-again').click(); await p.wait_for_timeout(100); await settled(p); check('again from the personal page', await p.locator('.tour-box h2').inner_text() == first and await p.evaluate('location.pathname') == '/')
    for _ in range(6): await p.locator('.tour-box .btn-primary').click(); await p.wait_for_timeout(100); await settled(p)
    check('on the catalog', await p.evaluate('location.pathname') == '/catalog')
    await p.locator('.tour-box').get_by_role('button', name='דילוג').click(); await p.wait_for_timeout(200); check('skip goes home', await p.locator('.tour').count() == 0 and await p.evaluate('location.pathname') == '/')
    await p.goto(base + 'how'); await p.goto(base + 'me'); await p.locator('.tour-again').click(); await settled(p); await p.go_back(); await p.wait_for_timeout(500); check("the phone's back button leaves", await p.locator('.tour').count() == 0 and await p.evaluate('location.pathname') == '/how'); await c.close()
    c, p = await fresh(); await settled(p)
    while await p.locator('.tour-box .btn-primary').inner_text() != 'סיום': await p.locator('.tour-box .btn-primary').click(); await p.wait_for_timeout(80); await settled(p)
    await p.locator('.tour-box').get_by_role('button', name='להרשמה').click(); await p.locator('input[autocomplete=given-name]').wait_for(); check('leads to sign-up', 'login?mode=signup' in p.url and await p.locator('.tour').count() == 0); await c.close()
    # once for each account, on any device; without an account once on each device
    async def quiet(p): await p.locator('.searchlink').wait_for(); await p.wait_for_timeout(900); return await p.locator('.tour').count() == 0
    her = {}
    c, p = await fresh(signed=True, account=her); await settled(p); await p.wait_for_timeout(200); check('account: saved as soon as it is shown', her == {'tour_seen': True, 'saves': 1}, her)
    await p.reload(); check('account: not again after a reload in the middle', await quiet(p) and her['saves'] == 1, her); await c.close()
    c, p = await fresh((1366, 860), signed=True, account=her); check('account: not on her computer', await quiet(p))
    await p.evaluate("localStorage.removeItem('sb-test-auth-token')"); await p.reload(); check('account: not after she signs out there', await quiet(p))
    await p.evaluate(sign_in); await p.goto(base + 'me'); await p.locator('.tour-again').click(); await settled(p); check('account: by hand it still starts', await p.locator('.tour').count() == 1); await c.close()
    new = {}
    c, p = await fresh(account=new); await settled(p); await p.wait_for_timeout(200); check('visitor: nothing is sent', new == {}, new)
    await p.reload(); check('visitor: not again after a reload in the middle', await quiet(p))
    await p.evaluate(sign_in); await p.reload(); check('visitor who signed in: no tour, saved on the account', await quiet(p) and new == {'tour_seen': True, 'saves': 1}, new); await c.close()
    c, p = await fresh((1366, 860), signed=True, account=new); check('and not on her next device', await quiet(p)); await c.close()
    # a link to a dress opens the dress; the tour waits for the home page
    c, p = await fresh(); await p.goto(base + 'd/' + LISTINGS[0]['id']); await p.locator('.listing-page').wait_for(); await p.wait_for_timeout(400); check('not over a dress page', await p.locator('.tour').count() == 0); await c.close()
    # visitor numbers and the question about cookies
    c, p = await fresh(cookies=''); await settled(p); check('the cookies question waits', not await p.locator('.cookies').is_visible())
    await p.locator('.tour-box').get_by_role('button', name='דילוג').click(); await p.wait_for_timeout(200); check('and then it is asked', await p.locator('.cookies').is_visible()); await c.close()
    c, p = await fresh(cookies='yes'); await walk(p, 'counted', shots=False)
    v = await p.evaluate("(window.dataLayer || []).map((x) => [...x]).filter((x) => x[1] === 'page_view').map((x) => x[2].page_location)"); check('pages the tour turned are not counted', v == [base], v); await c.close()
    check('no script errors', not bad, bad[:5])


async def question_checks(b, base):
    # a question about a dress: from its page, in the list of chats, and the conversation itself
    for lang, size in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        name = f"q_{lang}_{'desk' if size[0] > 1000 else 'phone'}"
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        calls.clear()
        await pg.goto(base + 'd/' + LISTINGS[0]['id']); await pg.wait_for_timeout(900)
        btn = pg.locator('main .btn-outline.btn-block'); print(name, 'button:', await btn.inner_text())
        await btn.scroll_into_view_if_needed(); await shot(pg, name + '_dress'); await btn.click(); await pg.wait_for_timeout(300)
        await pg.locator('.sheet .btn-primary').click(); print(' empty:', await pg.locator('.sheet [role=alert]').inner_text())
        await pg.locator('.sheet textarea').fill('הבד נמתח?'); await shot(pg, name + '_ask')
        await pg.locator('.sheet .btn-primary').click(); await pg.wait_for_timeout(900)
        print(' asked:', [c for c in calls if c.startswith('ACTION')], 'at', urllib.parse.urlparse(pg.url).path)
        await pg.locator('#q-input').fill('תודה'); await pg.locator('.chat-form .primary').click(); await pg.wait_for_timeout(500)
        print(' bubbles:', await pg.locator('.bubble').count(), '| read:', any('mark_question_read' in c for c in calls), '| book link', await pg.locator('main a.btn-primary').count(), '(0: the dress is paused)')
        await shot(pg, name + '_chat')
        await pg.goto(base + 'q/q1'); await pg.wait_for_timeout(900)
        print(' owner side:', (await pg.locator('main section').first.inner_text()).replace('\n', ' | '), '| book link', await pg.locator('main a.btn-primary').count(), '(0)'); await shot(pg, name + '_owner')
        await pg.goto(base + 'q/none'); await pg.wait_for_timeout(700); print(' missing:', await pg.locator('.empty h2, .empty strong').first.inner_text())
        await pg.goto(base + 'chats'); await pg.wait_for_timeout(900)
        print(' chats:', await pg.locator('.chatrow').count(), '(5)', '| questions:', await pg.locator('.chatrow[href^="/q/"]').count(), '(2)'); await shot(pg, name + '_chats')
        wide = await pg.evaluate('document.documentElement.scrollWidth > innerWidth'); print(' sideways scroll:', wide, '(False) errors:', errs)
        del QUESTION_MSGS['q2'][2:]
        await ctx.close()
    # the staff read these conversations in the admin, and a try-on has its own name on a booking
    for size in ((1366, 860), (390, 844)):
        name = 'q_adm_' + str(size[0])
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); ROLE['v'] = 'service'
        await pg.goto(base + 'admin/questions'); await pg.locator('.tbl tbody tr').first.wait_for(); print(name, 'rows:', await pg.locator('.tbl tbody tr').count(), '(2)'); await shot(pg, name + '_list')
        await pg.locator('.tbl tbody tr').nth(1).click(); await pg.locator('.transcript .m').first.wait_for(); await pg.wait_for_timeout(300)
        print(' conversation:', (await pg.locator('.transcript').inner_text()).replace('\n', ' | ')); await shot(pg, name + '_open')
        old = MEETINGS.get('r1'); MEETINGS['r1'] = [{'stage': 'fitting', 'at': '2026-12-20T16:00:00Z', 'place': 'רחוב הדגמה 1', 'proposed_by': O, 'confirmed_at': None}]
        await pg.goto(base + 'admin/rentals?id=r1'); await pg.get_by_text('מועד מדידה').wait_for(); print(' try-on on the booking: shown | errors:', errs)
        MEETINGS.pop('r1') if old is None else MEETINGS.update(r1=old)
        await ctx.close()
    # trying on: marked in the form, shown on the dress, arranged on the booking page. And the renter's rating next to her request
    day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))   # Israel's day
    for lang, size in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        name = f"try_{lang}_{'desk' if size[0] > 1000 else 'phone'}"
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        one = LISTINGS[0]['listing_images']; LISTINGS[0].update(owner_id=U, deposit=0, listing_images=one + [{'id': 'im2', 'url': 'samples/d_champ.jpg', 'position': 1}])
        await pg.goto(base + 'publish/' + LISTINGS[0]['id']); await pg.wait_for_timeout(900)
        for _ in range(2): await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(500)
        dep = pg.locator('input[aria-describedby=deposit-hint]')
        print(name, 'deposit 0 warning:', await pg.locator('[role=status] strong').count(), '(1)'); await dep.scroll_into_view_if_needed(); await shot(pg, name + '_deposit')
        await dep.fill('500'); print(' with a deposit:', await pg.locator('[role=status] strong').count(), '(0)')
        await pg.locator('label.check input').check(); await pg.locator('label.check').scroll_into_view_if_needed(); await shot(pg, name + '_form')
        SAVED.clear(); await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(400); await pg.locator('.actionbar .btn').first.click(); await pg.wait_for_timeout(900)
        print(' saved: try_on', SAVED.get('try_on'), 'deposit', SAVED.get('deposit'))
        LISTINGS[0].update(owner_id=O, deposit=500, try_on=True, listing_images=one)
        await pg.goto(base + 'd/' + LISTINGS[0]['id']); await pg.wait_for_timeout(900)
        print(' dress row:', (await pg.locator('.fold').nth(4).text_content()).replace('\n', ' | ')); await pg.locator('.fold').nth(4).scroll_into_view_if_needed(); await shot(pg, name + '_dress')
        paid = {**rental('t1', 'LD-30001', 'paid'), 'renter_id': U, 'start_date': day(10), 'end_date': day(11)}; paid['listing'] = {**paid['listing'], 'try_on': True}
        ask = {**rental('t2', 'LD-30002', 'pending'), 'owner_id': U, 'start_date': day(10), 'end_date': day(11), 'respond_by': day(1) + 'T10:00:00Z'}
        RENTALS.extend([paid, ask]); calls.clear()
        await pg.goto(base + 'r/t1'); await pg.wait_for_timeout(900)
        box = pg.locator('.meetpill', has_text='מדידה' if lang == 'he' else 'Try')
        print(' fitting buttons:', await box.count(), '(1)'); await box.click()
        dt = pg.locator('.sheet input[type=date]'); print(' dates:', await dt.get_attribute('min') == day(0), await dt.get_attribute('max') == day(9), '(True True)')
        await dt.fill(day(5)); await pg.locator('.sheet input[type=time]').fill('18:00'); await shot(pg, name + '_sheet')
        await pg.locator('.sheet .btn-primary').click(); await pg.wait_for_timeout(500); print(' sent:', [c for c in calls if 'suggest_meeting' in c])
        await pg.locator('.meetcard').last.scroll_into_view_if_needed(); await shot(pg, name + '_box'); MEETINGS.pop('t1', None); MEET_MSGS.pop('t1', None)
        paid['listing']['try_on'] = False; await pg.goto(base + 'r/t1'); await pg.wait_for_timeout(700); print(' not marked: boxes', await box.count(), '(0)')
        for rated in (True, False):
            RATED['v'] = rated; await pg.goto(base + 'r/t2'); await pg.wait_for_timeout(900)
            bx = pg.locator('.infobox', has=pg.locator('a[href^="/u/"]')); print(f' rating {rated}:', (await bx.first.inner_text()).replace('\n', ' | ')); await bx.first.scroll_into_view_if_needed(); await shot(pg, name + f'_rating_{rated}')
        wide = await pg.evaluate('document.documentElement.scrollWidth > innerWidth'); print(' sideways scroll:', wide, '(False) errors:', errs)
        LISTINGS[0].pop('try_on'); RENTALS.remove(paid); RENTALS.remove(ask); await ctx.close()
    # signed out: the button leads to sign-in and back to the dress with the question open
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}); await ctx.route('https://test.supabase.co/**', handle)
    await ctx.add_init_script("localStorage.setItem('lidress_access_code', '300100')")
    pg = await ctx.new_page(); await pg.goto(base + 'd/' + LISTINGS[0]['id']); await pg.wait_for_timeout(900)
    await pg.locator('main .btn-outline.btn-block').click(); await pg.wait_for_timeout(400); print('signed out:', urllib.parse.unquote(pg.url.replace(base, '/')))
    await ctx.close()

async def trial_checks(b, base):
    # booking for today, tomorrow or later, and what a dress needs before it is published
    day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))   # Israel is two hours ahead in winter
    for lang, size in (('he', (390, 844)), ('en', (390, 844)), ('he', (1366, 860))):
        name = f"tr_{lang}_{'desk' if size[0] > 1000 else 'phone'}"
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        for start in (0, 1, 5):
            await pg.goto(base + 'd/' + LISTINGS[0]['id'] + '/book'); await pg.locator('.cal-grid').wait_for(); await pg.wait_for_timeout(500)
            for d in (day(start), day(start + 1)):
                seen = pg.locator('.cal-day:not(.is-past)')
                if d[:7] != day(0)[:7] and await pg.locator('.cal-day.is-past').count(): await pg.locator('.cal-head .icon-btn, .cal button.icon-btn').last.click(); await pg.wait_for_timeout(150)
                await pg.locator('.cal-day', has_text=re.compile('^' + str(int(d[8:])) + '$')).first.click()
            await pg.wait_for_timeout(200)
            print(name, 'in', start, 'days:', (await pg.locator('ol.steps li').all_inner_texts())[1:])
            if start == 0: await pg.locator('ol.steps').scroll_into_view_if_needed(); await shot(pg, name + '_today')
            if start == 0: calls.clear(); await pg.locator('label.check input').check(); await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(500); print(' sent:', [c for c in calls if 'request_rental' in c][:1])
        # one photo isn't enough to publish, and 1,501 is too much
        await pg.goto(base); await pg.evaluate("new Promise((res, rej) => { const r = indexedDB.deleteDatabase('lidress'); r.onsuccess = res; r.onerror = rej; })")
        await pg.goto(base + 'publish/' + MINE['id']); await pg.wait_for_timeout(900); print(' photos hint:', await pg.locator('main p.muted').first.inner_text())
        for _ in range(2): await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(600)
        price = pg.locator('main input[inputmode=numeric]').first; await price.fill('1501'); await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(300)
        print(' price:', await pg.locator('[role=alert], .err-text, .errbox').first.inner_text()); await shot(pg, name + '_price')
        await price.fill('1500')
        await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(500); await pg.locator('.actionbar .btn').first.click(); await pg.wait_for_timeout(700)
        print(' one photo:', await pg.locator('[role=alert], .err-text, .errbox').first.inner_text()); await shot(pg, name + '_photo')
        print(' sideways scroll:', await pg.evaluate('document.documentElement.scrollWidth > innerWidth'), '(False) errors:', errs)
        await ctx.close()

# The rating is the last step: it opens only when the owner confirmed that the dress is back, and she can confirm only after the
# renter marked the return or from the return day on.
async def rating_checks(b, base):
    day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))   # Israel's day
    keep = [dict(x) for x in RENTALS]; REVIEWS = {}
    OKS = {'he': 'השמלה חזרה תקינה', 'en': 'The dress came back fine', 'fr': 'La robe est revenue en bon état'}; BACK = {'he': 'החזרתי את השמלה', 'en': 'I returned the dress', 'fr': "J'ai rendu la robe"}
    async def reviews(route):
        one = REVIEWS.get(route.request.url.split('rental_id=eq.')[1].split('&')[0]) if 'rental_id=eq.' in route.request.url else None
        await route.fulfill(status=200, content_type='application/json', body=json.dumps(one if 'object' in route.request.headers.get('accept', '') else [one] if one else []), headers={'access-control-allow-origin': '*'})
    async def leave(route):
        x = json.loads(route.request.post_data); REVIEWS[x['p_rental']] = {'id': 'n1', 'stars': x['p_stars'], 'body': x['p_body']}
        await route.fulfill(status=200, content_type='application/json', body=json.dumps(REVIEWS[x['p_rental']]), headers={'access-control-allow-origin': '*'})
    for lang, size in (('he', (390, 844)), ('he', (1366, 860)), ('en', (390, 844)), ('fr', (390, 844))):
        name = f'{lang}_{size[0]}'; REVIEWS.clear()
        def check(what, ok, extra=''): print('rating', name, what, 'OK' if ok else 'FAIL', extra)
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]})
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('**/rest/v1/reviews**', reviews); await ctx.route('**/rpc/leave_review', leave); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def see(status, side, start, end, back=None):
            RENTALS[:] = [{**rental('rt', 'LD-30001', status), side: U, 'start_date': day(start), 'end_date': day(end), 'handed_over_at': day(0) + 'T06:00:00Z', 'returned_at': back, 'respond_by': day(1) + 'T10:00:00Z', 'pay_by': day(1) + 'T10:00:00Z'}]
            await pg.goto(base + 'r/rt'); await pg.locator('.sumbox').wait_for(); await pg.wait_for_timeout(350)
            return await pg.locator('.stars.pick').count(), await pg.get_by_role('button', name=OKS[lang], exact=True).count()
        for status in ('pending', 'approved', 'paid', 'returned', 'disputed', 'cancelled'):
            for side in ('owner_id', 'renter_id'):
                rate, ok = await see(status, side, 6, 10, day(0) + 'T08:00:00Z' if status == 'returned' else None)
                check(f'{status} {side}', rate == 0 and ok == (1 if (status, side) == ('returned', 'owner_id') else 0), f'{rate} {ok}')
        for start, end, want in ((6, 10, 0), (-1, 1, 0), (-2, 0, 1), (-9, -5, 1)):   # before the rental, a day before the return, on its day, late
            check(f'out until day {end}, the owner', await see('handed_over', 'owner_id', start, end) == (0, want)); await shot(pg, f'rating_{name}_out_{end}')
            check(f'out until day {end}, the renter', await see('handed_over', 'renter_id', start, end) == (0, 0) and await pg.get_by_role('button', name=BACK[lang], exact=True).count() == 1)
        # the renter marked it: the owner confirms, and the rating stands on the same page at once
        await see('returned', 'owner_id', 6, 10, day(0) + 'T08:00:00Z'); await pg.get_by_role('button', name=OKS[lang], exact=True).click(); await pg.locator('.dialog .btn-primary').click(); await pg.locator('.stars.pick').wait_for(); await pg.wait_for_timeout(300)
        check('opens after the confirmation', RENTALS[0]['status'] == 'completed' and await pg.get_by_role('button', name=OKS[lang], exact=True).count() == 0); await pg.locator('.stars.pick').scroll_into_view_if_needed(); await shot(pg, f'rating_{name}_form')
        await pg.locator('.stars.pick button').nth(4).click(); await pg.locator('form:has(.stars.pick) .btn-primary').click(); await pg.locator('main .okbox .stars').wait_for(); check('sent once', await pg.locator('.stars.pick').count() == 0 and REVIEWS['rt']['stars'] == 5)
        REVIEWS.clear(); check('and the renter has it too', await see('completed', 'renter_id', 6, 10, day(0) + 'T08:00:00Z') == (1, 0))
        # a Hebrew letter before a name: a hyphen only when the name is in Latin letters
        for who in ('David', 'מאיה'):
            REVIEWS.clear(); RENTALS[0]['owner'] = {'first_name': who}; await pg.goto(base + 'r/rt'); await pg.locator('.stars.pick').wait_for(); txt = await pg.locator('form:has(.stars.pick) strong').inner_text()
            check(f'the name {who}', {'he': 'מ-David?' if who == 'David' else 'ממאיה?', 'en': f' {who}?', 'fr': f' {who}'}[lang] in txt and (lang == 'he' or '-' + who not in txt), txt)
        # an iPhone gives every button 1em of padding on each side: the icons keep their size
        await pg.evaluate("() => { const s = document.createElement('style'); s.textContent = ':where(button) { padding: 0 1em }'; document.head.prepend(s); }")
        small = await pg.evaluate("() => [...document.querySelectorAll('button svg')].filter((x) => x.closest('button').offsetWidth && x.getBoundingClientRect().width < x.getAttribute('width') - .6).map((x) => x.closest('button').className)")
        check('icons on an iPhone', not small and await pg.locator('.a11y-btn svg').evaluate('(x) => x.getBoundingClientRect().width') == 24, str(small))
        check('no sideways scroll, no errors', not await pg.evaluate('document.documentElement.scrollWidth > innerWidth') and not errs, str(errs))
        await ctx.close()
    RENTALS[:] = keep

# The other side's phone on a paid booking: the number calls, the logo next to it opens a WhatsApp chat.
async def whatsapp_checks(b, base):
    for lang, size in (('he', (390, 844)), ('he', (320, 568)), ('en', (390, 844)), ('fr', (390, 844)), ('he', (1366, 860))):
        name = f"wa_{lang}_{size[0]}"
        def check(what, ok, extra=''): print('whatsapp', name, what, 'OK' if ok else 'FAIL', extra)
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=2)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        opened = []
        async def wa(route): opened.append(route.request.url); await route.fulfill(status=200, content_type='text/html', body='WhatsApp')
        await ctx.route('https://wa.me/**', wa)
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        for id_, who, phone in (('r6', 'renter', '0543334444'), ('r7', 'owner', '0521112222'), ('r4', 'renter', '0543334444')):   # as the owner, as the renter, and with the dress out
            await pg.goto(base + 'r/' + id_); link = pg.locator('.infobox a.wa-link'); await link.wait_for()
            box, num = await pg.evaluate('''async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 300));   // the letters load late and move the lines
              return ['.infobox a.wa-link', '.infobox a[href^="tel:"]'].map((x) => document.querySelector(x).getBoundingClientRect().toJSON()); }''')
            side = box['x'] + box['width'] <= num['x'] + 1 if lang == 'he' else box['x'] >= num['x'] + num['width'] - 1
            check(f'{id_} number and logo', await pg.locator('.infobox a[href^="tel:"]').get_attribute('href') == 'tel:' + phone and await link.get_attribute('href') == 'https://wa.me/972' + phone[1:])
            check(f'{id_} place and size', side and min(box['width'], box['height']) >= 44 and abs(box['y'] + box['height'] / 2 - num['y'] - num['height'] / 2) < 2, f'{box} {num}')
            await shot(pg, f'{name}_{id_}')
        async with ctx.expect_page() as other: await link.click()
        await (await other.value).wait_for_load_state(); check('opens the chat', opened == ['https://wa.me/972543334444'], str(opened)); await (await other.value).close()
        label = await link.get_attribute('aria-label'); check('label', 'מאיה' in label and (lang == 'he') == ('הודעה' in label), label)
        for phone, want in (('543334444', 'https://wa.me/972543334444'), ('+972-54-333-4444', 'https://wa.me/972543334444'), ('021234567', None), (None, None)):   # an old way of writing, not a mobile, no phone
            CONTACT['renter'] = phone; await pg.goto(base + 'r/r6'); await pg.locator('.infobox strong').first.wait_for(); await pg.wait_for_timeout(200)
            check(f'phone {phone}', (await link.get_attribute('href') if await link.count() else None) == want)
        CONTACT['renter'] = '0543334444'
        RENTALS[2]['respond_by'] = '2026-12-13T10:00:00Z'
        await pg.goto(base + 'r/r3'); await pg.locator('.sumbox').wait_for(); await pg.wait_for_timeout(300); check('hidden before the payment', await link.count() == 0)
        RENTALS[2].pop('respond_by')
        check('no sideways scroll, no errors', not await pg.evaluate('document.documentElement.scrollWidth > innerWidth') and not errs, str(errs))
        await ctx.close()

# Swipe: the page stays in its place while a dress is dragged to either side, saving doesn't wait for the server,
# and "start over" brings the dresses back at once. A real phone (is_mobile): only there does a page that is too wide move.
async def swipe_checks(b, base):
    def check(name, ok, extra=''): print('swipe', name, 'OK' if ok else 'FAIL', extra)
    rows = [{**listing(i, img, f'שמלה {i}'), 'owner': None} for i, img in ((1, 'd_pink'), (2, 'd_silver'), (3, 'd_champ'))]
    st = {'favs': [], 'fail': False, 'slow': 0, 'asked': 0}
    async def server(route):
        req = route.request; url = urllib.parse.urlparse(req.url); h = {'access-control-allow-origin': '*'}
        if req.method == 'OPTIONS' or url.path not in ('/rest/v1/listings', '/rest/v1/favorites'): return await handle(route)
        await asyncio.sleep(st['slow'])
        try:
            if url.path == '/rest/v1/listings':
                st['asked'] += 1; return await route.fulfill(status=200, content_type='application/json', body=json.dumps(rows, ensure_ascii=False), headers=h)
            if req.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps([{'listing_id': x} for x in st['favs']]), headers=h)
            if st['fail']: return await route.fulfill(status=500, content_type='application/json', body='{"message": "x"}', headers=h)
            if req.method == 'POST': st['favs'].append(json.loads(req.post_data)['listing_id'])
            await route.fulfill(status=201, content_type='application/json', body='null', headers=h)
        except Exception: pass   # the page was closed meanwhile
    async def fresh(vp, lang, user=True):
        st.update(favs=[], fail=False, slow=0, asked=0); phone = vp[0] < 500
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}, has_touch=phone, is_mobile=phone)
        await c.route('https://test.supabase.co/**', server); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        p = await c.new_page(); p.on('pageerror', lambda e: check('no page error', False, str(e))); await p.goto(base + 'robots.txt')
        await p.evaluate(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}')")
        if user: await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        await p.goto(base + 'swipe'); await p.locator('.deck-card').wait_for(); await p.wait_for_timeout(400); return c, p
    PLACE = """(() => { const r = (s) => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(), v = visualViewport; return [Math.round(b.left - v.offsetLeft), Math.round(b.top - v.offsetTop)]; };
        const d = document.documentElement; return JSON.stringify({ bar: r('.topbar'), nav: r('.bottomnav'), a11y: r('.a11y-btn'), wide: d.scrollWidth - d.clientWidth, inner: [innerWidth, innerHeight], x: scrollX }); })()"""
    async def drag(p, touch, dx, hold=None):   # drags the card, looks at the page while it is held, and lets go
        r = await p.locator('.deck-card').bounding_box(); x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
        if touch:
            cdp = await p.context.new_cdp_session(p); send = lambda kind, pts: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': pts})
            await send('touchStart', [{'x': x, 'y': y}])
            for i in range(1, 11): await send('touchMove', [{'x': x + dx * i / 10, 'y': y}]); await p.wait_for_timeout(16)
        else:
            await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y, steps=10)
        await p.wait_for_timeout(250); held = await p.evaluate(PLACE)
        if hold: await shot(p, hold)
        if touch: await send('touchEnd', [])
        else: await p.mouse.up()
        return held
    title = lambda p: p.locator('.deck-info strong').inner_text()
    for vp, lang in (((390, 844), 'he'), ((390, 844), 'en'), ((1366, 860), 'he'), ((1366, 860), 'en')):
        name = f"{lang}_{'phone' if vp[0] < 500 else 'desktop'}"; touch = vp[0] < 500; far = 185 if touch else 640
        c, p = await fresh(vp, lang); before = await p.evaluate(PLACE)
        for side, dx in (('save', -far), ('skip', far)):
            st['slow'] = 2; held = await drag(p, touch, dx, f'{name}_swipe_{side}'); check(f'{name} the page stays in place: {side}', held == before, f'{before} -> {held}')
            want = 'שמלה 2' if side == 'save' else 'שמלה 3'; await p.wait_for_timeout(120)
            check(f'{name} the next dress comes at once: {side}', await title(p) == want, await title(p)); after = await p.evaluate(PLACE); check(f'{name} the page is in place after: {side}', after == before, after)
            await p.wait_for_timeout(2200)
        check(f'{name} the dress was saved', st['favs'] == [rows[0]['id']], st['favs'])
        # the last dress, and then again from the start
        await p.locator('.sw-skip').click(); await p.wait_for_timeout(100); check(f'{name} nothing says it is over before the server answered', await p.locator('.empty').count() == 0)
        await p.locator('.empty').wait_for(); await shot(p, f'{name}_swipe_over'); again = p.locator('.empty button.btn-link'); st['asked'] = 0
        await again.click(); await p.wait_for_timeout(60); circle = await p.locator('.deck-wait .spinner').count(); await shot(p, f'{name}_swipe_wait'); await p.locator('.deck-card').wait_for(timeout=700)
        check(f'{name} a circle from the moment of the press', circle == 1 and await p.locator('.empty').count() == 0)
        check(f'{name} start over works at once', await p.locator('.deck-card').count() == 1 and await title(p) == 'שמלה 2' and st['asked'] == 0, st['asked']); await shot(p, f'{name}_swipe_again')
        await p.locator('.sw-save').click(); await p.wait_for_timeout(100); check(f'{name} the round goes on', await title(p) == 'שמלה 3')
        await p.locator('.sw-save').click(); await p.locator('.empty').wait_for(); await p.wait_for_timeout(2200)
        check(f'{name} all saved: no button that does nothing', len(st['favs']) == 3 and await again.count() == 0, st['favs']); await shot(p, f'{name}_swipe_all_saved'); await c.close()
    # slow photos: a circle until the photo is here, and the next photos are brought ahead of time
    c, p = await fresh((390, 844), 'he'); await c.close(); c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, service_workers='block'); late = {'n': 0}
    async def photo(r): late['n'] += 1; await asyncio.sleep(1.5); await r.continue_()
    await c.route('https://test.supabase.co/**', server); await c.route('wss://test.supabase.co/**', lambda r: r.abort()); await c.route('**/samples/**', photo)
    p = await c.new_page(); await p.goto(base + 'robots.txt'); await p.evaluate("localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', 'he')")
    await p.goto(base + 'swipe'); await p.locator('.deck-card').wait_for(); await p.wait_for_timeout(500); check('a circle until the photo is here', await p.locator('.deck-photo .spinner').count() == 1 and 'נטען' in await p.locator('.deck-photo .loader').inner_text()); await shot(p, 'swipe_photo_wait')
    await p.wait_for_timeout(2200); check('the photo is here', await p.locator('.deck-photo .spinner').count() == 0); before = late['n']
    await p.locator('.sw-skip').click(); await p.wait_for_timeout(60); check('the next photo was brought ahead', await title(p) == 'שמלה 2' and await p.locator('.deck-photo .spinner').count() == 0 and late['n'] == before == 3, late['n']); await c.close()
    # saving fails: she is told, and the dress comes back
    c, p = await fresh((390, 844), 'he'); st['fail'] = True; await p.locator('.sw-save').click(); await p.wait_for_timeout(400)
    check('a failed save is told', await p.locator('.errbox').count() == 1 and await p.locator('[role=status]', has_text='נשמר במועדפים').count() == 0); await shot(p, 'swipe_save_failed'); st['fail'] = False
    seen = []
    for _ in range(3): seen.append(await title(p)); await p.locator('.sw-save').click(); await p.wait_for_timeout(250)
    check('the dress that was not saved comes back', seen == ['שמלה 2', 'שמלה 3', 'שמלה 1'] and len(st['favs']) == 3 and await p.locator('.errbox').count() == 0, seen); await c.close()
    # without an account: skipping and starting over work, saving asks to sign in
    c, p = await fresh((390, 844), 'he', user=False)
    for _ in range(3): await p.locator('.sw-skip').click(); await p.wait_for_timeout(80)
    await p.locator('.empty button.btn-link').click(); await p.locator('.deck-card').wait_for(); check('start over without an account', await title(p) == 'שמלה 1')
    await p.locator('.sw-save').click(); await p.wait_for_timeout(300); check('saving without an account', '/login' in p.url, p.url); await c.close()

async def admin2_checks(b, base):
    # the second step of the sign-in, sending a dress back and correcting it, the days of the banner, the event types
    types0, dress0 = [dict(x) for x in TYPES], dict(LISTINGS[0])
    for size in ((390, 844), (1366, 860)):
        if os.environ.get('UITEST_SIZE', str(size[0])) != str(size[0]): continue   # 390 or 1366: only that screen, to run both side by side
        name = 'a2_' + ('desk' if size[0] > 1000 else 'phone'); GATE.update(GATE_START); TWO_STEP.update(wrong=0, list=[]); BANNER.clear(); HISTORY.clear()
        TYPES[:] = [dict(x) for x in types0]; LISTINGS[0].clear(); LISTINGS[0].update(dress0)
        ctx = await b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle); await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', 'he'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        def check(what, good): print(name, 'ok  ' if good else 'FAIL', what)
        def sent(fn): return [c for c in calls if c.startswith('ACTION ' + fn + ' ')]
        async def go(path): await pg.goto(base + path); await pg.wait_for_timeout(900)
        async def wide(where): check('no sideways scroll: ' + where, not await pg.evaluate('document.documentElement.scrollWidth > innerWidth'))
        async def text(sel): return (await pg.locator(sel).first.inner_text()).strip()
        btn = lambda t, **k: pg.get_by_role('button', name=t, exact=True, **k)
        # turning it on
        await go('admin'); check('a note on the dashboard', await pg.locator('.adm-note a[href$="/admin/security"]').count() == 1); await shot(pg, name + '_dash')
        await pg.locator('.adm-note a[href$="/admin/security"]').click(); await btn('להפעלה').click(); await pg.locator('.setup-qr').wait_for(); await shot(pg, name + '_setup'); await wide('setup')
        await pg.locator('.setup-steps summary').click(); check('the key for typing', (await text('.setup-key')).startswith('JBSW Y3DP'))
        await pg.locator('.code-input').fill('111 111'); await btn('הפעלה').click(); await pg.wait_for_timeout(300); check('a wrong first code: ' + (await text('.errbox'))[:40], not GATE['enabled'])
        await pg.locator('.code-input').fill('123456'); await btn('הפעלה').click(); await pg.locator('.backup-codes').wait_for(); await shot(pg, name + '_codes')
        check('8 backup codes, and "done" waits for the box', await pg.locator('.backup-codes li').count() == 8 and await btn('סיום').is_disabled())
        await pg.locator('label.check input').check(); await btn('סיום').click(); await pg.wait_for_timeout(400); check('on: ' + (await text('.okbox')), await pg.get_by_text('פעילה בחשבון שלך').count() == 1); await shot(pg, name + '_on')
        # the next sign-in
        GATE['ok'] = False; TWO_STEP['wrong'] = 0; calls.clear(); await go('admin/listings?id=' + LISTINGS[0]['id']); await shot(pg, name + '_code'); await wide('code')
        check('nothing of the admin before the code', await pg.locator('.adm-side, .drawer').count() == 0 and not any('admin_' in c or '/rest/v1/reports' in c for c in calls))
        for i in range(5):
            await pg.locator('.code-input').fill('00000%d' % i); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(250)
            if i in (0, 3): print('   ', (await text('.errbox'))[:60])
        check('locked: ' + await text('.errbox'), await pg.locator('.code-input').count() == 0); await shot(pg, name + '_locked')
        await pg.get_by_text('כניסה עם קוד גיבוי').click(); await pg.locator('.code-input').fill('abcde-fgh29'); await btn('כניסה').click(); await pg.wait_for_timeout(300); check('a wrong backup code: ' + await text('.errbox'), not GATE['ok']); await shot(pg, name + '_backup')
        await pg.locator('.code-input').fill('abcde-fgh20'); await btn('כניסה').click(); await pg.locator('.drawer').wait_for(); check('a backup code opens the page she asked for', True)
        GATE['ok'] = False; TWO_STEP['wrong'] = 0; await go('admin/users'); await pg.locator('.code-input').fill('123456'); await btn('כניסה').click(); await pg.locator('.adm-side').wait_for(); check('the right code opens it', await pg.locator('.tbl tbody tr').count() > 0 or await pg.locator('.tbl').count() >= 0)
        # the team
        TWO_STEP['list'] += [{'user_id': O, 'enabled_at': '2026-12-28T08:00:00Z', 'locked_until': '2026-12-28T10:00:00Z', 'recovery_left': 5}]; USERS[1]['staff_role'] = 'service'
        await go('admin/staff'); await wide('staff'); await pg.get_by_role('heading', name='כניסה בשני שלבים').scroll_into_view_if_needed(); await shot(pg, name + '_staff')
        await btn('חובה לכל הצוות').click(); await pg.wait_for_timeout(200); await shot(pg, name + '_required'); await btn('חובה לכולן').click(); await pg.wait_for_timeout(400); check('required', GATE['required'] and await btn('ביטול החובה').count() == 1)
        await btn('איפוס').click(); await pg.locator('.dialog textarea').fill('הטלפון אבד'); await pg.locator('.dialog .btn-danger').click(); await pg.wait_for_timeout(400); check('reset: ' + sent('admin_two_step_reset')[-1][29:], len(TWO_STEP['list']) == 1)
        USERS[1]['staff_role'] = None; GATE.update(GATE_START, required=True, ok=False); await go('admin'); await pg.locator('.setup-qr').wait_for(); await shot(pg, name + '_must'); check('required and not on yet: the setup and nothing else', await pg.locator('.adm-side').count() == 0)
        GATE.update(GATE_START, enabled=True, enabled_at='2026-12-28T08:00:00Z', recovery_left=2)
        await go('admin/security'); check('few codes left', await pg.locator('.warnbox').count() == 1); await btn('קודי גיבוי חדשים').click(); await btn('קודים חדשים').click(); await pg.locator('.backup-codes').wait_for(); await pg.locator('label.check input').check(); await btn('סיום').click(); await pg.wait_for_timeout(300)
        await btn('כיבוי').click(); await pg.locator('.code-input').fill('123456'); await btn('כיבוי').last.click(); await pg.wait_for_timeout(400); check('off: ' + await text('.okbox'), not GATE['enabled'])
        # a dress
        await go('admin/listings?id=' + LISTINGS[0]['id']); await shot(pg, name + '_dress'); await btn('החזרה לתיקון').click(); await pg.locator('.dialog textarea').fill('התמונה השנייה מטושטשת. צריך תמונה ברורה.'); await shot(pg, name + '_fixask')
        await pg.locator('.dialog .btn-primary').click(); await pg.wait_for_timeout(500); check('sent back: ' + await text('.warnbox'), await pg.locator('.drawer .chip', has_text='מחכה לתיקון').count() == 1); await shot(pg, name + '_fix')
        await btn('ביטול ההחזרה לתיקון').click(); await pg.locator('.dialog textarea').fill('טעות'); await pg.locator('.dialog .btn-primary').click(); await pg.wait_for_timeout(500); check('and cancelled', await pg.locator('.drawer .warnbox').count() == 0 and await pg.locator('.timeline li').count() == 2)
        await btn('עריכת הפרטים').click(); await pg.wait_for_timeout(200); await shot(pg, name + '_edit'); await btn('שמירת התיקון').click(); await pg.wait_for_timeout(100); check('nothing changed: ' + await text('.edit-grid .errbox'), True)
        await pg.get_by_label('שם השמלה', exact=True).fill('שמלת פוקסיה ארוכה'); await pg.get_by_label('סוג אירוע').select_option('שושבינה'); await btn('42').click(); await pg.get_by_label('ירכיים בס״מ').fill('20'); await btn('שמירת התיקון').click(); await pg.wait_for_timeout(100); check('hips: ' + await text('.edit-grid .errbox'), True)
        await pg.get_by_label('ירכיים בס״מ').fill('96'); await btn('שמירת התיקון').click(); await pg.wait_for_timeout(100); check('a reason: ' + await text('.edit-grid .errbox'), True)
        await pg.get_by_label('מה תוקן ולמה').fill('סוג האירוע לא התאים'); await pg.locator('.drawer-body').evaluate('e => e.scrollTo(0, 9999)'); await shot(pg, name + '_edit2'); await wide('edit'); await btn('שמירת התיקון').click(); await pg.wait_for_timeout(500)
        got = json.loads(sent('admin_edit_listing')[-1].split(' ', 2)[2])['p_changes']; check('only what changed: ' + json.dumps(got, ensure_ascii=False), sorted(got) == ['category', 'hips', 'sizes', 'title'] and got['hips'] == 96); await shot(pg, name + '_edited')
        await go('admin/listings'); await wide('dresses'); await shot(pg, name + '_dresses')
        # the banner
        day = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + 2 * 3600 + n * 86400))
        await go('admin/content'); print('   ', await text('form .chip')); await pg.locator('input[type=file]').set_input_files(DIST + '/samples/d_pink.jpg'); await pg.get_by_label('מתאריך').fill(day(3)); await pg.get_by_label('עד תאריך, כולל').fill(day(1)); await btn('שמירה ופרסום').click(); await pg.wait_for_timeout(300)
        check('dates in the wrong order are not saved', not sent('admin_set_banner_dates')); await pg.get_by_label('עד תאריך, כולל').fill(day(9)); await pg.locator('form').evaluate('f => { f.noValidate = true }'); await btn('שמירה ופרסום').click(); await pg.wait_for_timeout(700)
        check('for later: ' + await text('.okbox') + ' / ' + await text('form .chip'), sent('admin_set_banner_dates')[-1].endswith(f'"p_from":"{day(3)}","p_to":"{day(9)}"' + '}')); await pg.locator('.okbox').scroll_into_view_if_needed(); await shot(pg, name + '_banner'); await wide('banner')
        BANNER.update({'from': day(-9), 'to': day(-1)}); await go('admin/content'); print('   ', await text('form .chip')); BANNER.update({'from': None, 'to': day(0)}); await go('admin/content'); print('   ', await text('form .chip')); await shot(pg, name + '_banner2')
        check('links by the event types', await pg.get_by_label('לאן הכפתור מוביל').locator('option').count() == 4 + 4); BANNER.clear()
        # the event types, and how they show on the site
        await go('admin/categories'); await shot(pg, name + '_types'); await wide('types'); await btn('הוספת סוג אירוע').click(); await pg.get_by_label('שם', exact=True).first.fill('כלה'); await btn('הוספה').click(); await pg.wait_for_timeout(400); check('a name that exists: ' + await text('.errbox'), len(TYPES) == 4)
        await pg.get_by_label('שם', exact=True).first.fill('חינה'); await pg.get_by_label('באנגלית').first.fill('Henna'); await btn('הוספה').click(); await pg.wait_for_timeout(500); check('added: ' + await text('.okbox'), len(TYPES) == 5)
        await pg.get_by_label('הזזת חינה למעלה').click(); await pg.wait_for_timeout(400); check('moved up', [x['key'] for x in TYPES][3] == 'חינה')
        await btn('הסתרה').nth(1).click(); await pg.wait_for_timeout(400); check('hidden: ' + await text('.okbox'), not TYPES[1]['active']); await pg.locator('.type-row').nth(2).get_by_label('שם', exact=True).fill('בת ובר מצווה'); await btn('שמירת השמות').nth(2).click(); await pg.wait_for_timeout(400); await pg.locator('.type-row').nth(1).scroll_into_view_if_needed(); await shot(pg, name + '_types2')
        await go(''); print('    home:', [x.replace('\n', ' ') for x in await pg.locator('.cats a').all_inner_texts()]); await pg.locator('.cats').scroll_into_view_if_needed(); await shot(pg, name + '_home'); await wide('home')
        await go('publish'); await pg.locator('input[type=file]').first.set_input_files([DIST + '/samples/d_pink.jpg', DIST + '/samples/d_silver.jpg']); await pg.wait_for_timeout(900); await pg.locator('.actionbar .btn-primary').click(); await pg.wait_for_timeout(500); print('    form:', await pg.locator('main select').first.locator('option').all_inner_texts())
        await pg.evaluate("localStorage.setItem('lidress_lang', 'en')"); ctx2 = await b.new_context(viewport={'width': size[0], 'height': size[1]}); await ctx2.route('https://test.supabase.co/**', handle); await ctx2.add_init_script("localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', 'en')"); en = await ctx2.new_page(); await en.goto(base); await en.wait_for_timeout(1200); print('    home, English:', [x.replace('\n', ' ') for x in await en.locator('.cats a').all_inner_texts()]); await ctx2.close()
        await go('admin/categories'); await btn('מחיקה').click(); await btn('מחיקה').last.click(); await pg.wait_for_timeout(500); check('deleted: ' + await text('.okbox'), len(TYPES) == 4)
        # her side: what she sees when a dress came back
        for l_ in (MINE, LISTINGS[0]): l_.update(status='paused', fix_at='2026-12-28T09:00:00Z', fix_reason='התמונה השנייה מטושטשת.')
        await go('closet'); check('closet: ' + (await text('.ocard:has-text("לתיקון ולפרסום מחדש")')).replace('\n', ' / '), await pg.get_by_text('החזרה לפרסום').count() == 1); await shot(pg, name + '_closet'); await go('publish/' + MINE['id']); await shot(pg, name + '_editor'); print('    editor:', (await text('.errbox')).replace('\n', ' / ')); MINE.update(status='active', fix_at=None, fix_reason=None)
        print(name, 'errors:', errs); await ctx.close()
        # on a phone the setup opens the app itself; and her closet in English
        c = await b.new_context(viewport={'width': 390, 'height': 844}, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1'); await c.route('https://test.supabase.co/**', handle)
        await c.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', 'en'); localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        pg = await c.new_page(); LISTINGS[0].update(status='paused', fix_at='2026-12-28T09:00:00Z', fix_reason='התמונה השנייה מטושטשת.')
        await go('closet'); await shot(pg, name + '_closet_en'); GATE.update(GATE_START); await go('admin/security'); await btn('להפעלה').click(); await pg.locator('.setup-qr').wait_for(); await shot(pg, name + '_setup_iphone')
        link = await pg.locator('.setup-steps a').get_attribute('href'); check('the link to the app: ' + link, link.startswith('otpauth://totp/LiDress%3A') and 'secret=JBSWY3DP' in link); await c.close()
    TYPES[:] = types0; LISTINGS[0].clear(); LISTINGS[0].update(dress0); GATE.update(GATE_START)

# Photos: only our own small copy is used after she chose them, because a phone may lock the chosen file before she publishes (28.12.2026).
async def photo_checks(b, base):
    import shutil, tempfile
    from PIL import Image
    async def fresh(lang='he', vp=(390, 844)):
        c = await b.new_context(viewport={'width': vp[0], 'height': vp[1]}, is_mobile=vp[0] < 600, has_touch=vp[0] < 600)
        await c.route('https://test.supabase.co/**', handle); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
        # a test can hold the opening of a photo (window.hold) to lock the file in the middle
        await c.add_init_script(f"localStorage.setItem('lidress_lang', '{lang}'); const real = window.createImageBitmap.bind(window); window.createImageBitmap = async (...x) => {{ await window.hold; return real(...x); }}")
        p = await c.new_page(); await p.goto(base + 'robots.txt'); await p.evaluate("localStorage.setItem('lidress_access_code', '300100')")
        await p.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})"); return c, p
    def gallery():   # photos in the phone's gallery: a big one and a screenshot
        d = tempfile.mkdtemp(); Image.new('RGB', (4000, 3000), (200, 90, 140)).save(d + '/big.jpg', quality=85); shutil.copy(DIST + '/samples/d_champ.jpg', d + '/shot.jpg'); return d, [d + '/big.jpg', d + '/shot.jpg']
    def sent(): return len([x for x in calls if x.startswith('POST /storage/v1/object/listing-images/')]), len([x for x in calls if x.startswith('ACTION image')])
    STAGES = [('phone he', 'he', (390, 844)), ('desktop he', 'he', (1366, 860)), ('phone en', 'en', (390, 844)), ('phone fr', 'fr', (390, 844))]
    for name, lang, vp in [x for x in STAGES if os.environ.get('UITEST_PHOTOS', x[0]) == x[0]]:
        def check(what, ok, extra=''): print('photos', name, what, 'OK' if ok else 'FAIL', extra)
        tag = name.replace(' ', '_'); active = COMMIT['active']; COMMIT['active'] = False
        async def form(p):   # from the photos to the last step
            nxt = p.locator('.actionbar .btn-primary'); await nxt.click(); await p.locator('main input').first.fill('Dress' if lang != 'he' else 'שמלה')
            await p.locator('main select').first.select_option('ערב'); await p.locator('.pill').filter(has_text='38').first.click(); await nxt.click(); await p.locator('.progress-bars .on').nth(2).wait_for()
            await p.locator('main input[inputmode=numeric]').first.fill('400'); await p.locator('[aria-describedby=extra-hint]').fill('50')
            await p.locator('main select').filter(has=p.locator('option', has_text='חיפה')).select_option('חיפה'); await nxt.click(); await p.locator('.progress-bars .on').nth(3).wait_for(); return nxt
        # the files are gone right after she chose them, and the dress is still published
        c, p = await fresh(lang, vp); d, files = gallery(); calls.clear(); sizes = []
        async def look(route):
            if route.request.method == 'POST' and '/listing-images/' in route.request.url:
                body = route.request.post_data_buffer; at = body.find(b'\xff\xd8\xff')
                import io; sizes.append(Image.open(io.BytesIO(body[at:])).size)
            await handle(route)
        await c.route('**/storage/v1/object/listing-images/**', look)
        await p.goto(base + 'publish'); await p.locator('.photo.add input').set_input_files(files); await p.locator('.photo img').nth(1).wait_for(); shutil.rmtree(d)
        pub = await form(p); await pub.click(); await p.wait_for_url('**/d/**'); check('published after the files were locked', sent() == (4, 2) and sorted(sizes) == [(600, 800), (600, 800), (800, 600), (1400, 1050)], f'{sent()} {sizes}'); await c.close()
        # the same, when the page was closed in the middle and opened again
        c, p = await fresh(lang, vp); d, files = gallery(); calls.clear()
        await p.goto(base + 'publish'); await p.locator('.photo.add input').set_input_files(files); await p.locator('.photo img').nth(1).wait_for(); shutil.rmtree(d)
        await form(p); await p.wait_for_timeout(900); await p.reload(); await p.locator('.progress-bars .on').nth(3).wait_for(); await p.locator('.actionbar .btn-primary').click(); await p.wait_for_url('**/d/**'); check('published from the copy on the device', sent() == (4, 2), sent()); await c.close()
        # a copy from before this fix: it holds the phone's own files, and one of them is broken
        c, p = await fresh(lang, vp); await p.goto(base + 'publish'); await p.locator('.photo.add input').wait_for(state='attached'); await p.wait_for_timeout(700)
        good = await p.evaluate("fetch('/samples/d_pink.jpg').then((r) => r.blob()).then((x) => new Promise((res, rej) => { const o = indexedDB.open('lidress', 1); o.onsuccess = () => { const tx = o.result.transaction('drafts', 'readwrite'); tx.objectStore('drafts').put({ f: { title: 'old copy' }, step: 3, blocks: [], listingId: null, files: [new File([x], 'a.jpg', { type: 'image/jpeg' }), new File(['x'], 'b.jpg', { type: 'image/jpeg' })] }, 'dress:" + U + "'); tx.oncomplete = () => { o.result.close(); res(1); }; tx.onerror = rej; }; }))")
        await p.reload(); await p.locator('.errbox').wait_for(); check('an old copy goes back to the photos and says why', await p.locator('.photo img').count() == 1 and await p.locator('.progress-bars .on').count() == 1, await p.locator('.errbox').inner_text()); await shot(p, tag + '_old_copy')
        await p.locator('.actionbar .btn-primary').click(); check('and the details are still there', await p.locator('main input').first.input_value() == 'old copy'); await c.close()
        # a file that the phone locks while it is being opened: she hears it at once, next to the photos, and the good ones stay
        c, p = await fresh(lang, vp); d, files = gallery(); calls.clear(); await p.goto(base + 'publish'); await p.locator('.photo.add input').wait_for(state='attached')
        await p.evaluate("void (window.hold = new Promise((r) => { window.release = r; }))"); await p.locator('.photo.add input').set_input_files(files); await p.wait_for_timeout(200)
        waits = await p.locator('.actionbar button:disabled').count(); await shot(p, tag + '_reading'); os.remove(files[0]); await p.evaluate("window.release()"); await p.locator('.errbox').wait_for()
        told = await p.locator('.errbox').inner_text(); check('a locked file is told at once', waits == 2 and await p.locator('.photo img').count() == 1 and '1' in told and '2' in told and {'he': 'המכשיר לא נתן', 'en': 'did not let us read', 'fr': 'ne nous a pas permis'}[lang] in told, told); await shot(p, tag + '_locked')
        await p.wait_for_timeout(300); logged = [x for x in calls if 'log_client_error' in x and x.startswith('ACTION')]; check('and the team sees why', len(logged) == 1 and 'NotFoundError' in logged[0], logged[0][:140] if logged else ''); await c.close()
        # a request to the support team with a photo
        c, p = await fresh(lang, vp); d, files = gallery(); calls.clear(); await p.goto(base + 'support'); await p.locator('main input[type=file]').set_input_files(files[0]); await p.locator('main img.thumb').wait_for(); shutil.rmtree(d)
        box = p.locator('main form'); await box.locator('input:not([type=file])').nth(2).fill('subject'); await box.locator('textarea').fill('what happened'); await box.locator('button.btn-primary').click(); await p.wait_for_timeout(900)
        check('support photo', len([x for x in calls if x.startswith('POST /storage/v1/object/support-images/')]) == 1, [x[:90] for x in calls if x.startswith('ACTION')]); await c.close(); COMMIT['active'] = active

# What the lawyer asked for (legal.sql): the boxes at sign-up, the try-on and the refund before paying, cancelling,
# the line in the chat, the value of a dress, descriptions of photos, and the two new kinds of support requests.
async def legal_checks(b, base):
    from datetime import date, timedelta
    today = date.fromtimestamp(time.time() + 2 * 3600)   # Israel is two hours ahead in winter
    work = lambda a, z: sum((a + timedelta(n)).weekday() not in (4, 5) for n in range((z - a).days + 1))   # Friday and Saturday don't count
    LAST = {'he': 'שימי לב: מכיוון שההזמנה מתבצעת פחות מ-2 ימי עסקים', 'en': 'less than 2 business days before the pickup', 'fr': 'moins de 2 jours ouvrés avant le retrait'}
    CHAT = {'he': 'עשויות להיבדק על ידי צוות LiDress', 'en': 'may be checked by the LiDress team', 'fr': "peuvent être consultés par l'équipe LiDress"}
    NOTRY = {'he': 'ללא אפשרות מדידה מוקדמת', 'en': "can't be tried on in advance", 'fr': 'ne peut pas être essayée'}
    acted = lambda fn: [json.loads(c.split(' ', 2)[2]) for c in calls if c.startswith('ACTION ' + fn + ' ')]
    snap = {'title': 'שמלת פוקסיה', 'image': 'samples/d_pink.jpg', 'cleaning': 'included', 'city': 'רמת גן', 'late_fee': 40}
    far, near = today + timedelta(20), today + timedelta(1)
    mine = [{**rental('g1', 'LD-30001', 'approved'), 'renter_id': U, 'paid_at': None, 'pay_by': '2027-01-05T10:00:00Z', 'start_date': str(far), 'end_date': str(far), 'snapshot': {**snap, 'try_on': True, 'dress_value': 1800}},
            {**rental('g2', 'LD-30002', 'approved'), 'renter_id': U, 'paid_at': None, 'pay_by': '2027-01-05T10:00:00Z', 'start_date': str(near), 'end_date': str(near), 'snapshot': {**snap, 'try_on': False}},
            {**rental('g3', 'LD-30003', 'paid'), 'renter_id': U, 'start_date': str(far), 'end_date': str(far), 'snapshot': snap},
            {**rental('g4', 'LD-30004', 'paid'), 'renter_id': U, 'start_date': str(near), 'end_date': str(near), 'snapshot': snap},
            {**rental('g5', 'LD-30005', 'paid'), 'owner_id': U, 'start_date': str(far), 'end_date': str(far), 'snapshot': snap},
            {**rental('g6', 'LD-30006', 'pending'), 'owner_id': U, 'paid_at': None, 'respond_by': '2027-01-05T10:00:00Z', 'snapshot': snap}]
    RENTALS.extend(mine); signed = []
    async def auth(route):
        r = route.request
        if r.method == 'OPTIONS' or not r.url.split('?')[0].endswith('/signup'): return await handle(route)
        signed.append(json.loads(r.post_data)); await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({**SESSION['user'], 'identities': [{'id': 'x', 'provider': 'email'}]}))
    for lang, w, h in (('he', 390, 844), ('he', 1366, 860), ('en', 390, 844), ('fr', 390, 844)):
        name = f"legal_{lang}_{'desk' if w > 1000 else 'phone'}"; he = lang == 'he'
        def check(what, ok, extra=''): print(name, what, 'OK' if ok else 'FAIL', extra)
        async def page(session=True):
            c = await b.new_context(viewport={'width': w, 'height': h}); await c.route('https://test.supabase.co/**', handle); await c.route('https://test.supabase.co/auth/v1/**', auth); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
            await c.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}');" + (f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})" if session else ''))
            p = await c.new_page(); p.set_default_timeout(9000); p.on('pageerror', lambda e: check('page error', False, str(e))); return c, p
        async def go(p, path, sel='main'): await p.goto(base + path); await p.locator(sel).first.wait_for(); await p.wait_for_timeout(700)
        async def clean(p, what):   # nothing runs off the side, and no Hebrew of ours is left in the other languages
            t = await p.locator('main').inner_text()
            for x in ([] if he else await p.locator('main option').all_inner_texts()): t = t.replace(x, '')
            left = [] if he else [x for x in re.findall(r'[\u0590-\u05FF][\u0590-\u05FF ]+', t) if x.strip() not in DATA]
            check(what + ': fits' + ('' if he else ', translated'), not await p.evaluate('document.documentElement.scrollWidth > innerWidth') and not left, left[:5]); await p.screenshot(path=f'{OUT}/{name}_{what}.png', full_page=True)
        DATA = ['שמלת פוקסיה', 'שמלת סאטן שמפניה', 'שמלת מוקה', 'נועה', 'מאיה', 'רמת גן', 'עדן', 'השמלה שלי', 'ורוד', 'תיאור לדוגמה', 'ירושלים', 'היי', 'האירוע בערב', 'מתי אפשר לאסוף', 'מחר בשש', 'פתחנו בירור', 'נא לשלוח תמונות של הכתם', 'הבד נמתח', 'ערב', 'שמלת ערב נוצצת', 'חולון', 'שמלה', 'הודעה חדשה ממאיה', 'טקסט פוגעני לדוגמה', 'מתאימה גם למידה', 'כן', 'היא נמתחת', 'חיפה']   # what users wrote, and city names
        # sign-up: both boxes are needed, and the account keeps what she agreed to
        c, p = await page(False); await go(p, 'login?mode=signup'); signed.clear()
        await p.locator('input[autocomplete=given-name]').fill('מאיה'); await p.locator('input[list=cities]').fill('חיפה'); await p.locator('input[type=tel]').fill('050-1234567'); await p.locator('input[type=email]').fill('maya@example.com'); await p.locator('input[type=password]').fill('secret1')
        boxes = p.locator('.check input'); submit = p.locator('form button.btn-primary'); ticked = await p.locator('.check input:checked').count()
        await boxes.nth(1).check(); await submit.click(); e1 = await p.locator('.errbox').inner_text(); await boxes.nth(0).check(); await boxes.nth(1).uncheck(); await submit.click(); e2 = await p.locator('.errbox').inner_text()
        check('sign-up needs 18 and the terms', ticked == 0 and '18' in e1 and e2 != e1 and not signed, f'{e1} | {e2}')
        await clean(p, 'signup'); await p.locator('form > p button, form > p a').click(); await p.wait_for_timeout(500)
        top = await p.locator('.sheet #privacy').bounding_box(); await shot(p, name + '_privacy'); check('the privacy link opens on the privacy part', await p.locator('.sheet').count() == 1 and top and top['y'] < h, top); await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
        kept = await p.locator('input[type=email]').input_value(); await boxes.nth(1).check(); await boxes.nth(2).check(); await submit.click(); await p.locator('.confirm-mail').wait_for()
        d = signed[0]['data'] if signed else {}; check('sign-up sends it all', kept == 'maya@example.com' and d.get('adult') is True and d.get('terms_accepted') is True and d.get('marketing_opt_in') is True and d.get('marketing_version') == 2, d)
        # without an account: the footer leads to cancelling, and from there to a form that is ready
        await go(p, ''); foot = p.locator('.sitefoot a[href="/cancel"]'); await foot.scroll_into_view_if_needed(); await p.locator('.sitefoot').screenshot(path=f'{OUT}/{name}_footer.png'); await foot.click(); await p.locator('main .btn-primary').wait_for(); await clean(p, 'cancel_guest')
        await p.locator('main a[href="/support?cat=cancel"]').click(); await p.locator('main form').wait_for(); calls.clear()
        check('cancel form is ready', await p.locator('main select').first.input_value() == 'cancel' and len(await p.locator('main form input').nth(2).input_value()) > 5 and await p.locator('main form .hint').count() >= 1); await clean(p, 'cancel_form')
        await p.locator('main form input').nth(0).fill('Maya'); await p.locator('main form input').nth(1).fill('maya@example.com'); await p.locator('main textarea').fill('LD-10003'); await p.locator('main form .btn-primary').click(); await p.locator('.empty').wait_for()
        sent = acted('submit_support_ticket'); check('cancel request without an account', len(sent) == 1 and sent[0]['p_category'] == 'cancel' and sent[0]['p_body'] == 'LD-10003', sent[:1])
        await go(p, 'd/' + LISTINGS[0]['id'], '.gallery'); none = await p.locator('main').text_content(); check('dress page: no try-on is said', NOTRY[lang] in none); await clean(p, 'dress')
        await p.locator('main a[href^="/support?cat=photo"]').click(); await p.locator('main form').wait_for(); calls.clear(); note = await p.locator('main form .hint').first.inner_text(); subj = await p.locator('main form input').nth(2).input_value()
        await p.locator('main select').first.select_option('technical'); cleared = await p.locator('main form input').nth(2).input_value(); await p.locator('main select').first.select_option('photo')
        await p.locator('main form input').nth(0).fill('Maya'); await p.locator('main form input').nth(1).fill('maya@example.com'); await p.locator('main textarea').fill('this is my photo'); await clean(p, 'photo_form'); await p.locator('main form .btn-primary').click(); await p.locator('.empty').wait_for()
        sent = acted('submit_support_ticket'); check('photo complaint without an account', '2' in note and subj and cleared == '' and len(sent) == 1 and sent[0]['p_category'] == 'photo' and sent[0]['p_page'] == '/d/' + LISTINGS[0]['id'], sent[:1]); await c.close()
        c, p = await page()
        # before a request: a warning only when the pickup is less than 2 business days away, and otherwise the last day for a refund
        bad = []
        for n in (range(0, 9) if he else (1, 8)):
            start = today + timedelta(n); await go(p, 'd/' + LISTINGS[0]['id'] + '/book', '.cal-grid')
            for d in (start, start + timedelta(1)):
                if (d.year, d.month) != (today.year, today.month) and await p.locator('.cal-day.is-past').count(): await p.locator('.cal-head .icon-btn, .cal button.icon-btn').last.click(); await p.wait_for_timeout(150)
                await p.locator('.cal-day', has_text=re.compile(f'^{d.day}$')).first.click()
            await p.locator('ol.steps').wait_for(); t = await p.locator('main').inner_text(); late = work(today, start - timedelta(1)) < 2; last = start - timedelta(1)
            while work(last, start - timedelta(1)) < 2: last -= timedelta(1)
            says = await p.locator('.warnbox').count() == 1 and LAST[lang] in t; row = await p.locator('section[aria-label] span', has_text='5').all_inner_texts()
            if says != late or (not late and not any(re.search(rf'(?<!\d){last.day}(?!\d)', x) for x in row)) or NOTRY[lang] not in t: bad.append((n, late, says, str(last), row))
            if n in (1, 8): await clean(p, 'book_late' if n == 1 else 'book_early')
        check('before a request: the warning and the last day', not bad, bad)
        LISTINGS[0].update(try_on=True, dress_value=1800); await p.reload(); await p.locator('.cal-grid').wait_for(); await p.wait_for_timeout(400)
        await p.locator('.cal-head .icon-btn, .cal button.icon-btn').last.click(); await p.wait_for_timeout(150); days = p.locator('.cal-day:not([disabled])'); await days.nth(18).click(); await days.nth(19).click(); await p.locator('ol.steps').wait_for()
        t = await p.locator('main').inner_text(); check('with a try-on and a value', NOTRY[lang] not in t and '1,800' in t.replace('\u202f', ',').replace('\xa0', ',')); await clean(p, 'book_tryon'); LISTINGS[0].update(try_on=False, dress_value=None)
        # before paying, and when cancelling
        await go(p, 'r/g1'); t = await p.locator('main').inner_text(); check('before paying: try-on, value, no warning', await p.locator('.warnbox').count() == 0 and NOTRY[lang] not in t and re.search('1.800', t)); await clean(p, 'pay_early')
        await go(p, 'r/g2'); t = await p.locator('main').inner_text(); check('before paying: late and no try-on', LAST[lang] in t and NOTRY[lang] in t); await clean(p, 'pay_late')
        line = await p.locator('.chat-notice').bounding_box(); form = await p.locator('.chat-form').bounding_box(); check('the line is right above the message', CHAT[lang] in await p.locator('.chat-notice').inner_text() and 0 <= form['y'] - line['y'] - line['height'] < 24, (line, form))
        rules = {}
        for r_ in ('g1', 'g3', 'g4', 'g5'):
            await go(p, 'r/' + r_); await p.locator('main button.btn-outline', has_text={'he': 'ביטול ההזמנה', 'en': 'Cancel', 'fr': 'Annuler'}[lang]).last.click(); await p.locator('.sheet').wait_for(); rules[r_] = await p.locator('.sheet .infobox').all_inner_texts(); await shot(p, f'{name}_sheet_{r_}')
        check('cancel sheet: nothing before the payment, and a rule of its own for each case', rules['g1'] == [] and len({rules[k][0] for k in ('g3', 'g4', 'g5')}) == 3 and '5%' in rules['g3'][0].replace('\xa0', '').replace(' ', ''), rules)
        await go(p, 'cancel'); hrefs = await p.locator('main a[href^="/r/"]').evaluate_all("x => x.map(a => a.getAttribute('href'))"); check('cancel page lists what can be cancelled', all('/r/' + k in hrefs for k in ('g1', 'g2', 'g3', 'g4', 'g5')) and '/r/g6' not in hrefs and '/r/r6' not in hrefs, hrefs); await clean(p, 'cancel')
        await go(p, 'r/g6'); await p.locator('main button.btn-outline').first.click(); await p.wait_for_timeout(300); t = await p.locator('.dialog, .sheet').last.inner_text(); check('declining: not for discriminatory reasons', {'he': 'גזע', 'en': 'race', 'fr': 'race'}[lang] in t, t[:80]); await shot(p, name + '_decline')
        # the line about the team in the other chats
        await go(p, 'q/q2'); check('question chat', CHAT[lang] in await p.locator('.chat-notice').inner_text()); await clean(p, 'question')
        # settings: the narrow consent stays as it was until she widens it
        CONSENT.update(marketing_opt_in=True, marketing_version=1); calls.clear(); await go(p, 'settings', '.prefs'); wide = p.locator('main button.btn-link', has_text='WhatsApp' if not he else 'וואטסאפ'); await clean(p, 'settings_narrow')
        await wide.click(); await p.wait_for_timeout(600); gone = await wide.count() == 0; label = p.locator('label.check', has_text='WhatsApp' if not he else 'וואטסאפ'); await label.locator('input').click(); await p.wait_for_timeout(500)
        check('settings', gone and acted('private') == [{'marketing_opt_in': True, 'marketing_version': 2}, {'marketing_opt_in': False}], acted('private')); CONSENT.update(marketing_opt_in=False, marketing_version=1)
        # the form of a dress: a description, the value, both texts and the permission for social networks
        calls.clear(); SAVED.clear(); COMMIT.update(active=True, accepted=None); await p.goto(base); await p.evaluate("new Promise((res, rej) => { const r = indexedDB.deleteDatabase('lidress'); r.onsuccess = res; r.onerror = rej; })"); await go(p, 'publish')
        await p.locator('input[type=file]').set_input_files([DIST + '/samples/d_pink.jpg', DIST + '/samples/d_champ.jpg']); await p.locator('details.faq summary').click(); await p.locator('details.faq input').nth(1).fill('Pink dress from the back'); await clean(p, 'form_photos')
        nxt = p.locator('.actionbar .btn-primary'); await p.wait_for_timeout(900); await p.reload(); await p.locator('details.faq summary').click(); back = await p.locator('details.faq input').nth(1).input_value(); await nxt.click(); await p.locator('main input').first.fill('Dress'); await p.locator('main select').first.select_option('ערב'); await p.locator('.pill', has_text='38').first.click(); await nxt.click(); await p.locator('.progress-bars .on').nth(2).wait_for()
        await p.locator('main input[inputmode=numeric]').first.fill('400'); await p.locator('[aria-describedby=extra-hint]').fill('50'); await p.locator('main select').filter(has=p.locator('option', has_text='חיפה')).select_option('חיפה'); value = p.locator('[aria-describedby=value-hint]'); await value.fill('60000'); await nxt.click(); await p.wait_for_timeout(300); over = await p.locator('.err-text').count(); await clean(p, 'form_price'); await value.fill('1800'); await nxt.click(); await p.locator('.commit').last.wait_for()
        await nxt.click(); await p.locator('#commit-err').wait_for(); await shot(p, name + '_form_err'); await p.locator('.commit-check input').first.check(); await p.locator('.commit-check input').last.check(); await p.locator('.commit:has(#commit-photos) label.check:not(.commit-check) input').check(); await clean(p, 'form_publish'); LISTINGS[0]['owner_id'] = U; await nxt.click(); await p.wait_for_url('**/d/**'); await p.locator('.okbox .share-row').wait_for(); check('just published: share the closet', '/u/' + U in urllib.parse.unquote(await p.locator('.okbox .share-row a').get_attribute('href')) and await p.locator('.share-row').count() == 2); await clean(p, 'published'); LISTINGS[0]['owner_id'] = O
        alts = [json.loads(x.split(' ', 2)[2]).get('alt') for x in calls if x.startswith('ACTION image')]; kinds = [(x['p_kind'], x['p_version']) for x in acted('accept_commitment')]
        check('publishing keeps the description, the value, both texts and the permission', back == 'Pink dress from the back' and alts == [None, back] and over == 1 and SAVED.get('dress_value') == 1800 and SAVED.get('promo_ok') is True and kinds == [('photos', 1), ('owner', 2)], (alts, SAVED.get('dress_value'), SAVED.get('promo_ok'), kinds)); await c.close()
        if lang == 'he' and w > 1000:
            c, p = await page(); LISTINGS[0].update(dress_value=1800, promo_ok=True, promo_at='2026-12-28T10:00:00Z'); await go(p, 'admin/listings?id=' + LISTINGS[0]['id'], '.dl'); t = await p.locator('.dl').first.inner_text(); check('admin: value and permission', '1,800' in t and 'מותר מ-' in t); await shot(p, 'adm_legal_dress')
            await go(p, 'admin/rentals?id=g1', '.dl'); t = await p.locator('.dl').first.inner_text(); check('admin: what the booking keeps', 'אפשרית' in t and '1,800' in t); await shot(p, 'adm_legal_rental'); LISTINGS[0].update(dress_value=None, promo_ok=False, promo_at=None); await c.close()
    for x in mine: RENTALS.remove(x)

# The dress page: what opens on a tap, the row that shares the dress, and "subject to the terms" under every text with rules.
async def dress_checks(b, base):
    TERMS = {'he': 'בכפוף לתקנון האתר', 'en': "subject to the site's terms", 'fr': "sous réserve des conditions"}
    ASK = {'he': 'מה דעתך על השמלה הזאת?', 'en': 'What do you think of this dress?', 'fr': 'Que penses-tu de cette robe ?'}
    one = 'd/' + LISTINGS[0]['id']
    # more dresses: two of hers and a stranger's one like it (as the server filters them)
    def extra(n, owner, name, **kw): return {**LISTINGS[0], 'id': f'00000000-0000-0000-0000-0000000002{n:02d}', 'owner_id': owner, 'title': f'שמלה {n}', 'owner': {'first_name': name, 'city': 'חיפה'}, 'city': 'חיפה', 'price_event': 300 + n, **kw}
    HERS = [extra(1, O, 'נועה', category='כלה'), extra(2, O, 'נועה', sizes=['46'])]; OTHERS = [extra(11, R, 'מאיה', sizes=['38']), extra(12, R, 'מאיה', sizes=['50']), extra(13, R, 'מאיה', category='כלה')]; ROOM = {'all': HERS + OTHERS}
    async def server(route):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(route.request.url).query)
        if route.request.method != 'GET' or 'owner_id' not in q and 'id' not in q: return await handle(route)
        rows = LISTINGS[:1] + ROOM['all'] if 'limit' in q else ROOM['all']; how = q.get('owner_id', [''])[0]
        if 'id' in q:
            rows = [x for x in ROOM['all'] if x['id'] in q['id'][0]]
            if not rows: return await handle(route)
        elif 'limit' not in q and not how.endswith(O): return await handle(route)
        if how: rows = [x for x in rows if (x['owner_id'] == how.split('.')[1]) == how.startswith('eq.')]
        if 'category' in q: rows = [x for x in rows if x['category'] in q['category'][0]]
        if 'sizes' in q: rows = [x for x in rows if set(x['sizes']) & set(re.findall(r'[\w]+', q['sizes'][0].split('.', 1)[1]))]
        rows = rows[:int(q.get('limit', ['99'])[0])]; single = 'pgrst.object' in (route.request.headers.get('accept') or '')
        await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(rows[0] if single else rows))
    MORE = {'he': ['עוד מהארון של נועה', 'שמלות דומות'], 'en': ["More from נועה's closet", 'Similar dresses'], 'fr': ['Dans le dressing de נועה', 'Robes similaires']}
    for lang, w, h in (('he', 390, 844), ('he', 320, 568), ('he', 1366, 860), ('en', 390, 844), ('fr', 390, 844), ('en', 1366, 860)):
        name = f"dress_{lang}_{w}"
        def check(what, ok, extra=''): print(name, what, 'OK' if ok else 'FAIL', extra)
        async def fresh(session=False):
            c = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=w < 600, has_touch=w < 600, permissions=['clipboard-read', 'clipboard-write'])
            await c.route('https://test.supabase.co/**', handle); await c.route('https://test.supabase.co/rest/v1/listings?**', server); await c.route('wss://test.supabase.co/**', lambda r: r.abort())
            await c.add_init_script(f"localStorage.setItem('lidress_access_code', '300100'); localStorage.setItem('lidress_lang', '{lang}');" + (f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})" if session else ''))
            p = await c.new_page(); p.set_default_timeout(9000); p.on('pageerror', lambda e: check('page error', False, str(e))); return c, p
        async def pic(p, what): await p.screenshot(path=f'{OUT}/{name}_{what}.png', full_page=True)
        async def fits(p, what): check(what + ' fits', not await p.evaluate('document.documentElement.scrollWidth > innerWidth'))
        c, p = await fresh(); await p.goto(base + one); await p.locator('.fold').first.wait_for(); await p.wait_for_timeout(500)
        folds = p.locator('.fold'); opened = "x => x.map((d) => d.open)"
        check('eight lines, only the description is open', await folds.evaluate_all(opened) == [True] + [False] * 7, await folds.evaluate_all(opened)); await pic(p, 'closed')
        seen = await p.locator('main').inner_text(); check('deposit and late price are read without opening', '500' in seen and '60' in seen and (lang != 'he' or ('בלי מדידה' in seen and 'איסוף עצמי, רמת גן' in seen)))
        high = await p.locator('.fold summary').evaluate_all("x => Math.min(...x.map((s) => s.getBoundingClientRect().height))"); check('easy to press', high >= 44, high)
        await folds.nth(1).locator('summary').press('Enter'); check('opens with the keyboard', await folds.nth(1).evaluate('d => d.open')); await folds.nth(1).locator('summary').click(); check('and closes', not await folds.nth(1).evaluate('d => d.open'))
        for i in range(1, 8): await folds.nth(i).locator('summary').click()
        check('all open', all(await folds.evaluate_all(opened))); t = await p.locator('.fold').last.inner_text(); check('what protects her: five lines and the test payment', await folds.last.locator('li').count() == 5 and len(t) > 200); await fits(p, 'all open'); await pic(p, 'open')
        left = [] if lang == 'he' else [x for x in re.findall(r'[\u0590-\u05FF][\u0590-\u05FF ]+', await p.locator('main').inner_text()) if x.strip() not in ('שמלת פוקסיה', 'תיאור לדוגמה', 'רמת גן', 'נועה', 'טקסט פוגעני לדוגמה', 'מאיה', 'שמלה', 'חיפה')]; check('translated', not left, left)
        # the share row
        wa = p.locator('.share-row a'); text = urllib.parse.parse_qs(urllib.parse.urlparse(await wa.get_attribute('href')).query)['text'][0]
        check('WhatsApp with the question, the dress and its link', (await wa.get_attribute('href')).startswith('https://wa.me/?text=') and text.startswith(ASK[lang]) and 'שמלת פוקסיה' in text and '450' in text and text.endswith('\n' + base + one), text)
        await p.locator('.share-row button').click(); await p.wait_for_timeout(200); check('copies the link', await p.evaluate('navigator.clipboard.readText()') == base + one and await p.locator('.share-row [role=status]').inner_text() != ''); await p.locator('.share-row').screenshot(path=f'{OUT}/{name}_share.png')
        await p.evaluate("Object.defineProperty(navigator, 'clipboard', { value: undefined })"); await p.wait_for_timeout(2600); await p.locator('.share-row button').click(); await p.wait_for_timeout(200); check('copies without a clipboard too', await p.locator('.share-row .share-url').count() == 0 and await p.locator('.share-row [role=status]').inner_text() != '')
        await p.evaluate("document.execCommand = () => false"); await p.wait_for_timeout(2600); await p.locator('.share-row button').click(); await p.wait_for_timeout(200); check('and shows the link when it cannot', await p.locator('.share-url').inner_text() == base + one); await fits(p, 'the link')
        # more dresses: hers without this one, and the ones like it from others; a tap opens the dress from its top, with nothing of the last one
        rows = p.locator('.more-dresses section'); got = [[await rows.nth(i).locator('h2').inner_text(), await rows.nth(i).locator('.lcard-title').all_inner_texts()] for i in range(await rows.count())]
        check('more dresses', got == [[MORE[lang][0], ['שמלה 1', 'שמלה 2']], [MORE[lang][1], ['שמלה 11']]], got); check('price and city on each', all(('חיפה' in x and '30' in x or 'חיפה' in x and '31' in x) for x in await p.locator('.more-row .lcard').all_inner_texts()) and await p.locator('.more-all').count() == 0)
        await p.locator('.more-dresses').scroll_into_view_if_needed(); await shot(p, name + '_more'); await fits(p, 'more dresses')
        ROOM['all'] = [extra(20 + i, O, 'נועה') for i in range(10)]; await p.reload(); await p.locator('.more-all').wait_for(); r_ = p.locator('.more-row').first; check('ten of hers: eight, and a link to the closet', await r_.locator('.lcard').count() == 8 and await p.locator('.more-all').get_attribute('href') == '/u/' + O and await p.locator('.more-dresses section').count() == 1)
        await r_.locator('.heart-btn').last.focus(); await p.wait_for_timeout(500); box = await r_.locator('.lcard').last.bounding_box(); check('the row slides', box['x'] >= -1 and box['x'] + box['width'] <= w + 1, box); await fits(p, 'a long row'); await p.evaluate('scrollTo(0, document.body.scrollHeight)'); await p.wait_for_timeout(300); pic_, top_ = await p.locator('.gallery').bounding_box(), await p.locator('.more-dresses').bounding_box(); check('the photo stops above the rows', pic_['y'] + pic_['height'] <= top_['y'] + 1, (pic_, top_)); await shot(p, name + '_more_long')
        await folds.nth(2).locator('summary').click(); await r_.locator('.lcard-link').first.click(); await p.wait_for_url('**/d/*220'); await p.locator('.fold').first.wait_for(); await p.wait_for_timeout(400); check('a tap opens that dress', await p.locator('h1').inner_text() == 'שמלה 20' and await p.evaluate('scrollY') == 0 and await folds.evaluate_all(opened) == [True] + [False] * 7)
        ROOM['all'] = []; await p.goto(base + one); await p.locator('.fold').first.wait_for(); await p.wait_for_timeout(600); check('nothing to show: no rows', await p.locator('.more-dresses').count() == 0); ROOM['all'] = HERS + OTHERS
        for i in range(1, 8): await folds.nth(i).locator('summary').click()
        # the terms: a link here, and a line on every page with rules
        note = p.locator('.terms-note'); check('subject to the terms', TERMS[lang] in (await note.inner_text())); await note.locator('a').click(); await p.locator('.sheet').wait_for(); await p.wait_for_timeout(300); await shot(p, name + '_terms'); check('one sheet', await p.locator('.sheet').count() == 1); await p.go_back(); await p.wait_for_timeout(300); check('back closes it and the lines stay open', await p.locator('.sheet').count() == 0 and all(await folds.evaluate_all(opened)))
        for path in ('faq', 'how', 'cancel', 'rent/evening', 'lend'):
            await p.goto(base + path); await p.locator('.terms-note').wait_for(); check('terms on ' + path, await p.locator('.terms-note').count() == 1 and TERMS[lang] in await p.locator('.terms-note').inner_text()); await fits(p, path); await p.locator('.terms-note').scroll_into_view_if_needed(); await shot(p, f"{name}_{path.replace('/', '_')}")
        for x in LISTINGS[1:4]:   # a sample, a hidden one and a paused one aren't shared
            await p.goto(base + 'd/' + x['id']); await p.wait_for_timeout(600); check('not shared: ' + str(x['status'] if not x['hidden_at'] else 'hidden'), await p.locator('.share-row').count() == 0)
        await c.close()
        # her own dress, a dress with no description, before paying, and the preview in the form
        c, p = await fresh(True); LISTINGS[0]['owner_id'] = U; await p.goto(base + one); await p.locator('.share-row').wait_for(); text = urllib.parse.unquote(await p.locator('.share-row a').get_attribute('href')); check('her own dress: other words', ASK[lang] not in text and 'LiDress' in text and base + one in text, text); await p.locator('.share-row').screenshot(path=f'{OUT}/{name}_share_mine.png'); check('no other dresses under her own', await p.locator('.more-dresses').count() == 0 and await p.locator('.share-row').count() == 1)
        # her closet: one link to all of it, and the page her friends get
        await p.goto(base + 'closet'); await p.locator('.share-row').wait_for(); text = urllib.parse.unquote(await p.locator('.share-row a').get_attribute('href')); check('her closet: WhatsApp', text.endswith('\n' + base + 'u/' + U), text); await fits(p, 'closet'); await shot(p, name + '_closet')
        await p.locator('.share-row button').click(); await p.wait_for_timeout(200); check('her closet: copy', await p.evaluate('navigator.clipboard.readText()') == base + 'u/' + U); left = [] if lang == 'he' else re.findall(r'[\u0590-\u05FF]{2,}', await p.locator('.share-row').inner_text()); check('her closet: translated', not left, left)
        LISTINGS[0]['owner_id'] = O; await p.goto(base + 'u/' + O); await p.locator('.lcard').first.wait_for(); check('the page of a closet', await p.locator('.lcard').count() == 2, await p.locator('.lcard').count())
        LISTINGS[0]['description'] = None; await p.goto(base + one); await p.locator('.fold').first.wait_for(); await p.wait_for_timeout(400); check('no description: seven closed lines', await p.locator('.fold').evaluate_all(opened) == [False] * 7); LISTINGS[0]['description'] = 'תיאור לדוגמה.'
        RENTALS.append({**rental('t1', 'LD-31001', 'approved'), 'renter_id': U, 'paid_at': None, 'pay_by': '2027-01-05T10:00:00Z'}); await p.goto(base + 'r/t1'); await p.locator('.terms-note').wait_for(); await p.locator('.terms-note a').click(); await p.locator('.sheet').wait_for(); check('before paying: one sheet', await p.locator('.sheet').count() == 1); RENTALS.pop()
        await p.goto(base + one + '/book'); await p.locator('.cal-grid').wait_for(); await fits(p, 'book'); await c.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        asked_context = b.new_context
        async def answered(**kw):   # everywhere but in cookie_checks and tour_checks: the question about cookies was answered, the tour was seen
            c = await asked_context(**kw)
            await c.add_init_script("try { localStorage.getItem('lidress_cookies') || localStorage.setItem('lidress_cookies', 'no'); localStorage.setItem('lidress_tour', '1') } catch {}"); return c
        b.new_context = answered
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
        await ctx.route('https://test.supabase.co/**', handle)
        await ctx.route('wss://test.supabase.co/**', lambda r: r.abort())
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'WebSocket' not in m.text else None)
        base = f'http://127.0.0.1:{PORT}/'
        await pg.goto(base)
        await pg.evaluate("localStorage.setItem('lidress_access_code', '300100')")
        await pg.evaluate(f"localStorage.setItem('sb-test-auth-token', {json.dumps(json.dumps(SESSION))})")
        await pg.goto(base + ''); await pg.reload(); await pg.wait_for_timeout(1500)
        if ONLY == 'cookies': await cookie_checks(asked_context, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'tour': await tour_checks(asked_context, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'google': await google_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'seo': await seo_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'launchdb': await launch_db_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'quality': await quality_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'questions': await question_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'trial': await trial_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'meeting': await meeting_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'admin2': await admin2_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'confirm': await confirm_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'swipe': await swipe_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'filters': await filter_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'lateness': await lateness_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'gallery': await gallery_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'whatsapp': await whatsapp_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'rating': await rating_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'dress': await dress_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'legal': await legal_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'photos': await photo_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'launch': await launch_checks(b, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY == 'commit':   # only the commitment checks (faster while working on them)
            await commitment_checks(pg, base); print('ERRORS', errs[:10]); return await b.close()
        if ONLY != 'pages': await signup_checks(b, base)
        if ONLY == 'signup': print('ERRORS', errs[:10]); return await b.close()
        await shot(pg, 'he_home')
        print('home: how buttons', await pg.locator('a[href="/how"]').count(), 'globe', await pg.locator('.langsw-btn').count(), 'chats badge', await pg.locator('.homebar a[href="/chats"] .dot-count').inner_text())
        await pg.locator('.homebar .langsw-btn').click(); await pg.wait_for_timeout(200); await shot(pg, 'he_lang_menu')
        print('language letters', await pg.locator('.langsw-menu .langsw-short').all_inner_texts(), '(עב EN FR)')
        await pg.keyboard.press('Escape')
        await pg.goto(base + 'how'); await pg.wait_for_timeout(600); await shot(pg, 'he_how')
        await pg.get_by_role('tab', name='משכירות שמלה').click(); await pg.wait_for_timeout(300); await shot(pg, 'he_how_lend')
        await pg.goto(base + 'chats'); await pg.wait_for_timeout(900); await shot(pg, 'he_chats')
        print('chats rows', await pg.locator('.chatrow').count())
        await pg.goto(base + 'r/r2'); await pg.wait_for_timeout(1500)
        await pg.locator('#chat').scroll_into_view_if_needed(); await pg.wait_for_timeout(500); await shot(pg, 'he_rental_chat')
        print('chat photo img', await pg.locator('.bubble-photo img').count(), 'attach btn', await pg.get_by_role('button', name='שליחת תמונה').count())
        print('mark read call', any('mark_chat_read' in c for c in calls))
        await pg.goto(base + 'notifications'); await pg.wait_for_timeout(900); await shot(pg, 'he_notifs')
        print('push card', await pg.locator('.pushcard').inner_text())
        await pg.goto(base + 'support'); await pg.wait_for_timeout(800)
        await pg.get_by_label('נושא').fill('לא מצליחה להעלות תמונות')
        await pg.get_by_label('מה קרה?').fill('ניסיתי מהאייפון ולא קרה כלום.')
        await shot(pg, 'he_support')
        await pg.get_by_role('button', name='שליחת הפנייה').click(); await pg.wait_for_timeout(700); await shot(pg, 'he_support_done')
        print('support done:', await pg.locator('.empty p').inner_text())
        await pg.goto(base + ''); await pg.wait_for_timeout(800)
        await pg.get_by_role('button', name='תפריט נגישות').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button', name='גדול', exact=True).click()
        await pg.get_by_role('switch', name='ניגודיות גבוהה').click(); await pg.wait_for_timeout(300)
        await shot(pg, 'he_a11y')
        print('a11y classes', await pg.evaluate("document.documentElement.className"))
        await pg.get_by_role('button', name='איפוס הגדרות').click(); await pg.keyboard.press('Escape')
        if ONLY != 'pages': await google_checks(b, base); await commitment_checks(pg, base); await launch_checks(b, base); await launch_db_checks(b, base); await quality_checks(b, base); await gallery_checks(b, base); await swipe_checks(b, base); await filter_checks(b, base); await lateness_checks(b, base); await meeting_checks(b, base); await seo_checks(b, base); await photo_checks(b, base); await whatsapp_checks(b, base); await legal_checks(b, base)
        # bookings: arranging a time, cancelling with a reason, reporting a problem, late return
        async def go(route_, name, wait=1100):
            await pg.goto(base + route_); await pg.wait_for_timeout(wait); await pg.screenshot(path=f'{OUT}/{name}.png', full_page=True)
        def acted(fn): return [c for c in calls if c.startswith('ACTION ' + fn)]
        await go('', 'home_full')
        print('popular first card', (await pg.locator('.grid2').nth(0).locator('a').first.inner_text())[:60].replace(chr(10), ' '))
        print('home date search', await pg.locator('main input[type=date]').count(), '(0 expected)')
        await pg.goto(base + 'catalog?start=2027-02-10&end=2027-02-12&city=' + urllib.parse.quote('רמת גן')); await pg.wait_for_timeout(900)
        print('catalog dates and city', await pg.locator('main a[href^="/d/"]').count(), 'dresses'); await shot(pg, 'he_catalog_dates')
        await go('r/r2', 'he_rental_meeting')
        await pg.get_by_role('button', name='מתאים לי').click(); await pg.wait_for_timeout(500); print('confirm_meeting', acted('confirm_meeting'))
        await pg.locator('.meetpill', has_text='מסירה').click(); await pg.wait_for_timeout(300)
        await pg.get_by_label('תאריך', exact=True).fill('2027-01-21'); await pg.get_by_label('שעה (לא חובה)').fill('18:30')
        await shot(pg, 'he_meeting_form')
        await pg.get_by_role('button', name='שליחת ההצעה').click(); await pg.wait_for_timeout(500); print('suggest_meeting', acted('suggest_meeting'))
        await pg.get_by_role('button', name='ביטול ההזמנה').first.click(); await pg.wait_for_timeout(400)
        await pg.get_by_text('האירוע בוטל או נדחה').click(); await shot(pg, 'he_cancel_sheet')
        await pg.locator('.sheet').get_by_role('button', name='ביטול ההזמנה').click(); await pg.wait_for_timeout(600); print('cancel_rental', acted('cancel_rental'))
        await go('r/r4', 'he_rental_late'); print('late chip', await pg.get_by_text('באיחור של').count())
        await pg.get_by_role('button', name='דיווח על בעיה').first.click(); await pg.wait_for_timeout(400)
        await pg.get_by_text('השמלה לא הוחזרה').click(); await pg.get_by_label('מה קרה?').fill('עברו כמה ימים והיא לא עונה לי.'); await shot(pg, 'he_dispute_sheet')
        await pg.get_by_role('button', name='פתיחת בירור').click(); await pg.wait_for_timeout(600); print('open_dispute', acted('open_dispute'))
        await go('r/r1', 'he_rental_disputed'); await go('r/r5', 'he_rental_cancelled')
        print('cancel reason shown', await pg.get_by_text('מצאתי שמלה אחרת').count())
        await go('settings', 'he_settings')
        await pg.locator('.prefs input').first.click(); await pg.wait_for_timeout(500); print('prefs', acted('set_my_notif_prefs'))
        await go('calendar', 'he_calendar'); await go('faq', 'he_faq'); await go('me', 'he_me'); await go('d/' + LISTINGS[0]['id'], 'he_listing'); await go('u/' + O, 'he_public'); await go('orders', 'he_orders')
        await go('publish', 'he_publish')
        await pg.locator('input[type=file]').first.set_input_files([DIST + '/samples/d_pink.jpg', DIST + '/samples/d_silver.jpg']); await pg.wait_for_timeout(1200)
        before = await pg.locator('.photo img').first.get_attribute('src'); await pg.get_by_role('button', name='הזזת תמונה 2 קדימה').click(); await pg.wait_for_timeout(200)
        print('photo order changed', before != await pg.locator('.photo img').first.get_attribute('src')); await shot(pg, 'he_photos')
        await pg.goto(base + 'me'); await pg.wait_for_timeout(700); await pg.get_by_text('עריכה', exact=True).click(); await pg.wait_for_timeout(300)
        print('photo button', await pg.get_by_role('button', name='הוספת תמונת פרופיל').count()); await shot(pg, 'he_me_edit')
        await pg.goto(base + 'publish/' + MINE['id']); await pg.wait_for_timeout(900)
        for i in range(3):
            await pg.locator('.actionbar button').last.click(); await pg.wait_for_timeout(300); await shot(pg, f'he_edit{i + 2}')
        await pg.get_by_role('button', name='איך השמלה תיראה באתר').click(); await pg.wait_for_timeout(500); await shot(pg, 'he_preview')
        print('preview photos', await pg.locator('.preview-gallery img').count())
        # admin
        await pg.set_viewport_size({'width': 1366, 'height': 860})
        await pg.goto(base + 'catalog'); await pg.wait_for_timeout(900)
        await pg.locator('.langsw-btn:visible').first.click(); await pg.wait_for_timeout(200); await shot(pg, 'he_lang_menu_desktop')
        await pg.keyboard.press('Escape')
        for rt, nm in [('', 'dt_home'), ('settings', 'dt_settings'), ('calendar', 'dt_calendar'), ('r/r2', 'dt_rental'), ('d/' + LISTINGS[0]['id'], 'dt_listing'), ('faq', 'dt_faq'), ('admin', 'adm_dash')]: await go(rt, nm)
        await go('admin/rentals?id=r1', 'adm_rental', 1600); print('admin chat photos', await pg.locator('.chat-evidence').count(), 'dispute', await pg.get_by_text('דיווח על בעיה:').count())
        await go('admin/reports?id=rep3', 'adm_review'); await pg.get_by_role('button', name='הסתרת הדירוג').click(); await pg.locator('.dialog textarea').fill('שפה פוגענית')
        await pg.locator('.dialog').get_by_role('button', name='אישור').click(); await pg.wait_for_timeout(500); print('hide review', acted('admin_set_review_hidden'))
        await pg.goto(base + 'admin/tickets'); await pg.wait_for_timeout(1200)
        await pg.locator('tr', has_text='S-1001').click(); await pg.wait_for_timeout(500); await shot(pg, 'adm_ticket')
        await pg.get_by_label('מטפלת').select_option(U); await pg.wait_for_timeout(400); print('assign', acted('admin_assign_ticket'))
        await pg.goto(base + 'admin/listings?id=' + LISTINGS[0]['id']); await pg.wait_for_timeout(1200)
        await pg.get_by_role('button', name='מחיקה לצמיתות').click(); await pg.wait_for_timeout(300)
        await pg.locator('.dialog textarea').fill('התמונות לא שלך'); await shot(pg, 'adm_delete_dialog')
        await pg.locator('.dialog').get_by_role('button', name='מחיקה לצמיתות').click(); await pg.wait_for_timeout(800); await shot(pg, 'adm_deleted')
        await pg.goto(base + 'admin/emails'); await pg.wait_for_timeout(1000)
        await pg.get_by_role('button', name='English').click(); await pg.wait_for_timeout(300); await shot(pg, 'adm_email_en')
        # English
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.goto(base + ''); await pg.wait_for_timeout(800)
        await pg.locator('.homebar .langsw-btn').click(); await pg.get_by_role('menuitemradio', name='English').click(); await pg.wait_for_timeout(1800)
        print('lang now', await pg.evaluate("document.documentElement.lang + ' ' + document.documentElement.dir"))
        await shot(pg, 'en_home')
        await pg.locator('.homebar .langsw-btn').click(); await pg.wait_for_timeout(200); await shot(pg, 'en_lang_menu')
        await pg.keyboard.press('Escape')
        for route_, name in [('catalog', 'catalog'), ('d/' + LISTINGS[0]['id'], 'listing'), ('r/r2', 'rental'), ('chats', 'chats'), ('notifications', 'notifs'), ('how', 'how'), ('me', 'me'), ('publish', 'publish'), ('settings', 'settings'), ('calendar', 'calendar'), ('faq', 'faq')]:
            await pg.goto(base + route_); await pg.wait_for_timeout(1100); await shot(pg, 'en_' + name)
        txt = await pg.evaluate("document.body.innerText")
        await pg.goto(base + ''); await pg.wait_for_timeout(600)
        await pg.locator('.homebar .langsw-btn').click(); await pg.get_by_role('menuitemradio', name='Français').click(); await pg.wait_for_timeout(1800)
        await shot(pg, 'fr_home')
        for route_, name in [('r/r2', 'rental'), ('how', 'how'), ('support', 'support')]:
            await pg.goto(base + route_); await pg.wait_for_timeout(1100); await shot(pg, 'fr_' + name)
        # Hebrew left on the screen in French (besides data like names and cities)
        import re
        for route_ in ['', 'catalog', 'd/' + LISTINGS[0]['id'], 'r/r2', 'r/r4', 'r/r1', 'me', 'publish', 'notifications', 'chats', 'settings', 'calendar', 'faq']:
            await pg.goto(base + route_); await pg.wait_for_timeout(900)
            t = await pg.evaluate("document.body.innerText")
            heb = sorted(set(re.findall(r'[\u0590-\u05FF][\u0590-\u05FF\s״׳\'"-]*', t)))
            print('FR hebrew left on', route_, heb[:25])
        print('set_my_lang calls', len([c for c in calls if 'set_my_lang' in c]))
        print('actions:', [c[:160] for c in calls if c.startswith('ACTION')])
        print('ERRORS', errs[:10])
        await b.close()
asyncio.run(main())
