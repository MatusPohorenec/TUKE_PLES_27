import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { LIMITS, VENUES, VENUE_KEYS, type VenueKey } from '@ples/shared';
import { getDb, isDatabaseConfigured, sql } from '@ples/db';
import { guestMails } from './lib/guestmail.ts';
import { ApiFailure } from './lib/http.ts';
import { notifier, withCompanion } from './lib/notify.ts';
import { ensureSecret } from './lib/security.ts';
import { routeOf } from './lib/venue.ts';
import { adminRoutes } from './routes/admin.ts';
import { eventRoutes } from './routes/events.ts';
import { feedbackRoutes } from './routes/feedback.ts';
import { gateRoutes } from './routes/gate.ts';
import { gazetteerRoutes } from './routes/gazetteer.ts';
import { globe } from './routes/globe.ts';
import { photoRoutes } from './routes/photos.ts';
import { archiveRoutes } from './routes/archive.ts';

export const app = new Hono().basePath('/api');

/** Path for the log: GUIDs and numeric ids masked, nothing but printable ASCII, cut short. */
const logPath = (path: string) => path
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
  .replace(/\/\d+(?=\/|$)/g, '/:id')
  .replace(/[^\x21-\x7e]/g, '?')
  .slice(0, 160);

/** Who wanted to confirm, from the body of a refused confirmation (the form allows no longer names). */
async function guestsIn(c: Context): Promise<string[]> {
  const body = await c.req.json().catch(() => null) as { name?: unknown; companion?: unknown } | null;
  const nameOf = (value: unknown) => (typeof value === 'string' && value.length <= LIMITS.attendeeNameChars ? value.trim() : '');
  const name = nameOf(body?.name);
  return name ? [withCompanion(name, nameOf(body?.companion))] : [];
}

/**
 * One line in the iisnode log (stderr) per rejected write (POST, PATCH, DELETE answered with 4xx or 5xx) and per
 * server error of any request. The TUKE server keeps no IIS access logs, so a light, photo or attendance the API
 * refused left no trace anywhere (checked 2026-12-08). Time, status, method, path, error code and duration only:
 * no address, device, name, body or query string. Registered first, so it sees the final answer of every route.
 * The ones a person has to know about (a confirmation of attendance that did not go through, a server error) also go
 * out by e-mail to the organisers, there with the guest's name (notify.ts).
 */
app.use('*', async (c, next) => {
  const started = Date.now();
  await next();
  const { status } = c.res;
  const write = c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.method !== 'OPTIONS';
  if (status < (write ? 400 : 500)) return;
  const err = c.error;
  const code = err instanceof ApiFailure ? (err.detail ? `${err.code}(${err.detail.replace(/[^\x21-\x7e]/g, '?').slice(0, 80)})` : err.code)
    : err instanceof HTTPException ? 'http_error' : err ? 'server_error' : status === 404 ? 'not_found' : '-';
  console.error(`[api] ${new Date().toISOString()} ${status} ${c.req.method} ${logPath(c.req.path)} ${code} ${Date.now() - started}ms`);
  const { venue, route } = routeOf(c);
  const registration = c.req.method === 'POST' && VENUES[venue].onboarding && route === `/events/${VENUES[venue].event}/attendees`;
  notifier.failure({
    registration, status, code, request: `${c.req.method} ${logPath(c.req.path)}`,
    reasons: err ? [err.message || err.name] : [],
    guests: registration && notifier.on.errors ? await guestsIn(c) : [],
  });
});

/**
 * WEB_ORIGIN: origins of the web app when it runs on another host than the API, comma separated
 * (e.g. https://srdcom.tuke.sk). The web then calls the API with credentials (admin cookie), so the
 * allowed origins are listed exactly. Unset = same origin (local development, the Vite proxy).
 * Every request of the web carries x-device-id, so browsers send a preflight; max-age lets them reuse it.
 */
const webOrigins = (process.env.WEB_ORIGIN ?? '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
if (webOrigins.length) {
  app.use('*', cors({
    origin: webOrigins,
    credentials: true,
    allowHeaders: ['content-type', 'x-device-id'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  }));
}

app.use('*', async (c, next) => {
  if (/^\/(events|feedback|admin|gate)(\/|$)/.test(routeOf(c).route)) await ensureSecret();
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
});

async function databaseState(venue: VenueKey): Promise<'up' | 'down' | 'not_configured'> {
  if (!isDatabaseConfigured(venue)) return 'not_configured';
  try { await sql`select 1`.execute(await getDb(venue)); return 'up'; } catch { return 'down'; }
}

/**
 * The same routes for every venue, each on its own database: /api/… for the ball, /api/vestibul/… for the
 * student lobby (VENUES in packages/shared). The handlers find their venue from the path (lib/venue.ts).
 */
for (const venue of Object.values(VENUES)) {
  const base = venue.prefix;
  app.get(`${base}/health`, async c => {
    const states = await Promise.all(VENUE_KEYS.map(databaseState));
    const databases = Object.fromEntries(VENUE_KEYS.map((key, i) => [key, states[i]!])) as Record<VenueKey, (typeof states)[number]>;
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, venue: venue.key, database: databases[venue.key], databases,
      driver: isDatabaseConfigured(venue.key) ? 'mssql' : null, notifications: { ...notifier.on, guests: guestMails.on }, commit: process.env.APP_COMMIT ?? null,
    });
  });
  app.route(`${base}/gate`, gateRoutes);
  app.route(`${base}/globe`, globe);
  app.route(`${base}/gazetteer`, gazetteerRoutes);
  app.route(`${base}/events`, eventRoutes);
  app.route(`${base}/events`, photoRoutes);
  app.route(`${base}/events`, archiveRoutes);
  app.route(`${base}/feedback`, feedbackRoutes);
  app.route(`${base}/admin`, adminRoutes);
}

app.notFound(c => c.json({ error: { code: 'not_found', message: 'Neznáma adresa API.' } }, 404));

// An unexpected error with its stack at most once a minute per message (the line above still counts every request):
// a database outage while the wall polls must not push everything else out of the iisnode log (10 MB in all).
const reported = new Map<string, number>();

app.onError((err, c) => {
  if (err instanceof ApiFailure) return c.json({ error: { code: err.code, message: err.message } }, err.status);
  if (err instanceof HTTPException) return c.json({ error: { code: 'http_error', message: err.message } }, err.status);
  const key = `${err.name}: ${err.message}`.slice(0, 300);
  const now = Date.now();
  if (now - (reported.get(key) ?? 0) >= 60_000) {
    if (reported.size >= 100) reported.clear();
    reported.set(key, now);
    console.error('[api]', new Date(now).toISOString(), c.req.method, logPath(c.req.path), err);
  }
  return c.json({ error: { code: 'server_error', message: 'Na serveri sa niečo pokazilo. Skús to znova.' } }, 500);
});
