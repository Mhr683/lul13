# Complete Test Inventory (rounds 1-3)

Every test has one unique ID. Results come from the logs named in the last column (sanitized copies in
`evidence/`). Accepted notes, N/A and blocked tests are **never** counted as passed.

## Totals

| Round | Tests | Passed | Failed | Blocked | N/A | Accepted note |
|---|---|---|---|---|---|---|
| Round 1 (live) | 308 | 307 | 0 | 0 | 0 | 1 (FIA-07) |
| Round 2 (staging) | 166 | 163 | 0 | 3 | 0 | 0 |
| Round 3 (staging + tools) | 146 | 142 | 0 | 1 | 3 | 0 |
| Round 4 (production deploy + hardening) | 6 | 5 | 0 | 1 | 0 | 0 |
| **All entries** | **626** | **617** | **0** | **5** | **3** | **1** |

Check: 617 + 0 + 5 + 3 + 1 = 626 = 626.

## Acceptance pass rate

| Item | Number |
|---|---|
| Inventory entries | 626 |
| Informational note (FIA-07, not a test) | 1 |
| Tests | 625 |
| Not applicable in this release (WhatsApp order messages, Tazapay / Verifone sandbox) | 3 |
| **Mandatory applicable tests** (denominator; blocked tests included) | **622** |
| Passed | 617 |
| Failed | 0 |
| Blocked (mandatory, not run) | 5 |
| **Pass rate = 617 / 622** | **99.20 %** |

The earlier figure "98.5 % (611 / 620)" divided by all entries, including the note and the N/A tests; the
correct denominator is the mandatory applicable tests (before the deploy: 611 / 616 = 99.19 %).

**Count correction (FIA-07):** round 2 reported 479 tests with 470 passed and 8 blocked (470 + 8 = 478). The
479th was FIA-07, an *accepted note* (an old cancelled test order keeps its own copy of a removed product).
It is a test with the result "accepted note": it is counted in the total and never as passed.

Round 2's 5 "not executable" tool / sandbox tests (Semgrep, Gitleaks, ZAP, Tazapay, Verifone) are replaced
by their round-3 results (T3-...) and are not counted twice. Round 2's own suite was re-run on the final
code; the S2 rows show that final run.

## Round 1 (suite level)

| ID | Suite | Checks | Result | Log |
|---|---|---|---|---|
| R1-01 | Type check | 1 | all passed | tsc.log |
| R1-02 | Production build | 1 | all passed | build.log |
| R1-03 | Dependency audit | 1 | all passed | npm-audit.json |
| R1-04 | Unit tests (6 files) | 61 | all passed | unit-tests.log |
| R1-05 | Live verification suite | 92 | all passed | live-verify-final.log |
| R1-06 | Independent security probes | 101 | all passed | security-probes-final.log |
| R1-07 | Fix verification FIA-01..04 | 9 | all passed | fixes-verification.log |
| R1-08 | AI Marketing self-test | 10 | all passed | marketing-selftest.log |
| R1-09 | Database integrity | 14 | all passed | db-integrity.log |
| R1-10 | Backup verification | 4 | all passed | backup-verify.log |
| R1-11 | Every product picture | 1 | all passed | product-images-after-hiding.log |
| R1-12 | Browser checks | 9 | all passed | screenshots/ |
| R1-13 | Secret scan (script) | 1 | all passed | secret-scan.log |
| R1-14 | Static analysis (pattern scan) | 1 | all passed | static-analysis.log |
| R1-15 | Route / guard map | 1 | all passed | route-guards.md |
| R1-FIA07 | Database integrity: old cancelled test order keeps a copy of a removed product | 1 | **accepted note** (not passed) | db-integrity.log |

(Round-1 total 308 = 307 checks + FIA-07.)

## Round 2 staging suite (final code)

