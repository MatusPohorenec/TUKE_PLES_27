/**
 * Where the open venue sends a page instead of showing it. Before the ball the bare address goes to the onboarding
 * (the only page open then). From the start of the ball, and after it, the onboarding goes to the guests' form: the
 * QR code on the invitations and on the programmes on the tables leads to /onboarding/, so during the ball it works
 * like the wall's code. The lobby has no onboarding and redirects nothing. Pure, tested in redirect.test.ts.
 */
import type { GateState } from '@ples/shared/constants';

/** null: show the page. `allowed`: pageAllowed's answer (the admin's preview may show the wall before the ball). */
export function redirectOf(i: { state: GateState; page: string; onboarding: boolean; allowed: boolean }): '/onboarding' | '/zapoj-sa' | null {
  if (!i.onboarding) return null;
  if (i.state === 'open' && i.page === '/onboarding') return '/zapoj-sa';
  if (i.state === 'onboarding' && i.page === '/' && !i.allowed) return '/onboarding';
  return null;
}
