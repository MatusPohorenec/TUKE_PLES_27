// node tools/api-smoke.mjs [baseUrl] [origin] [--venue vestibul]
// Smoke test of every API route against a running local API (default http://localhost:8787/api, e.g. npm run dev):
// globe, place detail, search, the gate and the venue's status (before the ball: onboarding only, lights from the
// admin only, deleting every light; the day of the ball, the opening and the ball; after the ball: read only; the
// ball's night machine), confirmation of attendance, submit + undo, live/summary,
// guests' photos (upload, metadata stripped, moderation, the wall's feed, undo, the photo modes), archive photos of
// the opening (admin upload, 3 per year, hide, replace, switch), feedback, admin login,
// moderation, scene, access code. It puts the venue's status and photo mode back where it found them.
// --venue vestibul tests the student lobby's routes (/api/vestibul/…, its own database) instead of the ball's, and
// every run checks that its lights never show in the other venue. With an origin (e.g. http://localhost:4173, the
// cross-origin setup in CLAUDE.md) every response must carry CORS headers. It writes test lights (undone again),
// a feedback row and audit rows, so it refuses non-local servers. The admin password comes from the repository
// .env and is never printed. The ball's opening turns into the ball CEREMONY_SECONDS after its start (night.ts): run
// the API and this test with a short one, e.g. CEREMONY_SECONDS=3 for both (the test waits it out several times).
// The mails about the onboarding (notify.ts): with EMAILER_URL=http://127.0.0.1:8799, any EMAILER_ACCOUNT,
// NOTIFY_ERRORS_TO=errors@example.com and NOTIFY_ATTENDEES_TO=attendees@example.com in the environment of both, this
// test plays the emailer and checks them, the guests' own confirmations (guestmail.ts) too (start the API anew for each
// run: it keeps mails that nobody took). Against an API that would send its mails to anybody else the test does not run.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

// VENUES in packages/shared/src/constants.ts: path prefix and event of each venue
const VENUES = { ples: { prefix: '', event: 'ples-2027' }, vestibul: { prefix: '/vestibul', event: 'vestibul' } };
const args = process.argv.slice(2);
const venueAt = args.indexOf('--venue');
const venueKey = venueAt >= 0 ? args.splice(venueAt, 2)[1] : 'ples';
const venue = VENUES[venueKey];
if (!venue) {
  console.error(`unknown venue ${venueKey}: one of ${Object.keys(VENUES).join(', ')}`);
  process.exit(2);
}
const root = (args[0] ?? 'http://localhost:8787/api').replace(/\/+$/, '');
const origin = args[1];
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(root)) {
  console.error(`refusing ${root}: the smoke test writes data, run it against a local API only`);
  process.exit(2);
}
// the API has to run with the same CEREMONY_SECONDS (its default, 370 s, would make every wait take six minutes)
const CEREMONY_SECONDS = Number(process.env.CEREMONY_SECONDS) || 370;
if (venueKey === 'ples' && !(CEREMONY_SECONDS <= 15)) {
  console.error('the ball\'s opening lasts CEREMONY_SECONDS: start the API and this test with CEREMONY_SECONDS=3 (in the environment of both)');
  process.exit(2);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** The mails the API sent, when this test plays the emailer. */
const mails = [];
/** Whose mails this emailer does not take now, as if it were down. */
const refusing = new Set();
const { EMAILER_URL, NOTIFY_ERRORS_TO, NOTIFY_ATTENDEES_TO } = process.env;
if (EMAILER_URL) {
  createServer(async (req, res) => {
    const sent = new Response(await new Response(req).arrayBuffer(), { headers: { 'content-type': req.headers['content-type'] } });
    let mail;
    if (req.url === '/api/Email/create-including-attachment') {
      const { File: file, ...fields } = Object.fromEntries(await sent.formData());
      mail = Object.fromEntries(Object.entries(fields).map(([name, value]) => [name[0].toLowerCase() + name.slice(1), value]));
      mail.file = { name: file.name, type: file.type, content: await file.text() };
    } else mail = await sent.json();
    if (refusing.has(mail.to)) res.statusCode = 503; else mails.push(mail);
    res.end();
  }).listen(Number(new URL(EMAILER_URL).port), '127.0.0.1');
}
/** The first value of `find` that is something, waited for at most `seconds`. */
async function soon(find, seconds) {
  for (let i = 0; i < seconds * 10 && !await find(); i++) await sleep(100);
  return find();
}
/** The first mail about something (words of its subject), waited for at most `seconds`. */
const mailAbout = (words, seconds) => soon(() => mails.find(m => m.subject.includes(words)), seconds);
const mailsTo = address => mails.filter(m => m.to === address);
const base = root + venue.prefix;
const EV = `/events/${venue.event}`;
const others = Object.entries(VENUES).filter(([key]) => key !== venueKey);
console.log(`venue ${venueKey}: ${base}`);
const env = Object.fromEntries(readFileSync(fileURLToPath(new URL('../.env', import.meta.url)), 'utf8').split(/\r?\n/).filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const device = crypto.randomUUID().replace(/-/g, ''); // a new browser per run: the rate limits never trip
// a 48 × 32 JPEG with an EXIF block holding a GPS position: the API must keep the picture and drop the EXIF
const TINY_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4QCwRXhpZgAATU0AKgAAAAgAAwEPAAIAAAAIAAAAMgEQAAIAAAAIAAAAOoglAAQAAAABAAAAQgAAAABUZXN0Q2FtAE1vZGVsIFgAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAHgAAwACAAAAAkUAAAAABAAFAAAAAwAAAJAAAAAAAAAAMAAAAAEAAAArAAAAAQAAADEAAAABAAAAFQAAAAEAAAAOAAAAAQAAACwAAAAB/9sAQwAKBwcIBwYKCAgICwoKCw4YEA4NDQ4dFRYRGCMfJSQiHyIhJis3LyYpNCkhIjBBMTQ5Oz4+PiUuRElDPEg3PT47/9sAQwEKCwsODQ4cEBAcOygiKDs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7/8AAEQgAIAAwAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8A5L7N7UfZvaryzWbSLGtzCzN0AcHP+c1Q1LVFtZfJtwsjqfnJ6D2+teqq7Zi6SWpoWHhnU9Ut5riysnmih++y4HOM4GfvH2GTyPUVQ+ze1W9C+Imr6FZzWkMdu8cvzAsuGRsY3A9Ow4II4+uasWs2Lxln3xsBnaVzk+gI/ripVarzPm26B7ODWgn2b2o+ze1VItccTEywqYyeAvVR/WtW9vLWyiDM4dnXcirzuHrn096p15IFSizn0tN0RLHDHoaYYAOCSCKv0VfIiTMWP/TI4WJwyk9P8+lJHG0k0qLyEbHStIxoZBIVG8DANCxojMyqAXOWI71Ps9R3KgtCR0NNe2KgHp9av0113KRVciC5/9k=', 'base64');
let cookie = '';
let failures = 0;

async function call(method, path, body, headers = {}) {
  const h = { ...headers };
  if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (origin && res.headers.get('access-control-allow-origin') !== origin) { failures++; console.log('  ! missing CORS header on', method, path); }
  return { status: res.status, json, headers: res.headers };
}
/** A multipart photo upload (the guest form's FormData): the fields as JSON, the picture and its small copy. */
async function sendPhoto(meta, { photo = TINY_JPEG, thumb = TINY_JPEG, dev = device } = {}) {
  const form = new FormData();
  if (meta !== undefined) form.append('meta', JSON.stringify(meta));
  form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'photo.jpg');
  form.append('thumb', new Blob([thumb], { type: 'image/jpeg' }), 'thumb.jpg');
  const h = { 'x-device-id': dev };
  if (origin) h.origin = origin;
  if (cookie) h.cookie = cookie;
  const res = await fetch(`${base}${EV}/photos`, { method: 'POST', headers: h, body: form });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (origin && res.headers.get('access-control-allow-origin') !== origin) { failures++; console.log('  ! missing CORS header on POST photos'); }
  return { status: res.status, json };
}
/** The bytes of a photo as a visitor (or the admin) gets them. */
async function photoBytes(id, size) {
  const h = cookie ? { cookie } : {};
  const res = await fetch(`${base}${EV}/photos/${id}${size ? `?size=${size}` : ''}`, { headers: h });
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), bytes: Buffer.from(await res.arrayBuffer()) };
}

