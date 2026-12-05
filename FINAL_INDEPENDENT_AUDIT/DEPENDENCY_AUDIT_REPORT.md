# Dependency Audit Report — 2026-12-05

| Item | Value |
|---|---|
| Tool | npm 11.19.1 `npm audit --json` (GitHub advisory database) |
| Packages checked | 845 (production + development) |
| Critical / High / Moderate / Low / Info | 0 / 0 / 0 / 0 / 0 |
| Overrides in `package.json` | `@grpc/grpc-js ^1.13.6`, `glob ^15.0.0` (set in the earlier audit; still needed) |
| Raw output | `evidence/npm-audit.json` |

Build tool versions used: TypeScript 7.0.2, Vite 8.3.4 (Rolldown), Node.js 24.22.0.

Build warnings (not vulnerabilities): `__dirname` used in `vite.config.ts` (Vite suggests
`import.meta.dirname`), and a note from the bundled Firebase library. Neither affects the output.

Limits: `npm audit` only knows published advisories. No licence scan and no SBOM were produced. The AI
Marketing app shares the root `node_modules`, so it is covered by the same audit.

No dependency was added, removed or upgraded in this audit.
