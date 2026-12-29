/**
 * Guest lights of a venue (/api/… the ball, /api/vestibul/… the student lobby, each in its own database).
 *   GET    /api/events/:slug                    event info for the form and the wall
 *   POST   /api/events/:slug/pins               a guest adds places (one submission = up to 10 lights)
 *   DELETE /api/events/:slug/submissions/:id    undo from the same browser within LIMITS.undoMinutes
 *   GET    /api/events/:slug/live               newest lights, shared for 2 s (the wall polls every 2 s)
 *   GET    /api/events/:slug/live?after=<id>    lights since a cursor, uncached (debugging, tools)
 *   GET    /api/events/:slug/summary            all lights aggregated per place (initial load, shared for 2 s)
 *   POST   /api/events/:slug/attendees          confirmation of attendance from /onboarding (only before the ball)
 *   GET    /api/events/:slug/attendees/mine     have the organisers deleted what this browser confirmed?
 * Lights are accepted while the ball is live (from the day of the ball on); before it (status open) only from a logged-in
 * admin.
 * The guests' photos have routes of their own under the same path (photos.ts); the live feed carries the newest.
 */
import { Hono } from 'hono';
import {
  AttendeeSchema, CEREMONY_SECONDS, LIMITS, PinSubmitSchema, VENUES, nightState, type AttendanceResponse, type AttendeeResponse,
  type EventInfo, type LivePin, type LiveResponse, type LiveTotals, type NightState, type SubmitResponse, type SummaryPlace,
  type SummaryResponse, type VenueKey,
} from '@ples/shared';
import { getDb, isDatabaseConfigured, sql, type Db, type EventRow, type PinRow } from '@ples/db';
import { guestMails, keepsEmails } from '../lib/guestmail.ts';
import { CACHE, fail, readJson, shared } from '../lib/http.ts';
import { notifier, type Confirmation } from '../lib/notify.ts';
import { photoFeed } from '../lib/photos.ts';
import { clientIp, deviceHash, hasSession, ipHash, safeEqual, sha256 } from '../lib/security.ts';
import { venueOf } from '../lib/venue.ts';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where the QR code with the access code hangs, for the message when the code is missing or wrong. */
export const SCAN_HINT: Record<VenueKey, string> = {
  ples: 'Na pridanie svetla naskenuj QR kód z plesu.',
  vestibul: 'Na pridanie svetla naskenuj QR kód na stene vo vestibule.',
};

export async function db(venue: VenueKey): Promise<Db> {
  if (!isDatabaseConfigured(venue)) fail(503, 'database_missing', 'Zbieranie svetiel ešte nie je spustené (chýba databáza).');
  return getDb(venue);
}

export async function loadEvent(venue: VenueKey, slug: string): Promise<EventRow> {
  const ev = await (await db(venue)).selectFrom('events').selectAll().where('slug', '=', slug).executeTakeFirst();
  if (!ev || ev.status === 'draft') fail(404, 'event_not_found', 'Udalosť neexistuje.');
  return ev!;
}

/** How long the opening counts as running: CEREMONY_SECONDS in the environment shortens it for local smoke tests only. */
const ceremonyMs = () => {
  const seconds = Number(process.env.CEREMONY_SECONDS);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : CEREMONY_SECONDS) * 1000;
};

/** The ball night's state of an event now (night.ts): the opening turns into the ball by time, nobody writes it. */
export const nightOf = (ev: Pick<EventRow, 'status' | 'show_state' | 'show_started_at'>, now = Date.now()): NightState =>
  nightState(ev.status, ev.show_state ?? 'off', ev.show_started_at ?? null, now, ceremonyMs());

export const eventInfo = (ev: EventRow): EventInfo => ({
  slug: ev.slug, name: ev.name, status: ev.status, requiresCode: Boolean(ev.code_hash), displayScene: ev.display_scene,
  // without migration 0004 the column is missing: no photos
  photos: ev.photo_mode ?? 'off',
  archive: ev.archive_on ?? false, // undefined before migration 0005
  show: ev.show_state ?? 'off', // undefined before migration 0006
  showStartedAt: ev.show_started_at?.toISOString() ?? null,
  night: nightOf(ev),
});

/** The access code of the QR link, when the event has one. */
export const codeAccepted = (ev: EventRow, code: string | undefined) => !ev.code_hash || Boolean(code && safeEqual(sha256(code.toUpperCase()), ev.code_hash));

/** Guests may send lights and photos: from the day of the ball until it is closed (live), and before it an admin trying
 *  the whole flow. On the day of the ball the screen collects them and shows them after the opening. */
export const acceptsGuests = (ev: EventRow, admin: boolean) => ev.status === 'live' || (ev.status === 'open' && admin);