| ID | Test | Result | Evidence |
|---|---|---|---|
| S2-R01 | anonymous → admin API 401 | PASS | evidence/round3/staging-tests-final.log |
| S2-R02 | customer → admin API 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R03 | customer → seller API 403 (not a seller) | PASS | evidence/round3/staging-tests-final.log |
| S2-R04 | seller without login check → seller API 403 STEP_UP_REQUIRED | PASS | evidence/round3/staging-tests-final.log |
| S2-R05 | seller login check without captcha token refused (400 CAPTCHA_FAILED) | PASS | evidence/round3/staging-tests-final.log |
| S2-R06 | seller login check with captcha passes (real code path, Cloudflare test key) | PASS | evidence/round3/staging-tests-final.log |
| S2-R07 | seller A sees only own products | PASS | evidence/round3/staging-tests-final.log |
| S2-R08 | seller A cannot open seller B's product | PASS | evidence/round3/staging-tests-final.log |
| S2-R09 | seller A cannot archive seller B's product (and it stays ACTIVE) | PASS | evidence/round3/staging-tests-final.log |
| S2-R10 | ADMIN → sellers list 200 | PASS | evidence/round3/staging-tests-final.log |
| S2-R11 | ADMIN → team (super admin only) 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R12 | ORDER_MANAGER → sellers section 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R13 | ORDER_MANAGER → payment secrets 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R14 | PRODUCT_MANAGER → verify payment 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R15 | PRODUCT_MANAGER → order status change 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R16 | SUPER_ADMIN without login check → 403 STEP_UP_REQUIRED | PASS | evidence/round3/staging-tests-final.log |
| S2-R17 | SUPER_ADMIN login check is not granted when the e-mail link cannot be sent | PASS | evidence/round3/staging-tests-final.log |
| S2-R18 | ADMIN cannot start the super-admin login check (403) | PASS | evidence/round3/staging-tests-final.log |
| S2-R19 | SUPER_ADMIN with completed login check → team 200 | PASS | evidence/round3/staging-tests-final.log |
| S2-R20 | tampered token signature → 401 | PASS | evidence/round3/staging-tests-final.log |
| S2-R21 | customer cannot raise own role via profile update | PASS | evidence/round3/staging-tests-final.log |
| S2-R22 | customer cannot raise own role via auth sync | PASS | evidence/round3/staging-tests-final.log |
| S2-R23 | rules: customer cannot read order_private | PASS | evidence/round3/staging-tests-final.log |
| S2-R24 | rules: customer cannot write own role | PASS | evidence/round3/staging-tests-final.log |
| S2-R25 | rules: seller A cannot read seller B's private record (CNIC / bank) | PASS | evidence/round3/staging-tests-final.log |
| S2-R26 | rules: seller cannot write product price directly | PASS | evidence/round3/staging-tests-final.log |
| S2-R27 | customer → admin wallet 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R28 | ORDER_MANAGER → wallet adjust 403 | PASS | evidence/round3/staging-tests-final.log |
| S2-R29 | ADMIN → admin wallet 200 | PASS | evidence/round3/staging-tests-final.log |
| S2-C01 | COD order for a physical product is created (201) | PASS | evidence/round3/staging-tests-final.log |
| S2-C02 | order total = items + delivery − discount | PASS | evidence/round3/staging-tests-final.log |
| S2-C03 | price taken from the database, not the browser (1000 each) | PASS | evidence/round3/staging-tests-final.log |
| S2-C04 | stock reduced by the ordered quantity | PASS | evidence/round3/staging-tests-final.log |
| S2-C05 | order belongs to the signed-in customer | PASS | evidence/round3/staging-tests-final.log |
| S2-C06 | commission = seller rate × (items − coupon); seller earning = base − commission + delivery | PASS | evidence/round3/staging-tests-final.log |
| S2-C07 | rules: the order (with address and phone) is readable by its owner only, not another customer | PASS | evidence/round3/staging-tests-final.log |
| S2-C08 | owner can track own order | PASS | evidence/round3/staging-tests-final.log |
| S2-C09 | another customer cannot track it (no token / phone) | PASS | evidence/round3/staging-tests-final.log |
| S2-C10 | guest with the order token can track it | PASS | evidence/round3/staging-tests-final.log |
| S2-C11 | wrong token is refused | PASS | evidence/round3/staging-tests-final.log |
| S2-C12 | another customer cannot cancel it | PASS | evidence/round3/staging-tests-final.log |
| S2-C13 | a price sent by the browser is ignored | PASS | evidence/round3/staging-tests-final.log |
| S2-C14 | negative / zero / fractional quantity refused | PASS | evidence/round3/staging-tests-final.log |
| S2-C15 | more than the stock refused | PASS | evidence/round3/staging-tests-final.log |
| S2-C16 | a hidden (DRAFT) product cannot be ordered | PASS | evidence/round3/staging-tests-final.log |
| S2-C17 | an unknown product cannot be ordered | PASS | evidence/round3/staging-tests-final.log |
| S2-C18 | CARD refused while card gateways are off | PASS | evidence/round3/staging-tests-final.log |
| S2-C19 | COD refused for international delivery | PASS | evidence/round3/staging-tests-final.log |
| S2-C20 | NayaPay without transaction ID refused | PASS | evidence/round3/staging-tests-final.log |
| S2-C21 | NayaPay order with transaction ID waits for verification (not PAID) | PASS | evidence/round3/staging-tests-final.log |
| S2-C22 | PRODUCT_MANAGER cannot approve the payment | PASS | evidence/round3/staging-tests-final.log |
| S2-C23 | customer cannot approve own payment | PASS | evidence/round3/staging-tests-final.log |
| S2-C24 | staff cannot approve the payment of their own order (SELF_APPROVAL_FORBIDDEN) | PASS | evidence/round3/staging-tests-final.log |
| S2-C25 | ORDER_MANAGER approves the transfer → PAID | PASS | evidence/round3/staging-tests-final.log |
| S2-C26 | approving an already PAID transfer again is refused (409) | PASS | evidence/round3/staging-tests-final.log |
| S2-C26b | two staff approving the same transfer at once → one approval, one 409 | PASS | evidence/round3/staging-tests-final.log |
| S2-C27 | card config reports gateways off | PASS | evidence/round3/staging-tests-final.log |
| S2-C28 | tazapay webhook without a valid signature does not mark anything paid | PASS | evidence/round3/staging-tests-final.log |
| S2-C29 | verifone webhook without a valid signature does not mark anything paid | PASS | evidence/round3/staging-tests-final.log |
| S2-D01 | a download without an attached file cannot be bought (DOWNLOAD_NOT_READY) | PASS | evidence/round3/staging-tests-final.log |
| S2-D02 | a download cannot be paid by Cash on Delivery | PASS | evidence/round3/staging-tests-final.log |
| S2-D03 | digital order with transfer is created without a street address | PASS | evidence/round3/staging-tests-final.log |
| S2-D04 | the download link is not stored on the public order | PASS | evidence/round3/staging-tests-final.log |
| S2-D05 | before payment is confirmed the link is not shown to the buyer | PASS | evidence/round3/staging-tests-final.log |
| S2-D06 | another customer cannot see the order or link | PASS | evidence/round3/staging-tests-final.log |
| S2-D07 | after payment the buyer (token) gets the link | PASS | evidence/round3/staging-tests-final.log |
| S2-D08 | after payment the signed-in owner gets the link | PASS | evidence/round3/staging-tests-final.log |
| S2-D09 | after payment another customer still cannot | PASS | evidence/round3/staging-tests-final.log |
| S2-D10 | PRODUCT_MANAGER (no Orders access) cannot read the order or the link | PASS | evidence/round3/staging-tests-final.log |
| S2-D11 | a different seller cannot read the order or the link | PASS | evidence/round3/staging-tests-final.log |
| S2-D12 | after cancellation the link is withdrawn | PASS | evidence/round3/staging-tests-final.log |
| S2-X01 | all 9 hidden products are still in the database as DRAFT (not deleted) | PASS | evidence/round3/staging-tests-final.log |
| S2-X02 | none of them in the public catalog | PASS | evidence/round3/staging-tests-final.log |
| S2-X03 | none of them in search results | PASS | evidence/round3/staging-tests-final.log |
| S2-X04 | none of them in the sitemap | PASS | evidence/round3/staging-tests-final.log |
| S2-X05 | admins still see them (so the seller can fix and publish) | PASS | evidence/round3/staging-tests-final.log |
| S2-K00 | order form limit: the 11th try in a minute from one visitor gets 429 | PASS | evidence/round3/staging-tests-final.log |
| S2-K01 | 6 parallel orders for the last 1 piece → exactly 1 succeeds | PASS | evidence/round3/staging-tests-final.log |
| S2-K02 | stock ends at 0, never negative | PASS | evidence/round3/staging-tests-final.log |
| S2-K03 | 3 parallel cancels of one order → one succeeds | PASS | evidence/round3/staging-tests-final.log |
| S2-K04 | stock returned exactly once (+3) | PASS | evidence/round3/staging-tests-final.log |
| S2-K05 | 3 parallel approvals of one deposit → one succeeds | PASS | evidence/round3/staging-tests-final.log |
| S2-K06 | wallet credited exactly once (+500) | PASS | evidence/round3/staging-tests-final.log |
| S2-W01 | seller sees own commission balance | PASS | evidence/round3/staging-tests-final.log |
| S2-W02 | the same transaction ID cannot be sent twice | PASS | evidence/round3/staging-tests-final.log |
| S2-W03 | a seller cannot attach another seller's screenshot | PASS | evidence/round3/staging-tests-final.log |
| S2-W04 | deposit below Rs 100 refused | PASS | evidence/round3/staging-tests-final.log |
| S2-W05 | seller cannot approve own deposit (admin route 403) | PASS | evidence/round3/staging-tests-final.log |
| S2-W06 | admin correction changes the balance by exactly the amount | PASS | evidence/round3/staging-tests-final.log |
| S2-W07 | every balance change has a ledger entry and the entries add up to the balance | PASS | evidence/round3/staging-tests-final.log |
| S2-W08 | admin marks the COD order delivered | PASS | evidence/round3/staging-tests-final.log |
| S2-W08b | COD with the seller's own courier: commission charged to the wallet (= order total − seller earning) | PASS | evidence/round3/staging-tests-final.log |
| S2-W08c | marking it delivered again does not charge twice | PASS | evidence/round3/staging-tests-final.log |
| S2-W09 | ORDER_MANAGER cannot record a payout | PASS | evidence/round3/staging-tests-final.log |
| S2-W10 | 2 parallel payouts → exactly one recorded | PASS | evidence/round3/staging-tests-final.log |
| S2-W11 | payout gross = seller earning of the prepaid order (items − commission + delivery) | PASS | evidence/round3/staging-tests-final.log |
| S2-W12 | payout amount = gross − return charges − wallet debt taken | PASS | evidence/round3/staging-tests-final.log |
| S2-W13 | the paid order is marked with the payout (cannot be paid twice) | PASS | evidence/round3/staging-tests-final.log |
| S2-W14 | a second payout later finds nothing due | PASS | evidence/round3/staging-tests-final.log |
| S2-P01 | PRODUCT_MANAGER cannot cancel a customer's order | PASS | evidence/round3/staging-tests-final.log |
| S2-P02 | PRODUCT_MANAGER cannot read a customer's order | PASS | evidence/round3/staging-tests-final.log |
| S2-P03 | PRODUCT_MANAGER cannot read the order queue | PASS | evidence/round3/staging-tests-final.log |
| S2-P04 | PRODUCT_MANAGER cannot add shipments to orders | PASS | evidence/round3/staging-tests-final.log |
| S2-P05 | PRODUCT_MANAGER cannot add tracking events | PASS | evidence/round3/staging-tests-final.log |
| S2-P06 | PRODUCT_MANAGER cannot read order chats | PASS | evidence/round3/staging-tests-final.log |
| S2-P07 | PRODUCT_MANAGER cannot read sellers' wallets | PASS | evidence/round3/staging-tests-final.log |
| S2-P08 | ORDER_MANAGER cannot read sellers' wallets | PASS | evidence/round3/staging-tests-final.log |
| S2-P09 | ORDER_MANAGER does not get supplier cost data in the catalog | PASS | evidence/round3/staging-tests-final.log |
| S2-P10 | SUPER_ADMIN without the login check cannot cancel as admin | PASS | evidence/round3/staging-tests-final.log |
| S2-P11 | ORDER_MANAGER can still cancel (Orders access) | PASS | evidence/round3/staging-tests-final.log |
| S2-P12 | ORDER_MANAGER can still read the order | PASS | evidence/round3/staging-tests-final.log |
| S2-S01 | seller log-out ends the checked sign-in at once (old token → 403) | PASS | evidence/round3/staging-tests-final.log |
| S2-S02a | super admin has access before log-out | PASS | evidence/round3/staging-tests-final.log |
| S2-S02 | super admin log-out ends admin access at once (old token → 403) | PASS | evidence/round3/staging-tests-final.log |
| S2-S03 | revoked refresh token cannot get a new ID token | BLOCKED | evidence/round3/staging-tests-final.log |
| S2-S04 | admin whose sessions were revoked loses admin API access with the old token | PASS | evidence/round3/staging-tests-final.log |
| S2-S05 | disabled staff account loses admin API access with the old token | PASS | evidence/round3/staging-tests-final.log |
| S2-S06 | product manager has catalog access before removal | PASS | evidence/round3/staging-tests-final.log |
| S2-S07 | removed team member is refused at once | PASS | evidence/round3/staging-tests-final.log |
| S2-U01 | normal account → session valid | PASS | evidence/round3/staging-tests-final.log |
| S2-U02 | sessions revoked after this sign-in → refused | PASS | evidence/round3/staging-tests-final.log |
| S2-U03 | disabled account → refused | PASS | evidence/round3/staging-tests-final.log |
| S2-U04 | Firebase unreachable → request refused (fail closed, round 3) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z01 | operator object as productId refused (400) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z02 | search text is not reflected as live HTML | PASS | evidence/round3/staging-tests-final.log |
| S2-Z03 | product address with HTML is not reflected | PASS | evidence/round3/staging-tests-final.log |
| S2-Z04 | /media/..%2f..%2f.env does not serve a private file | PASS | evidence/round3/staging-tests-final.log |
| S2-Z05 | /media/%2e%2e/%2e%2e/server.ts does not serve a private file | PASS | evidence/round3/staging-tests-final.log |
| S2-Z06 | /.env does not serve a private file | PASS | evidence/round3/staging-tests-final.log |
| S2-Z07 | /.git/config does not serve a private file | PASS | evidence/round3/staging-tests-final.log |
| S2-Z08 | /firebase-applet-config.json does not serve a private file | PASS | evidence/round3/staging-tests-final.log |
| S2-Z09 | picture service refuses file:// (no SSRF) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z10 | picture service refuses http://127.0.0.1:8181 (no SSRF) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z11 | picture service refuses http://169.254.169.254 (no SSRF) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z12 | picture service refuses http://localhost:3100 (no SSRF) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z13 | a 12 MB JSON body is refused (413; limit 10 MB) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z14 | no CORS permission for a foreign site | PASS | evidence/round3/staging-tests-final.log |
| S2-Z15 | TRACE method not echoed | PASS | evidence/round3/staging-tests-final.log |
| S2-Z16 | no open redirect to a foreign site | PASS | evidence/round3/staging-tests-final.log |
| S2-Z17 | security headers on pages (CSP frame-ancestors / X-Frame-Options, nosniff, Referrer-Policy) | PASS | evidence/round3/staging-tests-final.log |
| S2-Z18 | wrong content type gives a clean 4xx, not 500 | PASS | evidence/round3/staging-tests-final.log |
| S2-Z19 | prototype-pollution body has no effect | PASS | evidence/round3/staging-tests-final.log |
| S2-Z20 | unsigned (alg none) token refused | PASS | evidence/round3/staging-tests-final.log |
| S2-Z21 | a 10,000-character product id gives a clean 4xx | PASS | evidence/round3/staging-tests-final.log |
| S2-Z22 | seller upload of HTML disguised as a picture refused | PASS | evidence/round3/staging-tests-final.log |
| S2-N01 | courier rates without courier accounts answer cleanly (no 500) | PASS | evidence/round3/staging-tests-final.log |
| S2-N02 | orders were placed while e-mail / WhatsApp keys are blank (server kept working) | PASS | evidence/round3/staging-tests-final.log |
| S2-N03 | no unhandled error in the staging server log | PASS | evidence/round3/staging-tests-final.log |
| S2-N04 | real courier booking (Trax / PostEx / Leopards) | BLOCKED | evidence/round3/staging-tests-final.log |
| S2-N05 | real e-mail / WhatsApp delivery to a customer | BLOCKED | evidence/round3/staging-tests-final.log |

