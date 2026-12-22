/**
 * Operator console of a venue: the ball night (before the ball, the day of the ball, the ceremonial opening, the ball,
 * after it; the lobby: its status), the guests' photos (moderation), the wall scene, the QR access code, confirmed
 * attendance, moderation of lights, reviewer comments. /admin manages the ball's database, /vestibul/admin the student
 * lobby's; one login opens both. Built for a phone: the admin runs the whole night from it.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CEREMONY_SECONDS, DISPLAY_SCENES, FACULTIES, NIGHT, PERSON_ROLES, VENUES, VISIT_KINDS, gateOf, nightState,
  type EventStatus, type NightAction, type NightState, type Venue,
} from '@ples/shared/constants';
import type { AdminAttendee, AdminFeedback, AdminPin, EventInfo } from '@ples/shared';
import { AdminArchive } from '../components/AdminArchive.tsx';
import { AdminPhotos } from '../components/AdminPhotos.tsx';
import { GuestEmail } from '../components/GuestEmail.tsx';
import { ApiError, api } from '../lib/api.ts';
import { plural } from '../lib/format.ts';
import { previewHref, refreshGate } from '../lib/gate.ts';
import { Link, useVenue } from '../lib/router.tsx';
import { startedAtLabel } from '../lib/show.ts';
import { venueHref } from '../lib/venue.ts';
import { writeGuard } from '../lib/writes.ts';
import './admin.css';

/** The lobby's status as the operator's switch (gateOf in packages/shared decides what visitors see); the ball has the night machine (NightCard). */
const LOBBY: Record<EventStatus, { label: string; hint: string }> = {
  draft: { label: 'Vypnutý', hint: 'Všetky stránky vestibulu ukazujú teaser.' },
  open: { label: 'Pripravený', hint: 'Stránky sú stále skryté (teaser); v náhľade ich vidíš a môžeš skúšať svetlá.' },
  live: { label: 'Zapnutý', hint: 'Stena vestibulu a formulár sú otvorené pre všetkých.' },
  closed: { label: 'Len na pozeranie', hint: 'Stránky sú otvorené, svetlá sa už nepridávajú.' },
};
const label = (list: readonly { code: string; label: string }[], code: string | null) => list.find(x => x.code === code)?.label ?? '–';
const time = (iso: string) => new Date(iso).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "12 osôb: 8 potvrdení, 4 s doprovodom" */
function headcount(rows: AdminAttendee[]): string {
  const companions = rows.filter(a => a.companion).length;
  const persons = rows.length + companions;
  return `${persons} ${plural(persons, 'osoba', 'osoby', 'osôb')}: ${rows.length} ${plural(rows.length, 'potvrdenie', 'potvrdenia', 'potvrdení')}, ${companions} s doprovodom`;
}

