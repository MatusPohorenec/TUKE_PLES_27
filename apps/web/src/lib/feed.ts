/**
 * The event of the guests' feed: /live is its source. A summary is shared by the API separately from /live (2 s each),
 * so one loaded right after an admin's change (e.g. the ceremony's start, which also changes the wall's scene and so
 * reloads the summary) may still carry the event from before it; it sets the event only while none is known yet.
 */
export function eventFromSummary<T>(current: T | null, fromSummary: T): T {
  return current ?? fromSummary;
}