## Round 2

| ID | Test | Result | Evidence |
|---|---|---|---|
| S2-RESTORE | Backup restore into an isolated database (1,696 / 1,696 identical) | PASS | evidence/round2/restore-test.log |

## Round 2 live catalog reconciliation

| ID | Test | Result | Evidence |
|---|---|---|---|
| S2-CAT01 | catalog check 1 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT02 | catalog check 2 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT03 | catalog check 3 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT04 | catalog check 4 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT05 | catalog check 5 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT06 | catalog check 6 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT07 | catalog check 7 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT08 | catalog check 8 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT09 | catalog check 9 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT10 | catalog check 10 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT11 | catalog check 11 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT12 | catalog check 12 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT13 | catalog check 13 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT14 | catalog check 14 of 15 | PASS | evidence/round2/catalog-reconcile.log |
| S2-CAT15 | catalog check 15 of 15 | PASS | evidence/round2/catalog-reconcile.log |

## Round 3: R3 Staff reach on every admin route

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| S3-A01 | PRODUCT_MANAGER cannot book couriers | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A02 | PRODUCT_MANAGER cannot change courier accounts / keys | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A03 | PRODUCT_MANAGER cannot read courier settings | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A04 | PRODUCT_MANAGER cannot download courier labels (customer address) | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A05 | PRODUCT_MANAGER cannot run the courier sync | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A06 | PRODUCT_MANAGER cannot read customers' support tickets | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A07 | PRODUCT_MANAGER cannot reply to / close support tickets | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A08 | ORDER_MANAGER cannot change or add products | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A09 | ORDER_MANAGER cannot delete products | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A10 | ORDER_MANAGER cannot import products in bulk | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A11 | ORDER_MANAGER cannot change categories | PASS | FAIL | evidence/round3/round3-final.log |
| S3-A12 | ORDER_MANAGER / PRODUCT_MANAGER cannot read or change the AI keys | PASS | PASS | evidence/round3/round3-final.log |
| S3-A13 | ORDER_MANAGER keeps courier access (Orders section) | PASS | PASS | evidence/round3/round3-final.log |
| S3-A14 | ORDER_MANAGER keeps support tickets (Notifications section) | PASS | PASS | evidence/round3/round3-final.log |
| S3-A15 | PRODUCT_MANAGER keeps catalog editing (Catalog section) | PASS | PASS | evidence/round3/round3-final.log |
| S3-A16 | customer cannot reach courier / ticket / catalog admin routes | PASS | PASS | evidence/round3/round3-final.log |
| S3-A17 | no sign-in: courier booking refused (401) | PASS | PASS | evidence/round3/round3-final.log |

