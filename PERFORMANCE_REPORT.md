# Performance Report — 2026-12-05

Measured from the server's own computer out through Cloudflare and back to the live store, 5 requests per URL, median shown.

| URL | Status | Median | Size sent | Compression |
|---|---|---|---|---|
| `/` | 200 | 332 ms | 27 KB | br |
| `/api/catalog/bootstrap` | 200 | 324 ms | — | yes |
| `/api/catalog/products` | 200 | 405 ms | 1933 KB before compression | gzip |
| `/api/catalog/categories` | 200 | 310 ms | — | yes |
| `/p/<product>` | 200 | 330 ms | — | yes |
| `/c/<category>` | 200 | 371 ms | — | yes |
| `/sitemap.xml` | 200 | 399 ms | — | yes |
| `/robots.txt` | 200 | 579 ms | small | — |

## Caching

| Item | Cache rule |
|---|---|
| Home page | no-cache (always fresh) |
| Service worker | no-store |
| `/assets/*` (JS/CSS) | 1 year, immutable (file names change each build) |
| Catalog API | 30 s |

## Server resources (2026-12-05, after the security deploy)

| Item | Value |
|---|---|
| Store server process | restarted 01:14; 41 s of CPU in the first ~30 min |
| Laptop | 7.9 GB memory, about 0.6 GB free (Windows compresses memory; the Claude desktop app is the largest user); CPU load 28% |
| Marketing feed (store → marketing app) | 22–82 ms per call (6 calls) |

The laptop has little free memory while other apps are open. The planned Oracle server
(4 OCPU / 24 GB, or 2 / 12 GB) removes this limit; it is still waiting for Oracle capacity.

The security changes add no work to normal page views. The address check (SSRF guard) runs only
when the server downloads an outside picture, and the live login check only on admin requests and
seller requests while the seller login check is switched on (one cached account lookup per 60 s).

## Notes

- All main pages answer in about a third of a second.
- The full product list is the largest download (about 1.9 MB before gzip). It loads in the
  background after the first screen. A smaller first page of products would help on slow
  mobile data; this is a suggestion, not a bug.
- Load testing was not run: there is no staging server, and a load test on the live store
  could slow it for real customers.
