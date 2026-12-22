/**
 * „Pridať do kalendára" on /onboarding: the ball as a calendar entry on any phone or computer, without a library.
 * - The file public/ples-tuke-2027.ics: Safari offers to add it, Chrome and Firefox on an iPhone hand it to Safari's
 *   view, computers and Android phones open it in their calendar. It is a real file because those two take only an
 *   http(s) address of the type text/calendar, no blob: or data:.
 * - Google's link: the Google Calendar app of an Android phone, the web elsewhere (also where a file cannot be opened,
 *   e.g. in the browser inside another app).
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
