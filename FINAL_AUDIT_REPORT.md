# Final Audit Report — Anokha Shopping Hub

Date: 2026-12-05 · Branch `main` · Last code commit checked: `ffe08ee` (reports committed on top)

Covers the store (anokhashopinghub.shop), Seller Center (seller.), Admin (admin.) and
AI Marketing (marketing.). Every result comes from a command or browser check that was run.
Nothing is assumed. What could not be tested is listed in REMAINING_ISSUES.md.

## 1. Verification rounds

| Round | Date | What ran | Result |
|---|---|---|---|
| 1 | 12-04 | Live script (88 checks), code review | 81/88; failures fixed |
| 2 | 12-04 | Script (89), tsc, build, unit tests, npm audit, browser | 89/89 |
| 3 | 12-04 | Script after deploy; bundle compare | 89/89 |
| 4 | 12-05 | Product/category audit (761 products), npm audit, code fixes | 9 broken pictures, 1 wrong video, 4 high advisories found |
| 5 | 12-05 | After fixes: 35 regression tests, tsc, build, browser at 375 px, server log review | 35/35, 0 errors |
| 6 | 12-05 | Final live script (92 checks) after deploy | **92/92** |

## 2. Bugs fixed

27 bugs in total: 21 on 2026-12-04 (table in this file at commit `6ecac07`; all still pass
their checks in round 6) and 6 in the final round:

| ID | Bug | Severity | Commit |
|---|---|---|---|
| ANK-022 | Plain text / numbers flashed when the home page or app opened | Medium | `acfb581`, `51ffb52` |
| ANK-023 | Blackhead remover listing showed a nebulizer video | Medium | data fix |
| ANK-024 | CSV import cut picture links at commas/spaces | Medium | `ffe08ee` |
| ANK-025 | grpc-js high advisories (4) | High | `ffe08ee` |
| ANK-026 | Seller sign-up refused valid tax/IBAN/SWIFT | Medium | `3b77f45` |
| ANK-027 | Buy Now before item in bag; file-less downloads looked buyable; filters missing categories | Medium | `3f50c96` |

Details: BUG_FIX_REPORT.md. No critical vulnerability was found.

## 3. Results

| Area | Result | Report |
|---|---|---|
| Live checks | 92/92 | TEST_RESULTS.md |
| Regression tests | 35/35 | REGRESSION_TEST_REPORT.md |
| Security | 0 critical, 0 high left | SECURITY_AUDIT_REPORT.md |
| Products | 761 checked; 9 pictures missing (seller must re-upload) | PRODUCT_AND_CATEGORY_AUDIT.md |
| Database | Private data closed; prices match | DATABASE_INTEGRITY_REPORT.md |
| Speed | Main pages ~0.3 s | PERFORMANCE_REPORT.md |
| Deploy | Live = local build | DEPLOYMENT_VERIFICATION.md |

## 4. Honest pass rate

| | Count |
|---|---|
| Tests run (92 live + 35 regression) | 127 |
| Passed | 127 |
| Skipped (manual supplier tool) | 1 |
| Blocked (sign-in/OTP, signed-in Seller/Admin, payments, courier, wallet/payouts, Safari/iOS/Firefox, load test, backup drill) | 8 |
| **Pass rate counting skipped and blocked** | **127 / 136 = 93.4%** |

## 5. Conclusion

Everything that could be tested without a password, real money or another device passes, and
all bugs found were fixed. The system is **not** declared fully production-verified, because
the 8 blocked areas above need the owner. See REMAINING_ISSUES.md and ROLLBACK_PLAN.md.
