/**
 * Archive photos of TUKE for the wall's opening (each venue its own, in its own database):
 *   GET    /api/events/:slug/archive               the visible photos, at most ARCHIVE.perYear per year (shared 10 s)
 *   GET    /api/events/:slug/archive/:id?v=…       the JPEG (&size=thumb: the small one); hidden ones only for the admin
 *   GET    /api/admin/archive                      every photo incl. hidden (archiveAdmin, behind the admin login)
 *   POST   /api/admin/archive                      multipart: meta JSON (ArchiveMetaSchema), photo + thumb JPEG
 *   PATCH  /api/admin/archive/:id                  JSON (ArchivePatchSchema), or multipart with new files = replace
 *   DELETE /api/admin/archive/:id
 * events.archive_on switches the whole archive off (PATCH /admin/events/:slug { archive }). A database without
 * migration 0005 answers an empty list.
 */
import { Hono, type Context } from 'hono';
import type { z } from 'zod';
import {
  ARCHIVE, ArchiveMetaSchema, ArchivePatchSchema, LIMITS, VENUES,
  type AdminArchivePhoto, type ArchiveList, type ArchivePatch, type ArchivePhoto, type VenueKey,
} from '@ples/shared';
import { sql, type Db } from '@ples/db';
import { audit, dbOf } from '../lib/audit.ts';
import { CACHE, fail, readJson, shared } from '../lib/http.ts';
import type { Jpeg } from '../lib/jpeg.ts';
import { hasSession } from '../lib/security.ts';
import { venueOf } from '../lib/venue.ts';
import { UUID, db, loadEvent } from './events.ts';
import { readJpeg, uploadLimit } from './photos.ts';

const lists = shared<ArchiveList>(10_000);
/** Drops the venue's cached list: right after a change in /admin the next wall load sees it. */
export const forgetArchive = (venue: VenueKey) => lists.forget(`${venue}/${VENUES[venue].event}`);

const columns = ['id', 'year', 'caption', 'credit', 'sort', 'hidden', 'width', 'height', 'created_at', 'updated_at'] as const;
type Row = { id: string; year: number; caption: string; credit: string | null; sort: number; hidden: boolean; width: number; height: number; created_at: Date; updated_at: Date };

const toPhoto = (r: Row): ArchivePhoto => ({
  id: r.id.toLowerCase(), year: r.year, caption: r.caption, credit: r.credit, width: r.width, height: r.height, sort: r.sort,
  v: r.updated_at.getTime().toString(36),
});

/** The visible photos of the venue's event in the timeline's order, at most ARCHIVE.perYear per year. */
async function visible(d: Db, eventId: number): Promise<ArchivePhoto[]> {
  const rows = await d.selectFrom('archive_photos').select(columns)
    .where('event_id', '=', eventId).where('hidden', '=', false)
    .orderBy('year').orderBy('sort').orderBy('created_at').execute();
  const perYear = new Map<number, number>();
  return rows.filter(r => {
    const n = (perYear.get(r.year) ?? 0) + 1;
    perYear.set(r.year, n);
    return n <= ARCHIVE.perYear;
  }).map(toPhoto);
}

function readMeta<T>(form: FormData, schema: z.ZodType<T>): T {
  const raw = form.get('meta');
  let json: unknown = null;
  try { json = typeof raw === 'string' ? JSON.parse(raw) : null; } catch { /* refused below */ }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(400, 'invalid_input', 'Neplatné údaje k fotke.', issue ? `${issue.path.join('.')}:${issue.code}` : undefined);
  }
  return parsed.data as T;
}

const readFiles = async (form: FormData): Promise<{ image: Jpeg; thumb: Jpeg }> => ({
  image: await readJpeg(form, 'photo', LIMITS.photoBytes, LIMITS.photoMaxSide),
  thumb: await readJpeg(form, 'thumb', LIMITS.photoThumbBytes, LIMITS.photoThumbSide * 2),
});

/** The venue's own event (the admin console manages that one). */
const venueEvent = (c: Context) => loadEvent(venueOf(c), VENUES[venueOf(c)].event);
const idParam = (value: string) => (UUID.test(value) ? value : fail(400, 'invalid_id', 'Neplatné ID.'));
const isMultipart = (c: Context) => (c.req.header('content-type') ?? '').startsWith('multipart/form-data');

