/**
 * „Pridať do kalendára" on /onboarding: the ball as a calendar entry on any phone or computer, without a library.
 * - The file public/ples-tuke-2027.ics: Safari offers to add it, Chrome and Firefox on an iPhone hand it to Safari's
 *   view, computers and Android phones open it in their calendar. It is a real file because those two take only an
 *   http(s) address of the type text/calendar, no blob: or data:.
 * - Google's link: the Google Calendar app of an Android phone, the web elsewhere (also where a file cannot be opened,
 *   e.g. in the browser inside another app).
 * An iPhone knows the entry by its id (UID): one it has not got it offers to add, one it has only to delete, which looks
 * as if the page did not work. Hence savedHint. The guest's mail links to this page, not to the file (BALL_PAGE).
 * What the entry says: packages/shared/src/calendar.ts.
 */
import { BALL_FILE, GOOGLE_LINK } from '@ples/shared/calendar';

/** The way that fits this device first, then the other one for whoever uses another calendar. */
export function calendarLinks(userAgent: string): [first: { label: string; href: string }, other: { label: string; href: string }] {
  const label = 'Pridať do kalendára';
  return /Android/i.test(userAgent)
    ? [{ label, href: GOOGLE_LINK }, { label: 'Iný kalendár', href: BALL_FILE }]
    : [{ label, href: BALL_FILE }, { label: 'Google Kalendár', href: GOOGLE_LINK }];
}

/** Does the guest come from the link in the mail (BALL_PAGE)? Then /onboarding shows the ball and its calendar, no form. */
export const fromMail = (search: string) => new URLSearchParams(search).has('kalendar');

/** For an iPhone or iPad once the file has been opened: what it means when there is no button to add the ball. */
export function savedHint(userAgent: string, touchPoints: number): string | null {
  // iPadOS says it is a Mac, and no Mac has a touch screen
  const device = /iPhone/.test(userAgent) ? 'iPhone' : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1) ? 'iPad' : null;
  return device && `Ponúka ${device} len vymazanie udalosti? Ples\u00a0už v\u00a0kalendári máš.`;
}
