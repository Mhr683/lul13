# Rollback Plan — Final Independent Audit (2026-12-05)

Undo with new commits only (never force-push). Earlier changes keep their own rollback steps in the
repository root `ROLLBACK_PLAN.md`.

## Code (audit commit on `main`, after `1f47c34`)

| Change | Undo |
|---|---|
| Home slider delivery chips (`src/components/HeroSlider.tsx`) | `git revert <audit commit>` or restore the file from `1f47c34`, then `node node_modules\vite\bin\vite.js build` (goes live at once; visitors get it on their next page load) |
| `/api/health` + JSON 404 for unknown `/api/...` (`server.ts`) | Remove the two handlers above the hidden-files handler, then restart the store server: stop the `node` process running `server.ts` (not the ai-marketing one); the watchdog starts it again in about 20 s |
| Marketing HSTS + CSP (`ai-marketing/server/index.ts`) | Remove the two `setHeader` lines and stop the node process running `ai-marketing/server/index.ts`; `run-marketing.ps1` starts it again within 10 s. Note: browsers that saw HSTS keep using https for a year, which is the intended behaviour (the site is https only) |

## Data

| Record | Undo |
|---|---|
| `products/prod-1793850448413-d6d3` | Set `category` back to `Women's Accessories` and `subcategory` to `Women's Fashion` (Admin → Products → edit, or a one-field update). Only these two fields (and `updatedAt`) were changed |
| The 9 hidden products (list in MODIFIED_FILES.md) | Set `status` back to `ACTIVE` (Admin or Seller Center → Products → publish). Better: add real pictures first, or they show an empty picture again |

Full copy taken before the change, verified (checksum, 3,236/3,236 documents rebuild, 28/28 collection
counts, 200/200 live sample identical):
`%USERPROFILE%\anokha-runtime\backups\firestore\firestore-2026-12-05T19-11-58-184Z.json.gz`.
Restoring a whole collection (`node --import tsx scripts/firestore-backup.ts restore <file> products --yes`)
overwrites live products and must only be done with the owner's OK; a single-field fix is preferred.

## Check after any rollback

1. `https://anokhashopinghub.shop/` answers 200 and the browser console has no errors.
2. Run the live verification suite again (92 checks) and the security probes (101 checks).

## Round 2 — commit `8790fcc` (staff sections, live session check, parallel cancels)

| Change | Undo |
|---|---|
| All round-2 code | `git revert 8790fcc` (new commit), then `node node_modules\vite\bin\vite.js build` and restart the store server (stop the `node` process running `server.ts` with `--dns-result-order`; the watchdog starts it again in about 20 s) |
| Only the live session check | Remove the `hasLiveSession` lines in `requireAdmin` (server.ts 416–419) and the seller guard (stepUp.ts 523), restart the server |

No data to undo in round 2. After any rollback run the live suite (92) and the probes (101) again.
## Round 3 — commit `63d172e`

| Change | Undo |
|---|---|
| All round-3 code | `git revert 63d172e` (new commit), `node node_modules\vite\bin\vite.js build`, then restart the store server (stop the `node` process whose command line has `--dns-result-order`; the watchdog starts it again in about 20 s) |
| Firestore rules (once published) | The live rules from before the change are saved in `%USERPROFILE%\anokha-runtime\backups\rules\live-rules-2026-12-06T00-24-06-694Z.rules`. Firebase Console → Firestore → (database) → Rules → paste that file → Publish. Or Console → Rules → History → pick the previous version → Restore |
| Only the courier claim | A stuck claim can be cleared by deleting the `courierAttempt` field of that order (Admin SDK or Console); booking then works as before |
| Only "no role cache" | Not recommended (it re-opens FIA-14) |
| CI workflow | Delete `.github/workflows/security.yml` (no effect on the live store) |

No data to undo in round 3. After any rollback: run the round-2 and round-3 staging suites and the live
verification suite again.
