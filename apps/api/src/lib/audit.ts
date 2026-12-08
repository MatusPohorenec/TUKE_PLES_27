import type { Context } from 'hono';
import { getDb, toJson } from '@ples/db';
import { ipHash } from './security.ts';
import { venueOf } from './venue.ts';

/** The database of the venue the request belongs to. */
export const dbOf = (c: Context) => getDb(venueOf(c));

/** One row of the venue's admin audit log (never personal data in the payload). */
export async function audit(c: Context, action: string, target: string | null, payload: Record<string, unknown> | null) {
  await (await dbOf(c)).insertInto('admin_audit').values({ action, target, payload: payload ? toJson(payload) : null, ip_hash: ipHash(c) }).execute();
}
