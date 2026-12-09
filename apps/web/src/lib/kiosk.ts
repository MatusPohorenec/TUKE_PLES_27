/**
 * Kiosk pages: the wall (/) and the screen at the ball (/stena). The screen opens srdcom.tuke.sk/stena once, without a
 * login, and is controlled from the admin's phone: before the day of the ball it shows a dark teaser, then the waiting
 * picture, the ceremonial opening with its sound and the evening.
 */
import { useEffect } from 'react';
import { queryParam } from './router.tsx';

/** The ceremony's sound: on the screen (/stena, unless ?zvuk=0) and wherever ?zvuk=1 asks for it. */
export const wantsSound = (page: string): boolean => queryParam('zvuk') === '1' || (page === '/stena' && queryParam('zvuk') !== '0');

/** Keeps the screen awake and the cursor hidden; a moved mouse shows the cursor for 3 s (hidden from the start, so a
 *  page that takes over the screen, the teaser's wall, never flashes it). */
export function useKiosk(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
    let timer = 0;
    const hide = () => { document.body.style.cursor = 'none'; };
    const show = () => { document.body.style.cursor = ''; clearTimeout(timer); timer = window.setTimeout(hide, 3000); };
    hide();
    addEventListener('pointermove', show);
    return () => { lock?.release().catch(() => {}); removeEventListener('pointermove', show); clearTimeout(timer); document.body.style.cursor = ''; };
  }, [active]);
}
