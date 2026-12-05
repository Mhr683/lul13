# Remaining Vulnerabilities and Blockers — 2026-12-05

## Open items

| ID | Severity | Item | Why it is still open | What closes it |
|---|---|---|---|---|
| SEC-10 | Medium | Cloudflare still accepts TLS 1.0 and 1.1 (old, weak). TLS 1.2 and 1.3 work | It is a Cloudflare dashboard setting; the dashboard needs the owner's sign-in | Cloudflare → anokhashopinghub.shop → SSL/TLS → Edge Certificates → Minimum TLS Version = **TLS 1.2**. The auditor can do it once the owner signs in to Cloudflare in the browser pane |
| SEC-11 | Low | The Google Maps browser key is not limited to the store's domains | Google Cloud Console setting; needs the owner's sign-in | Console → APIs & Services → Credentials → the Maps key → Website restrictions: `anokhashopinghub.shop/*`, `*.anokhashopinghub.shop/*` |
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

The acceptance targets are **not all met**: SEC-10 (medium) and SEC-11 (low) are open until the
owner signs in, and the tests above are blocked. Unconditional production-readiness is therefore
**not** claimed.
