/** The ball as a calendar entry: for the page (/onboarding) and for the mail that confirms an attendance. */
import { BALL_INFO, VENUES } from './constants.ts';

const plain = (text: string) => text.replaceAll('\u00a0', ' ');
/** 2027-01-23T18:30:00+01:00 → 20270123T173000Z; in UTC no calendar can take it for another time zone */
const utc = (time: string) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

export const BALL_ENTRY = {
  title: VENUES.ples.name,
  start: utc(BALL_INFO.starts),
  end: utc(BALL_INFO.ends),
  place: plain(`${BALL_INFO.place}, ${BALL_INFO.address}, Košice`),
  // the place once more: Google Calendar on an iPhone drops the location of a link
  text: plain(`Príchod ${BALL_INFO.arrival}, ${BALL_INFO.place}, ${BALL_INFO.address}.\nDress code: ${BALL_INFO.dressCode} (${BALL_INFO.dressCodeHint}).`),
};

/** The entry as a file of the web (apps/web/public). It says the same as BALL_ENTRY (apps/web/src/lib/calendar.test.ts). */
export const BALL_FILE = '/ples-tuke-2027.ics';

/**
 * Where a mail sends the guest for that file: a page with the button, never the file itself. An iPhone hands an address
 * ending in .ics straight from an app (Outlook, a mail program) to its Calendar, which offers a subscription instead of
 * the ball (the user, 2026-12-29); opened from a page in Safari the same file is an event to add.
 */
export const BALL_PAGE = '/onboarding/?kalendar';

/** The entry as a link that opens Google Calendar with everything filled in. */
export const GOOGLE_LINK = `https://calendar.google.com/calendar/render?${Object.entries({
  action: 'TEMPLATE', text: BALL_ENTRY.title, dates: `${BALL_ENTRY.start}/${BALL_ENTRY.end}`, ctz: 'Europe/Bratislava',
  location: BALL_ENTRY.place, details: BALL_ENTRY.text,
}).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
