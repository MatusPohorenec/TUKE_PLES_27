/**
 * The Screen Wake Lock of the kiosk pages. The browser drops the lock whenever the page is hidden (a window over
 * Chrome, a minimised window, another tab), so it is asked for again each time the page is visible: the screen in the
 * hall does not go dark mid-evening because someone switched away for a moment. Pure, tested in awake.test.ts.
 */
export interface AwakeDoc {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

interface Sentinel { release(): Promise<void> }
export interface WakeLocker { request(type: 'screen'): Promise<Sentinel> }

/** Holds the screen lock while the page is visible; returns the cleanup. */
export function keepAwake(doc: AwakeDoc, locker: WakeLocker | undefined): () => void {
  if (!locker) return () => {};
  let lock: Sentinel | undefined;
  let stopped = false;
  const ask = () => {
    if (stopped || doc.visibilityState !== 'visible') return;
    locker.request('screen').then(l => { if (stopped) l.release().catch(() => {}); else lock = l; }).catch(() => {});
  };
  ask();
  doc.addEventListener('visibilitychange', ask);
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', ask);
    lock?.release().catch(() => {});
  };
}
