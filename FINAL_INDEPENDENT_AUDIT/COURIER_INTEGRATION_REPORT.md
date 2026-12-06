# Courier Integration Report — 2026-12-05 (round 3)

All courier tests ran against a **local mock** of the courier APIs (`127.0.0.1:3190`), never a real
courier: no real parcel was booked, cancelled or tracked. The staging server's outgoing calls to the
Trax (sonic.pk), PostEx and Leopards hosts were redirected to the mock (staging-only preload, not in the
repository). The mock can answer normally, slowly, reject, fail with HTTP 500, never answer, refuse a
cancel, or report a tracking status; it records each call without its key header.

## Finding FIA-13 (Medium → fixed): one order could be booked several times

| Before (`38cb5da`) | After (`63d172e`) |
|---|---|
| 3 booking clicks at the same time created **3 parcels** (S3-T06 FAIL) | exactly 1 parcel; the other requests get 409 "This order is being booked right now" |
| 4 requests over 2 server instances created **4 parcels** (S3-T06b FAIL) | exactly 1 parcel |
| A courier timeout looked like "not booked", so a retry could create a second parcel | the order is marked **booking unclear** and no retry is sent until staff check the courier portal |

### How it works now (`server/couriers.ts`, `bookOrderOnce`)

1. **Database claim (atomic):** in a Firestore transaction the order gets
   `courierAttempt {id, state: IN_PROGRESS, startedAt, by, courier}` after re-checking that the order is
   bookable and not already booked. Another request, on any server, sees the claim and is refused (409).
   This survives restarts and works across instances (the claim lives in the database, not in memory).
   An in-memory guard also stops double clicks on one server before they reach the database.
2. **Success:** tracking number, status and shipment are saved and the claim is removed in one update.
3. **Clear failure before anything was sent, or a clear refusal from the courier** (bad city, rejected
   address, HTTP 500): the claim is released; booking can be tried again.
4. **Ambiguous outcome** (no answer / network error after the booking request was sent, or a tracking
   number came back but saving failed): the claim becomes `state: UNCLEAR` with a note. A normal retry is
   refused with code `BOOKING_UNCLEAR` and nothing is sent to the courier (reconcile before retry).
5. **Reconcile:** staff check the courier portal. If the parcel exists, they enter its tracking number on
   the order. If not, the Admin / Seller screen shows the button *"I checked the courier portal: it is
   NOT booked there, book now"*, which sends `confirmNotBooked: true` and books once.
6. **Stale claim:** a claim older than 3 minutes (server stopped mid-booking) is treated like UNCLEAR:
   it needs the same confirmation, so a restart cannot cause a silent second booking.

## Tests (staging, mock courier)

| ID | Test | Before fix | After fix |
|---|---|---|---|
| S3-T01 | admin connects Trax; the key comes back masked only | FAIL† | PASS |
| S3-T02 | confirmed order books; tracking number saved | PASS | PASS |
| S3-T03 | right city, COD amount and order reference sent | PASS | PASS |
| S3-T04 | seller's pickup address created once | PASS | PASS |
| S3-T05 | booking the same order again refused; no second parcel | PASS | PASS |
| S3-T06 | 3 requests at once → exactly one parcel | **FAIL** (3 parcels) | PASS |
| S3-T06b | 4 requests over 2 instances → exactly one parcel | **FAIL** (4 parcels) | PASS |
| S3-T06c | booking left unfinished by a stopped server → not booked again until the portal is checked | **FAIL** | PASS |
| S3-T06d | booking still running elsewhere → refused (409), even with the confirmation | **FAIL** | PASS |
| S3-T07 | seller A cannot book seller B's order | PASS | PASS |
| S3-T08 | city not served → clear message, nothing booked | PASS | PASS |
| S3-T09 | order without a city → clear message | PASS | PASS |
| S3-T10 | courier rejects the address → its reason shown, not marked booked | PASS | PASS |
| S3-T11 | courier HTTP 500 → clean message, no crash, claim released | PASS | PASS |
| S3-T12 | courier does not answer → gives up after ~25 s, order kept "unclear" | **FAIL** | PASS |
| S3-T13 | after "unclear", a plain retry is refused and nothing is sent | **FAIL** | PASS |
| S3-T13b | after "checked the portal: not booked" the order books once, claim cleared | **FAIL** | PASS |
| S3-T14 | tracking "picked up" → order SHIPPED | PASS | PASS |
| S3-T15 | tracking "delivered" → DELIVERED, COD paid, booking closed | PASS | PASS |
| S3-T16 | a later check changes nothing (no double events) | PASS | PASS |
| S3-T17 | cancelling a booked order cancels the parcel | PASS | PASS |
| S3-T18 | courier refuses the cancel → order still cancelled, staff told to cancel in the portal | PASS | PASS |
| S3-T19 | a cancelled order cannot be booked | PASS | PASS |
| S3-T20 | customer cannot download the label | PASS | PASS |
| S3-T21 | no courier key in the recorded calls / evidence | PASS | PASS |
| S3-A01–A05 | Product Manager cannot book, change keys, read settings, download labels, sync (FIA-12) | **FAIL** | PASS |
| S3-A13 | Order Manager keeps courier access | PASS | PASS |

† T01 failed on the old run only because of a text-encoding fault in the test script (the masked key
"••••0000" was compared with a garbled copy); the app's masking was correct both times. The script was
repaired before the final run.

After fix: 25 / 25 courier tests and 6 / 6 courier-permission tests pass.

## Not done (by the audit's rules)

| Test | Status | Why |
|---|---|---|
| S2-N04 real booking with Trax / PostEx / Leopards | **BLOCKED** | The audit rules forbid real courier bookings. To run it: the owner says "haan test karo" for one Trax booking with an agreed test order, and cancels it in the Trax portal right after |
| Courier sandbox | not run | No courier sandbox account was provided; if the owner gets one (Trax / PostEx / Leopards), the same T-tests can run against it unchanged |
