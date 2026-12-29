/**
 * Operator console of a venue (session cookie after POST /api/admin/login). /api/admin/… manages the ball's
 * database, /api/vestibul/admin/… the student lobby's. One login (ADMIN_PASSWORD) opens both consoles.
 *   GET   /api/admin/me
 *   GET   /api/admin/events/:slug            PATCH: status (the ball: a night step), wall scene, access code
 *   GET   /api/admin/pins?limit=100          PATCH /api/admin/pins/:id   hide or show a light
 *   DELETE /api/admin/pins                   every light of the venue's event (test lights, only before the ball)
 *   GET   /api/admin/feedback                PATCH /api/admin/feedback/:id
 *   GET   /api/admin/attendees               DELETE /api/admin/attendees/:id   confirmed attendance (personal data)
 *   PATCH /api/admin/attendees/:id           the guest's address: sends the confirmation there (again)
 *   GET   /api/admin/photos                  PATCH /api/admin/photos/:id   approve, hide or put back a guest's photo
 *   DELETE /api/admin/photos/:id             DELETE /api/admin/photos   every photo of the venue (after the ball)
 *   /api/admin/archive…                      archive photos of the wall's opening (archive.ts)
 */
import { Hono, type Context } from 'hono';
import {
  AttendeeEmailSchema, EventPatchSchema, FeedbackPatchSchema, LoginSchema, PhotoPatchSchema, PinPatchSchema, VENUES, nightMatches, nightStep,
  type AdminAttendee, type AdminFeedback, type AdminPin, type EventStatus, type NightStep, type ShowState,
} from '@ples/shared';
import { getDb, isDatabaseConfigured, sql, toJson } from '@ples/db';
import { CACHE, fail, positiveInt, readJson } from '../lib/http.ts';
import {
  adminPasswordConfigured, checkAdminPassword, endSession, hasSession, ipHash, sha256, startSession,
} from '../lib/security.ts';
import { audit, dbOf } from '../lib/audit.ts';
import { guestMails, keepsEmails } from '../lib/guestmail.ts';
import { photoMeta, toAdminPhoto } from '../lib/photos.ts';
import { archiveAdmin, forgetArchive } from './archive.ts';
import { venueOf } from '../lib/venue.ts';
import { UUID, eventInfo, forgetFeeds, forgetLive, nightOf } from './events.ts';
import { forgetGate } from './gate.ts';


const STATE_CHANGED = 'Stav plesu sa medzitým zmenil. Pozri sa naň a skús to znova.';
const idParam = (value: string) => positiveInt(value) ?? fail(400, 'invalid_id', 'Neplatné ID.');
const uuidParam = (value: string) => (UUID.test(value) ? value : fail(400, 'invalid_id', 'Neplatné ID.'));