/** Public: mounted under /events beside the guests' photos. */
export const archiveRoutes = new Hono()
  .get('/:slug/archive', async c => {
    const venue = venueOf(c);
    const slug = c.req.param('slug');
    const body = await lists(`${venue}/${slug}`, async () => {
      const ev = await loadEvent(venue, slug);
      if (!ev.archive_on) return { on: false, photos: [] };
      // a database without migration 0005 has no table: the opening runs without photos
      try { return { on: true, photos: await visible(await db(venue), ev.id) }; } catch { return { on: false, photos: [] }; }
    });
    c.header('Cache-Control', CACHE.live);
    return c.json(body);
  })

  .get('/:slug/archive/:id', async c => {
    const venue = venueOf(c);
    const ev = await loadEvent(venue, c.req.param('slug'));
    const id = idParam(c.req.param('id'));
    const thumb = c.req.query('size') === 'thumb';
    const row = await (await db(venue)).selectFrom('archive_photos')
      .select(eb => ['hidden', (thumb ? eb.ref('thumb') : eb.ref('image')).as('data')])
      .where('id', '=', id).where('event_id', '=', ev.id)
      .executeTakeFirst();
    const open = row && !row.hidden && Boolean(ev.archive_on);
    if (!row || (!open && !hasSession(c))) fail(404, 'not_found', 'Fotka neexistuje.');
    // the URL carries ?v= (changes with the photo): browsers keep it
    return c.body(new Uint8Array(row!.data), 200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': open ? 'public, max-age=604800, immutable' : 'private, no-store',
      'Content-Disposition': 'inline',
    });
  });

/** Admin: mounted at /admin/archive inside adminRoutes (its login check runs first). */
export const archiveAdmin = new Hono()
  .get('/', async c => {
    const ev = await venueEvent(c);
    const rows = await (await dbOf(c)).selectFrom('archive_photos').select(columns)
      .where('event_id', '=', ev.id).orderBy('year').orderBy('sort').orderBy('created_at').execute();
    const photos: AdminArchivePhoto[] = rows.map(r => ({ ...toPhoto(r), hidden: r.hidden, createdAt: r.created_at.toISOString() }));
    return c.json({ photos });
  })

  .post('/', uploadLimit, async c => {
    const ev = await venueEvent(c);
    const form = await c.req.formData().catch(() => fail(400, 'invalid_form', 'Fotka neprišla celá. Skús to znova.'));
    const meta = readMeta(form, ArchiveMetaSchema);
    const d = await dbOf(c);
    const all = await d.selectFrom('archive_photos').select(eb => eb.fn.countAll<number>().as('n')).where('event_id', '=', ev.id).executeTakeFirst();
    if ((all?.n ?? 0) >= ARCHIVE.perVenue) fail(409, 'archive_full', 'Archívnych fotiek je už priveľa.');
    const { image, thumb } = await readFiles(form);
    const row = await d.insertInto('archive_photos').values({
      event_id: ev.id, year: meta.year, caption: meta.caption, credit: meta.credit || null, sort: meta.sort ?? 0,
      width: image.width, height: image.height, image: image.data, thumb: thumb.data,
    }).output('inserted.id').executeTakeFirstOrThrow();
    const id = row.id.toLowerCase();
    forgetArchive(venueOf(c));
    await audit(c, 'archive_add', id, { year: meta.year });
    return c.json({ id }, 201);
  })

  .patch('/:id', uploadLimit, async c => {
    const id = idParam(c.req.param('id'));
    const ev = await venueEvent(c);
    let input: ArchivePatch;
    let files: { image: Jpeg; thumb: Jpeg } | null = null;
    if (isMultipart(c)) {
      const form = await c.req.formData().catch(() => fail(400, 'invalid_form', 'Fotka neprišla celá. Skús to znova.'));
      input = form.get('meta') === null ? {} : readMeta(form, ArchivePatchSchema);
      files = await readFiles(form);
    } else {
      input = await readJson(c, ArchivePatchSchema);
    }
    const row = await (await dbOf(c)).updateTable('archive_photos')
      .set({
        updated_at: sql<Date>`sysutcdatetime()`,
        ...(input.year !== undefined ? { year: input.year } : {}),
        ...(input.caption !== undefined ? { caption: input.caption } : {}),
        ...(input.credit !== undefined ? { credit: input.credit || null } : {}),
        ...(input.sort !== undefined ? { sort: input.sort } : {}),
        ...(input.hidden !== undefined ? { hidden: input.hidden } : {}),
        ...(files ? { image: files.image.data, thumb: files.thumb.data, width: files.image.width, height: files.image.height } : {}),
      })
      .where('id', '=', id).where('event_id', '=', ev.id)
      .output('inserted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Fotka neexistuje.');
    forgetArchive(venueOf(c));
    await audit(c, 'archive_edit', id, { ...input, replaced: Boolean(files) });
    return c.json({ ok: true });
  })

  .delete('/:id', async c => {
    const id = idParam(c.req.param('id'));
    const ev = await venueEvent(c);
    const row = await (await dbOf(c)).deleteFrom('archive_photos').where('id', '=', id).where('event_id', '=', ev.id).output('deleted.id').executeTakeFirst();
    if (!row) fail(404, 'not_found', 'Fotka neexistuje.');
    forgetArchive(venueOf(c));
    await audit(c, 'archive_delete', id, null);
    return c.json({ ok: true });
  });