## Round 3: R3 Courier integration (Trax stand-in, no real booking)

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| S3-T01 | admin connects Trax; the key comes back masked only | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T02 | confirmed order books with Trax; tracking number saved on the order | PASS | PASS | evidence/round3/round3-final.log |
| S3-T03 | booking sends the right city, COD amount and order reference | PASS | PASS | evidence/round3/round3-final.log |
| S3-T04 | seller's pickup address is created once from the seller's details | PASS | PASS | evidence/round3/round3-final.log |
| S3-T05 | booking the same order again is refused; no second parcel | PASS | PASS | evidence/round3/round3-final.log |
| S3-T06 | 3 booking requests at once → exactly one parcel booked | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T06b | 4 requests split over 2 server instances → exactly one parcel | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T06c | booking left unfinished by a stopped server → not booked again until the portal is checked | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T06d | booking still running elsewhere → refused (409), even with the confirmation | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T07 | seller A cannot book seller B's order | PASS | PASS | evidence/round3/round3-final.log |
| S3-T08 | city the courier does not serve → clear message, nothing booked | PASS | PASS | evidence/round3/round3-final.log |
| S3-T09 | order without a delivery city → clear message, nothing booked | PASS | PASS | evidence/round3/round3-final.log |
| S3-T10 | courier rejects the address → its reason is shown, order not marked booked | PASS | PASS | evidence/round3/round3-final.log |
| S3-T11 | courier API error (HTTP 500) → clean 400 message, no crash, not booked, claim released | PASS | PASS | evidence/round3/round3-final.log |
| S3-T12 | courier does not answer → gives up after ~25 s, says a parcel may exist, order kept "unclear" | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T13 | after an unclear booking, a plain retry is refused and nothing is sent to the courier | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T13b | after "checked the portal: not booked" the order books once and the claim is cleared | PASS | FAIL | evidence/round3/round3-final.log |
| S3-T14 | tracking "picked up" → order SHIPPED | PASS | PASS | evidence/round3/round3-final.log |
| S3-T15 | tracking "delivered" → order DELIVERED and COD marked paid; booking closed | PASS | PASS | evidence/round3/round3-final.log |
| S3-T16 | a later check changes nothing again (no double events) | PASS | PASS | evidence/round3/round3-final.log |
| S3-T17 | cancelling a booked order cancels the parcel with the courier | PASS | PASS | evidence/round3/round3-final.log |
| S3-T18 | courier refuses the cancel → order still cancelled and says to cancel in the portal | PASS | PASS | evidence/round3/round3-final.log |
| S3-T19 | a cancelled order cannot be booked | PASS | PASS | evidence/round3/round3-final.log |
| S3-T20 | customer cannot download the courier label | PASS | PASS | evidence/round3/round3-final.log |
| S3-T21 | no courier key is sent to or stored in the evidence (calls recorded without keys) | PASS | PASS | evidence/round3/round3-final.log |

