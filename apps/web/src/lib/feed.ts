/**
 * The event of the guests' feed: /live is its source. A summary is shared by the API separately from /live (2 s each),
 * so one loaded right after an admin's change (e.g. the ceremony's start, which also changes the wall's scene and so
 * reloads the summary) may still carry the event from before it; it sets the event only while none is known yet.
 */
export function eventFromSummary<T>(current: T | null, fromSummary: T): T {
  return current ?? fromSummary;
}

/**
 * A failure of /live or /summary that is a state of the event, not an outage: 404 = the event is switched off („Vypnuté",
 * draft). The feed keeps polling it at its normal pace instead of backing off up to 30 s: after „Zapnúť" the wall must
 * see the waiting picture within one poll, because a start that reaches a wall which never saw `waiting` plays no
 * ceremony there, and the admin card enables „Ples práve začína" 6 s after „Zapnúť".
 */
export function switchedOff(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: unknown }).status === 404;
}
