# Ball info after confirming attendance: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After confirming attendance on /onboarding a guest sees the basic ball info, also on later visits from the same browser.

**Architecture:** A constant `BALL_INFO` in packages/shared (browser-safe constants), a `BallInfo` block and one extra
state (`formOpen`) in apps/web/src/pages/Onboarding.tsx, styles in onboarding.css. No API, database or admin change.

**Tech Stack:** React 19 + TypeScript (Vite), plain CSS. The web has no unit-test runner: verification is
`npm run typecheck` plus the browser pane against the local dev server (CLAUDE.md flow).

**Spec:** docs/superpowers/specs/2026-12-01-onboarding-ball-info-design.md

## Global Constraints

- UI texts Slovak, code and comments English.
- Exact copy: Kedy „sobota 23. januára 2027"; Príchod „medzi 18:30 a 18:45"; Kde „DoubleTree by Hilton Košice,
  Hlavná 1" + link „Ukázať na mape →" (Google Maps search, new tab); Dress code „black tie (smoking, dlhé večerné šaty)".
- Non-breaking space after one-letter words and inside „Hlavná 1" (convention since 2026-11-04).
- Web only: the deploy is the web zip.

## Review Focus

1. A browser with remembered names while the ball is „Po plese" (closed): only the closed note, no info, no form.
2. A browser with remembered names while the API is unreachable: the confirmation card with the info still shows.
3. Phone width 375 px: no horizontal overflow, the info rows wrap cleanly.
4. „Ples prebieha" (live): the info and the link to /zapoj-sa both show.
5. localStorage blocked: the plain form, and after confirming the thank-you card with the info.

---

### Task 1: Ball info on the onboarding

**Files:**
- Modify: `packages/shared/src/constants.ts` (after `VENUES`)
- Modify: `apps/web/src/pages/Onboarding.tsx`
- Modify: `apps/web/src/pages/onboarding.css`

**Interfaces:**
- Produces: `BALL_INFO: { date: string; arrival: string; place: string; address: string; mapUrl: string; dressCode: string; dressCodeHint: string }` from `@ples/shared/constants`.

- [ ] **Step 1:** Add `BALL_INFO` with the exact copy above (`mapUrl` = `https://www.google.com/maps/search/?api=1&query=` + the encoded „DoubleTree by Hilton Košice, Hlavná 1, Košice").
- [ ] **Step 2:** In Onboarding.tsx add `BallInfo()` (a `<dl>` of the four rows) and state `formOpen` (initially: nothing remembered). Thank-you card: info + „Potvrdiť účasť ďalšej osoby" (opens the form). Remembered names and form closed: card „Účasť je potvrdená" with the names, the info and the same button. Info hidden when the status is closed. Only for a venue with `onboarding`.
- [ ] **Step 3:** Styles for `.ball-info` in onboarding.css.
- [ ] **Step 4:** `npm run typecheck` → no errors.
- [ ] **Step 5:** Pane, phone size, local dev server: confirm a test person → info in the thank-you card; reload → the remembered card; button → form; check Review Focus 1–4 (status set on the local database and put back), delete the local test attendance.
- [ ] **Step 6:** Commit and push, `npm run build:tuke`.
