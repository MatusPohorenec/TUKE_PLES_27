/**
 * Mails about the onboarding to the organisers through TUKE's emailer (emailer.ts; the guests' own: guestmail.ts),
 * each kind on only with its address in the environment:
 *   NOTIFY_ERRORS_TO     confirmations of attendance that did not go through, and errors of the server (5xx) anywhere
 *   NOTIFY_ATTENDEES_TO  confirmations of attendance that did
 * Both name the guests, because only organisers get them (the user's decision, 2026-12-22); the subjects and the log
 * never do. The emailer keeps every mail for good, so deleting the names after the ball has to include its database.
 * An API that no request reaches sends nothing: that takes a check from outside.
 */
import { VENUES } from '@ples/shared';
import { collector, emailerConfig, reasonOf, sendMail, type Group, type Mail } from './emailer.ts';

/** An answer of the API with an error, as its log has it (app.ts), with what the log leaves out: who got it and why. */
export interface Answer {
  /** a guest's confirmation of attendance */
  registration: boolean;
  status: number;
  code: string;
  /** method and path */
  request: string;
  /** what the guest was told, or the message of an unexpected error */
  reasons: string[];
  /** who wanted to confirm */
  guests: string[];
}

/** A confirmed attendance, and how many there are now (null: the count failed). */
export interface Confirmation {
  id: number;
  name: string;
  companion: string | null;
  total: { registrations: number; persons: number } | null;
}

type Content = Omit<Mail, 'to'>;