/** An archive photo as the admin sends it (multipart: the fields as JSON, the picture and its small copy). */
async function sendArchive(method, path, meta, { photo = TINY_JPEG, thumb = TINY_JPEG } = {}) {
  const form = new FormData();
  if (meta !== undefined) form.append('meta', JSON.stringify(meta));
  if (photo) form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'photo.jpg');
  if (thumb) form.append('thumb', new Blob([thumb], { type: 'image/jpeg' }), 'thumb.jpg');
  const h = {};
  if (origin) h.origin = origin;
  if (cookie) h.cookie = cookie;
  const res = await fetch(base + path, { method, headers: h, body: form });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (origin && res.headers.get('access-control-allow-origin') !== origin) { failures++; console.log('  ! missing CORS header on', method, path); }
  return { status: res.status, json };
}
/** The bytes of an archive photo as a visitor (or the admin) gets them. */
async function archiveBytes(id, v = '0', size) {
  const h = cookie ? { cookie } : {};
  const res = await fetch(`${base}${EV}/archive/${id}?v=${encodeURIComponent(v)}${size ? `&size=${size}` : ''}`, { headers: h });
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), bytes: Buffer.from(await res.arrayBuffer()) };
}

/** Runs a request as a visitor, without the admin cookie. */
async function anonymous(request) {
  const saved = cookie;
  cookie = '';
  try { return await request(); } finally { cookie = saved; }
}
function check(label, ok, extra = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` – ${extra}` : ''}`);
}
/** Light count of every other venue whose database is up, read uncached (live with a cursor past every light). */
async function otherTotals() {
  const result = {};
  for (const [key, other] of others) {
    const res = await fetch(`${root}${other.prefix}/events/${other.event}/live?after=2000000000`);
    result[key] = res.status === 200 ? (await res.json()).totals.pins : `HTTP ${res.status}`;
  }
  return result;
}

const health = await call('GET', '/health');
check('health', health.status === 200 && health.json.database === 'up' && health.json.venue === venueKey, JSON.stringify(health.json));
if (!EMAILER_URL && Object.values(health.json.notifications ?? {}).some(Boolean)) {
  console.error('refusing: this API sends mails about the onboarding; start it without NOTIFY_*, or see the mails in the header of this file');
  process.exit(2);
}
for (const [key, other] of others) {
  // the event of this venue does not exist in the other venue's database, and the other way round
  const res = await fetch(`${root}${other.prefix}${EV}`);
  check(`event of ${venueKey} unknown in ${key}`, res.status === 404 || res.status === 503, `HTTP ${res.status}`);
  const back = await call('GET', `/events/${other.event}`);
  check(`event of ${key} unknown in ${venueKey}`, back.status === 404, `HTTP ${back.status}`);
}
const othersBefore = await otherTotals();

const globe = await call('GET', '/globe');
const g = globe.json;
check('globe from database', globe.status === 200 && g.source === 'database', `${g.stats?.places} places, ${g.stats?.institutions} institutions, ${g.stats?.links} links, ${g.stats?.countries} countries, version ${g.version}`);
const withSince = g.places?.filter(p => p.since !== null).length;
const first = g.places?.[0];
check('globe place shape', first && typeof first.lat === 'number' && Array.isArray(first.groups) && typeof first.institutions === 'number', JSON.stringify(first));
check('globe since years', withSince > 700, `${withSince} places with a year, min ${Math.min(...g.places.filter(p => p.since).map(p => p.since))}`);
const etag = globe.headers.get('etag');
const again = await call('GET', '/globe', undefined, { 'if-none-match': etag });
check('globe ETag 304', again.status === 304);

const place = await call('GET', `/globe/places/${first.id}`);
check('place detail', place.status === 200 && place.json.institutions?.length > 0 && Array.isArray(place.json.institutions[0].links[0].tukeUnits), `${place.json.name}: ${place.json.institutions?.length} institutions`);
const badPlace = await call('GET', '/globe/places/x1');
check('place invalid id 400', badPlace.status === 400);

for (const q of ['kosice', 'Košice', 'wien', 'mnich', 'praha', 'slov', 'sao paulo']) {
  const s = await call('GET', `/gazetteer/search?q=${encodeURIComponent(q)}`);
  check(`search "${q}"`, s.status === 200 && s.json.hits.length > 0, s.json.hits?.slice(0, 4).map(h => `${h.kind}:${h.name}`).join(', '));
}
const short = await call('GET', '/gazetteer/search?q=k');
check('search too short 400', short.status === 400);

// ---------------------------------------------------------------- admin login, the venue's status and the gate
const noSession = await call('GET', '/admin/me');
check('admin without session 401', noSession.status === 401);
const wrong = await call('POST', '/admin/login', { password: 'definitely-wrong' });
check('admin wrong password 401', wrong.status === 401);
const gateVisitor = await call('GET', '/gate');
const login = await call('POST', '/admin/login', { password: env.ADMIN_PASSWORD });
check('admin login', login.status === 200 && cookie.startsWith('ples_admin='), `cookie ${cookie ? 'set' : 'missing'}; ${login.headers.get('set-cookie')?.replace(/ples_admin=[^;]+/, 'ples_admin=…')}`);
const me = await call('GET', '/admin/me');
check('admin me', me.status === 200);
const ev = await call('GET', `/admin${EV}`);
check('admin event', ev.status === 200, JSON.stringify(ev.json));
const startStatus = ev.json.status;
// gateOf in packages/shared/src/constants.ts
const gateOf = s => (s === 'live' || s === 'closed' ? 'open' : s === 'open' ? 'onboarding' : 'off');
check('gate for visitors follows the status', gateVisitor.status === 200 && gateVisitor.json.admin === false && gateVisitor.json.state === gateOf(startStatus), `${startStatus} -> ${JSON.stringify(gateVisitor.json)}`);
const gateAdmin = await call('GET', '/gate');
check('gate knows the admin', gateAdmin.status === 200 && gateAdmin.json.admin === true, JSON.stringify(gateAdmin.json));
// the ball's night machine (NIGHT and NIGHT_AUTO in packages/shared/src/night.ts), copied here as the spec the API has
// to follow; the ball's status and show change only by a step from the state the page saw (the answers carry the state
// as `night`), the lobby sets its status directly. `wait`: the opening turns into the ball by itself.
const NIGHT = {
  off: { on: 'before' },
  before: { day: 'day' },
  day: { start: 'ceremony', reset: 'before' },
  ceremony: { rewind: 'day', wait: 'ball' },
  ball: { close: 'after', rewind: 'day' },
  after: { reopen: 'ball', reset: 'before' },
};
const nightOf = e => e?.night;
const waitCeremony = () => sleep(CEREMONY_SECONDS * 1000 + 500);
/** The actions on the shortest way through NIGHT (breadth first). */
function nightPath(from, to) {
  const prev = { [from]: null };
  const queue = [from];
  while (queue.length) {
    const state = queue.shift();
    for (const [action, next] of Object.entries(NIGHT[state] ?? {})) if (!(next in prev)) { prev[next] = [state, action]; queue.push(next); }
  }
  const actions = [];
  for (let state = to; prev[state]; state = prev[state][0]) actions.unshift(prev[state][1]);
  return actions;
}
/** The ball: step through the table to `target`; the event as the last answer gave it. */
async function nightTo(target) {
  let res = await call('GET', `/admin${EV}`);
  for (const action of nightPath(nightOf(res.json), target)) {
    if (action === 'wait') { await waitCeremony(); res = await call('GET', `/admin${EV}`); continue; }
    res = await call('PATCH', `/admin${EV}`, { action, from: nightOf(res.json) });
    if (res.status !== 200) break;
  }
  return res.json;
}
const startNight = venueKey === 'ples' ? nightOf(ev.json) : null;
const NIGHT_OF_STATUS = { draft: 'off', open: 'before', live: 'day', closed: 'after' };
const setStatus = async status => (venueKey === 'ples' ? await nightTo(NIGHT_OF_STATUS[status]) : (await call('PATCH', `/admin${EV}`, { status })).json)?.status;

// ---------------------------------------------------------------- before the ball: only the onboarding
check('status open (before the ball)', (await setStatus('open')) === 'open');
const gateOpen = await anonymous(() => call('GET', '/gate'));
check('gate before the ball: onboarding', gateOpen.json.state === 'onboarding' && gateOpen.json.admin === false, JSON.stringify(gateOpen.json));
// open pages ask the gate every 10 s: right after a switch in /admin it must tell the new status and a new change stamp
check('gate tells the status and when it changed', gateOpen.json.status === 'open' && typeof gateOpen.json.changed === 'string', JSON.stringify(gateOpen.json));
const early = await anonymous(() => call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'erasmus_study' }, { 'x-device-id': device }));
check('light from a visitor before the ball 409', early.status === 409, `HTTP ${early.status}`);
const adminLight = await call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'erasmus_study' }, { 'x-device-id': device });
check('light from the admin before the ball', adminLight.status === 201, `HTTP ${adminLight.status}`);
if (adminLight.json?.submissionId) await call('DELETE', `${EV}/submissions/${adminLight.json.submissionId}`, undefined, { 'x-device-id': device });
// „Zmazať všetky svetlá" (test lights before the ball): only when the event has no lights of its own, which it would delete
const lightsAtStart = (await call('GET', '/admin/pins?limit=500')).json.pins?.length;
if (lightsAtStart === 0) {
  const photosWere = (await call('GET', `/admin${EV}`)).json.photos;
  await call('PATCH', `/admin${EV}`, { photos: 'auto' });
  const testLight = await call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }, { countryCode: 'PE' }], visitKind: 'travel' }, { 'x-device-id': device });
  const testPhoto = await sendPhoto({ kind: 'place', pinId: testLight.json.pins?.[0]?.id });
  const keptPhoto = await sendPhoto({ kind: 'ball' });
  check('a test light with a photo before the ball', testLight.status === 201 && testPhoto.status === 201 && keptPhoto.status === 201, `${testLight.status} ${testPhoto.status} ${keptPhoto.status}`);
  const all = await call('DELETE', '/admin/pins');
  check('admin deletes every light before the ball', all.status === 200 && all.json.deleted === 2 && (await call('GET', '/admin/pins')).json.pins.length === 0, `HTTP ${all.status} ${JSON.stringify(all.json)}`);
  const photosLeft = (await call('GET', '/admin/photos')).json.photos ?? [];
  check('the photos of the lights go with them, a ball photo stays', !photosLeft.some(p => p.id === testPhoto.json.id) && photosLeft.some(p => p.id === keptPhoto.json.id), `${photosLeft.length} photos`);
  await call('DELETE', `/admin/photos/${keptPhoto.json.id}`);
  await call('PATCH', `/admin${EV}`, { photos: photosWere });
  check('deleting every light needs the admin 401', (await anonymous(() => call('DELETE', '/admin/pins'))).status === 401);
} else console.log(`note deleting every light skipped: the event has ${lightsAtStart} lights of its own`);

// the guests' own mails leave only for the ball, and only with an emailer
const guestMails = Boolean(EMAILER_URL) && venueKey === 'ples';
const attendee = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Hosť Ľščťžý', affiliation: 'FEI TUKE', companion: 'Skúšobný Doprovod', email: ' Guest@example.com ' }, { 'x-device-id': device }));
check('attendance with a companion confirmed', attendee.status === 201 && typeof attendee.json.id === 'number' && attendee.json.name === 'Skúšobný Hosť Ľščťžý' && attendee.json.companion === 'Skúšobný Doprovod', `${attendee.status} ${JSON.stringify(attendee.json)}`);
check('… says where the confirmation goes', attendee.json.email === (guestMails ? 'Guest@example.com' : null), JSON.stringify(attendee.json));
const alone = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Sólo', affiliation: 'Hosť' }, { 'x-device-id': device }));
check('attendance without an address (a page opened before the form asked for it)', alone.status === 201 && alone.json.email === null, `${alone.status} ${JSON.stringify(alone.json)}`);
const badAddress = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Hosť', affiliation: 'Hosť', email: 'guest@example.com, eva@example.com' }, { 'x-device-id': device }));
check('attendance with two addresses in one 400', badAddress.status === 400, `HTTP ${badAddress.status}`);
check('attendance without a companion', alone.status === 201 && alone.json.companion === null, `${alone.status} ${JSON.stringify(alone.json)}`);
// a browser remembers its confirmation and asks whether the organisers deleted it since
const forgotten = async id => anonymous(() => call('GET', `${EV}/attendees/mine`, undefined, id && { 'x-device-id': id }));
const stands = await forgotten(device);
check('a confirmation that stands is not reported as deleted', stands.status === 200 && stands.json.deleted === false, `${stands.status} ${JSON.stringify(stands.json)}`);
check('… only by a page that says which browser it is 400', (await forgotten()).status === 400);
const badAttendee = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'X', affiliation: '' }, { 'x-device-id': device }));
check('attendance without name and affiliation 400', badAttendee.status === 400, `HTTP ${badAttendee.status}`);
const badCompanion = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Hosť', affiliation: 'Hosť', companion: 'X' }, { 'x-device-id': device }));
check('attendance with a one-letter companion 400', badCompanion.status === 400, `HTTP ${badCompanion.status}`);
const attendees = await call('GET', '/admin/attendees');
check('admin attendance list', attendees.status === 200 && attendees.json.attendees.some(a => a.id === attendee.json.id && a.affiliation === 'FEI TUKE' && a.companion === 'Skúšobný Doprovod') && attendees.json.attendees.some(a => a.id === alone.json.id && a.companion === null), `${attendees.json.attendees?.length} confirmed`);
if (EMAILER_URL && venueKey === 'ples') {
  const mail = await mailAbout('nová registrácia', 5);
  check('mail about a confirmed attendance', mail?.to === NOTIFY_ATTENDEES_TO && mail.subject === 'Ples TUKE 2027: nová registrácia (2 osoby)' && !mail.file, `${mail?.subject} -> ${mail?.to}`);
  check('… with the names, only in the text', mail?.body.includes('Skúšobný Hosť Ľščťžý s doprovodom (Skúšobný Doprovod)') && !mail.subject.includes('Hosť'), mail?.body.replace(/<[^>]+>/g, ' '));
}
const listed = async id => (await call('GET', '/admin/attendees')).json.attendees.find(a => a.id === id);
check('the list has the address, none for who gave none', (await listed(attendee.json.id)).email === 'Guest@example.com' && (await listed(alone.json.id)).email === null, JSON.stringify(await listed(attendee.json.id)));
const setAddress = (id, email) => call('PATCH', `/admin/attendees/${id}`, { email });
check('an address is changed by the admin only 401', (await anonymous(() => setAddress(alone.json.id, 'late@example.com'))).status === 401);
check('… to a valid one 400', (await setAddress(alone.json.id, 'late@example')).status === 400);
check('… of a guest who is on the list 404', (await setAddress(999999999, 'late@example.com')).status === 404);
refusing.add('down@example.com');
const waiting = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Čakajúci', affiliation: 'Hosť', email: 'down@example.com' }, { 'x-device-id': device }));
if (guestMails) {
  const [mail] = await soon(() => mailsTo('Guest@example.com').length && mailsTo('Guest@example.com'), 5) || [];
  check('mail to the guest', mail?.subject === 'Ples TUKE 2027: potvrdenie účasti' && !('replyTo' in mail), `${mail?.subject} -> ${mail?.to}`);
  check('… with the names, only in the text', mail?.body.includes('Skúšobný Hosť Ľščťžý s doprovodom (Skúšobný Doprovod)'), mail?.body.replace(/<[^>]+>/g, ' '));
  const calendar = readFileSync(new URL('../apps/web/public/ples-tuke-2027.ics', import.meta.url), 'utf8');
  check('… with the ball for a calendar, the same file as on the web', mail?.file?.name === 'Ples TUKE 2027.ics' && mail.originalFileName === mail.file.name && mail.file.type === 'text/calendar' && mail.file.content === calendar, `${mail?.file?.name} ${mail?.file?.type} ${mail?.file?.content.match(/DTSTART:.*/)?.[0]}`);
  check('… recorded', Boolean(await soon(async () => (await listed(attendee.json.id)).mailedAt, 5)));
}
const attendeesVisitor = await anonymous(() => call('GET', '/admin/attendees'));
check('attendance list needs the admin 401', attendeesVisitor.status === 401, `HTTP ${attendeesVisitor.status}`);

// ---------------------------------------------------------------- an emailer that is down, an address from the admin
if (guestMails) {
  check('attendance while the emailer is down', waiting.status === 201 && waiting.json.email === 'down@example.com', `${waiting.status} ${JSON.stringify(waiting.json)}`);
  await sleep(500);
  check('… its mail waits', mailsTo('down@example.com').length === 0 && (await listed(waiting.json.id)).mailedAt === null, JSON.stringify(await listed(waiting.json.id)));
  refusing.clear();
}
check('the admin adds a missing address', (await setAddress(alone.json.id, 'late@example.com')).status === 200 && (await listed(alone.json.id)).email === 'late@example.com');
if (guestMails) {
  check('… its mail leaves, and the one that waited', Boolean(await soon(() => mailsTo('late@example.com').length && mailsTo('down@example.com').length, 5)), mails.map(m => m.to).join(', '));
  check('… both recorded', Boolean(await soon(async () => (await listed(alone.json.id)).mailedAt && (await listed(waiting.json.id)).mailedAt, 5)));
  await setAddress(alone.json.id, 'late@example.com');
  check('the same address again sends the confirmation again', Boolean(await soon(() => mailsTo('late@example.com').length === 2, 5)), mails.map(m => m.to).join(', '));
  check('nobody else got two', mailsTo('Guest@example.com').length === 1 && mailsTo('down@example.com').length === 1, mails.map(m => m.to).join(', '));
}

// ---------------------------------------------------------------- the day of the ball: every page, lights from guests
check('status live (the day of the ball)', (await setStatus('live')) === 'live');
const gateLive = await anonymous(() => call('GET', '/gate'));
check('gate on the day of the ball: open', gateLive.json.state === 'open', JSON.stringify(gateLive.json));
check('gate follows the switch at once', gateLive.json.status === 'live' && gateLive.json.changed !== gateOpen.json.changed, `${gateOpen.json.changed} -> ${gateLive.json.changed}`);

const event = await call('GET', EV);
check('event', event.status === 200 && event.json.slug === venue.event && event.json.status === 'live', JSON.stringify(event.json));
const during = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Skúšobný Hosť', affiliation: 'Hosť' }, { 'x-device-id': device }));
check('attendance on the day of the ball 409', during.status === 409, `HTTP ${during.status}`);
const before = await call('GET', `${EV}/summary`);
check('summary', before.status === 200 && before.json.totals, JSON.stringify(before.json.totals));

const kosice = (await call('GET', '/gazetteer/search?q=kosice')).json.hits.find(h => h.kind === 'city');
const submit = await anonymous(() => call('POST', `${EV}/pins`, { places: [{ geonameId: kosice.geonameId }, { countryCode: 'NP' }], visitKind: 'erasmus_study', role: 'student', faculty: 'FEI' }, { 'x-device-id': device }));
check('submit 2 lights (a guest)', submit.status === 201 && submit.json.pins?.length === 2 && /^[0-9a-f-]{36}$/.test(submit.json.submissionId), `${submit.status} ${JSON.stringify(submit.json).slice(0, 200)}`);
const busy = await call('DELETE', '/admin/pins');
check('no deleting every light while guests send them 409, the lights stay', busy.status === 409
  && (await call('GET', '/admin/pins?limit=5')).json.pins.some(p => p.id === submit.json.pins?.[0]?.id), `HTTP ${busy.status}`);

await new Promise(r => setTimeout(r, 2100)); // the live feed is shared for 2 s
const live = await call('GET', `${EV}/live`);
check('live has the new lights', live.status === 200 && live.json.pins.some(p => p.id === submit.json.pins?.[0]?.id), `cursor ${live.json.cursor}, totals ${JSON.stringify(live.json.totals)}`);
const after = await call('GET', `${EV}/live?after=${(submit.json.pins?.[0]?.id ?? 1) - 1}`);
check('live after cursor', after.status === 200 && after.json.pins.length >= 2, `${after.json.pins.length} pins`);
await new Promise(r => setTimeout(r, 2100)); // summary is shared for 2 s
const summary = await call('GET', `${EV}/summary`);
check('summary counts the lights', summary.json.totals.pins === before.json.totals.pins + 2, `${JSON.stringify(summary.json.totals)}, keys ${summary.json.places.map(p => p.key).join(' ')}`);
const othersAfter = await otherTotals();
check('the lights stay in this venue', JSON.stringify(othersAfter) === JSON.stringify(othersBefore), `other venues before ${JSON.stringify(othersBefore)}, after ${JSON.stringify(othersAfter)}`);

const badUndo = await call('DELETE', `${EV}/submissions/------------------------------------`, undefined, { 'x-device-id': device });
check('undo invalid id 400', badUndo.status === 400);
const otherDevice = await call('DELETE', `${EV}/submissions/${submit.json.submissionId}`, undefined, { 'x-device-id': 'fedcba9876543210fedcba9876543210' });
check('undo from another device 404', otherDevice.status === 404);
const undo = await call('DELETE', `${EV}/submissions/${submit.json.submissionId}`, undefined, { 'x-device-id': device });
check('undo', undo.status === 200 && undo.json.ok === true);
const undoAgain = await call('DELETE', `${EV}/submissions/${submit.json.submissionId}`, undefined, { 'x-device-id': device });
check('undo twice 404', undoAgain.status === 404);

const unknown = await call('POST', `${EV}/pins`, { places: [{ geonameId: 999999999 }], visitKind: 'erasmus_study' }, { 'x-device-id': device });
check('unknown place 400', unknown.status === 400 && unknown.json.error.code === 'unknown_place');

// ---------------------------------------------------------------- archive photos (the wall's opening)
const waitArchive = async () => {}; // the list is shared for 10 s, but every change in /admin drops it at once
const archiveList = async () => (await anonymous(() => call('GET', `${EV}/archive`))).json;
const archiveStart = await archiveList();
check('archive list is public', archiveStart?.on === true && Array.isArray(archiveStart.photos), JSON.stringify(archiveStart).slice(0, 120));
const archiveAdminBefore = (await call('GET', '/admin/archive')).json.photos?.length ?? 0;
const archiveAnon = await anonymous(() => sendArchive('POST', '/admin/archive', { year: 1970, caption: 'Test archív' }));
check('archive upload needs admin 401', archiveAnon.status === 401, `HTTP ${archiveAnon.status}`);
const arch = await sendArchive('POST', '/admin/archive', { year: 1970, caption: 'Test archív', credit: 'smoke' });
check('archive upload', arch.status === 201 && /^[0-9a-f-]{36}$/.test(arch.json.id), `${arch.status} ${JSON.stringify(arch.json)}`);
const archId = arch.json.id;
for (const [label, meta] of [['year 1951', { year: 1951, caption: 'Test archív' }], ['year 2101', { year: 2101, caption: 'Test archív' }],
  ['empty caption', { year: 1970, caption: '' }], ['caption of 201 chars', { year: 1970, caption: 'x'.repeat(201) }]]) {
  const bad = await sendArchive('POST', '/admin/archive', meta);
  check(`archive ${label} 400`, bad.status === 400, `HTTP ${bad.status}`);
}
const archFour = [];
for (let i = 0; i < 4; i++) archFour.push((await sendArchive('POST', '/admin/archive', { year: 1971, caption: `Test archív ${i}`, sort: i })).json.id);
const archAdmin = (await call('GET', '/admin/archive')).json.photos ?? [];
check('admin archive list', archAdmin.length === archiveAdminBefore + 5 && archAdmin.some(p => p.id === archId && p.year === 1970 && p.credit === 'smoke' && p.hidden === false && p.width === 48), `${archAdmin.length} photos`);
await waitArchive();
const archPublic = await archiveList();
const in1971 = archPublic.photos.filter(p => p.year === 1971);
check('archive 3 per year', in1971.length === 3 && in1971.map(p => p.sort).join() === '0,1,2' && archPublic.photos.some(p => p.id === archId), in1971.map(p => p.caption).join(', '));
const archView = await anonymous(() => archiveBytes(archId, archPublic.photos.find(p => p.id === archId).v));
check('archive photo public, cached, EXIF and GPS stripped', archView.status === 200 && archView.type === 'image/jpeg' && /immutable/.test(archView.cache ?? '')
  && !archView.bytes.includes(Buffer.from('Exif')) && archView.bytes.length < TINY_JPEG.length, `${archView.bytes.length} bytes, ${archView.cache}`);
check('archive thumb', (await anonymous(() => archiveBytes(archId, '0', 'thumb'))).status === 200);
check('archive hide', (await call('PATCH', `/admin/archive/${archId}`, { hidden: true })).status === 200);
await waitArchive();
check('a hidden archive photo leaves the list', !(await archiveList()).photos.some(p => p.id === archId));
check('a hidden archive photo is hidden from visitors 404', (await anonymous(() => archiveBytes(archId))).status === 404);
check('the admin still sees a hidden archive photo', (await archiveBytes(archId)).status === 200);
check('archive show again', (await call('PATCH', `/admin/archive/${archId}`, { hidden: false, caption: 'Test archív upravený' })).status === 200);
const vBefore = (await call('GET', '/admin/archive')).json.photos.find(p => p.id === archId)?.v;
await new Promise(r => setTimeout(r, 20));
const replaced = await sendArchive('PATCH', `/admin/archive/${archId}`, { year: 1972 });
const afterReplace = (await call('GET', '/admin/archive')).json.photos.find(p => p.id === archId);
check('archive replace bumps v', replaced.status === 200 && afterReplace?.v !== vBefore && afterReplace?.year === 1972 && afterReplace?.caption === 'Test archív upravený', `${vBefore} → ${afterReplace?.v}`);
const archOff = await call('PATCH', `/admin${EV}`, { archive: false });
await waitArchive();
const listOff = await archiveList();
check('archive switch off', archOff.json?.archive === false && listOff.on === false && listOff.photos.length === 0 && (await call('GET', EV)).json.archive === false, JSON.stringify(listOff));
check('archive switch back on', (await call('PATCH', `/admin${EV}`, { archive: true })).json?.archive === true);
check('bad archive id 400', (await call('PATCH', '/admin/archive/abc', { hidden: true })).status === 400);
check('missing archive photo 404', (await call('DELETE', '/admin/archive/00000000-0000-0000-0000-000000000000')).status === 404);

// ---------------------------------------------------------------- the ball night (state machine) and the ceremonial opening
// only the ball has them: the lobby's event refuses show and action and keeps its state
if (venueKey === 'ples') {
  const now = async () => (await call('GET', `/admin${EV}`)).json;
  const stepTo = (action, from) => call('PATCH', `/admin${EV}`, { action, from });
  // here the day of the ball runs (status live, show waiting): the night state `day`
  const here = await now();
  check('the day of the ball: live, waiting, no start time', here.night === 'day' && here.status === 'live' && here.show === 'waiting' && here.showStartedAt === null, JSON.stringify(here));
  const raw = await call('PATCH', `/admin${EV}`, { status: 'open' });
  check('raw status on the ball 400', raw.status === 400 && (await now()).night === 'day', `HTTP ${raw.status}`);
  const rawShow = await call('PATCH', `/admin${EV}`, { show: 'started' });
  check('raw show on the ball 400', rawShow.status === 400 && (await now()).night === 'day', `HTTP ${rawShow.status}`);
  const noFrom = await call('PATCH', `/admin${EV}`, { action: 'start' });
  check('a step without from 400', noFrom.status === 400 && (await now()).night === 'day', `HTTP ${noFrom.status}`);
  const stale = await stepTo('day', 'before');
  check('a step from a state the page saw earlier 409', stale.status === 409 && (await now()).night === 'day', `HTTP ${stale.status}`);
  const unlisted = await stepTo('close', 'day');
  check('a step the table does not list 409', unlisted.status === 409 && (await now()).night === 'day', `HTTP ${unlisted.status}`);
  // an /admin tab of the previous bundle after the upload: its rehearsal, its „Vrátiť pred ples", its start
  for (const [action, from] of [['rehearse', 'before'], ['back', 'ball'], ['start', 'before'], ['start', 'rehearsal']]) {
    const old = await stepTo(action, from);
    check(`a step of the old admin page (${action} from ${from}) refused, nothing changed`, (old.status === 400 || old.status === 409) && (await now()).night === 'day', `HTTP ${old.status}`);
  }
  await sleep(2100); // /live is shared for 2 s (every step drops it too)
  check('live carries the night state', (await call('GET', `${EV}/live`)).json.event?.night === 'day');

  const start = await stepTo('start', 'day');
  check('the start: the opening runs (live, started, a start time)', start.json?.night === 'ceremony' && start.json.status === 'live' && start.json.show === 'started'
    && Math.abs(Date.now() - Date.parse(start.json.showStartedAt)) < 60_000, JSON.stringify(start.json));
  check('visitors get every page during the opening', (await anonymous(() => call('GET', '/gate'))).json.state === 'open');
  const twice = await stepTo('start', 'day');
  check('a second start (double tap) 409', twice.status === 409 && (await now()).showStartedAt === start.json.showStartedAt, `HTTP ${twice.status}`);
  check('no closing during the opening 409', (await stepTo('close', 'ceremony')).status === 409 && (await now()).night === 'ceremony');
  const rewind = await stepTo('rewind', 'ceremony');
  check('back to the day of the ball: waiting, no start time', rewind.json?.night === 'day' && rewind.json.show === 'waiting' && rewind.json.showStartedAt === null, JSON.stringify(rewind.json));
  const restart = await stepTo('start', 'day');
  check('a new start', restart.json?.night === 'ceremony', JSON.stringify(restart.json));
  await waitCeremony();
  const ended = await now();
  check(`the opening turns into the ball by itself after ${CEREMONY_SECONDS} s`, ended.night === 'ball' && ended.status === 'live' && ended.show === 'started'
    && ended.showStartedAt === restart.json.showStartedAt, JSON.stringify(ended));
  const late = await stepTo('rewind', 'ceremony');
  check('a step from a page that still shows the opening after its end', late.status === 200 && late.json.night === 'day', `HTTP ${late.status} ${JSON.stringify(late.json)}`);
  const third = await stepTo('start', 'day');
  await waitCeremony();
  const close = await stepTo('close', 'ball');
  check('close: after the ball, the start time kept', close.json?.night === 'after' && close.json.status === 'closed' && close.json.showStartedAt === third.json.showStartedAt, JSON.stringify(close.json));
  const reopen = await stepTo('reopen', 'after');
  check('reopen: the ball again, the opening not restarted', reopen.json?.night === 'ball' && reopen.json.show === 'started' && reopen.json.showStartedAt === third.json.showStartedAt, JSON.stringify(reopen.json));
  await stepTo('close', 'ball');
  const reset = await stepTo('reset', 'after');
  check('reset after a night test: before the ball, waiting, no start time', reset.json?.night === 'before' && reset.json.status === 'open' && reset.json.show === 'waiting'
    && reset.json.showStartedAt === null, JSON.stringify(reset.json));
  check('visitors get the onboarding again', (await anonymous(() => call('GET', '/gate'))).json.state === 'onboarding');
  check('back to the day of the ball', nightOf(await nightTo('day')) === 'day');
} else {
  const before = await call('GET', `/admin${EV}`);
  check('show refused outside the ball 400', (await call('PATCH', `/admin${EV}`, { show: 'waiting' })).status === 400);
  check('night step refused outside the ball 400', (await call('PATCH', `/admin${EV}`, { action: 'close', from: 'ball' })).status === 400);
  const after = await call('GET', `/admin${EV}`);
  check('show and status unchanged outside the ball', after.json?.show === before.json?.show && after.json?.status === before.json?.status, `${before.json?.status}/${before.json?.show}`);
}

// ---------------------------------------------------------------- guests' photos (the ball night)
const startPhotos = ev.json.photos;
const photosBefore = (await call('GET', '/admin/photos')).json.photos?.length ?? 0;
const setPhotos = async photos => (await call('PATCH', `/admin${EV}`, { photos })).json?.photos;
const wait = () => new Promise(r => setTimeout(r, 2100)); // the live feed and the photo list are shared for 2 s
check('photos mode review', (await setPhotos('review')) === 'review' && (await call('GET', EV)).json.photos === 'review');

const ballPhoto = await anonymous(() => sendPhoto({ kind: 'ball' }));
check('photo from the ball waits for review', ballPhoto.status === 201 && ballPhoto.json.status === 'pending' && /^[0-9a-f-]{36}$/.test(ballPhoto.json.id), `${ballPhoto.status} ${JSON.stringify(ballPhoto.json)}`);
const ballId = ballPhoto.json.id;
const hiddenFromVisitors = await anonymous(() => photoBytes(ballId));
check('a waiting photo is hidden from visitors 404', hiddenFromVisitors.status === 404, `HTTP ${hiddenFromVisitors.status}`);
const adminView = await photoBytes(ballId);
check('the admin sees the waiting photo, EXIF and GPS stripped', adminView.status === 200 && adminView.type === 'image/jpeg' && adminView.bytes[0] === 0xff && adminView.bytes[1] === 0xd8
  && !adminView.bytes.includes(Buffer.from('Exif')) && TINY_JPEG.includes(Buffer.from('Exif')) && adminView.bytes.length < TINY_JPEG.length, `${adminView.bytes.length} of ${TINY_JPEG.length} bytes, ${adminView.cache}`);
const thumbView = await photoBytes(ballId, 'thumb');
check('the admin sees its small copy', thumbView.status === 200 && thumbView.bytes.length > 100, `${thumbView.bytes.length} bytes`);
const adminList = await call('GET', '/admin/photos');
check('admin photo list', adminList.status === 200 && adminList.json.photos.some(p => p.id === ballId && p.status === 'pending' && p.kind === 'ball' && p.width === 48 && p.height === 32), JSON.stringify(adminList.json.photos?.[0]));
await wait();
const liveWaiting = await call('GET', `${EV}/live`);
check('the wall does not get a waiting photo', Array.isArray(liveWaiting.json.photos?.latest) && !liveWaiting.json.photos.latest.some(p => p.id === ballId), `${liveWaiting.json.photos?.total} on the wall`);
check('admin approves the photo', (await call('PATCH', `/admin/photos/${ballId}`, { status: 'approved' })).status === 200);
await wait();
const liveApproved = await call('GET', `${EV}/live`);
const onWall = liveApproved.json.photos?.latest.find(p => p.id === ballId);
check('the wall gets the approved photo', Boolean(onWall) && onWall.kind === 'ball' && onWall.countryCode === 'SK' && liveApproved.json.photos.total >= 1, JSON.stringify(onWall));
const gallery = await call('GET', `${EV}/photos`);
check('photo list of the wall', gallery.status === 200 && gallery.json.photos.some(p => p.id === ballId), `${gallery.json.photos?.length} photos`);
const publicView = await anonymous(() => photoBytes(ballId));
check('visitors see the approved photo, cached', publicView.status === 200 && /immutable/.test(publicView.cache ?? ''), publicView.cache);

const placeLight = await call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'travel' }, { 'x-device-id': device });
const placePin = placeLight.json.pins?.[0]?.id;
const placePhoto = await anonymous(() => sendPhoto({ kind: 'place', pinId: placePin }));
check('photo to one of my lights', placePhoto.status === 201, `${placePhoto.status} ${JSON.stringify(placePhoto.json)}`);
const strangerPhoto = await anonymous(() => sendPhoto({ kind: 'place', pinId: placePin }, { dev: 'fedcba9876543210fedcba9876543210' }));
check("photo to somebody else's light 404", strangerPhoto.status === 404, `HTTP ${strangerPhoto.status}`);
const placeRow = (await call('GET', '/admin/photos')).json.photos.find(p => p.id === placePhoto.json.id);
check('the place of the photo comes from the light', placeRow?.kind === 'place' && placeRow.countryCode === 'NP' && placeRow.visitKind === 'travel' && placeRow.name === placeLight.json.pins[0].name, JSON.stringify(placeRow));
await call('DELETE', `${EV}/submissions/${placeLight.json.submissionId}`, undefined, { 'x-device-id': device });
const afterUndo = (await call('GET', '/admin/photos')).json.photos;
check('undoing the light deletes its photo', !afterUndo.some(p => p.id === placePhoto.json.id), `${afterUndo.length} photos`);

const notJpeg = await anonymous(() => sendPhoto({ kind: 'ball' }, { photo: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }));
check('not a JPEG 400', notJpeg.status === 400, `HTTP ${notJpeg.status}`);
const cut = await anonymous(() => sendPhoto({ kind: 'ball' }, { photo: TINY_JPEG.subarray(0, TINY_JPEG.length - 200) }));
check('a cut-off JPEG 400', cut.status === 400, `HTTP ${cut.status}`);
const noMeta = await anonymous(() => sendPhoto(undefined));
check('photo without its fields 400', noMeta.status === 400, `HTTP ${noMeta.status}`);
const noPin = await anonymous(() => sendPhoto({ kind: 'place' }));
check('place photo without a light 400', noPin.status === 400, `HTTP ${noPin.status}`);
let huge;
try { huge = await anonymous(() => sendPhoto({ kind: 'ball' }, { photo: Buffer.concat([TINY_JPEG, Buffer.alloc(2_000_000)]) })); } catch (err) { huge = { status: `error ${err.cause?.code ?? err.message}` }; }
check('a photo over the size limit 413', huge.status === 413, `HTTP ${huge.status}`);

check('photos mode auto', (await setPhotos('auto')) === 'auto');
const autoPhoto = await anonymous(() => sendPhoto({ kind: 'ball' }));
check('photo goes on the wall at once', autoPhoto.status === 201 && autoPhoto.json.status === 'approved', JSON.stringify(autoPhoto.json));
const otherUndo = await call('DELETE', `${EV}/photos/${autoPhoto.json.id}`, undefined, { 'x-device-id': 'fedcba9876543210fedcba9876543210' });
check('photo undo from another device 404', otherUndo.status === 404, `HTTP ${otherUndo.status}`);
const ownUndo = await call('DELETE', `${EV}/photos/${autoPhoto.json.id}`, undefined, { 'x-device-id': device });
check('photo undo', ownUndo.status === 200, `HTTP ${ownUndo.status}`);
const undoAgainPhoto = await call('DELETE', `${EV}/photos/${autoPhoto.json.id}`, undefined, { 'x-device-id': device });
check('photo undo twice 404', undoAgainPhoto.status === 404, `HTTP ${undoAgainPhoto.status}`);

check('admin hides the photo', (await call('PATCH', `/admin/photos/${ballId}`, { status: 'hidden' })).status === 200);
const hiddenView = await anonymous(() => photoBytes(ballId));
check('a hidden photo is gone for visitors 404', hiddenView.status === 404, `HTTP ${hiddenView.status}`);
check('admin shows it again', (await call('PATCH', `/admin/photos/${ballId}`, { status: 'approved' })).status === 200);
check('photos mode off', (await setPhotos('off')) === 'off');
const offPhoto = await anonymous(() => sendPhoto({ kind: 'ball' }));
check('no photos while switched off 409', offPhoto.status === 409, `HTTP ${offPhoto.status}`);
await wait();
const liveOff = await call('GET', `${EV}/live`);
const galleryOff = await call('GET', `${EV}/photos`);
const offView = await anonymous(() => photoBytes(ballId));
check('switched off: the wall shows no photos', liveOff.json.photos?.total === 0 && galleryOff.json.photos?.length === 0 && offView.status === 404, `${JSON.stringify(liveOff.json.photos)}, list ${galleryOff.json.photos?.length}, picture ${offView.status}`);
check('bad photo id 400', (await call('PATCH', '/admin/photos/abc', { status: 'hidden' })).status === 400);
check('missing photo 404', (await call('DELETE', '/admin/photos/00000000-0000-0000-0000-000000000000')).status === 404);
if (photosBefore === 0) {
  const all = await call('DELETE', '/admin/photos'); // nothing but this run's photos: the button "Zmazať všetky fotky"
  check('admin deletes every photo', all.status === 200 && all.json.deleted === 1 && (await call('GET', '/admin/photos')).json.photos.length === 0, JSON.stringify(all.json));
} else {
  check('admin deletes the test photo', (await call('DELETE', `/admin/photos/${ballId}`)).status === 200);
}
check(`photos mode back to ${startPhotos}`, (await setPhotos(startPhotos)) === startPhotos);

// the guests' "Zmazať všetky fotky" never touches the archive; then this run's archive photos go
const archLeft = (await call('GET', '/admin/archive')).json.photos ?? [];
check("guests' delete-all keeps the archive", [archId, ...archFour].every(id => archLeft.some(p => p.id === id)), `${archLeft.length} archive photos`);
for (const id of [archId, ...archFour]) check('archive delete', (await call('DELETE', `/admin/archive/${id}`)).status === 200);
check('archive delete again 404', (await call('DELETE', `/admin/archive/${archId}`)).status === 404);
check('archive back to its start', ((await call('GET', '/admin/archive')).json.photos?.length ?? -1) === archiveAdminBefore);

const feedback = await call('POST', '/feedback', { page: '/test', message: 'Skúšobná pripomienka – ľščťžýáíé', author: 'test' });
check('feedback', feedback.status === 201 && typeof feedback.json.id === 'number', JSON.stringify(feedback.json));

const scene = await call('PATCH', `/admin${EV}`, { displayScene: 'live' });
check('admin scene switch to live', scene.status === 200 && scene.json.displayScene === 'live');
const sceneBack = await call('PATCH', `/admin${EV}`, { displayScene: 'cooperation' });
check('admin scene back to cooperation', sceneBack.status === 200 && sceneBack.json.displayScene === 'cooperation');
const codeSet = await call('PATCH', `/admin${EV}`, { code: 'TEST' });
check('admin access code set', codeSet.status === 200 && codeSet.json.requiresCode === true);
const needsCode = await call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'erasmus_study' }, { 'x-device-id': device });
check('submit without code 403', needsCode.status === 403);
const codeOff = await call('PATCH', `/admin${EV}`, { code: '' });
check('admin access code removed', codeOff.status === 200 && codeOff.json.requiresCode === false);

const sub2 = await call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'erasmus_study' }, { 'x-device-id': device });
const pins = await call('GET', '/admin/pins?limit=5');
check('admin pins', pins.status === 200 && pins.json.pins.length > 0, JSON.stringify(pins.json.pins[0]));
const pinId = sub2.json.pins?.[0]?.id;
const hide = await call('PATCH', `/admin/pins/${pinId}`, { status: 'hidden' });
check('admin hide light', hide.status === 200);
const badPin = await call('PATCH', '/admin/pins/abc', { status: 'hidden' });
check('admin bad pin id 400', badPin.status === 400);
const missingPin = await call('PATCH', '/admin/pins/99999999', { status: 'hidden' });
check('admin missing pin 404', missingPin.status === 404);
const fb = await call('GET', '/admin/feedback');
check('admin feedback list', fb.status === 200 && fb.json.feedback.some(f => f.id === feedback.json.id), fb.json.feedback?.[0]?.message);
const fbPatch = await call('PATCH', `/admin/feedback/${feedback.json.id}`, { status: 'done' });
check('admin feedback status', fbPatch.status === 200);
const show = await call('PATCH', `/admin/pins/${pinId}`, { status: 'visible' });
check('admin show light', show.status === 200);
const undo2 = await call('DELETE', `${EV}/submissions/${sub2.json.submissionId}`, undefined, { 'x-device-id': device });
check('cleanup undo', undo2.status === 200);

// ---------------------------------------------------------------- after the ball: read only
check('status closed (after the ball)', (await setStatus('closed')) === 'closed');
const late = await anonymous(() => call('POST', `${EV}/attendees`, { name: 'Neskorý Hosť', affiliation: 'Hosť' }, { 'x-device-id': device }));
check('attendance after the ball 409', late.status === 409, `HTTP ${late.status}`);
const lateLight = await anonymous(() => call('POST', `${EV}/pins`, { places: [{ countryCode: 'NP' }], visitKind: 'erasmus_study' }, { 'x-device-id': device }));
check('light after the ball 409', lateLight.status === 409, `HTTP ${lateLight.status}`);

if (EMAILER_URL && venueKey === 'ples') {
  const mail = await mailAbout('registrácia neprešla', 12);
  check('mail about the attendances that did not go through', mail?.to === NOTIFY_ERRORS_TO && /^Ples TUKE 2027: registrácia neprešla \(\d+×\)$/.test(mail.subject), `${mail?.subject} -> ${mail?.to}`);
  check('… with the names, only in the text', mail?.body.includes('Skúšobný Hosť s doprovodom (X)') && !mail.subject.includes('Hosť'), mail?.body.replace(/<[^>]+>/g, ' '));
} else if (EMAILER_URL) check('no mail about the lobby: it has no onboarding', !mails.length, mails.map(m => m.subject).join(', '));

// ---------------------------------------------------------------- cleanup: the test attendance, the starting status
const del = await call('DELETE', `/admin/attendees/${attendee.json.id}`);
check('admin delete attendance', del.status === 200);
const delAlone = await call('DELETE', `/admin/attendees/${alone.json.id}`);
check('admin delete the second attendance', delAlone.status === 200);
check('a browser with one confirmation left keeps it', (await forgotten(device)).json.deleted === false);
check('admin delete the third attendance', (await call('DELETE', `/admin/attendees/${waiting.json.id}`)).status === 200);
check('a browser whose confirmations are all deleted learns so', (await forgotten(device)).json.deleted === true);
check('a browser the database does not know keeps its confirmation', (await forgotten(crypto.randomUUID().replace(/-/g, ''))).json.deleted === false);
const delAgain = await call('DELETE', `/admin/attendees/${attendee.json.id}`);
check('admin delete attendance twice 404', delAgain.status === 404);
if (venueKey === 'ples' && startNight === 'off') console.log(`note no step leads back to off: the ball stays ${nightOf(await nightTo('before'))}`);
else if (venueKey === 'ples') check(`night back to ${startNight}`, nightOf(await nightTo(startNight)) === startNight);
else check(`status back to ${startStatus}`, (await setStatus(startStatus)) === startStatus);
const logout = await call('POST', '/admin/logout');
check('admin logout', logout.status === 200);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
