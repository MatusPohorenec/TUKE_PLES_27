/**
 * What the guest form says once a light or a photo was sent. On the day of the ball (the wall's waiting picture) and
 * while the opening runs, the wall draws no guest light or photo: the lights fly in as the opening's finale and the
 * photos come after it. Pure, tested in sent.test.ts.
 */
import { nightState, type ShowState } from '@ples/shared/constants';

/** True while the wall holds guests back: the waiting picture, or the opening still runs (the API's boundary between
 *  the opening and the ball, CEREMONY_SECONDS, by this browser's clock). */
export function waitsForOpening(show: ShowState | undefined, startedAt: string | null | undefined, now: number): boolean {
  if (show === 'waiting') return true;
  return show === 'started' && nightState('live', show, startedAt ?? null, now) === 'ceremony';
}

export interface SentCopy { title: string; text: string }

/** The sent card of the lights (count = lights in this sending). */
export function lightSentCopy(count: number, waits: boolean): SentCopy {
  const one = count === 1;
  const lights = one ? 'rozsvieti' : 'rozsvietia';
  return waits
    ? { title: one ? 'Tvoje svetlo je pripravené' : 'Tvoje svetlá sú pripravené', text: `Na stene sa ${lights} po slávnostnom otvorení plesu.` }
    : { title: one ? 'Tvoje svetlo letí na stenu' : 'Tvoje svetlá letia na stenu', text: `Pozri sa na zemeguľu, o pár sekúnd sa ${lights}.` };
}

/** The sent card of a photo: approved (mode auto) or waiting for review, at a light of the guest's or at the ball. */
export function photoSentCopy(i: { approved: boolean; place: boolean; waits: boolean }): SentCopy {
  const at = i.place ? ' pri svojom svetle' : '';
  const later = i.waits ? ' po slávnostnom otvorení plesu' : '';
  if (!i.approved) return { title: 'Fotka čaká na schválenie', text: `Keď ju organizátori schvália, objaví sa na stene${at}${later}.` };
  return i.waits
    ? { title: 'Fotka je pripravená', text: `Na stene sa objaví${at}${later}.` }
    : { title: 'Fotka letí na stenu', text: `O chvíľu sa objaví na stene${at}.` };
}