## Round 3: R3 Notifications (e-mail stand-in, synthetic recipients only)

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| S3-E01 | order confirmation e-mail goes to the customer | PASS | PASS | evidence/round3/round3-final.log |
| S3-E02 | new-order alert goes to the store owner (admin) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E03 | exactly one customer e-mail and one owner alert for the order (no duplicates) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E04 | customer e-mail shows no commission, supplier cost or seller earning | PASS | PASS | evidence/round3/round3-final.log |
| S3-E05 | seller notification: seller A's Seller Center shows new orders waiting | PASS | PASS | evidence/round3/round3-final.log |
| S3-E06 | seller B's alerts work separately (no access to seller A's orders) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E07 | order cancellation e-mail goes to the customer | PASS | PASS | evidence/round3/round3-final.log |
| S3-E08 | 3 cancels at once → one cancellation, one e-mail (no duplicate) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E09 | e-mail service down → the order is still placed (201) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E10 | the failed e-mail is recorded as FAILED in the e-mail log | PASS | PASS | evidence/round3/round3-final.log |
| S3-E11 | staff can re-send the e-mail after a failure | PASS | PASS | evidence/round3/round3-final.log |
| S3-E12 | re-send goes only to the order's own customer (a different address in the request is ignored) | PASS | PASS | evidence/round3/round3-final.log |
| S3-E13 | PRODUCT_MANAGER and customers cannot trigger re-sends | PASS | PASS | evidence/round3/round3-final.log |
| S3-E14 | every e-mail in the run went to a synthetic @staging.test address | PASS | PASS | evidence/round3/round3-final.log |
| S3-E15 | WhatsApp order / cancellation messages | N/A | N/A | evidence/round3/round3-final.log |

