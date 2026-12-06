# Gitleaks Secret Scan Report — 2026-12-05 (round 3)

No key, password or token value appears in this report, in the evidence or in any log written for it.
Findings are named by file, rule and commit only; keys are called key#1–key#3.

## Tool

| Item | Value |
|---|---|
| Tool | gitleaks **8.30.1**, official release from github.com/gitleaks/gitleaks (Windows x64 build) |
| Commands | `gitleaks git . --redact=100` (full history) and `gitleaks dir . --redact=100` (working folder) |
| Scope | all commits of `main` (full history) and every file in the working folder |
| CI | `.github/workflows/security.yml` job "Secret scan (gitleaks, full history)", checksum-verified download, `--exit-code 1` |

## Results

### Full history: 8 findings, 0 real secrets

| # | File | Rule | Verdict |
|---|---|---|---|
| 1–3 | `firebase-applet-config.json` (3 versions over time) | gcp-api-key | Firebase **web** config key. Google designs this key to be public (it ships in every browser bundle); access is controlled by Firebase Auth and the database rules. key#1 = current key, key#2 = an older key |
| 4 | `src/components/GoogleMapsAddressDetector.tsx` (old commit) | gcp-api-key | Old Maps browser key (key#3), removed from the code earlier |
| 5 | `server.ts` (old commit) | gcp-api-key | Same old Maps key (key#3) |
| 6 | `.env.example` | generic-api-key | Placeholder text, not a key |
| 7 | `ai-marketing/scripts/uploadpost-test.ts` | generic-api-key | Placeholder / variable name, not a key |
| 8 | `src/components/SupplierPriceSync.tsx` | generic-api-key | A field label, not a key |

These 8 reviewed findings are listed in `.gitleaksignore` by fingerprint (commit:file:rule:line, no values).
With that file, `gitleaks git .` exits 0; **any new finding fails CI**.

### Working folder: 207 findings, none committed

All 207 are in files that git ignores and that were never committed: `.env` and `ai-marketing/.env`
(the real server keys: correct place, ignored by `.gitignore` rule `.env*`), `.cache/video-browser/`
(a local browser profile used by the video tool) and the built `dist/` bundles (which contain the public
Firebase web key by design). Checked: `git ls-files` returns none of them and
`git log --all -- .env ai-marketing/.env` returns 0 commits.

## Google key restrictions (checked without printing any key)

Each key was taken from git inside a script and sent only to Google's own APIs; the script printed only
the HTTP status and Google's reason code. Calls are harmless (an invalid sign-in token, a model list, a
one-word geocode).

| Key | In current code | Firebase Auth | Firebase Auth from a foreign website | Gemini API | Maps Geocoding |
|---|---|---|---|---|---|
| key#1 current Firebase web key | yes | accepted (expected) | accepted | **refused** (403) | **refused** (REQUEST_DENIED) |
| key#2 older Firebase web key | no | **accepted** | accepted | refused | refused |
| key#3 old Maps key | no | refused | refused | refused | refused |

- key#1 is limited to Firebase services: it cannot be used for paid Gemini or Maps calls. It has no
  website restriction (normal for Firebase web keys); adding the store's domains as allowed referrers in
  Google Cloud Console is an optional extra.
- key#2 is no longer used by the store but still works for Firebase Auth. Its abilities equal key#1's
  (public sign-in key, protected by Auth and the rules), so the risk is low, but an unused key should be
  deleted. **Open item FIA-17 (Low).** Deleting it is a change to production credentials, so it needs the
  owner's OK: Google Cloud Console → APIs & Services → Credentials → the old browser key → Delete.
- key#3 is refused by every API tested: effectively dead.

## Firestore rules (checked)

`firestore.rules` is default-deny. Private collections (`settings_private`, `admin_config`,
`admin_invites`) are closed to browsers; seller private data, payouts, order supplier data, e-mail log and
support tickets are limited to the right roles (round 3 change FIA-15, see ROLE_PERMISSION_MATRIX.md).
Tested on the emulator with real sign-ins: RL01–RL18 and CR-R01–R22, all pass. The live rules were backed
up (`%USERPROFILE%\anokha-runtime\backups\rules\`); publishing the new rules to production is waiting for
the owner's OK (DEPLOYMENT_VERIFICATION.md).

## Staging test password exposed in tool output

During round 3 a seeding error message printed the synthetic password of one **staging** test account
(`customer.a@staging.test`, emulator only) into the auditor's tool output. Actions:

1. All 8 staging account passwords were regenerated (random, never printed) and the emulator re-seeded;
   the staging suites pass with the new passwords.
2. The verified production backup (`firestore-2026-12-05T19-11-58-184Z.json.gz`) contains **0**
   `staging.test` addresses and **0** staging-style passwords: the account never existed in production.

No production credential was exposed, so no production rotation was needed for this.

## Result

| Check | Result |
|---|---|
| Real secrets in git history | **0** |
| Secret files committed | **0** |
| Unused but valid old key | 1 (key#2, FIA-17 Low, owner decision) |
| Staging password exposure | reset; never in production |
