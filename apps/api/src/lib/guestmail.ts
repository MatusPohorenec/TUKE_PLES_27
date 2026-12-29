/**
 * The mail that confirms an attendance (/onboarding) to the guest, through TUKE's emailer (emailer.ts): guests from
 * outside TUKE missed something official (the user, 2026-12-22).
 * Its queue is the table of the attendances itself: a row with an address and no mailed_at still has its mail to come.
 * So a confirmation never waits for the emailer, and neither an emailer that is down nor a restart of the API (IIS
 * stops an idle one) loses a mail. Only the ball has an onboarding, so all of this is about the ball's database.
 * On with EMAILER_URL and EMAILER_ACCOUNT. NOTIFY_GUESTS_REPLY_TO: who reads the guests' answers; without it the mail
 * says that nobody does.
 */
import { BALL_FILE, BALL_ICS, BALL_INFO, GOOGLE_LINK, LIMITS, VENUES, type VenueKey } from '@ples/shared';
import { getDb, isDatabaseConfigured, sql, type Db } from '@ples/db';
import { NotTaken, emailerConfig, reasonOf, sendMail, type Mail, type MailFile } from './emailer.ts';
import { esc, pictureRow, sheet, webOf, withCompanion } from './notify.ts';

/** A confirmed attendance whose mail is still to come. */
export interface Guest { id: number; name: string; companion: string | null; email: string }

/**
 * A name as the mail may show it, or null. Anybody can type anything into the form and have it sent to anybody: only
 * what a name is made of gets through (no digits, no :, no @), and a dot is always followed by a space, so that no
 * mail program finds a link in it.
 */