## Round 3: R3 Card gateways switched off (Tazapay / Verifone / Payoneer)

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| S3-G01 | checkout reports card payments off (no gateway offered) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G02 | a CARD order is refused while gateways are off | PASS | PASS | evidence/round3/round3-final.log |
| S3-G03 | Tazapay "paid" webhook without signature refused (401) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G04 | Tazapay webhook with a forged signature refused (401) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G05 | Verifone "complete" IPN with a forged hash refused (401) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G06 | unsigned Payoneer "charged" notice does not mark anything paid | PASS | PASS | evidence/round3/round3-final.log |
| S3-G07 | payment status needs the order token (none → 403) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G08 | payment status with a wrong token → 403 | PASS | PASS | evidence/round3/round3-final.log |
| S3-G09 | with the right token the status stays PENDING (no gateway, no change) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G10 | a customer cannot set an order to paid | PASS | PASS | evidence/round3/round3-final.log |
| S3-G11 | COD order is created unpaid (paid only on delivery) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G12 | RAAST / bank transfer without transaction ID refused | PASS | PASS | evidence/round3/round3-final.log |
| S3-G13 | RAAST order with transaction ID waits for staff verification (not PAID) | PASS | PASS | evidence/round3/round3-final.log |
| S3-G14 | staff approval marks the RAAST transfer PAID once | PASS | PASS | evidence/round3/round3-final.log |
| S3-G15 | wallet QR payment refused while it is not set up | PASS | PASS | evidence/round3/round3-final.log |

