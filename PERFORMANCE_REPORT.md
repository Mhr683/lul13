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

## Notes

- All main pages answer in about a third of a second.
- The full product list is the largest download (about 1.9 MB before gzip). It loads in the
  background after the first screen. A smaller first page of products would help on slow
  mobile data; this is a suggestion, not a bug.
- Load testing was not run: there is no staging server, and a load test on the live store
  could slow it for real customers.
