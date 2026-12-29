/**
 * Confirmation of attendance (/onboarding). The QR code on the invitations leads here, and before the ball it is the
 * only open page. A name, an e-mail address and an affiliation, optionally a companion (doprovod), seen only by the
 * organisers in /admin (personal data, deleted after the ball). The API confirms the attendance to the address
 * (guestmail.ts). One phone may confirm a few people; the names confirmed here are remembered in this browser. A
 * confirmed guest gets the basics of the ball (BALL_INFO: date, arrival, place, dress
 * code) and may add it to a calendar (calendar.ts), right after confirming and on every later visit from this browser;
 * the form then opens on request. The calendar link in the guest's mail opens only those basics (BallPage), on any device.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { BALL_INFO, EMAIL_PATTERN, FACULTIES, LIMITS } from '@ples/shared/constants';
import type { EventInfo } from '@ples/shared';
import { Starfield } from '../components/Starfield.tsx';
import { ApiError, api } from '../lib/api.ts';
import { calendarLinks, fromMail, savedHint } from '../lib/calendar.ts';
import { store } from '../lib/device.ts';
import { useEventVersion } from '../lib/gate.ts';
import { useVenue } from '../lib/router.tsx';
import './join.css';
import './onboarding.css';

/** Suggestions for the affiliation; any text is fine (a faculty, a department, a company, a guest). */
const SUGGESTIONS = [
  'Študent/ka TUKE', 'Zamestnanec/kyňa TUKE', 'Absolvent/ka TUKE',
  ...FACULTIES.map(f => `${f.code} TUKE`), 'Partner TUKE', 'Hosť',
];
const KEY = 'ples-attendance';
/** The first name for the greeting: the first word that is no title (Ing., prof., … end in a dot). */
const firstName = (name: string) => {
  const words = name.trim().split(/\s+/);
  return (words.find(w => !w.endsWith('.')) ?? words[0] ?? name).replace(/,+$/, '');
};
/** Names typed by guests in running text: a non-breaking space after one-letter words (the page's typography rule). */
const glue = (text: string) => text.replace(/(^|\s)([aikosuvz])\s+/gi, '$1$2 ');

/** The basics of the ball, shown only once attendance is confirmed. */
function BallInfo() {
  const [calendar, otherCalendar] = calendarLinks(navigator.userAgent);
  const [opened, setOpened] = useState(false);
  const hint = opened && savedHint(navigator.userAgent, navigator.maxTouchPoints);
  return (
    <section className="ball-info" aria-labelledby="ball-info-title">
      <h3 id="ball-info-title">Informácie k&nbsp;plesu</h3>
      <dl>
        <div><dt>Kedy</dt><dd>{BALL_INFO.date}</dd></div>
        <div><dt>Príchod</dt><dd>{BALL_INFO.arrival}</dd></div>
        <div>
          <dt>Kde</dt>
          <dd>
            {BALL_INFO.place}, {BALL_INFO.address}
            <a href={BALL_INFO.mapUrl} target="_blank" rel="noopener noreferrer">Ukázať na mape →</a>
          </dd>
        </div>
        <div><dt>Dress code</dt><dd>{BALL_INFO.dressCode} <span className="muted">({BALL_INFO.dressCodeHint})</span></dd></div>
      </dl>
      {/* in this tab: a new one would stay behind empty once the phone's calendar has taken over */}
      <div className="ball-calendar">
        <a className="button" href={calendar.href} onClick={() => setOpened(true)}>{calendar.label}</a>
        <a href={otherCalendar.href}>{otherCalendar.label}</a>
      </div>
      {hint && <p className="muted ball-calendar-hint">{hint}</p>}
    </section>
  );
}

/** The link in the guest's mail (BALL_PAGE): fixed texts, so it needs neither the API nor what this browser remembers. */
function BallPage() {
  const venue = useVenue();
  return (
    <>
    <div className="stage-light" />
    <Starfield count={300} />
    <main className="join onboarding">
      <header className="join-head">
        <span className="join-brand">{venue.brand}</span>
        <h1>Pridaj si ples do kalendára</h1>
      </header>
      <section className="join-card"><BallInfo /></section>
    </main>
    </>
  );
}

export default function Onboarding() {
  return useVenue().onboarding && fromMail(location.search) ? <BallPage /> : <Confirmation />;
}

