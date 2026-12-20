/**
 * Confirmation of attendance (/onboarding). The QR code on the invitations leads here, and before the ball it is the
 * only open page. A name and an affiliation, optionally a companion (doprovod), seen only by the organisers in /admin
 * (personal data, deleted after the ball). One phone may confirm a few people; the names confirmed here are
 * remembered in this browser. A confirmed guest gets the basics of the ball (BALL_INFO: date, arrival, place, dress
 * code), right after confirming and on every later visit from this browser; the form then opens on request.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { BALL_INFO, FACULTIES, LIMITS } from '@ples/shared/constants';
import type { EventInfo } from '@ples/shared';
import { Starfield } from '../components/Starfield.tsx';
import { ApiError, api } from '../lib/api.ts';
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
    </section>
  );
}

export default function Onboarding() {
  const venue = useVenue();
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [eventError, setEventError] = useState('');
  const [name, setName] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [withCompanion, setWithCompanion] = useState(false);
  const [companion, setCompanion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<string[]>(() => store.get<string[]>(`${KEY}-${venue.key}`) ?? []);
  const [done, setDone] = useState<{ name: string; companion: string | null } | null>(null);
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
    if (affiliation.trim().length < 2) { setError('Napíš, kam patríš: fakulta, pracovisko, firma alebo hosť.'); return; }
    if (withCompanion && companion.trim().length < 2) { setError('Napíš meno a priezvisko svojho doprovodu.'); return; }
    setSending(true);
    setError('');
    try {
      const res = await api.attend(venue.event, {
        name: name.trim(), affiliation: affiliation.trim(), companion: withCompanion ? companion.trim() : undefined,
      });
      const list = [...confirmed, res.companion ? `${res.name} s doprovodom (${res.companion})` : res.name];
      setConfirmed(list);
      store.set(`${KEY}-${venue.key}`, list);
      setDone({ name: res.name, companion: res.companion });
      setFormOpen(false);
      setName('');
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
            Mená a príslušnosť uvidia len organizátori plesu a použijú ich len na evidenciu účasti. Po plese ich vymažeme.
          </p>
          {/* Apology for the outage of 2026-12-19/20: a Plesk update blocked the API's old URL form (CLAUDE.md,
              History 2026-12-20; the last confirmation before it 18. 12. 20:49). Remove when no longer needed. */}
          <p className="onboarding-notice small" role="note">
            Ospravedlňujeme sa za výpadok potvrdzovania účasti 19.&nbsp;a&nbsp;20.&nbsp;decembra 2026 (do 11:20).
            Spôsobila ho aktualizácia u&nbsp;poskytovateľa hostingu. Ak sa Vám vtedy účasť nepodarilo potvrdiť,
            skúste to, prosím, znova.
          </p>
        </form>
      )}

    </main>
    </>
  );
}