/** Lights shown on the wall: visible, and not in a hidden country. */
const visiblePins = (d: Db, eventId: number) => d.selectFrom('pins as p')
  .innerJoin('countries as c', 'c.code', 'p.country_code')
  .where('p.event_id', '=', eventId).where('p.status', '=', 'visible').where('c.is_hidden', '=', false);

async function totals(d: Db, eventId: number): Promise<LiveTotals> {
  const t = await visiblePins(d, eventId).select([
    sql<number>`count(*)`.as('pins'),
    sql<number>`count(distinct coalesce(cast(p.geoname_id as nvarchar(20)), p.country_code))`.as('places'),
    sql<number>`count(distinct p.country_code)`.as('countries'),
  ]).executeTakeFirst();
  return t ?? { pins: 0, places: 0, countries: 0 };
}

const toLivePin = (p: PinRow): LivePin => ({
  id: p.id, name: p.place_name, countryCode: p.country_code, lat: p.lat, lon: p.lon, visitKind: p.visit_kind, createdAt: p.created_at.toISOString(),
});

/** Tells the organisers about a confirmed attendance (a mail, notify.ts), with how many there are by now. Never fails. */
async function announce(d: Db, eventId: number, attendee: Omit<Confirmation, 'total'>): Promise<void> {
  const now = await d.selectFrom('attendees')
    .select(eb => [eb.fn.countAll<number>().as('registrations'), eb.fn.count<number>('companion_name').as('companions')])
    .where('event_id', '=', eventId).executeTakeFirst().catch(() => undefined);
  notifier.attendee({ ...attendee, total: now ? { registrations: now.registrations, persons: now.registrations + now.companions } : null });
}

// identical for every viewer: computed once per interval, whatever the number of screens and phones polling;
// keyed by venue and event, the venues never see each other's lights
const liveFeed = shared<LiveResponse>(2_000);
export const forgetLive = (venue: VenueKey, slug: string) => liveFeed.forget(`${venue}/${slug}`);
const summaryFeed = shared<SummaryResponse>(2_000); // as fresh as the live feed: a resync must not fall behind it
/** Drops both shared feeds of an event (an admin removed lights). */
export const forgetFeeds = (venue: VenueKey, slug: string) => { forgetLive(venue, slug); summaryFeed.forget(`${venue}/${slug}`); };

