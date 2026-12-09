/**
 * The wall's phase of the ceremonial opening, from the event the live feed brings (showPhase in show.ts has the rule).
 * `sawWaiting` is remembered for the page's life: only a page that showed the waiting picture plays the ceremony,
 * a page opened (or reloaded) after the start runs the normal wall.
 */
import { useEffect, useRef, useState } from 'react';
import { ARCHIVE } from '@ples/shared/constants';
import type { EventInfo } from '@ples/shared';
import { showPhase, type ShowPhase } from './show.ts';

/**
 * known: false until the first event arrives, so a page that opens in the waiting picture never starts the normal
 * opening first; if the feed does not answer within `waitMs` the wall runs as normal (an API outage).
 */
export function useShow(event: EventInfo | null, { waitMs = ARCHIVE.firstWaitMs } = {}): { phase: ShowPhase; known: boolean } {
  const sawWaiting = useRef(false);
  const [timedOut, setTimedOut] = useState(false);
  const hasEvent = event !== null;
  useEffect(() => {
    if (hasEvent) return;
    const timer = window.setTimeout(() => setTimedOut(true), waitMs);
    return () => clearTimeout(timer);
  }, [hasEvent, waitMs]);

  // an API older than the show sends no `show`: off
  const show = event?.show ?? 'off';
  if (show === 'waiting') sawWaiting.current = true;
  const phase: ShowPhase = event ? showPhase({ show, status: event.status, sawWaiting: sawWaiting.current }) : 'normal';

  return { phase, known: hasEvent || timedOut };
}