## Round 3: R3 Firebase sessions and staff permission changes

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| S3-F01 | expired ID token refused (401) | PASS | PASS | evidence/round3/round3-final.log |
| S3-F02 | customer token with added admin claims gives no admin access | PASS | PASS | evidence/round3/round3-final.log |
| S3-F03 | token edited to another user's id gives no access | PASS | PASS | evidence/round3/round3-final.log |
| S3-F04 | ORDER_MANAGER reads the order queue before the change | PASS | PASS | evidence/round3/round3-final.log |
| S3-F05 | role changed in Admin → Team (Orders removed) → the same token loses Orders at once | PASS | PASS | evidence/round3/round3-final.log |
| S3-F06 | removed from the team → no staff access with the old token, at once | PASS | PASS | evidence/round3/round3-final.log |
| S3-F07 | role given back → access returns at once (no stale lock-out) | PASS | PASS | evidence/round3/round3-final.log |
| S3-F07b | role edited directly in the database → refused on the very next request | PASS | FAIL | evidence/round3/round3-final.log |
| S3-F12 | role changed through instance 1 → instance 2 refuses at once (no remembered role) | PASS | PASS | evidence/round3/round3-final.log |
| S3-F13 | account disabled → refused at once on the other instance too | PASS | PASS | evidence/round3/round3-final.log |
| S3-F14 | parallel requests: all allowed before the change, all refused after it | PASS | FAIL | evidence/round3/round3-final.log |
| S3-F08 | disabled staff account → old token refused at once | PASS | PASS | evidence/round3/round3-final.log |
| S3-F09 | seller whose sessions were revoked → old token refused | PASS | PASS | evidence/round3/round3-final.log |
| S3-F10 | deleted staff account → old token refused | PASS | PASS | evidence/round3/round3-final.log |
| S3-F11 | revoked refresh token cannot be exchanged for a new ID token (S03) | BLOCKED | BLOCKED | evidence/round3/round3-final.log |
| S3-F15 | Firebase unreachable → account check refuses (throws, the server answers 503), never allows | PASS | FAIL | evidence/round3/round3-final.log |
| S3-F16 | deleted account → refused | PASS | FAIL | evidence/round3/round3-final.log |
| S3-F17 | no remembered answer: a disable right after a good check counts on the next call | PASS | FAIL | evidence/round3/round3-final.log |
| S3-F18 | login-check lookup unreachable → refused, never allowed | PASS | FAIL | evidence/round3/round3-final.log |

## Round 3: database rules per role (staging data)

| ID | Test | Result | Before fix | Evidence |
|---|---|---|---|---|
| RL01 | Product Manager cannot edit an order directly in the database | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL02 | Order Manager can still save an order (own section) | PASS | PASS | evidence/round3/rules-after-fix.json |
| RL03 | Order Manager cannot edit a product directly in the database | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL04 | Product Manager can still save a product (own section) | PASS | PASS | evidence/round3/rules-after-fix.json |
| RL05 | Order Manager cannot delete products directly | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL06 | Order Manager cannot edit a category directly | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL07 | Order Manager cannot write supplier / cost data of products | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL08 | Product Manager cannot read sellers' private (KYC / bank) details | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL09 | Order Manager cannot read seller shop records (Sellers section is owner / admin only) | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL10 | Product Manager cannot create coupons (Coupons section is not theirs) | PASS | PASS | evidence/round3/rules-after-fix.json |
| RL11 | Product Manager cannot read the e-mail log (customer addresses) | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL12 | Product Manager cannot read support tickets | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL13 | Product Manager cannot read order supplier data | PASS | FAIL | evidence/round3/rules-after-fix.json |
| RL14 | Admin can still save a product | PASS | not run | evidence/round3/rules-after-fix.json |
| RL15 | Admin can still save an order | PASS | not run | evidence/round3/rules-after-fix.json |
| RL16 | Admin can still read seller records | PASS | not run | evidence/round3/rules-after-fix.json |
| RL17 | Customer cannot edit a product | PASS | not run | evidence/round3/rules-after-fix.json |
| RL18 | Customer can still read an active product | PASS | not run | evidence/round3/rules-after-fix.json |

## Round 3: database rules test kept in the repo (CI)

