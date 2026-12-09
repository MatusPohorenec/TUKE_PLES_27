/**
 * The ball night as a state machine. The database keeps status, show_state and show_started_at per event; the night
 * state is a function of them and of the clock (nightState), and an admin changes it only by a step of NIGHT (PATCH
 * /admin/events/:slug with `action` and `from`, the state the admin's page showed; the API refuses anything else with
 * 409). Only the ball has it: the student lobby switches its status directly.
 *
 *   off      „Vypnuté"              draft                  guests: the teaser; no step leads here
 *   before   „Pred plesom"          open                   guests: only /onboarding; the screen (/stena): dark
 *   day      „Deň plesu"            live, show waiting     guests: every page, /onboarding → /zapoj-sa, lights and
 *                                                         photos (shown after the opening); the screen: the waiting picture
 *   ceremony „Slávnostné otvorenie" live, show started,    the screen plays the ceremonial opening; the state turns
 *                                   < CEREMONY_SECONDS     into the ball by itself (NIGHT_AUTO), nobody has to press
 *   ball     „Ples prebieha"        live (later)           the evening by itself
 *   after    „Po plese"             closed                 guests: every page read only
 *
 * No migration: the states are read from the stored values. Pure, tested in night.test.ts.
 */
import type { EventStatus, ShowState } from './constants.ts';

export const NIGHT_STATES = ['off', 'before', 'day', 'ceremony', 'ball', 'after'] as const;
export type NightState = (typeof NIGHT_STATES)[number];

export const NIGHT_ACTIONS = ['on', 'day', 'start', 'close', 'rewind', 'reset', 'reopen'] as const;
export type NightAction = (typeof NIGHT_ACTIONS)[number];

/** How long the opening counts as running after its start: the ceremony with sound lasts 364.5 s from the music's start
 *  (tools/otvaranie-audio.mjs length), plus the screen's moment to notice the start. */
export const CEREMONY_SECONDS = 370;

/** What a step writes: the status, and the show when the step changes it (started: the start time is now; waiting: cleared). */
export interface NightStep { to: NightState; status: EventStatus; show?: ShowState }

/** The steps from each state, in the order of the admin's buttons. */
export const NIGHT: Readonly<Record<NightState, Readonly<Partial<Record<NightAction, NightStep>>>>> = {
  off: {
    on: { to: 'before', status: 'open', show: 'waiting' },
  },
  before: {
    day: { to: 'day', status: 'live', show: 'waiting' },
  },
  day: {
    // the screen plays the ceremony only if it showed the waiting picture before the start
    start: { to: 'ceremony', status: 'live', show: 'started' },
    reset: { to: 'before', status: 'open', show: 'waiting' },
  },
  ceremony: {
    // the correction for an early start: the screen waits again, a later start plays the ceremony again
    rewind: { to: 'day', status: 'live', show: 'waiting' },
  },
  ball: {
    close: { to: 'after', status: 'closed' },
    rewind: { to: 'day', status: 'live', show: 'waiting' },
  },
  after: {
    // the show stays started: the screen takes a ceremony only as the first opening after a waiting picture
    reopen: { to: 'ball', status: 'live' },
    // after a night test: the attendance confirmation works again
    reset: { to: 'before', status: 'open', show: 'waiting' },
  },
};

/** The states that turn into another by themselves, without a step. */
export const NIGHT_AUTO: Readonly<Partial<Record<NightState, NightState>>> = { ceremony: 'ball' };

/** The night state of the stored values at `now` (ms); `ceremonyMs` is shorter only in local smoke tests. */
export function nightState(
  status: EventStatus,
  show: ShowState,
  startedAt: string | Date | null,
  now: number,
  ceremonyMs = CEREMONY_SECONDS * 1000,
): NightState {
  switch (status) {
    case 'draft': return 'off';
    case 'open': return 'before';
    case 'closed': return 'after';
    case 'live': {
      if (show === 'waiting') return 'day';
      if (show !== 'started' || startedAt === null) return 'ball';
      const start = typeof startedAt === 'string' ? Date.parse(startedAt) : startedAt.getTime();
      return Number.isFinite(start) && now - start < ceremonyMs ? 'ceremony' : 'ball';
    }
  }
}

/** The step of `action` from `from`, or null when the table has none (the API answers 409). */
export const nightStep = (from: NightState, action: NightAction): NightStep | null => NIGHT[from][action] ?? null;

/** Whether a page that showed `seen` saw the stored values that are `now`: the same state, or a state that has since
 *  turned into `now` by itself (the opening's page after its end). */
export const nightMatches = (seen: NightState, now: NightState): boolean => seen === now || NIGHT_AUTO[seen] === now;
