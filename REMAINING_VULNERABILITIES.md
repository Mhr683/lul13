# Remaining Vulnerabilities and Blockers — 2026-12-05

## Open items

| ID | Severity | Item | Why it is still open | What closes it |
|---|---|---|---|---|
| SEC-11 | Low | The Google Maps browser key is not limited to the store's domains | The key is not in the owner's Google Cloud projects (checked 2026-12-05); it belongs to another Google account. Its project has no billing, so it cannot cause charges, and Maps lookups with it currently fail (REQUEST_DENIED) | Console → APIs & Services → Credentials → the Maps key → Website restrictions: `anokhashopinghub.shop/*`, `*.anokhashopinghub.shop/*` |
| SEC-12 | Low (hardening) | Sellers' CNIC and bank account numbers in `seller_private` are not encrypted by the app | Google encrypts Firestore on disk, and only that seller and admins can read them (rules verified, 403 without sign-in). App-level encryption would change how Admin shows them | A future change with a key kept outside Firestore |
| SEC-13 | Low (hardening) | Firebase multi-factor sign-in is off | The admin already needs an emailed link (plus a Telegram code when linked) and a captcha after the password/Google sign-in | Optional: turn on SMS/TOTP MFA in Firebase |
| R-1 | Medium (data) | 9 products of "Attractive Shopping Mall" have no working picture | Original files never saved | Seller re-uploads |

## Blocked tests (not run, not counted as passed)

| Test | Why blocked |
|---|---|
| Customer / seller / admin sign-in, sign-up, password reset, OTP, logout invalidation with real sessions | Needs real passwords/OTPs; no test accounts on production |
| Signed-in Seller and Admin API calls; role isolation with real sessions | Same as above (checked by code review and by 401/403 without a session) |
| Real payments, gateway webhooks, refunds, payouts, wallet deposits | Real money; gateway sandboxes need the owner's merchant sign-in |
| Courier booking (Trax) | Creates a real shipment |
| OWASP ZAP active scan, load and stress tests | No staging server; these are disruptive on the live store |
| Semgrep / Gitleaks tools | Not installed; equivalent pattern scans were run instead (see SECURITY_AUDIT_REPORT.md) |
| Playwright on Safari / iOS / Firefox | Only Chromium available |
| Full restore into an empty database | No staging Firestore; the backup was read back and rebuilt document by document instead (DATABASE_SECURITY_REPORT.md) |
| Firestore rules emulator tests with signed-in roles | Emulator (Java) not installed |

## Conclusion

SEC-10 (TLS) was fixed on 2026-12-05 after the owner signed in to Cloudflare. The acceptance targets
are still **not all met**: SEC-11 (low) is open and the tests above are blocked. Unconditional production-readiness is therefore
**not** claimed.
