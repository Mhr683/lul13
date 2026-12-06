# Notification Test Report — 2026-12-05 (round 3)

E-mail went to a **local mock** of the Resend API (`127.0.0.1:3190`) with a fake key
(`re_staging_mock_only`); every address was a synthetic `@staging.test` address. No real customer, seller
or owner received anything. Evidence: `evidence/round3/round3-final.log` (E-tests).

## What the store sends

| Message | Channel | To |
|---|---|---|
| Order confirmation | e-mail | customer |
| New-order alert | e-mail | store owner |
| Order cancelled | e-mail | customer |
| New orders waiting | Seller Center badge / list | the order's seller |
| Login codes (seller / owner) | e-mail (or Telegram for the owner) | the account holder |
| WhatsApp | **not used for orders**: only click-to-chat links; the WhatsApp API is used only for the owner's daily-video approval, which is off | — |

## Tests

| ID | Test | Result |
|---|---|---|
| S3-E01 | order confirmation e-mail goes to the customer | PASS |
| S3-E02 | new-order alert goes to the store owner | PASS |
| S3-E03 | exactly one customer e-mail and one owner alert per order (no duplicates) | PASS |
| S3-E04 | customer e-mail shows no commission, supplier cost or seller earning | PASS |
| S3-E05 | seller A's Seller Center shows the new order waiting | PASS |
| S3-E06 | seller B's alerts are separate (no access to seller A's orders) | PASS |
| S3-E07 | cancellation e-mail goes to the customer | PASS |
| S3-E08 | 3 cancels at once → one cancellation, one e-mail | PASS |
| S3-E09 | e-mail service down → the order is still placed (201) | PASS |
| S3-E10 | the failed e-mail is recorded as FAILED in the e-mail log | PASS |
| S3-E11 | staff can re-send after a failure | PASS |
| S3-E12 | re-send goes only to the order's own customer (an address in the request is ignored) | PASS |
| S3-E13 | Product Manager and customers cannot trigger re-sends | PASS |
| S3-E14 | every e-mail in the run went to a synthetic `@staging.test` address | PASS |
| S3-E15 | WhatsApp order / cancellation messages | **N/A**: the feature does not exist in this release (see table above) |

Result: 14 PASS, 1 N/A, 0 FAIL.

### E05 / F09 test-setup correction (no assertion weakened)

In the first round-3 run E05 and F09 failed. Cause: once the staging server had an e-mail key, the
store correctly began asking sellers for the **emailed login code** (the seller step-up), and the test
script did not supply it. The fix was in the test setup only: the script now reads the code from the
mock's recorded e-mail (`login code: XXXXXX`) and enters it, exactly as a seller would. The assertions
(seller sees only own orders; revoked sessions refused) were not changed, and the step-up was not turned
off. With the corrected setup both tests also pass on the **old** code (`round3-before-fix.log`), which
confirms the failure came from the test setup, not from the app; they pass on the final code too.

## Database protection of the e-mail log (round 3)

`email_logs` holds customer e-mail addresses. Before round 3 every staff role could read **and write**
it directly from a browser. Now: only the server writes it; only Order roles (Admin, Manager, Order
Manager, owner) can read it (RL11, CR-R14, CR-R15).

## Not done

| Test | Status | Requirement |
|---|---|---|
| S2-N05 real e-mail / WhatsApp delivery to a real inbox | **BLOCKED** | The audit rules forbid messages to real customers. Optional: the owner allows one test e-mail to their own address with the live key, or provides a separate Resend test key and a test domain |