export const eventRoutes = new Hono()
  .get('/:slug', async c => {
    const ev = await loadEvent(venueOf(c), c.req.param('slug'));
    c.header('Cache-Control', CACHE.none);
    return c.json(eventInfo(ev));
  })

  .post('/:slug/pins', async c => {
    const venue = venueOf(c);
    const ev = await loadEvent(venue, c.req.param('slug'));
    // the ball night; before it only an admin trying the whole flow (the wall, the form) on the venue screen
    if (!acceptsGuests(ev, hasSession(c))) fail(409, 'event_closed', 'Pridávanie svetiel je momentálne zatvorené.');
    const input = await readJson(c, PinSubmitSchema);
    if (!codeAccepted(ev, input.code)) fail(403, 'code_invalid', SCAN_HINT[venue]);
    const device = deviceHash(c);
    const ip = ipHash(c);
    const d = await db(venue);

    // rate limits: per browser and per address (the venue Wi-Fi shares one address, so that limit is loose;
    // it is skipped when the address is unknown, otherwise every guest would share one budget)
    const since = new Date(Date.now() - 10 * 60_000);
    const recent = d.selectFrom('submissions').select(eb => eb.fn.countAll<number>().as('n'))
      .where('event_id', '=', ev.id).where('created_at', '>', since);
    const byDevice = await recent.where('device_hash', '=', device).executeTakeFirst();
    if ((byDevice?.n ?? 0) >= LIMITS.submissionsPerDevice10min) fail(429, 'too_many', 'Veľa svetiel naraz. Skús to o pár minút.');
    if (clientIp(c)) {
      const byIp = await recent.where('ip_hash', '=', ip).executeTakeFirst();
      if ((byIp?.n ?? 0) >= LIMITS.submissionsPerIp10min) fail(429, 'too_many', 'Veľa svetiel naraz. Skús to o pár minút.');
    }

    // resolve places on the server: coordinates never come from the browser
    const geonameIds = [...new Set(input.places.flatMap(p => ('geonameId' in p ? [p.geonameId] : [])))];
    const countryCodes = [...new Set(input.places.flatMap(p => ('countryCode' in p ? [p.countryCode] : [])))];
    const cityRows = geonameIds.length ? await d.selectFrom('gazetteer')
      .select(['geoname_id', 'name', 'country_code', 'lat', 'lon']).where('geoname_id', 'in', geonameIds).execute() : [];
    const countryRows = countryCodes.length ? await d.selectFrom('countries')
      .select(['code', 'name_sk', 'lat', 'lon']).where('code', 'in', countryCodes).execute() : [];
    if (cityRows.length !== geonameIds.length || countryRows.some(r => r.lat === null) || countryRows.length !== countryCodes.length) {
      fail(400, 'unknown_place', 'Niektoré z vybraných miest nepoznáme. Vyber ich znova zo zoznamu.');
    }

    const { sub, inserted } = await d.transaction().execute(async trx => {
      const sub = await trx.insertInto('submissions').values({
        event_id: ev.id, device_hash: device, ip_hash: ip, person_role: input.role ?? null, faculty: input.faculty ?? null,
      }).output(['inserted.id', 'inserted.created_at']).executeTakeFirstOrThrow();
      const rows = [
        ...cityRows.map(r => ({ geoname_id: r.geoname_id, country_code: r.country_code, place_name: r.name, lat: r.lat, lon: r.lon })),
        ...countryRows.map(r => ({ geoname_id: null, country_code: r.code, place_name: r.name_sk, lat: r.lat!, lon: r.lon! })),
      ].map(r => ({ ...r, event_id: ev.id, submission_id: sub.id, visit_kind: input.visitKind }));
      const inserted = await trx.insertInto('pins').values(rows).outputAll('inserted').execute();
      return { sub, inserted };
    });

    const body: SubmitResponse = {
      submissionId: sub.id.toLowerCase(), // SQL Server returns GUIDs in upper case
      pins: inserted.sort((a, b) => a.id - b.id).map(toLivePin),
      undoUntil: new Date(sub.created_at.getTime() + LIMITS.undoMinutes * 60_000).toISOString(),
    };
    c.header('Cache-Control', CACHE.none);
    return c.json(body, 201);
  })

  .post('/:slug/attendees', async c => {
    const venue = venueOf(c);
    const ev = await loadEvent(venue, c.req.param('slug'));
    // only before the ball: from the start /onboarding leads to /zapoj-sa (the printed QR codes)
    if (ev.status !== 'open') fail(409, 'onboarding_closed', 'Potvrdzovanie účasti je uzavreté.');
    const input = await readJson(c, AttendeeSchema);
    const device = deviceHash(c);
    const ip = ipHash(c);
    const d = await db(venue);
    // one phone may confirm a few people (a couple, a family); a shared network gets a loose limit
    const since = new Date(Date.now() - 10 * 60_000);
    const recent = d.selectFrom('attendees').select(eb => eb.fn.countAll<number>().as('n'))
      .where('event_id', '=', ev.id).where('created_at', '>', since);
    const byDevice = await recent.where('device_hash', '=', device).executeTakeFirst();
    if ((byDevice?.n ?? 0) >= LIMITS.attendeesPerDevice10min) fail(429, 'too_many', 'Veľa potvrdení naraz. Skús to o pár minút.');
    if (clientIp(c)) {
      const byIp = await recent.where('ip_hash', '=', ip).executeTakeFirst();
      if ((byIp?.n ?? 0) >= LIMITS.attendeesPerIp10min) fail(429, 'too_many', 'Veľa potvrdení naraz. Skús to o pár minút.');
    }
    const companion = input.companion ?? null;
    const email = input.email && await keepsEmails(d, venue) ? input.email : null;
    const row = await d.insertInto('attendees')
      .values({
        event_id: ev.id, full_name: input.name, affiliation: input.affiliation, companion_name: companion, device_hash: device, ip_hash: ip,
        ...(email ? { email } : {}),
      })
      .output('inserted.id').executeTakeFirstOrThrow();
    // the mails go out in the background: the guest never waits for one
    const { onboarding } = VENUES[venue];
    if (onboarding && notifier.on.attendees) void announce(d, ev.id, { id: row.id, name: input.name, companion });
    if (onboarding && email) guestMails.look();
    c.header('Cache-Control', CACHE.none);
    return c.json({ id: row.id, name: input.name, companion, email: onboarding && guestMails.on ? email : null } satisfies AttendeeResponse, 201);
  })

  // Asked by a browser that remembers its confirmation. Only a deletion on record counts, never a browser the database
  // does not know: a new SESSION_SECRET changes the hash of every device, and nobody may lose a valid confirmation by it.
  .get('/:slug/attendees/mine', async c => {
    const venue = venueOf(c);
    const ev = await loadEvent(venue, c.req.param('slug'));
    const device = deviceHash(c);
    const d = await db(venue);
    const standing = await d.selectFrom('attendees').select('id').where('event_id', '=', ev.id).where('device_hash', '=', device)
      .top(1).executeTakeFirst();
    const deleted = !standing && await d.selectFrom('admin_audit').select('id').where('action', '=', 'attendee_delete')
      .where(sql<string>`json_value(payload, '$.device')`, '=', device).top(1).executeTakeFirst();
    c.header('Cache-Control', CACHE.none);
    return c.json({ deleted: Boolean(deleted) } satisfies AttendanceResponse);
  })

  .delete('/:slug/submissions/:id', async c => {
    const venue = venueOf(c);
    const ev = await loadEvent(venue, c.req.param('slug'));
    const id = c.req.param('id');
    if (!UUID.test(id)) fail(400, 'invalid_id', 'Neplatné ID.');
    const d = await db(venue);
    const device = deviceHash(c);
    const since = new Date(Date.now() - LIMITS.undoMinutes * 60_000);
    const deleted = await d.transaction().execute(async trx => {
      // the photos the guest added to these lights go with them (photos.pin_id has no foreign key)
      const pins = await trx.selectFrom('pins as p').innerJoin('submissions as s', 's.id', 'p.submission_id').select('p.id')
        .where('s.id', '=', id).where('s.event_id', '=', ev.id).where('s.device_hash', '=', device).where('s.created_at', '>', since)
        .execute();
      // deleting the submission removes its lights (ON DELETE CASCADE)
      const gone = await trx.deleteFrom('submissions')
        .where('id', '=', id).where('event_id', '=', ev.id).where('device_hash', '=', device).where('created_at', '>', since)
        .output('deleted.id')
        .execute();
      // (a database without migration 0004 has no photos: the column photo_mode is missing then)
      if (gone.length && pins.length && ev.photo_mode !== undefined) await trx.deleteFrom('photos').where('pin_id', 'in', pins.map(p => p.id)).execute();
      return gone;
    });
    if (!deleted.length) fail(404, 'not_found', 'Svetlá sa už nedajú vrátiť.');
    return c.json({ ok: true });
  })

  .get('/:slug/live', async c => {
    const venue = venueOf(c);
    const slug = c.req.param('slug');
    const afterParam = c.req.query('after');
    if (afterParam === undefined) {
      // the newest lights, identical for every viewer
      const body = await liveFeed(`${venue}/${slug}`, async () => {
        const ev = await loadEvent(venue, slug);
        const d = await db(venue);
        const rows = await visiblePins(d, ev.id).selectAll('p').orderBy('p.id', 'desc').top(LIMITS.liveWindow).execute();
        const list = rows.map(toLivePin).reverse();
        return { event: eventInfo(ev), cursor: list.at(-1)?.id ?? 0, pins: list, totals: await totals(d, ev.id), photos: await photoFeed(d, ev, venue) };
      });
      c.header('Cache-Control', CACHE.live);
      return c.json(body);
    }
    const ev = await loadEvent(venue, slug);
    const d = await db(venue);
    const after = Math.max(0, Math.floor(Number(afterParam)) || 0);
    const rows = await visiblePins(d, ev.id).selectAll('p').where('p.id', '>', after).orderBy('p.id', 'asc').top(200).execute();
    const list = rows.map(toLivePin);
    c.header('Cache-Control', CACHE.none);
    return c.json({
      event: eventInfo(ev), cursor: list.at(-1)?.id ?? after, pins: list, totals: await totals(d, ev.id), photos: await photoFeed(d, ev, venue),
    } satisfies LiveResponse);
  })

  .get('/:slug/summary', async c => {
    const venue = venueOf(c);
    const slug = c.req.param('slug');
    const body = await summaryFeed(`${venue}/${slug}`, async () => {
      const ev = await loadEvent(venue, slug);
      const d = await db(venue);
      // the same expression in SELECT and GROUP BY: a city by its GeoNames id, a whole country by its code
      const key = sql<string>`coalesce(cast(p.geoname_id as nvarchar(20)), N'country:' + p.country_code)`;
      const places: SummaryPlace[] = await visiblePins(d, ev.id).select([
        key.as('key'),
        sql<string>`min(p.place_name)`.as('name'),
        sql<string>`min(p.country_code)`.as('countryCode'),
        sql<number>`avg(p.lat)`.as('lat'),
        sql<number>`avg(p.lon)`.as('lon'),
        sql<number>`count(*)`.as('count'),
        sql<number>`max(p.id)`.as('lastPinId'),
      ]).groupBy(key).execute();
      return { event: eventInfo(ev), cursor: places.reduce((m, p) => Math.max(m, p.lastPinId), 0), places, totals: await totals(d, ev.id) };
    });
    c.header('Cache-Control', CACHE.summary);
    return c.json(body);
  });
