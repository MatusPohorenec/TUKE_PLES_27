/** The ball as a calendar entry: for the page (/onboarding) and for the mail that confirms an attendance. */
import { BALL_INFO, VENUES } from './constants.ts';

const plain = (text: string) => text.replaceAll('\u00a0', ' ');
/** 2027-01-23T18:15:00+01:00 → 20270123T171500Z; in UTC no calendar can take it for another time zone */
const utc = (time: string) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

export const BALL_ENTRY = {
  title: VENUES.ples.name,
  start: utc(BALL_INFO.starts),
  end: utc(BALL_INFO.ends),
  place: plain(`${BALL_INFO.place}, ${BALL_INFO.address}, Košice`),
  // the place once more: Google Calendar on an iPhone drops the location of a link
  text: plain(`Príchod ${BALL_INFO.arrival}, ${BALL_INFO.place}, ${BALL_INFO.address}.\nDress code: ${BALL_INFO.dressCode} (${BALL_INFO.dressCodeHint}).`),
};

/** A text as a calendar file has it; the file goes on to a new line where the text does (75 bytes a line, npm test). */
const escaped = (text: string) => text.replace(/[\\;,]/g, '\\$&').replaceAll('\n', '\\n\r\n ');

/**
 * The entry as a calendar file: the attachment of the guests' mail and BALL_FILE on the web. An entry that a guest has
 * already added is updated by adding the file again only when SEQUENCE is higher and DTSTAMP newer.
 */
export const BALL_ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TUKE//Ples TUKE 2027//SK', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  'BEGIN:VEVENT', 'UID:ples-2027@srdcom.tuke.sk', 'DTSTAMP:20261229T121106Z', 'SEQUENCE:2',
  `DTSTART:${BALL_ENTRY.start}`, `DTEND:${BALL_ENTRY.end}`, `SUMMARY:${escaped(BALL_ENTRY.title)}`,
  `LOCATION:${escaped(BALL_ENTRY.place)}`, `DESCRIPTION:${escaped(BALL_ENTRY.text)}`, 'URL:https://srdcom.tuke.sk/onboarding/',
  'END:VEVENT', 'END:VCALENDAR', '',
].join('\r\n');

/** BALL_ICS as a file of the web (apps/web/public), byte for byte (apps/web/src/lib/calendar.test.ts). */
export const BALL_FILE = '/ples-tuke-2027.ics';

/** The entry as a link that opens Google Calendar with everything filled in. */
export const GOOGLE_LINK = `https://calendar.google.com/calendar/render?${Object.entries({
  action: 'TEMPLATE', text: BALL_ENTRY.title, dates: `${BALL_ENTRY.start}/${BALL_ENTRY.end}`, ctz: 'Europe/Bratislava',
  location: BALL_ENTRY.place, details: BALL_ENTRY.text,
}).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
