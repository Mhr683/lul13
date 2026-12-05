# Rollback Plan — 2026-12-05

Use these steps only if a change below causes a problem. Never force-push; undo with new commits.

## Code

| Commit | Change | Undo |
|---|---|---|
| security audit commit (2026-12-05, "Security audit: SSRF guard, …") | safeFetch, live login check, CSP, rate limits, policy escaping, glob override, Firestore backup tool | `git revert <commit>`, then restore `%TEMP%\package.backup2.json` → `package.json` and `%TEMP%\package-lock.backup2.json` → `package-lock.json`, `npm install --legacy-peer-deps` |
| `ffe08ee` | CSV whole picture links; grpc-js override | `git revert ffe08ee`, then restore the lock file (below) |
| `51ffb52` | Home intro only on `/`; index.html comment | `git revert 51ffb52` |
| `acfb581` | Hide home intro while the app starts | `git revert acfb581` |
| `3f50c96` | Buy Now / Coming soon / all categories | `git revert 3f50c96` |
| `3b77f45` | Seller sign-up format checks | `git revert 3b77f45` |

After a revert:

1. `node node_modules\vite\bin\vite.js build` (front-end changes go live at once).
2. For `server.ts` changes, restart the store server: stop the node process running
   `server.ts` (not the ai-marketing one); the watchdog starts it again. Wait until
   `https://anokhashopinghub.shop/api/health` answers 200.
3. `git push` (normal push).

## Dependencies

- Before the grpc-js override the lock file was saved to `%TEMP%\package-lock.backup.json`.
- To undo: remove the `overrides` block from `package.json`, copy the backup over
  `package-lock.json`, run `npm install --legacy-peer-deps`, rebuild and restart.

## Firebase Auth settings (changed 2026-12-05)

| Setting | Before | After | Undo |
|---|---|---|---|
| Password policy | none (Firebase default, 6 characters) | ENFORCE, minimum 8 | Firebase Console → Authentication → Settings → Password policy → turn off |
| Authorized domains | included an old `*.trycloudflare.com` address | removed | Firebase Console → Authentication → Settings → Authorized domains → Add domain |

## Cloudflare (changed 2026-12-05)

| Setting | Before | After | Undo |
|---|---|---|---|
| SSL/TLS → Edge Certificates → Minimum TLS Version | TLS 1.0 (default) | TLS 1.2 | Set it back to TLS 1.0 (only if a very old phone cannot open the site) |

## Google Maps key (removed 2026-12-05)

The old key came with the project template, belonged to another Google account and did not work
(no billing). It was removed from `GoogleMapsAddressDetector.tsx` and from `settings/store_config`
(`googleMapsApiKey`). To use Google's map, create a key in your own Google Cloud project with billing
on and paste it in Admin → Settings → Google Maps API Key. Reverting the code commit alone does not
bring the old key back into the settings.

## Database restore

A full Firestore copy is in `%USERPROFILE%\anokha-runtime\backups\firestore` (last 7 kept). To put one
collection back:

`node --import tsx scripts/firestore-backup.ts restore <backup file> <collection> --yes`

This overwrites those live documents, so check the file with `verify` first and use it only with the
owner's OK.

## Data

| Record | Undo |
|---|---|
| `products/prod-1792036180192-z4yp` | Set `videoUrl` back to `/media/af132c9a8a59802813fe8f9a.mp4` |
| `products/prod-1792036180195-ljz4` | Set `videoUrl` to `''` |

The video file itself was never deleted.

## Service worker

If visitors keep an old copy: the service worker is sent with `no-store`, so any new build
reaches them on their next page load. Changing `index.html` forces a fresh offline copy.
