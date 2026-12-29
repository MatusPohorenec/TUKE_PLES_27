/**
 * TUKE's central e-mail service (the „emailer", an internal REST API): it queues a mail and sends it from an account of
 * the university, within about a minute. And the collector that turns many events into few mails.
 * The emailer keeps every mail in its own database for good.
 */
export interface Mail {
  to: string;
  subject: string;
  html: string;
  /** where the answers go, else to the sender */
  replyTo?: string;
  /** goes along as an attachment; the emailer takes one per mail and tells its type by the ending of the name */
  file?: MailFile;
}
export interface MailFile { name: string; type: string; content: string }
export interface EmailerConfig { url: string; account: string }

/** EMAILER_URL (the address of the service, without /api) and EMAILER_ACCOUNT (code of a sender account there). */
export function emailerConfig(env: Record<string, string | undefined>): EmailerConfig | null {
  const url = env.EMAILER_URL?.trim().replace(/\/+$/, '');
  const account = env.EMAILER_ACCOUNT?.trim();
  return url && account ? { url, account } : null;
}

/** The emailer answered that it did not take the mail: 4xx because of the mail (e.g. its address), 5xx because of itself. */
export class NotTaken extends Error {
  constructor(readonly status: number, answer: string) { super(`the emailer answered ${status} ${answer}`.trim()); }
}

/** A mail with a file goes as a form, its fields named as in the emailer's EmailQueueWithAttachmentRequest. */
function asForm(mail: Record<string, unknown>, file: MailFile): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...mail, originalFileName: file.name })) {
    if (value !== undefined) form.set(name.replace(/^./, first => first.toUpperCase()), String(value));
  }
  form.set('File', new Blob([file.content], { type: file.type }), file.name);
  return form;
}

/** Resolves once the emailer has queued the mail; anything else is an error with the reason. */
export async function sendMail({ url, account }: EmailerConfig, { file, ...mail }: Mail, timeoutMs = 30_000): Promise<void> {
  const request = {
    to: mail.to, subject: mail.subject, body: mail.html, isBodyHtml: true, isHighPriority: false,
    emailAccountCode: account, appCode: 'PLES-2027', replyTo: mail.replyTo,
  };
  const res = await fetch(`${url}/api/Email/${file ? 'create-including-attachment' : 'create'}`, {
    method: 'POST',
    ...(file ? { body: asForm(request, file) } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) }),
    redirect: 'error', // followed, a 301 becomes a GET whose 200 would look like a mail that was taken
    signal: AbortSignal.timeout(timeoutMs),
  });
  const answer = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!res.ok) throw new NotTaken(res.status, answer);
}

/** Why a mail was not sent, for the log: the message, and the code of a failed connection behind „fetch failed". */
export const reasonOf = (err: unknown) => {
  const { message, cause } = err as Error & { cause?: { code?: string } };
  return `${message}${cause?.code ? ` (${cause.code})` : ''}`;
};

/** Equal entries as one, with the moments of the first and the last of them. */
export interface Group<T> { entry: T; count: number; first: number; last: number }

/**
 * Collects entries and hands them to `send` in groups (equal = the same key), the oldest first: the first mail gatherMs
 * after its first entry, then at most one mail per everyMs. What was not taken (the emailer or its database is down)
 * stays and goes out with what came meanwhile after retryMs, then 2, 4 and at most 8 times as long.
 * In memory only: a restart of the API forgets what still waits (its log and /admin have it).
 */
export function collector<T>({ key, merge = older => older, send, gatherMs, everyMs, retryMs, onError }: {
  key: (entry: T) => string;
  /** the entry of a group from two equal ones; without it the oldest stays */
  merge?: (older: T, newer: T) => T;
  send: (groups: Group<T>[]) => Promise<void>;
  gatherMs: number;
  everyMs: number;
  retryMs: number;
  onError: (err: unknown, retryMs: number) => void;
}): (entry: T) => void {
  const waiting = new Map<string, Group<T>>();
  let planned = false; // one mail at a time: a timer runs or a mail is on its way
  let earliest = 0; // no mail before this moment
  let failures = 0;

  const put = (group: Group<T>) => {
    const k = key(group.entry);
    const known = waiting.get(k);
    const [older, newer] = known && known.first <= group.first ? [known, group] : [group, known];
    waiting.set(k, newer ? {
      entry: merge(older.entry, newer.entry), count: older.count + newer.count,
      first: older.first, last: Math.max(older.last, newer.last),
    } : older);
  };

  const plan = () => {
    if (planned || !waiting.size) return;
    planned = true;
    setTimeout(() => { void flush(); }, Math.max(gatherMs, earliest - Date.now())).unref();
  };

  const flush = async () => {
    const groups = [...waiting.values()].sort((a, b) => a.first - b.first);
    waiting.clear();
    try {
      await send(groups);
      failures = 0;
      earliest = Date.now() + everyMs;
    } catch (err) {
      const again = retryMs * 2 ** Math.min(failures++, 3);
      groups.forEach(put);
      earliest = Date.now() + again;
      onError(err, again);
    }
    planned = false;
    plan();
  };

  return entry => {
    const now = Date.now();
    put({ entry, count: 1, first: now, last: now });
    plan();
  };
}
