/**
 * „Pridať do kalendára" on /onboarding: the ball as a calendar entry on any phone or computer, without a library.
 * - The file public/ples-tuke-2027.ics: Safari offers to add it, Chrome and Firefox on an iPhone hand it to Safari's
 *   view, computers and Android phones open it in their calendar. It is a real file because those two take only an
 *   http(s) address of the type text/calendar, no blob: or data:.
 * - Google's link: the Google Calendar app of an Android phone, the web elsewhere.
 * An iPhone knows the entry by its id (UID): one it has not got it offers to add, one it has only to delete, which looks
 * as if the page did not work. Hence savedHint.
 * What the entry says: packages/shared/src/calendar.ts.
 */
import { BALL_FILE, GOOGLE_LINK } from '@ples/shared/calendar';

interface CalendarLink { label: string; href: string }

/** iPadOS says it is a Mac, and no Mac has a touch screen. */
const appleDevice = (userAgent: string, touchPoints: number) => (/iPhone/.test(userAgent) ? 'iPhone'
  : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1) ? 'iPad' : null);

/**
 * One button where the device tells which calendar it has (the user, 2026-12-29): Google's on Android, its own on an
 * iPhone or iPad. A computer does not tell: the file for Outlook or Apple's calendar, and Google's link beside it.
 */
export function calendarLinks(userAgent: string, touchPoints: number): [button: CalendarLink, other?: CalendarLink] {
  const label = 'Pridať do kalendára';
  if (/Android/i.test(userAgent)) return [{ label, href: GOOGLE_LINK }];
  const file = { label, href: BALL_FILE };
  return appleDevice(userAgent, touchPoints) ? [file] : [file, { label: 'Google Kalendár', href: GOOGLE_LINK }];
}

/** For an iPhone or iPad once the file has been opened: what it means when there is no button to add the ball. */
export function savedHint(userAgent: string, touchPoints: number): string | null {
  const device = appleDevice(userAgent, touchPoints);
  return device && `Ponúka ${device} len vymazanie udalosti? Ples\u00a0už v\u00a0kalendári máš.`;
}