const asName = (text: string) => (/^[\p{L}\p{M}\p{Zs}.,'’´()/&+–-]+$/u.test(text) ? text.replace(/\.(?=\p{L})/gu, '. ') : null);

const LINK = 'color:#1d3fbf';
const link = (href: string, label: string) => `<a href="${esc(href)}" style="${LINK}">${label}</a>`;
const fact = (label: string, value: string) => `<tr><td valign="top" style="padding:5px 18px 5px 0;color:#5a6580;white-space:nowrap">${label}</td>`
  + `<td valign="top" style="padding:5px 0">${value}</td></tr>`;
/**
 * The letter under the ball's visual (approved by the bursar, made from tools/mail/potvrdenie.html). The picture has no
 * height, so that only a strip is left of it where a mail program hides pictures. Outlook on a computer (mso) hides them
 * until the reader asks for them, keeps a frame as high as the picture meanwhile and stretches one without a height: there
 * the letter comes first. It also cuts pictures over 1728 px, hence the size of the file.
 */
const withVisual = (letter: string, web: string) => {
  const visual = (size: string) => pictureRow(web, 'potvrdenie.jpg', size);
  return `<!--[if !mso]><!-->${visual('width="600"')}<!--<![endif]-->${letter}<!--[if mso]>${visual('width="600" height="932"')}<![endif]-->`;
};
/**
 * For Outlook, whose app on an iPhone opens it in its own calendar. The same file as a link goes from there to the
 * iPhone's calendar as a subscription, so the link is the iPhone's way (the user, who tried both, 2026-12-29).
 */
const CALENDAR: MailFile = { name: `${VENUES.ples.name}.ics`, type: 'text/calendar', content: BALL_ICS };
/** On every cell with text: Outlook does not pass the font of the page on into a table. */
const FONT = 'font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1b2340';

export function guestMail({ email, name, companion }: Guest, web?: string, replyTo?: string): Mail {
  const shown = asName(name);
  const shownCompanion = companion && asName(companion);
  const thanks = `ďakujeme za registráciu na ${VENUES.ples.name}.`;
  const letter = [
    '<p style="margin:0 0 14px">Dobrý deň,</p>',
    shown && (shownCompanion || !companion)
      ? `<p style="margin:0 0 14px">${thanks} Potvrdzujeme účasť:<br><b>${esc(withCompanion(shown, shownCompanion))}</b></p>`
      : `<p style="margin:0 0 14px">${thanks} Vašu účasť na plese potvrdzujeme.</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;${FONT}">`,
    fact('Kedy', BALL_INFO.date),
    fact('Príchod', BALL_INFO.arrival),
    fact('Kde', `${BALL_INFO.place}, ${BALL_INFO.address}, Košice<br>${link(BALL_INFO.mapUrl, 'Ukázať na mape')}`),
    fact('Dress code', `${BALL_INFO.dressCode} (${BALL_INFO.dressCodeHint})`),
    '</table>',
    `<p style="margin:0 0 14px">Pridať do kalendára: ${[
      link(GOOGLE_LINK, 'Google'), ...(web ? [link(web + BALL_FILE, 'iPhone')] : []),
    ].join(' &nbsp;·&nbsp; ')}<br>V&nbsp;Outlooku otvorte prílohu ${CALENDAR.name}.</p>`,
    replyTo ? '<p style="margin:0 0 14px">Ak by ste nemohli prísť alebo potrebujete niečo zmeniť, odpovedzte na tento e-mail.</p>' : '',
    '<p style="margin:0 0 14px">Tešíme sa na Vás.</p>',
    `<p style="margin:0 0 22px">Organizátori plesu TUKE 2027<br>Technická univerzita v Košiciach</p>`,
    `<p style="margin:0;font-size:12px;color:#5a6580">E-mail prišiel na adresu zadanú pri registrácii na ples. Ak ste sa neregistrovali, správu ignorujte.${
      replyTo ? '' : ' Posiela sa automaticky, prosíme, neodpovedajte naň.'}</p>`,
  ].join('');
  const row = `<tr><td style="padding:22px 6px;${FONT}">${letter}</td></tr>`;
  return {
    to: email, replyTo, file: CALENDAR,
    subject: `${VENUES.ples.name}: potvrdenie účasti`,
    html: sheet(web ? withVisual(row, web) : row),
  };
}

/** Which of the waiting mails may leave now (LIMITS), after those of the last 24 hours (`sent`: their addresses). */
export function within(waiting: Guest[], sent: string[], limits: { all: number; address: number }): { now: Guest[]; held: number } {
  const perAddress = new Map<string, number>();
  let all = 0;
  const count = (email: string) => { all++; perAddress.set(email.toLowerCase(), (perAddress.get(email.toLowerCase()) ?? 0) + 1); };
  sent.forEach(count);
  const now = waiting.filter(({ email }) => {
    const free = all < limits.all && (perAddress.get(email.toLowerCase()) ?? 0) < limits.address;
    if (free) count(email);
    return free;
  });
  return { now, held: waiting.length - now.length };
}

const FIRST_RETRY = 60_000;
const LONGEST_RETRY = 3_600_000;

/**
 * Sends what waits whenever it is told to look, one mail at a time. After a problem it looks again by itself, in 1, 2,
 * 4 and at most 60 minutes. A mail may reach a guest twice (the emailer took it, but its answer got lost), none is lost.
 */
export function outbox({ waiting, send, taken, onProblem }: {
  /** who waits, the oldest first, and how many more the limits hold back */
  waiting: () => Promise<{ now: Guest[]; held: number }>;
  send: (guest: Guest) => Promise<void>;
  /** the emailer has the mail: records it, unless the address has changed meanwhile */
  taken: (guest: Guest) => Promise<void>;
  onProblem: (err: unknown, retryMs: number) => void;
}): () => void {
  let running = false;
  let again = false; // told to look while a round was running
  let problems = 0; // rounds with a problem in a row
  let timer: NodeJS.Timeout | undefined;
  /** taken by the emailer but not recorded: with a database that reads and does not write, every round would send them anew */
  const unrecorded = new Set<string>();

  /** What went wrong, null when nothing waits any more. */
  const round = async (): Promise<unknown> => {
    let problem: unknown = null;
    try {
      const { now, held } = await waiting();
      if (held) problem = new Error(`${held} held back by the limits of a day`);
      for (const guest of now) {
        const mail = `${guest.id} ${guest.email}`;
        try {
          if (!unrecorded.has(mail)) await send(guest);
          unrecorded.add(mail);
          await taken(guest);
          unrecorded.delete(mail);
        } catch (err) {
          problem = err;
          // a refused address is no reason to keep the others waiting, everything else is the same for all of them
          if (!(err instanceof NotTaken && err.status < 500)) break;
        }
      }
    } catch (err) { problem = err; }
    return problem;
  };

  const look = async () => {
    clearTimeout(timer);
    if (running) { again = true; return; }
    running = true;
    let problem: unknown;
    do { again = false; problem = await round(); } while (again);
    running = false;
    if (problem === null) { problems = 0; return; }
    const retryMs = Math.min(FIRST_RETRY * 2 ** problems++, LONGEST_RETRY);
    onProblem(problem, retryMs);
    timer = setTimeout(() => { void look(); }, retryMs);
    timer.unref();
  };
  return () => { void look(); };
}

/** The venues whose attendances have a place for the address (migration 0007). */
const migrated = new Set<VenueKey>();

/** Without migration 0007 the API runs on: attendances are confirmed as before, without the address and its mail. */
export async function keepsEmails(d: Db, venue: VenueKey): Promise<boolean> {
  if (!migrated.has(venue)) {
    const { rows } = await sql<{ bytes: number | null }>`select col_length('dbo.attendees', 'mailed_at') as bytes`.execute(d);
    if (rows[0]?.bytes) migrated.add(venue);
  }
  return migrated.has(venue);
}

async function waiting(): Promise<{ now: Guest[]; held: number }> {
  const d = await getDb('ples');
  if (!await keepsEmails(d, 'ples')) return { now: [], held: 0 };
  const rows = await d.selectFrom('attendees as a').innerJoin('events as e', 'e.id', 'a.event_id')
    .select(['a.id', 'a.full_name as name', 'a.companion_name as companion', 'a.email'])
    .where('e.slug', '=', VENUES.ples.event).where('a.email', 'is not', null).where('a.mailed_at', 'is', null)
    .orderBy('a.id').top(1000).$narrowType<{ email: string }>().execute();
  if (!rows.length) return { now: [], held: 0 };
  const sent = await d.selectFrom('attendees').select('email').where('mailed_at', '>', new Date(Date.now() - 24 * 3_600_000))
    .$narrowType<{ email: string }>().execute();
  return within(rows, sent.map(row => row.email), { all: LIMITS.guestMailsPerDay, address: LIMITS.guestMailsPerAddressPerDay });
}

async function taken({ id, email }: Guest): Promise<void> {
  await (await getDb('ples')).updateTable('attendees').set({ mailed_at: sql<Date>`sysutcdatetime()` })
    .where('id', '=', id).where('email', '=', email).execute();
}

export function createGuestMails(env: Record<string, string | undefined>, send = sendMail) {
  const config = emailerConfig(env);
  const web = webOf(env);
  const replyTo = env.NOTIFY_GUESTS_REPLY_TO?.trim() || undefined;
  const look = config && outbox({
    waiting, taken,
    send: guest => send(config, guestMail(guest, web, replyTo)),
    onProblem: (err, retryMs) => {
      console.error(`[api] ${new Date().toISOString()} guest mail not sent: ${reasonOf(err)}, next try in ${retryMs / 1000} s`);
    },
  });
  return {
    /** For /health. */
    on: config !== null,
    /** Sends whatever waits, in the background: after a confirmation, a corrected address, and when the API starts. */
    look: () => { if (isDatabaseConfigured('ples')) look?.(); },
  };
}

/** The guests' mails of this API (server.ts loads the settings before it imports the app). */
export const guestMails = createGuestMails(process.env);
