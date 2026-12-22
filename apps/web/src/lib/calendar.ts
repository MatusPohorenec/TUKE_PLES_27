/**
 * „Pridať do kalendára" on /onboarding: the ball as a calendar entry on any phone or computer, without a library.
 * - The file public/ples-tuke-2027.ics: Safari offers to add it, Chrome and Firefox on an iPhone hand it to Safari's
 *   view, computers and Android phones open it in their calendar. It is a real file because those two take only an
 *   http(s) address of the type text/calendar, no blob: or data:. BALL_ENTRY is what it says (calendar.test.ts).
 * - Google's link: the Google Calendar app of an Android phone, the web elsewhere (also where a file cannot be opened,
 *   e.g. in the browser inside another app).
 */
import { BALL_INFO, VENUES } from '@ples/shared/constants';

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
export const BALL_FILE = '/ples-tuke-2027.ics';

const GOOGLE_LINK = `https://calendar.google.com/calendar/render?${Object.entries({
  action: 'TEMPLATE', text: BALL_ENTRY.title, dates: `${BALL_ENTRY.start}/${BALL_ENTRY.end}`, ctz: 'Europe/Bratislava',
  location: BALL_ENTRY.place, details: BALL_ENTRY.text,
}).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;

/** The way that fits this device first, then the other one for whoever uses another calendar. */
export function calendarLinks(userAgent: string): [first: { label: string; href: string }, other: { label: string; href: string }] {
  const label = 'Pridať do kalendára';
  return /Android/i.test(userAgent)
    ? [{ label, href: GOOGLE_LINK }, { label: 'Iný kalendár', href: BALL_FILE }]
    : [{ label, href: BALL_FILE }, { label: 'Google Kalendár', href: GOOGLE_LINK }];
}