export const adminRoutes = new Hono()
  .use('*', async (c, next) => {
    c.header('Cache-Control', CACHE.none);
    if (!isDatabaseConfigured(venueOf(c))) fail(503, 'database_missing', 'Administrácia potrebuje databázu.');
    if (!adminPasswordConfigured()) fail(503, 'not_configured', 'Administrácia nie je zapnutá (chýba ADMIN_PASSWORD).');
    if (c.req.path.endsWith('/admin/login')) return next();
    if (!hasSession(c)) fail(401, 'unauthorized', 'Prihlás sa.');
    return next();
  })

  .post('/login', async c => {
    const ip = ipHash(c);
    const db = await dbOf(c);
    const fails = await db.selectFrom('admin_audit').select(eb => eb.fn.countAll<number>().as('n'))
      .where('action', '=', 'login_fail').where('ip_hash', '=', ip).where('created_at', '>', new Date(Date.now() - 15 * 60_000))
      .executeTakeFirst();
    if ((fails?.n ?? 0) >= 10) fail(429, 'too_many', 'Priveľa pokusov. Skús to o 15 minút.');
    const { password } = await readJson(c, LoginSchema);
    if (!checkAdminPassword(password)) {
      await audit(c, 'login_fail', null, null);
      fail(401, 'wrong_password', 'Nesprávne heslo.');
    }
    await audit(c, 'login_ok', null, null);
    startSession(c);
    return c.json({ ok: true });
  })

  .post('/logout', c => { endSession(c); return c.json({ ok: true }); })

  .get('/me', c => c.json({ ok: true }))

  .route('/archive', archiveAdmin)

  .get('/events/:slug', async c => {
    const ev = await (await dbOf(c)).selectFrom('events').selectAll().where('slug', '=', c.req.param('slug')).executeTakeFirst();
    if (!ev) fail(404, 'event_not_found', 'Udalosť neexistuje.');
    return c.json(eventInfo(ev!));
  })

  .patch('/events/:slug', async c => {
    const input = await readJson(c, EventPatchSchema);
    const slug = c.req.param('slug');
    const db = await dbOf(c);
    // the ball's status and show change only by a step of the night machine (night.ts in packages/shared), and only
    // from the state the admin's page showed: a stale phone or a double tap gets 409, never a wrong state; a page that
    // still shows the opening after its end saw the same stored values (nightMatches)
    let was: { status: EventStatus; show_state: ShowState; show_started_at: Date | null } | undefined;
    let step: NightStep | undefined;
    if (venueOf(c) === 'ples') {
      if (input.status || input.show) fail(400, 'invalid_input', 'Stav plesu sa mení tlačidlami v administrácii.', input.status ? 'status:use_action' : 'show:use_action');
      if (input.action) {
        was = (await db.selectFrom('events').select(['status', 'show_state', 'show_started_at']).where('slug', '=', slug).executeTakeFirst())
          ?? fail(404, 'event_not_found', 'Udalosť neexistuje.');
        const now = nightOf(was);
        if (!input.from || !nightMatches(input.from, now)) fail(409, 'state_changed', STATE_CHANGED, `from:${input.from}->${now}`);
        step = nightStep(now, input.action) ?? fail(409, 'transition_refused', 'Tento krok sa z aktuálneho stavu plesu nedá urobiť.', `action:${now}->${input.action}`);
      }
    } else if (input.show || input.action) {
      // the ceremonial opening and the night machine are the ball's: the lobby switches its status directly
      fail(400, 'invalid_input', 'Slávnostné otvorenie má len ples.', input.show ? 'show:venue' : 'action:venue');
    }
    let update = db.updateTable('events')
      .set({
        updated_at: sql<Date>`sysutcdatetime()`,
        ...(input.status ? { status: input.status } : {}),
        ...(step ? { status: step.status } : {}),
        ...(step?.show ? {
          show_state: step.show,
          show_started_at: step.show === 'started' ? sql<Date>`sysutcdatetime()` : null,
        } : {}),
        ...(input.displayScene ? { display_scene: input.displayScene } : {}),
        ...(input.code !== undefined ? { code_hash: input.code ? sha256(input.code.toUpperCase()) : null } : {}),
        ...(input.photos ? { photo_mode: input.photos } : {}),
        ...(input.archive !== undefined ? { archive_on: input.archive } : {}),
      })
      .where('slug', '=', slug);
    // compare and set: the step applies only to the state it was chosen from (another phone may have acted meanwhile)
    if (was) update = update.where('status', '=', was.status).where('show_state', '=', was.show_state);
    const ev = await update.outputAll('inserted').executeTakeFirst();
    if (!ev && was) fail(409, 'state_changed', STATE_CHANGED, 'from:changed');
    if (!ev) fail(404, 'event_not_found', 'Udalosť neexistuje.');
    forgetGate(venueOf(c)); // open pages ask the gate every few seconds: they get the change at once
    forgetArchive(venueOf(c));
    // the walls read the show from /live, so a switch reaches them with their next poll (<= 2 s) instead of up to 4 s
    forgetLive(venueOf(c), ev!.slug);
    await audit(c, 'event_update', ev!.slug, { ...input, code: input.code === undefined ? undefined : input.code ? 'set' : 'removed' });
    return c.json(eventInfo(ev!));
  })

  .get('/pins', async c => {
    const limit = Math.min(positiveInt(c.req.query('limit')) ?? 100, 500);
    const rows = await (await dbOf(c)).selectFrom('pins as p')
      .innerJoin('submissions as s', 's.id', 'p.submission_id')
      .selectAll('p').select(['s.person_role as role', 's.faculty'])
      .orderBy('p.id', 'desc').top(limit)
      .execute();
    const list: AdminPin[] = rows.map(pin => ({
      id: pin.id, name: pin.place_name, countryCode: pin.country_code, lat: pin.lat, lon: pin.lon, visitKind: pin.visit_kind,
      createdAt: pin.created_at.toISOString(), status: pin.status, role: pin.role, faculty: pin.faculty,
    }));
    return c.json({ pins: list });
  })

  // every light of the venue's event (the test lights of a night test): the submissions go, their lights with them
  // (cascade) and the photos of those lights; only while guests cannot send lights (draft, open = before the ball)
  .delete('/pins', async c => {
    const venue = venueOf(c);
    const db = await dbOf(c);
    const ev = (await db.selectFrom('events').select(['id', 'slug', 'status', 'photo_mode']).where('slug', '=', VENUES[venue].event).executeTakeFirst())
      ?? fail(404, 'event_not_found', 'Udalosť neexistuje.');
    if (ev.status !== 'draft' && ev.status !== 'open') fail(409, 'lights_in_use', 'Svetlá sa dajú zmazať len pred plesom, keď ich hostia nemôžu posielať.');
    const counts = await db.transaction().execute(async trx => {
      const lights = await trx.selectFrom('pins').select(eb => eb.fn.countAll<number>().as('n')).where('event_id', '=', ev.id).executeTakeFirst();
      // photos.pin_id has no foreign key: the place photos go first (a database without migration 0004 has none)
      const photos = ev.photo_mode === undefined ? [] : await trx.deleteFrom('photos')
        .where('pin_id', 'in', trx.selectFrom('pins').select('id').where('event_id', '=', ev.id))
        .output('deleted.id').execute();
      const submissions = await trx.deleteFrom('submissions').where('event_id', '=', ev.id).output('deleted.id').execute();
      return { lights: Number(lights?.n ?? 0), submissions: submissions.length, photos: photos.length };
    });
    forgetFeeds(venue, ev.slug);
    await audit(c, 'lights_delete_all', ev.slug, counts);
    return c.json({ ok: true, deleted: counts.lights });
  })

  .patch('/pins/:id', async c => {
    const { status } = await readJson(c, PinPatchSchema);
    const id = idParam(c.req.param('id'));
    const row = await (await dbOf(c)).updateTable('pins').set({ status }).where('id', '=', id).output('inserted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Svetlo neexistuje.');
    await audit(c, 'pin_status', String(id), { status });
    return c.json({ ok: true });
  })

  .get('/attendees', async c => {
    const d = await dbOf(c);
    const emails = await keepsEmails(d, venueOf(c));
    const rows = await d.selectFrom('attendees').select(['id', 'full_name', 'affiliation', 'companion_name', 'created_at'])
      .$if(emails, q => q.select(['email', 'mailed_at']))
      .orderBy('id', 'desc').top(5000).execute();
    const list: AdminAttendee[] = rows.map(r => ({
      id: r.id, name: r.full_name, affiliation: r.affiliation, companion: r.companion_name, createdAt: r.created_at.toISOString(),
      email: r.email ?? null, mailedAt: r.mailed_at?.toISOString() ?? null,
    }));
    return c.json({ attendees: list });
  })

  // fills in or corrects the guest's address; the confirmation goes there, also when it is the one it went to before
  .patch('/attendees/:id', async c => {
    const id = idParam(c.req.param('id'));
    const { email } = await readJson(c, AttendeeEmailSchema);
    const row = await (await dbOf(c)).updateTable('attendees').set({ email, mailed_at: null }).where('id', '=', id).output('inserted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Záznam neexistuje.');
    await audit(c, 'attendee_email', String(id), null); // the address stays out of the audit log
    guestMails.look();
    return c.json({ ok: true });
  })

  .delete('/attendees/:id', async c => {
    const id = idParam(c.req.param('id'));
    const row = await (await dbOf(c)).deleteFrom('attendees').where('id', '=', id).output('deleted.device_hash').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Záznam neexistuje.');
    // the name stays out of the audit log; by the device (an HMAC) the guest's browser learns that it may forget the confirmation
    await audit(c, 'attendee_delete', String(id), { device: row!.device_hash });
    return c.json({ ok: true });
  })

  // guests' photos, newest first; the pictures themselves come from GET /events/:slug/photos/:id (the admin sees all)
  .get('/photos', async c => {
    const rows = await photoMeta(await dbOf(c)).orderBy('f.created_at', 'desc').top(500).execute();
    return c.json({ photos: rows.map(r => toAdminPhoto(r, venueOf(c))) });
  })

  .patch('/photos/:id', async c => {
    const { status } = await readJson(c, PhotoPatchSchema);
    const id = uuidParam(c.req.param('id'));
    // approving stamps the time: the wall shows new approvals first
    const row = await (await dbOf(c)).updateTable('photos')
      .set({ status, reviewed_at: status === 'pending' ? null : sql<Date>`sysutcdatetime()` })
      .where('id', '=', id).output('inserted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Fotka neexistuje.');
    await audit(c, 'photo_status', id, { status });
    return c.json({ ok: true });
  })

  .delete('/photos/:id', async c => {
    const id = uuidParam(c.req.param('id'));
    const row = await (await dbOf(c)).deleteFrom('photos').where('id', '=', id).output('deleted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Fotka neexistuje.');
    await audit(c, 'photo_delete', id, null);
    return c.json({ ok: true });
  })

  // personal data: after the ball the organisers delete every photo of the venue at once
  .delete('/photos', async c => {
    const rows = await (await dbOf(c)).deleteFrom('photos').output('deleted.id').execute();
    await audit(c, 'photos_delete_all', null, { count: rows.length });
    return c.json({ ok: true, deleted: rows.length });
  })

  .get('/feedback', async c => {
    const rows = await (await dbOf(c)).selectFrom('feedback').selectAll().orderBy('id', 'desc').top(500).execute();
    const list: AdminFeedback[] = rows.map(r => ({ id: r.id, page: r.page, message: r.message, author: r.author, status: r.status, createdAt: r.created_at.toISOString() }));
    return c.json({ feedback: list });
  })

  .patch('/feedback/:id', async c => {
    const { status } = await readJson(c, FeedbackPatchSchema);
    const id = idParam(c.req.param('id'));
    const row = await (await dbOf(c)).updateTable('feedback').set({ status }).where('id', '=', id).output('inserted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Pripomienka neexistuje.');
    await audit(c, 'feedback_status', String(id), { status });
    return c.json({ ok: true });
  });