| ID | Test | Result | Evidence |
|---|---|---|---|
| CR-R01 | Product Manager can save a product | PASS | tests/firestore-rules.test.mjs |
| CR-R02 | Order Manager cannot save a product | PASS | tests/firestore-rules.test.mjs |
| CR-R03 | Order Manager cannot delete a product | PASS | tests/firestore-rules.test.mjs |
| CR-R04 | Order Manager cannot save a category | PASS | tests/firestore-rules.test.mjs |
| CR-R05 | Product Manager can save a category | PASS | tests/firestore-rules.test.mjs |
| CR-R06 | Order Manager cannot write product supplier / cost data | PASS | tests/firestore-rules.test.mjs |
| CR-R07 | Order Manager can save an order | PASS | tests/firestore-rules.test.mjs |
| CR-R08 | Product Manager cannot save an order | PASS | tests/firestore-rules.test.mjs |
| CR-R09 | Product Manager cannot read order supplier data | PASS | tests/firestore-rules.test.mjs |
| CR-R10 | Order Manager can read order supplier data | PASS | tests/firestore-rules.test.mjs |
| CR-R11 | Product Manager cannot read seller private (KYC / bank) data | PASS | tests/firestore-rules.test.mjs |
| CR-R12 | Manager cannot read seller records (owner / admin only) | PASS | tests/firestore-rules.test.mjs |
| CR-R13 | Admin can read seller records | PASS | tests/firestore-rules.test.mjs |
| CR-R14 | Product Manager cannot read the e-mail log | PASS | tests/firestore-rules.test.mjs |
| CR-R15 | Nobody writes the e-mail log from a browser (server only) | PASS | tests/firestore-rules.test.mjs |
| CR-R16 | Product Manager cannot read support tickets | PASS | tests/firestore-rules.test.mjs |
| CR-R17 | Order Manager can read support tickets | PASS | tests/firestore-rules.test.mjs |
| CR-R18 | Manager can save a product | PASS | tests/firestore-rules.test.mjs |
| CR-R19 | Admin can save an order | PASS | tests/firestore-rules.test.mjs |
| CR-R20 | Customer cannot save a product | PASS | tests/firestore-rules.test.mjs |
| CR-R21 | Customer can read an active product | PASS | tests/firestore-rules.test.mjs |
| CR-R22 | Signed-out visitor cannot save a category | PASS | tests/firestore-rules.test.mjs |

## Round 3: tools and checks

| ID | Test | Result | Evidence |
|---|---|---|---|
| T3-ROUTES | Admin route permission check: 85 staff routes, all in a section, unknown routes deny by default | PASS | scripts/check-admin-routes.mjs |
| T3-TSC | Type check on the final code | PASS | evidence/round3/regression.log |
| T3-BUILD | Store + marketing production builds on the final code | PASS | evidence/round3/regression.log |
| T3-AUDIT | npm audit (production dependencies): 0 vulnerabilities | PASS | evidence/round3/regression.log |
| T3-GL-HIST | Gitleaks 8.30.1, full git history: 8 findings, all reviewed (public browser keys / placeholders), 0 real secrets | PASS | GITLEAKS_SECURITY_REPORT.md |
| T3-GL-TREE | Gitleaks on the working folder: secret files (.env) are git-ignored and never committed | PASS | GITLEAKS_SECURITY_REPORT.md |
| T3-KEY1 | Current Firebase web key: Gemini and Maps refused (works for Firebase Auth only) | PASS | GITLEAKS_SECURITY_REPORT.md |
| T3-KEY2 | Old Firebase web key (removed from code): Gemini and Maps refused, but still accepted by Firebase Auth | PASS | GITLEAKS_SECURITY_REPORT.md (open item FIA-17) |
| T3-KEY3 | Old Maps key (removed from code): refused by every tested Google API | PASS | GITLEAKS_SECURITY_REPORT.md |
| T3-PWRESET | Exposed staging test password reset; staging accounts absent from the production backup | PASS | GITLEAKS_SECURITY_REPORT.md |
| T3-SEMGREP | Semgrep 1.188.0 (6 rule packs): 1 real finding fixed, 47 reviewed false positives, large files re-scanned | PASS | SEMGREP_SECURITY_REPORT.md |
| T3-ZAP | OWASP ZAP 2.17.1 against staging only: 0 high, 0 confirmed vulnerabilities; 1 CSP hardening item open (ZAP-01) | PASS | OWASP_ZAP_REPORT.md |
| T3-PROD-VERIFY | Production verification of the round-3 code and rules after the authorized deploy: live suite 92/92, security probes 101/101, earlier fixes 9/9, catalog 15/15 (752 active, 9 hidden, 833 pictures) | PASS | evidence/round4/ (DEPLOYMENT_VERIFICATION.md) |
| T3-SANDBOX-TAZAPAY | Tazapay sandbox payment | N/A | gateway switched off in this release; verified off by S3-G01..G15. Becomes mandatory before it is switched on |
| T3-SANDBOX-VERIFONE | Verifone sandbox payment | N/A | same as Tazapay |

## Round 4: production deployment and hardening

| ID | Test | Result | Evidence |
|---|---|---|---|
| T4-RULES-LIVE | Published production Firestore rules are identical to the tested repository rules | PASS | evidence/round4/rules-release.txt |
| T4-SERVER-VERSION | Live store server restarted on the deployed code (PID 9364, health 200) | PASS | DEPLOYMENT_VERIFICATION.md |
| T4-ADMIN-LOGIN | Owner signs in to the live Admin dashboard after the deploy | BLOCKED | waits for the owner (password and robot check are the owner's) |
| T4-KEY-SHIPPED | Only the current Firebase key is in the shipped store and marketing builds (old key unused) | PASS | fingerprint check, no key values printed |
| T4-PEER-STRICT | CI installs dependencies with strict peer checks after the esbuild ^0.28 fix | PASS | GitHub Actions run #5 build + audit jobs |
| T4-CSP-STAGING | Report-only CSP: no reports on store, product link, checkout, catalog, Seller, Admin (staging) | PASS | staging server log; change reverted before production (Semgrep CI) |
