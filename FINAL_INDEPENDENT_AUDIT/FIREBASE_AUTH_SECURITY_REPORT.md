# Firebase Authentication & Session Security Report — 2026-12-05 (round 3)

Environment: isolated staging (Firebase Auth + Firestore emulators, project `demo-anokha-staging`,
synthetic `@staging.test` accounts), two store server instances (ports 3100 and 3101) on the same data.
Evidence: `evidence/round3/round3-final.log`, `round3-before-fix.log`, `round3-results-*.json`.

## Finding FIA-14 (Low → fixed): role and session answers were remembered

| Before (commit `38cb5da`) | After (commit `63d172e`) |
|---|---|
| A staff member's role was cached for 5 minutes per server | The role is read from the database (the authoritative source) on **every** staff request |
| The "is this account still active" check was cached for 60 s | `hasLiveSession` / `hasLiveStepUp` look the account up on every request, no cache |
| If Firebase could not be reached the session check let the request through, and the role check fell back to another client | Any lookup failure refuses the request: **503 "Could not check your access right now"** (fail closed) |
| A role edited directly in the database or on another server instance could be ignored for minutes | The next request on any instance uses the new role |

Code: `server.ts` (`resolveUserRole` → `resolveUserRoleFresh`, `requireAdmin`, `staffCanUse`),
`server/stepUp.ts` (`AccountCheckUnavailable`, `hasLiveSession`, `hasLiveStepUp`, `sellerGuard`).
Cost: one extra small database read per staff request (staff traffic only; customers are not affected).

## Tests

| ID | Test | Before fix | After fix |
|---|---|---|---|
| S3-F01 | expired ID token refused | PASS | PASS |
| S3-F02 | customer token with added admin claims gives no admin access | PASS | PASS |
| S3-F03 | token edited to another user's id gives no access | PASS | PASS |
| S3-F04 | Order Manager reads the order queue before the change | PASS | PASS |
| S3-F05 | role changed in Admin → Team: the same token loses Orders at once | PASS* | PASS |
| S3-F06 | removed from the team: old token has no staff access at once | PASS* | PASS |
| S3-F07 | role given back: access returns at once | PASS | PASS |
| S3-F07b | role edited directly in the database: refused on the very next request | **FAIL** | PASS |
| S3-F12 | role changed through instance 1: instance 2 refuses at once | PASS* | PASS |
| S3-F13 | account disabled: refused at once on the other instance | PASS | PASS |
| S3-F14 | 6 parallel requests: all allowed before, all refused after the change | **FAIL** | PASS |
| S3-F08 | disabled staff account: old token refused at once | PASS | PASS |
| S3-F09 | seller whose sessions were revoked: old token refused | PASS | PASS |
| S3-F10 | deleted staff account: old token refused | PASS | PASS |
| S3-F11 | revoked **refresh** token cannot get a new ID token | BLOCKED | **BLOCKED** |
| S3-F15 | Firebase unreachable: account check refuses (503), never allows | **FAIL** | PASS |
| S3-F16 | deleted account: refused | **FAIL** | PASS |
| S3-F17 | no remembered answer: a disable right after a good check counts on the next call | **FAIL** | PASS |
| S3-F18 | login-check lookup unreachable: refused, never allowed | **FAIL** | PASS |
| S2-U04 | (round-2 suite) Firebase unreachable → refused; expectation changed from "allowed" to "refused" | — | PASS |

\* On the old code these passed only because the Team API cleared the cache on the server that made the
change; F07b and F14 show the stale cache when the change came from elsewhere.

Totals after fix: 18 PASS, 1 BLOCKED (F11). The F15–F18 unit tests call the real `server/stepUp.ts`
functions with a Firebase stub that fails or answers "disabled".

## Still BLOCKED: S03 / S3-F11 (refresh-token revocation)

Revoking a user's refresh tokens is enforced by Google's token service, which the Auth emulator does not
imitate. The store's own part is done and tested: every protected request checks the account
(disabled, deleted, sessions revoked) live (F08–F10, F13). To run F11 for real, a separate **test**
Firebase project is needed (free Spark plan is enough):

1. The owner creates a Firebase project (e.g. `anokha-staging`) with their Google account, enables
   Email/Password sign-in, and creates one test user.
2. They share only the project's web config (public) with the auditor; no production data is involved.
3. The auditor signs the test user in, revokes its refresh tokens with the Admin SDK and checks that the
   refresh token is refused (`TOKEN_EXPIRED` / `USER_DISABLED`).

## Other authentication facts (unchanged, verified in rounds 1–2)

- Forged tokens (alg none, self-signed, expired, garbage): 28 / 28 refused (round 1).
- Seller and super-admin sign-ins need the store's extra login check (emailed code / link or Telegram);
  logout ends the check at once (S2-S01, S2-S02).
- Firebase multi-factor sign-in is off (SEC-13, owner decision). Team roles other than SUPER_ADMIN do not
  need the extra login check (FIA-08, Info).