/** Confirmed attendance as a CSV for Excel (semicolons, UTF-8 with BOM); formula-like cells are defused. */
function downloadAttendees(rows: AdminAttendee[], slug: string): void {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [
    'Meno;Príslušnosť;Doprovod;Osôb;Potvrdené;E-mail',
    ...[...rows].reverse().map(r => [
      r.name, r.affiliation, r.companion ?? '', String(r.companion ? 2 : 1), new Date(r.createdAt).toLocaleString('sk'), r.email ?? '',
    ].map(cell).join(';')),
  ];
  const url = URL.createObjectURL(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `ucast-${slug}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Admin() {
  const venue = useVenue();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    api.admin.me().then(() => setAuthed(true)).catch((err: ApiError) => {
      setAuthed(false);
      if (err.status !== 401) setNotice(err.message);
    });
  }, []);

  return (
    <main className="admin">
      <header className="admin-head">
        <Link href="/" className="join-brand">{venue.brand}</Link>
        <h1>Administrácia</h1>
        {/* each venue has its own database: switching is a full page load to the other console */}
        <nav className="admin-venues" aria-label="Stena">
          {Object.values(VENUES).map(v => (
            <a key={v.key} className={`chip${v.key === venue.key ? '' : ' off'}`} href={`${v.prefix}/admin`} aria-current={v.key === venue.key ? 'page' : undefined}>{v.name}</a>
          ))}
        </nav>
        {authed && <button type="button" className="chip" onClick={() => api.admin.logout().then(() => { setAuthed(false); refreshGate(); })}>Odhlásiť</button>}
      </header>
      {notice && <p className="join-note">{notice}</p>}
      {authed === false && !notice && <Login onDone={() => { setAuthed(true); refreshGate(); }} />}
      {authed && <Console venue={venue} />}
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    try { await api.admin.login(password); onDone(); } catch (err) { setError((err as Error).message); }
  };
  return (
    <form className="admin-card admin-login" onSubmit={submit}>
      <label htmlFor="admin-password">Heslo</label>
      <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button" type="submit">Prihlásiť</button>
    </form>
  );
}

// A start that the screen never saw as `waiting` plays no ceremony there. After „Začať deň plesu" the screen at the ball
// (/stena, the teaser until then) learns of the day with its next gate poll (every 10 s), shows the waiting picture and
// loads the ceremony's sound: the start stays off for DAY_SETTLE_MS. After „Vrátiť do dňa plesu" the screen is a wall
// already, which polls /live every 2 s (the API drops its cache on the PATCH): SHOW_SETTLE_MS.
const DAY_SETTLE_MS = 20_000;
const SHOW_SETTLE_MS = 6000;

/** The night's states in a row (off only when the event is switched off: no step leads there). */
const NIGHT_ROW: readonly NightState[] = ['before', 'day', 'ceremony', 'ball', 'after'];
const NIGHT_LABEL: Record<NightState, string> = {
  off: 'Vypnuté', before: 'Pred plesom', day: 'Deň plesu', ceremony: 'Slávnostné otvorenie', ball: 'Ples prebieha', after: 'Po plese',
};
const NIGHT_HINT: Record<NightState, string> = {
  off: 'Hostia vidia len teaser, nedá sa potvrdiť účasť ani nič poslať.',
  before: 'Hostia vidia len potvrdenie účasti (QR kód z pozvánok a programov), ostatné stránky ukazujú teaser. Plátno v sále je tmavé.',
  day: 'Všetky stránky sú otvorené, QR kódy z pozvánok, programov aj zo steny vedú na pridanie svetla a fotky. Plátno ukazuje čakací obraz: tmavú mapu sveta, svietia len Košice. Svetlá a fotky, ktoré hostia pošlú teraz, sa na plátne ukážu až po otvorení.',
  ceremony: 'Plátno prehráva slávnostné otvorenie s hudbou a komentárom, na jeho konci priletia svetlá hostí.',
  ball: 'Plátno ukazuje mapu a glóbus so svetlami a fotkami hostí, hostia pridávajú ďalšie.',
  after: 'Stránky sú otvorené len na pozeranie, svetlá, fotky ani potvrdenia sa už nepridávajú.',
};
/** The button of each step; `ask`: the step changes what guests or the screen see, so it asks first in the page. */
const NIGHT_STEP: Record<NightAction, { label: string; main?: boolean; ask?: string; yes?: string }> = {
  on: { label: 'Zapnúť', main: true },
  day: { label: 'Začať deň plesu', main: true, ask: 'Potvrdenie účasti sa zatvorí, hostia uvidia všetky stránky a QR kódy budú viesť na pridanie svetla. Plátno prejde do čakacieho obrazu. Začať deň plesu?', yes: 'Áno, začať' },
  start: { label: 'Spustiť slávnostné otvorenie', main: true, ask: 'Plátno začne slávnostné otvorenie s hudbou, potom sa stav sám prepne na Ples prebieha. Spustiť?', yes: 'Áno, otvárame' },
  close: { label: 'Ukončiť ples', main: true, ask: 'Svetlá a fotky sa už nebudú dať pridávať, stránky ostanú na pozeranie. Ukončiť ples?', yes: 'Áno, ukončiť' },
  rewind: { label: 'Vrátiť do dňa plesu', ask: 'Plátno sa vráti do čakacieho obrazu, otvorenie sa potom dá spustiť znova. Vrátiť?', yes: 'Áno, vrátiť' },
  reset: { label: 'Vrátiť pred ples', ask: 'Hostia znova uvidia len potvrdenie účasti a plátno stmavne. Svetlá a fotky ostanú (zmazať ich môžeš nižšie). Vrátiť pred ples?', yes: 'Áno, vrátiť' },
  reopen: { label: 'Znova otvoriť ples', main: true, ask: 'Hostia budú môcť znova pridávať svetlá a fotky, otvorenie sa už neprehrá. Otvoriť ples?', yes: 'Áno, otvoriť' },
};
const clockOf = (ms: number) => new Date(ms).toLocaleTimeString('sk', { hour: '2-digit', minute: '2-digit' });

/**
 * The ball night as the admin's card: the state, what guests and the screen see, and the steps NIGHT allows now. A
 * step is sent with the state this page shows (`from`); when another phone acted meanwhile the API refuses it (409)
 * and the card loads the event again. The opening turns into the ball by itself: the card loads the event again then.
 */
function NightCard({ slug, event, onEvent, reload }: { slug: string; event: EventInfo; onEvent: (e: EventInfo) => void; reload: () => void }) {
  // the API counts the state (the opening ends by time); an API without it (the previous version) by this browser's clock
  const state = event.night ?? nightState(event.status, event.show, event.showStartedAt, Date.now());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<NightAction | null>(null);
  const [error, setError] = useState('');
  // the start stays off for a while after a step into the day of the ball (set at click time)
  const [settling, setSettling] = useState(false);
  const settleTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);
  useEffect(() => { setAsking(null); }, [state]);
  // a refused step's message leaves after a while (the card shows the state as it is by then)
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(''), 15_000);
    return () => clearTimeout(timer);
  }, [error]);
  // the opening's end: the card shows „Ples prebieha" right away instead of at the next periodic reload
  const endsAt = state === 'ceremony' && event.showStartedAt ? Date.parse(event.showStartedAt) + CEREMONY_SECONDS * 1000 : null;
  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setTimeout(reload, Math.max(1000, endsAt - Date.now() + 1500));
    return () => clearTimeout(timer);
  }, [endsAt, reload]);

  const take = async (action: NightAction) => {
    setAsking(null);
    if (busy) return;
    setBusy(true);
    if (NIGHT[state][action]?.to === 'day') {
      setSettling(true);
      window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => setSettling(false), state === 'before' ? DAY_SETTLE_MS : SHOW_SETTLE_MS);
    }
    try {
      onEvent(await api.admin.patchEvent(slug, { action, from: state }));
      setError('');
    } catch (err) {
      setError((err as Error).message);
      reload(); // another phone may have acted: show the state as it is now
    } finally {
      setBusy(false);
    }
  };
  const held = (a: NightAction) => busy || (settling && a === 'start');
  const ask = asking && NIGHT_STEP[asking].ask ? asking : null;
  const row = state === 'off' ? ['off', ...NIGHT_ROW] as NightState[] : NIGHT_ROW;
  return (
    <div className="admin-night">
      <ol className="admin-night-row">
        {row.map(s => (
          <li key={s} className={s === state ? 'on' : undefined} aria-current={s === state ? 'step' : undefined}>{NIGHT_LABEL[s]}</li>
        ))}
      </ol>
      <p className="muted">{NIGHT_HINT[state]}</p>
      {event.showStartedAt && (state === 'ceremony' || state === 'ball' || state === 'after') && (
        <p className="muted small">
          Otvorenie spustené {startedAtLabel(event.showStartedAt, new Date())}
          {endsAt !== null ? `, potrvá asi do ${clockOf(endsAt)}, potom sa stav sám prepne na Ples prebieha.` : '.'}
        </p>
      )}
      {(state === 'before' || state === 'day') && (
        <p className="muted small">Plátno v sále: na PC pri plátne otvor srdcom.tuke.sk/stena (bez prihlásenia), F11 na celú obrazovku a raz klikni, aby hral zvuk.</p>
      )}
      {ask ? (
        <div className="admin-photo-actions admin-night-ask" role="group" aria-label={NIGHT_STEP[ask].label}>
          <span className="small">{NIGHT_STEP[ask].ask}</span>
          <button className="button" type="button" disabled={held(ask)} onClick={() => void take(ask)}>{NIGHT_STEP[ask].yes}</button>
          <button className="button ghost" type="button" onClick={() => setAsking(null)}>Zrušiť</button>
        </div>
      ) : (
        <div className="admin-photo-actions">
          {(Object.keys(NIGHT[state]) as NightAction[]).map(a => (
            <button key={a} type="button" className={`button${NIGHT_STEP[a].main ? '' : ' ghost'}`} disabled={held(a)}
              onClick={() => (NIGHT_STEP[a].ask ? setAsking(a) : void take(a))}>{NIGHT_STEP[a].label}</button>
          ))}
        </div>
      )}
      {settling && state === 'day' && <p className="muted small">Plátno sa pripravuje, tlačidlo sa o chvíľu zapne.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** „Zmazať všetky svetlá": the test lights of a night test, only while guests cannot send lights (before the ball). */
function ClearLights({ venue, event, count, onDone }: { venue: Venue; event: EventInfo | null; count: number; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const allowed = event?.status === 'draft' || event?.status === 'open';
  useEffect(() => { if (!allowed) setAsking(false); }, [allowed]);
  // the reason only once the event is known (not while /admin is still loading it)
  const clear = async () => {
    setAsking(false);
    setBusy(true);
    try {
      const { deleted } = await api.admin.deleteAllPins();
      setMessage(`Zmazané: ${deleted} ${plural(deleted, 'svetlo', 'svetlá', 'svetiel')}.`);
      onDone();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="admin-night admin-clear">
      {asking ? (
        <div className="admin-photo-actions admin-night-ask" role="group" aria-label="Zmazať všetky svetlá">
          <span className="small">Zmazať všetky svetlá hostí ({count >= 100 ? '100 a viac' : count}) aj s fotkami k nim? Nedá sa to vrátiť.</span>
          <button className="button" type="button" disabled={busy} onClick={() => void clear()}>Áno, zmazať</button>
          <button className="button ghost" type="button" onClick={() => setAsking(false)}>Zrušiť</button>
        </div>
      ) : (
        <button className="button ghost" type="button" disabled={!allowed || !count || busy} onClick={() => { setMessage(''); setAsking(true); }}>Zmazať všetky svetlá</button>
      )}
      {event && !allowed && (
        <p className="muted small">
          {venue.key === 'ples' ? 'Svetlá sa dajú zmazať len v stave Pred plesom, keď ich hostia nemôžu posielať.' : 'Svetlá sa dajú zmazať, len keď je vestibul Vypnutý alebo Pripravený.'}
        </p>
      )}
      {message && <p className="muted small" role="status">{message}</p>}
    </div>
  );
}

function Console({ venue }: { venue: Venue }) {
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [pins, setPins] = useState<AdminPin[]>([]);
  const [feedback, setFeedback] = useState<AdminFeedback[]>([]);
  const [attendees, setAttendees] = useState<AdminAttendee[]>([]);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');

  // a write's answer is newer than any reload still on its way: such a reload must not show the old event again
  const writes = useRef(writeGuard());
  const load = useCallback(() => {
    const fresh = writes.current.read();
    Promise.all([
      api.admin.event(venue.event), api.admin.pins(), api.admin.feedback(),
      venue.onboarding ? api.admin.attendees() : Promise.resolve({ attendees: [] }),
    ])
      .then(([e, p, f, a]) => { if (fresh()) setEvent(e); setPins(p.pins); setFeedback(f.feedback); setAttendees(a.attendees); setError(''); })
      .catch(err => setError((err as Error).message));
  }, [venue.event, venue.onboarding]);
  useEffect(() => { load(); const t = window.setInterval(load, 10_000); return () => clearInterval(t); }, [load]);

  const wrote = useCallback((e: EventInfo) => { writes.current.wrote(); setEvent(e); }, []);
  const patch = async (p: Parameters<typeof api.admin.patchEvent>[1]) => {
    try { wrote(await api.admin.patchEvent(venue.event, p)); } catch (err) { setError((err as Error).message); }
  };
  const removeAttendee = async (a: AdminAttendee) => {
    if (!confirm(`Zmazať potvrdenie účasti: ${a.name}${a.companion ? ` (aj s doprovodom ${a.companion})` : ''}?`)) return;
    try { await api.admin.deleteAttendee(a.id); load(); } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="admin-grid">
      {error && <p className="error" role="alert">{error}</p>}

      <section className="admin-card admin-wide">
        <h2>{venue.key === 'ples' ? 'Stav plesu' : 'Stav vestibulu'}</h2>
        {venue.key === 'ples' ? (
          event && <NightCard slug={venue.event} event={event} onEvent={wrote} reload={load} />
        ) : (
          <>
            <div className="join-options">
              {(Object.keys(LOBBY) as EventStatus[]).map(s => (
                <button key={s} type="button" className={`join-option${event?.status === s ? ' on' : ''}`} onClick={() => patch({ status: s })}>{LOBBY[s].label}</button>
              ))}
            </div>
            {event && <p className="muted">{LOBBY[event.status].hint}</p>}
          </>
        )}
        {event && gateOf(event.status) !== 'open' && (
          <p className="admin-preview muted small">
            <a className="chip" href={previewHref(venueHref('/'))} target="_blank" rel="noopener">Náhľad stránky</a>
            <span>
              Otvorí v novej karte stenu a všetky stránky ako {venue.key === 'ples' ? 'počas plesu' : 'po zapnutí'}. Vidíš to len ty
              a len v tej karte, hostia stále vidia stav nastavený vyššie.{venue.key === 'ples'
                ? ''
                : ` Skúška na LED stene: prihlás sa na jej PC a otvor ${venue.prefix}/?nahlad=1.`}
            </span>
          </p>
        )}
      </section>

      <AdminPhotos venue={venue} event={event} onMode={photos => patch({ photos })} />

      <AdminArchive venue={venue} event={event} onSwitch={archive => patch({ archive })} />

      {venue.onboarding && (
        <section className="admin-card admin-wide">
          <h2>
            Potvrdená účasť{' '}
            <span className="muted">({headcount(attendees)})</span>
          </h2>
          <p className="muted small">Mená, príslušnosť a e-maily z /onboarding. Osobné údaje: len pre organizátorov, po plese ich zmaž.</p>
          <p className="muted small">
            Kto nemá e-mail, registroval sa skôr, než ho formulár pýtal. Keď ho doplníš, potvrdenie odíde samo.
          </p>
          <div className="admin-code">
            <div>
              <button className="button" type="button" disabled={!attendees.length} onClick={() => downloadAttendees(attendees, venue.event)}>Stiahnuť CSV</button>
            </div>
          </div>
          <div className="admin-table">
            <table>
              <thead><tr><th>Čas</th><th>Meno</th><th>Príslušnosť</th><th>Doprovod</th><th>E-mail</th><th /></tr></thead>
              <tbody>
                {attendees.map(a => (
                  <tr key={a.id}>
                    <td>{time(a.createdAt)}</td>
                    <td>{a.name}</td>
                    <td>{a.affiliation}</td>
                    <td>{a.companion ?? <span className="muted">–</span>}</td>
                    <td><GuestEmail guest={a} onSaved={load} /></td>
                    <td><button type="button" className="chip" onClick={() => removeAttendee(a)}>Zmazať</button></td>
                  </tr>
                ))}
                {!attendees.length && <tr><td colSpan={6} className="muted">Zatiaľ nikto nepotvrdil účasť.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="admin-card">
        <h2>Stena</h2>
        <p className="muted">Čo práve ukazuje LED stena. Zmena sa prejaví do 2 sekúnd.</p>
        <div className="join-options">
          {DISPLAY_SCENES.map(s => (
            <button key={s.code} type="button" className={`join-option${event?.displayScene === s.code ? ' on' : ''}`} onClick={() => patch({ displayScene: s.code })}>{s.label}</button>
          ))}
        </div>
      </section>

      <section className="admin-card">
        <h2>Kód pre svetlá</h2>
        <form className="admin-code" onSubmit={e => { e.preventDefault(); patch({ code }); setCode(''); }}>
          <label htmlFor="admin-code">Kód v QR odkaze {event?.requiresCode ? <span className="ok">(nastavený)</span> : <span className="muted">(bez kódu)</span>}</label>
          <div>
            <input id="admin-code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Napr. PLES27" maxLength={64} />
            <button className="button" type="submit" disabled={!code}>Nastaviť</button>
            {event?.requiresCode && <button className="button ghost" type="button" onClick={() => patch({ code: '' })}>Zrušiť kód</button>}
          </div>
          <p className="muted small">
            QR {venue.key === 'ples' ? 'na stoloch' : 'na stene'} potom vedie na {venue.prefix}/zapoj-sa?k=KÓD a stenu spustíš s {venue.prefix || '/'}?k=KÓD
            (stena je vždy v režime kiosku, odkazy ukáže {venue.prefix || '/'}?kiosk=0).
          </p>
        </form>
      </section>

      <section className="admin-card admin-wide">
        <h2>Svetlá hostí <span className="muted">({pins.length} posledných)</span></h2>
        <ClearLights venue={venue} event={event} count={pins.length} onDone={load} />
        <div className="admin-table">
          <table>
            <thead><tr><th>Čas</th><th>Miesto</th><th>Čo</th><th>Kto</th><th>Fakulta</th><th /></tr></thead>
            <tbody>
              {pins.map(p => (
                <tr key={p.id} className={p.status === 'hidden' ? 'hidden-row' : ''}>
                  <td>{time(p.createdAt)}</td>
                  <td>{p.name} <span className="muted">{p.countryCode}</span></td>
                  <td>{label(VISIT_KINDS, p.visitKind)}</td>
                  <td>{label(PERSON_ROLES, p.role)}</td>
                  <td>{p.faculty ? label(FACULTIES.map(f => ({ code: f.code, label: f.code })), p.faculty) : '–'}</td>
                  <td>
                    <button type="button" className="chip" onClick={() => api.admin.patchPin(p.id, p.status === 'visible' ? 'hidden' : 'visible').then(load)}>
                      {p.status === 'visible' ? 'Skryť' : 'Zobraziť'}
                    </button>
                  </td>
                </tr>
              ))}
              {!pins.length && <tr><td colSpan={6} className="muted">Zatiaľ žiadne svetlá.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card admin-wide">
        <h2>Pripomienky <span className="muted">({feedback.filter(f => f.status === 'new').length} nových)</span></h2>
        <ul className="admin-feedback">
          {feedback.map(f => (
            <li key={f.id} className={`fb-${f.status}`}>
              <div className="muted small">{time(f.createdAt)} · {f.page} · {f.author ?? 'anonym'}</div>
              <p>{f.message}</p>
              <div className="join-options">
                {(['new', 'accepted', 'done', 'rejected'] as const).map(s => (
                  <button key={s} type="button" className={`chip${f.status === s ? '' : ' off'}`} onClick={() => api.admin.patchFeedback(f.id, s).then(load)}>
                    {{ new: 'Nová', accepted: 'Prijatá', done: 'Vyriešená', rejected: 'Zamietnutá' }[s]}
                  </button>
                ))}
              </div>
            </li>
          ))}
          {!feedback.length && <li className="muted">Zatiaľ žiadne pripomienky.</li>}
        </ul>
      </section>
    </div>
  );
}
