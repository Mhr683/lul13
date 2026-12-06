# OWASP ZAP Dynamic Scan Report — 2026-12-05 (round 3)

## Scope and isolation

| Item | Value |
|---|---|
| Tool | OWASP ZAP **2.17.1** (official Windows package from zaproxy.org), Microsoft JDK 21, automation framework, `-silent -notel` (no update checks, no telemetry) |
| Target | **Staging only**: `http://127.0.0.1:3100` (store), `:3201/seller`, `:3202/admin` — the staging copy of the store on the Firebase emulators with synthetic data |
| Scanner scope | Context include `http://127\.0\.0\.1:(3100|3201|3202)(/.*)?`; everything else excluded by regex. ZAP's log shows it contacted only these 3 hosts |
| App isolation during the scan | The staging server ran with an outbound guard (staging-only preload): every request to a non-local host was refused, plus a dead local proxy for all HTTP(S). During the whole scan the server tried **one** outbound call (the currency-rate service) and it was blocked. No production database, courier, payment or e-mail service could be reached |
| Production | **Not scanned** (the audit rules forbid intrusive scans of production) |
| Jobs | requestor (9 seed URLs incl. admin / seller / courier APIs), spider (28 s), passive scan, active scan (default policy, medium strength, ~20 min), JSON + Markdown reports |

Plan: `evidence/round3/zap-plan.yaml`. Raw reports: `evidence/round3/zap-staging-report.json` / `.md`.

## Results

High: **0**. Active-scan rules (SQL / NoSQL / command injection, XSS reflected / stored, path traversal,
remote file include, SSRF, header injection, etc.) raised **no** alerts. All alerts are from header /
page analysis.

| ID | ZAP alert | Risk (ZAP) | Where | Verdict |
|---|---|---|---|---|
| ZAP-01 | CSP: wildcard / not-defined directives; `script-src` and `style-src` allow inline; `form-action` not defined | Medium | store `/`, admin `/admin` | **Open, Low (hardening).** The store's CSP sets only `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`, so it gives no extra protection against injected scripts. No XSS was found (active scan, round-1/2 probes, Semgrep), so this is defence in depth. Fix plan: add a `Content-Security-Policy-Report-Only` header with `default-src 'self'`, the needed Firebase / Google / Turnstile / image hosts and `form-action 'self'`, watch for a week, then enforce. Not done now because a wrong CSP breaks pages and needs its own tested release |
| ZAP-02 | Sub Resource Integrity attribute missing | Medium | `<link href="https://fonts.googleapis.com/css2?...">` | **Not applicable.** Google Fonts CSS changes per browser, so a fixed integrity hash would break the fonts; Google does not support SRI for this file. Accepted |
| ZAP-03 | Timestamp disclosure (Unix) | Low | built JS bundle | **False positive**: numbers in the minified library code, not server times |
| ZAP-04 | Suspicious comments | Info | HTML / JS | Words like "admin", "user" in comments of library code; no secrets |
| ZAP-05 | Modern web application | Info | all | Informational (single-page app) |
| ZAP-06 | User agent fuzzer | Info | all | Informational: same answers for different browsers |

## Result

| Count | Number |
|---|---|
| High | 0 |
| Medium (ZAP rating) | 2 types → 1 open hardening item (ZAP-01, rated Low by the auditor), 1 not applicable (ZAP-02) |
| Low / Info | false positive / informational |
| Confirmed vulnerabilities | **0** |
