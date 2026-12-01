# Ball info after confirming attendance (/onboarding): design

2026-12-01, approved by the user (a small change: short design).

## Intent

The organisers asked (forwarded by the user): a guest scans the invitation QR, lands on /onboarding, confirms
attendance, gets a confirmation and then the basic information about the ball: date, time, place, dress code and that
guests arrive between 18:30 and 18:45. The information is not secret; the point is the order of steps (confirm first,
then the info).

## Facts (the user, 2026-12-01)

- Place: „Hilton Košice" = DoubleTree by Hilton Košice, Hlavná 1, 040 01 Košice (official name and address checked on
  hilton.com and booking.com).
- Date: Saturday 23 January 2027.
- Arrival: between 18:30 and 18:45. No separate start time was given; only the arrival is shown.
- Dress code: black tie, with the hint „smoking, dlhé večerné šaty" (Claude's proposal, accepted with the design).

## Goals

- After a successful confirmation the thank-you card shows an info block: Kedy, Príchod, Kde (with „Ukázať na mape",
  Google Maps), Dress code.
- A browser that has confirmed before (the names in localStorage `ples-attendance-<venue>`) opens /onboarding on the
  confirmation card with those names and the info; the form appears after „Potvrdiť účasť ďalšej osoby".
- In the status „Po plese" (closed) the info is not shown.

## Non-goals

- No e-mail confirmation (no e-mail addresses are collected).
- No change to the API, the databases or /admin; the info is not editable in /admin.
- The lobby (vestibul) has no onboarding and stays untouched.

## Anti-goals

- The info visible before confirming.
- Someone who wants to confirm another person cannot find the form.

## Approaches

1. **Texts in the web (chosen).** The facts are fixed and public, so a constant in packages/shared/constants.ts and
   the onboarding page are enough. A later change needs a new web zip.
2. Stored in the venue's database, edited in /admin, returned by the API after the confirmation. Worth it only if the
   details changed often or had to stay hidden; neither holds, and it would touch the API, /admin and both TUKE
   databases.

## Left to the builder

The constant's shape, the markup of the info block (a definition list) and its styles (midnight blue + silver like the
rest of the form, the gold accent of the thank-you card).