function Confirmation() {
  const venue = useVenue();
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [eventError, setEventError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [withCompanion, setWithCompanion] = useState(false);
  const [companion, setCompanion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<string[]>(() => store.get<string[]>(`${KEY}-${venue.key}`) ?? []);
  const [done, setDone] = useState<{ name: string; companion: string | null; email: string | null } | null>(null);
  // a browser that has confirmed before opens on its confirmation (and the ball's basics), the form on request
  const [formOpen, setFormOpen] = useState(() => confirmed.length === 0);

  // loaded again whenever the admin changes the event: when the ball starts, the link to the lights appears by itself
  const version = useEventVersion();
  useEffect(() => {
    api.event(venue.event).then(e => { setEvent(e); setEventError(''); }).catch((err: ApiError) => setEventError(err.status === 503 || err.status === 404
      ? 'Potvrdzovanie účasti ešte nie je spustené. Skús to o chvíľu.'
      : err.message));
  }, [venue.event, version]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { setError('Napíš svoje meno a priezvisko.'); return; }
    if (!EMAIL_PATTERN.test(email.trim())) { setError('Skontroluj svoj e-mail, pošleme naň potvrdenie účasti.'); return; }
    if (affiliation.trim().length < 2) { setError('Napíš, kam patríš: fakulta, pracovisko, firma alebo hosť.'); return; }
    if (withCompanion && companion.trim().length < 2) { setError('Napíš meno a priezvisko svojho doprovodu.'); return; }
    setSending(true);
    setError('');
    try {
      const res = await api.attend(venue.event, {
        name: name.trim(), email: email.trim(), affiliation: affiliation.trim(), companion: withCompanion ? companion.trim() : undefined,
      });
      const list = [...confirmed, res.companion ? `${res.name} s doprovodom (${res.companion})` : res.name];
      setConfirmed(list);
      store.set(`${KEY}-${venue.key}`, list);
      setDone({ name: res.name, companion: res.companion, email: res.email });
      setFormOpen(false);
      setName('');
      setEmail('');
      setAffiliation('');
      setWithCompanion(false);
      setCompanion('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  // only before the ball (the API agrees); from the start main.tsx sends /onboarding on to /zapoj-sa
  const open = event?.status === 'open';
  // the basics stay until the ball is over (also while the event cannot be loaded: they are fixed texts)
  const showInfo = venue.onboarding && event?.status !== 'closed';
  const names = glue(confirmed.join(', '));
  const namesEnd = /[.!?]$/.test(names) ? '' : '.'; // „…, PhD." already ends the sentence
  const anotherPerson = () => { setDone(null); setFormOpen(true); };
  const anotherButton = (
    <div className="join-actions">
      <button type="button" className="button ghost" onClick={anotherPerson}>Potvrdiť účasť ďalšej osoby</button>
    </div>
  );

  return (
    <>
    {/* the night behind the page: outside <main>, whose children are laid out in its grid */}
    <div className="stage-light" />
    <Starfield count={300} />
    <main className="join onboarding">
      <header className="join-head">
        <span className="join-brand">{venue.brand}</span>
        <h1>Potvrď svoju účasť na plese TUKE 2027</h1>
        <p>
          Z&nbsp;Košíc sa už 75 rokov šíri svetlo ku všetkým miestam sveta, s&nbsp;ktorými TUKE spolupracuje
          a&nbsp;v&nbsp;túto noc sa rozsvietia aj miesta, kde si bol/a ty.
        </p>
      </header>

      {eventError && <p className="join-note">{eventError}</p>}
      {event && !open && <p className="join-note">Potvrdzovanie účasti je uzavreté. Ďakujeme všetkým, ktorí prišli.</p>}

      {done ? (
        <section className="join-card join-done" aria-live="polite">
          <h2>Ďakujeme, {firstName(done.name)}!</h2>
          <p>
            {done.companion ? `Tvoja účasť aj s doprovodom (${done.companion}) je potvrdená.` : 'Tvoja účasť je potvrdená.'}
            {' '}Uvidíme sa pod hviezdami.
          </p>
          {done.email && (
            <p>Potvrdenie ti o&nbsp;chvíľu príde na <b className="onboarding-email">{done.email}</b>. Ak ho nevidíš, pozri aj spam.</p>
          )}
          {showInfo && <BallInfo />}
          {anotherButton}
        </section>
      ) : !formOpen && confirmed.length > 0 ? (
        showInfo && (
          <section className="join-card join-done">
            <h2>Účasť je potvrdená</h2>
            <p>Z&nbsp;tohto zariadenia: {names}{namesEnd} Uvidíme sa pod hviezdami.</p>
            <BallInfo />
            {open && anotherButton}
          </section>
        )
      ) : open && (
        <form className="join-card" onSubmit={submit} noValidate>
          {confirmed.length > 0 && (
            <p className="onboarding-done small">Z&nbsp;tohto zariadenia už je potvrdená účasť: {names}</p>
          )}
          <div className="join-field">
            <label htmlFor="onb-name">Meno a priezvisko</label>
            <input id="onb-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name"
              maxLength={LIMITS.attendeeNameChars} required />
          </div>
          <div className="join-field">
            <label htmlFor="onb-email">E-mail</label>
            <input id="onb-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email"
              aria-describedby="onb-email-hint" maxLength={LIMITS.attendeeEmailChars} required />
            <p id="onb-email-hint" className="muted small">Pošleme naň potvrdenie účasti.</p>
          </div>
          <div className="join-field">
            <label htmlFor="onb-affiliation">Príslušnosť</label>
            <input id="onb-affiliation" list="onb-affiliations" value={affiliation} onChange={e => setAffiliation(e.target.value)}
              placeholder="Fakulta, pracovisko, firma alebo hosť" autoComplete="organization"
              maxLength={LIMITS.attendeeAffiliationChars} required />
            <datalist id="onb-affiliations">{SUGGESTIONS.map(s => <option key={s} value={s} />)}</datalist>
          </div>
          <div className="join-field">
            <div className="join-options">
              <label className={`join-option${withCompanion ? ' on' : ''}`}>
                <input type="checkbox" checked={withCompanion} onChange={e => setWithCompanion(e.target.checked)} />
                Prídem s doprovodom
              </label>
            </div>
            {withCompanion && (
              <>
                <label htmlFor="onb-companion">Meno a priezvisko doprovodu</label>
                <input id="onb-companion" value={companion} onChange={e => setCompanion(e.target.value)} autoComplete="off"
                  maxLength={LIMITS.attendeeNameChars} required />
              </>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="button join-submit" disabled={sending}>{sending ? 'Posielam…' : 'Záväzne potvrdiť účasť'}</button>
          <p className="muted small">
            Mená, príslušnosť a&nbsp;e-mail uvidia len organizátori plesu a&nbsp;použijú ich len na evidenciu účasti
            a&nbsp;poslanie potvrdenia. Po plese ich vymažeme.
          </p>
        </form>
      )}

    </main>
    </>
  );
}
