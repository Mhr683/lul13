# Dependency Audit Report — 2026-12-05

Tool: `npm audit` (npm registry advisory database), `npm outdated`, `npm ls`.

## Result

| When | Critical | High | Moderate | Low |
|---|---|---|---|---|
| Start of 2026-12-05 | 0 | 4 | 4 | 0 |
| After `@grpc/grpc-js` override (commit `ffe08ee`) | 0 | 0 | 4 | 0 |
| **After `glob` override (today, final)** | **0** | **0** | **0** | **0** |

## Changes

| Package | Advisory | Path | Fix | Breaking? | Checked by |
|---|---|---|---|---|---|
| `@grpc/grpc-js` ≤1.13.5 → 1.14.7 | GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4 (high) | firebase → @grpc/grpc-js | `package.json` `overrides` | No (firebase stays 13) | tsc, build, server restart, 92/92 live checks |
| `glob` 11.1.0 → 15.0.0 (and its `minimatch`) | GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (moderate) | vite-plugin-pwa → workbox-build → glob → minimatch | `overrides: { "glob": "^15.0.0" }`. npm's own fix was a downgrade of vite-plugin-pwa to 1.1.0 | No; only used while building | `vite build` OK; service worker made with 43 files; live service worker works (Cache check, 92/92) |

Lock-file backups before each change: `%TEMP%\package-lock.backup.json` (before grpc-js) and
`%TEMP%\package-lock.backup2.json` + `%TEMP%\package.backup2.json` (before glob).

## Outdated but not changed (no advisory)

Minor updates are available for vite 8.4, react 19.3.1, firebase-admin 14.5.1, resend, tailwind and
others. Major versions exist for express 5, @google/genai 3, motion 15, lucide-react 1, dotenv 18,
esbuild 0.28. None has a security advisory against the installed version, and major updates can
break the store, so they were not changed (rule: no blind upgrades).

## Supply chain

- `npm install` lists two install scripts waiting for approval (esbuild, protobufjs). They are the
  packages' normal binary set-up; nothing new was approved.
- Installs use `--legacy-peer-deps` because of an existing esbuild peer conflict (same as deploys).
- No unused large dependency was found that is safe to remove without testing every screen.