const ESCAPED: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (text: string) => text.replace(/[&<>"]/g, ch => ESCAPED[ch]!);
const sum = <T>(list: T[], value: (item: T) => number) => list.reduce((n, item) => n + value(item), 0);
const counted = (n: number, one: string, few: string, many: string) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
const persons = (n: number) => counted(n, 'osoba', 'osoby', 'osôb');
const times = (n: number) => (n > 1 ? ` (${n}×)` : '');
export const withCompanion = (name: string, companion: string | null) => (companion ? `${name} s doprovodom (${companion})` : name);

/** Equal answers are one entry with everybody who got one; a flood of invented names must not make an endless mail. */
const MOST_GUESTS = 50;
const MOST_REASONS = 5;
const distinct = (older: string[], newer: string[], most: number) => [...new Set([...older, ...newer])].slice(0, most);
const together = (older: Answer, newer: Answer): Answer => ({
  ...older, guests: distinct(older.guests, newer.guests, MOST_GUESTS), reasons: distinct(older.reasons, newer.reasons, MOST_REASONS),
});

const inKosice = (timeStyle: 'short' | 'medium') => new Intl.DateTimeFormat('sk-SK', { timeZone: 'Europe/Bratislava', dateStyle: 'medium', timeStyle });
const toTheSecond = inKosice('medium');
const toTheMinute = inKosice('short');

const content = (subject: string, html: string): Content => ({
  subject: `${VENUES.ples.name}: ${subject}`,
  html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${html}</div>`,
});

/** The address of the web, for links and the picture: the first of WEB_ORIGIN. */
export const webOf = (env: Record<string, string | undefined>) => env.WEB_ORIGIN?.split(',')[0]?.trim().replace(/\/+$/, '') || undefined;

/**
 * Rows of a table 600 px wide, narrower on a phone. Outlook on a computer draws mails with Word, which knows no
 * max-width: the table in its comments sets the width there.
 */
export const sheet = (rows: string) => [
  '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">${rows}</table>`,
  '<!--[if mso]></td></tr></table><![endif]-->',
].join('');

/**
 * The picture of the ball over a mail (the organisers asked for it, 2026-12-22; made from tools/mail/hlavicka.html). The
 * emailer sends files only as attachments, so the picture comes from the web; where a mail program hides it, the blue
 * strip keeps its text (Outlook on a computer shows a white frame of its own).
 */
export const pictureRow = (web: string, file = 'hlavicka.jpg', size = 'width="600" height="150"') => [
  `<tr><td bgcolor="#06103a" style="background-color:#06103a"><img src="${esc(web)}/mail/${file}" alt="${VENUES.ples.name}" ${size}`,
  ' style="display:block;width:100%;height:auto;border:0;color:#dfe7ff;font:italic 28px Georgia,serif;text-align:center"></td></tr>',
].join('');

/** Failures of one kind: either confirmations of attendance or errors of the server. */
export function failureMail(groups: Group<Answer>[]): Content {
  const subject = `${groups[0]?.entry.registration ? 'registrácia neprešla' : 'chyba servera'}${times(sum(groups, g => g.count))}`;
  const items = groups.map(({ entry, count, first, last }) => `<li style="margin-bottom:12px">${[
    `<b>${toTheSecond.formatRange(first, last)}${times(count)}</b>`,
    ...(entry.guests.length ? [esc(entry.guests.join(', ')) + (entry.guests.length === MOST_GUESTS ? ', …' : '')] : []),
    ...entry.reasons.map(esc),
    `<code>${esc(`${entry.status} ${entry.code} · ${entry.request}`)}</code>`,
  ].join('<br>')}</li>`);
  return content(subject, `<ul>${items.join('')}</ul><p>Podrobnosti: log API na serveri (App_Data\\iisnode, časy v UTC).</p>`);
}

export function attendeeMail(groups: Group<Confirmation>[], web?: string): Content {
  const people = persons(sum(groups, g => (g.entry.companion ? 2 : 1)));
  const subject = groups.length === 1 ? 'nová registrácia' : counted(groups.length, 'nová registrácia', 'nové registrácie', 'nových registrácií');
  const items = groups.map(({ entry, first }) => `<li>${toTheMinute.format(first)} – ${esc(withCompanion(entry.name, entry.companion))}</li>`);
  const total = groups.map(g => g.entry.total).filter(t => t !== null).at(-1);
  const list = web && `${esc(web)}/admin/`;
  return content(`${subject} (${people})`, [
    web ? sheet(pictureRow(web)) : '',
    `<p>Potvrdená účasť na plese:</p><ul>${items.join('')}</ul>`,
    total ? `<p>Spolu: ${counted(total.registrations, 'registrácia', 'registrácie', 'registrácií')}, ${persons(total.persons)}.</p>` : '',
    list ? `<p>Celý zoznam: <a href="${list}">${list}</a></p>` : '',
  ].join(''));
}

export function createNotifier(env: Record<string, string | undefined>, send = sendMail) {
  const config = emailerConfig(env);
  const web = webOf(env);

  const mails = <T>(kind: string, address: string | undefined, compose: (groups: Group<T>[]) => Content,
    grouping: { key: (entry: T) => string; merge?: (older: T, newer: T) => T; gatherMs: number; everyMs: number }) => {
    const to = address?.trim();
    if (!config || !to) return null;
    return collector<T>({
      ...grouping, retryMs: 60_000,
      send: groups => send(config, { to, ...compose(groups) }),
      onError: (err, retryMs) => {
        console.error(`[api] ${new Date().toISOString()} ${kind} mail not sent: ${reasonOf(err)}, next try in ${retryMs / 1000} s`);
      },
    });
  };

  // an outage while every open page polls is one mail per 10 minutes with a count; a queue of its own for the
  // registrations, so that they never wait behind it
  const failures = (kind: string) => mails<Answer>(kind, env.NOTIFY_ERRORS_TO, failureMail,
    { key: a => `${a.status} ${a.code}`, merge: together, gatherMs: 10_000, everyMs: 600_000 });
  const refused = failures('failed registration');
  const errors = failures('server error');
  const attendees = mails<Confirmation>('registration', env.NOTIFY_ATTENDEES_TO, groups => attendeeMail(groups, web),
    { key: c => String(c.id), gatherMs: 0, everyMs: 60_000 });
  return {
    /** What is switched on, for /health (never the addresses). */
    on: { errors: errors !== null, attendees: attendees !== null },
    /** Any answer with an error; refused lights, photos and logins are everyday and stay in the log. */
    failure: (answer: Answer) => {
      if (answer.registration) refused?.(answer);
      else if (answer.status >= 500) errors?.(answer);
    },
    attendee: (confirmation: Confirmation) => { attendees?.(confirmation); },
  };
}

/** The notifier of this API (server.ts loads the settings before it imports the app). */
export const notifier = createNotifier(process.env);
