# Semgrep Static Analysis Report — 2026-12-05 (round 3)

## Tool and scope

| Item | Value |
|---|---|
| Tool | Semgrep **1.188.0** (official PyPI package, installed in an isolated Python 3.12 venv) |
| Rule packs | `p/javascript`, `p/typescript`, `p/nodejsscan`, `p/owasp-top-ten`, `p/secrets`, `p/react` (263 rules) |
| Scope | 676 source files of the store, Seller Center, Admin and AI Marketing (dependencies, builds and audit reports excluded) |
| Metrics | off (`--metrics=off`) |
| CI | `.github/workflows/security.yml` job "Static analysis (semgrep)": full SARIF report as an artifact, and the job **fails on any finding that is new compared with the base commit** |

## Results

| Run | Findings | Timeouts |
|---|---|---|
| Before fixes (`38cb5da`) | 48 | 40 rule/file pairs on large files |
| After fixes (`63d172e`), default timeouts | **47** (the one real finding is gone) | 42 rule/file pairs (36 in app files) |
| After fixes, large-file pass (`--timeout 600 --timeout-threshold 0`) | 36 more findings in those 15 files (all reviewed, below) | **0 timeouts**; 2 files parsed partly (`SellerRating.tsx`, `types/store.ts`: TypeScript syntax the parser skips, no logic lost for these rules) |

## Real finding (fixed)

| Rule | Where | Issue | Fix |
|---|---|---|---|
| `gcm-no-tag-length` | `ai-marketing/server/vault.ts` | AES-256-GCM decryption accepted a shortened authentication tag, which makes forging an encrypted social token easier | Decryption now requires the full 16-byte tag (`authTagLength: 16`, length check) |

## Reviewed findings (no change needed)

| Rule | Count | Where | Why it is safe |
|---|---|---|---|
| `express_xss` / `direct-response-write` / `raw-html-format` | 6 + 6 + 1 (10 in `server/dailyVideo.ts`, 3 in `server/stepUp.ts`) | Small HTML pages for the owner's video approval and the login-link confirmation | dailyVideo pages open only with an HMAC-signed link and HTML-escape every value; the step-up page inserts `k` only after `findByLink(k)` matched a server-issued link token |
| `direct-response-write` | 1 in `server/sellerWallet.ts` | Admin view of a seller's deposit screenshot | Owner / admin only (Sellers section), file path must start with that seller's wallet folder, fixed content type, `no-store` |
| `regex_dos` | 14 | chat-intent and navigation matchers, preview config | Constant patterns without nested repetition run on short, length-capped text; no user-built regex |
| `node_insecure_random_generator` | 11 | ids for list items, form rows, animation picks | Not secrets: every token that guards access (order tokens, login links, codes) uses `crypto` |
| `node_sha1` | 2 | `server/analytics.ts` | Bucketing visitors for statistics, not security |
| `node_secret` | 4 | names such as `paymentSecrets`, a test script | Variable / field names, no values |
| `node_timing_attack` | 1 | `src/components/AuthPanel.tsx` | Browser-side comparison of two fields the user typed (password confirmation), no secret involved |
| `helmet_header_x_powered_by` | 1 | `ai-marketing/server/index.ts` | `x-powered-by` is already disabled there |

## Large files

The default 30-second rule timeout skipped some rules on the biggest files (`server.ts`,
`server/marketplace.ts`, `server/sellerAi.ts`, `server/couriers.ts`, the large Admin / Seller / store
components and `StoreContext.tsx`). They were scanned again on their own with a 600-second timeout and no
skip threshold:

15 files, 263 rules, about 45 minutes, **no timeouts**. 36 findings, all reviewed:

| Rule | Count | Where | Verdict |
|---|---|---|---|
| `express_open_redirect` | 5 | `server.ts` 523–535, 610–617 (portal / www / https redirects) | Safe: the target host is fixed to the store domain (or its own seller / admin subdomain); only the path comes from the request |
| `express_xss` / `direct-response-write` | 4 + 2 | `server.ts` robots.txt / sitemap.xml; `marketplace.ts` KYC document view; `sellerAi.ts` coach picture | Safe: robots / sitemap are text / XML built from the configured store domain; the KYC view is owner / admin only with fixed content types; the coach picture is the seller's own product picture, only `image/*` accepted, private addresses refused, Bearer-token route (cannot be opened from a link) |
| `react-insecure-request` | 1 | `server.ts` 1560 (1703 on 2026-12-21) | Intentional local call to `http://127.0.0.1` (replaying queued orders on the same computer). Looked at again on 2026-12-21: its data changed (`key`, `agreed`), so GitHub showed it as new on `4faf7fb`; still only this computer, never a network |
| `regex_dos` | 7 | host / scheme matchers, AI text matchers | Constant linear patterns on short, capped input |
| `node_insecure_random_generator` | 12 | ids, shuffles, retry jitter | Not secrets |
| `node_sha1` | 4 | picture-cache file names, coach-tip keys | Not security |
| `helmet_header_x_powered_by` | 1 | `server.ts` 607 | The line itself disables the header |

No code change needed.

## Result

Open Semgrep findings that need a code change: **0**. One real finding was fixed.
