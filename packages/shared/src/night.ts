/**
 * The ball night as a state machine. The database keeps two values per event (status, show_state); the night state is
 * a function of them, and an admin changes it only by a step of NIGHT (PATCH /admin/events/:slug with `action` and
 * `from`, the state the admin's page showed; the API refuses anything else with 409). Only the ball has it: the
 * student lobby switches its status directly.
 *
 *   off       „Vypnuté"              draft       guests: the teaser
 *   before    „Pred plesom"          open        guests: only /onboarding; the LED wall (admin preview): the waiting picture
 *   rehearsal „Pred plesom · skúška" open + show started: as before, the preview plays the ceremony
 *   ball      „Ples prebieha"        live        guests: every page, /onboarding → /zapoj-sa; the wall: the ceremony,
 *                                                then the evening by itself
 *   after     „Po plese"             closed      guests: every page read only
 *
 * No migration: the states are read from the stored values (nightState). Pure, tested in night.test.ts.
 */
import type { EventStatus, ShowState } from './constants.ts';

export const NIGHT_STATES = ['off', 'before', 'rehearsal', 'ball', 'after'] as const;
export type NightState = (typeof NIGHT_STATES)[number];

export const NIGHT_ACTIONS = ['on', 'start', 'rehearse', 'rearm', 'close', 'back', 'reopen', 'off'] as const;
export type NightAction = (typeof NIGHT_ACTIONS)[number];

/** What a step writes: the status, and the show when the step changes it (started: the start time is now; waiting: cleared). */
export interface NightStep { to: NightState; status: EventStatus; show?: ShowState }

/** The steps from each state, in the order of the admin's buttons. */
export const NIGHT: Readonly<Record<NightState, Readonly<Partial<Record<NightAction, NightStep>>>>> = {
  off: {
    on: { to: 'before', status: 'open', show: 'waiting' },
  },
  before: {
    // one switch on the phone: the ball opens and the ceremony starts
    start: { to: 'ball', status: 'live', show: 'started' },
    rehearse: { to: 'rehearsal', status: 'open', show: 'started' },
    off: { to: 'off', status: 'draft' },
  },
  rehearsal: {
    // no start from here: a wall that never saw the waiting picture again would play no ceremony at the ball
    rearm: { to: 'before', status: 'open', show: 'waiting' },
    off: { to: 'off', status: 'draft' },
  },
  ball: {
    close: { to: 'after', status: 'closed' },
    // the correction for an early start: back to the waiting picture, the opening can be started again
    back: { to: 'before', status: 'open', show: 'waiting' },
  },
  after: {
    // the wall does not replay the ceremony: it takes one only as the first opening after a waiting picture
    reopen: { to: 'ball', status: 'live' },
    off: { to: 'off', status: 'draft' },
  },
};

export function nightState(status: EventStatus, show: ShowState): NightState {
  switch (status) {
    case 'draft': return 'off';
    case 'open': return show === 'started' ? 'rehearsal' : 'before';
    case 'live': return 'ball';
    case 'closed': return 'after';
  }
}

/** The step of `action` from `from`, or null when the table has none (the API answers 409). */
export const nightStep = (from: NightState, action: NightAction): NightStep | null => NIGHT[from][action] ?? null;
