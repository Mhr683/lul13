// Stand-in for the "re2js" package (~150 KB) that Firestore loads only for the regular-expression
// functions of its "pipeline" queries. The store uses plain queries only (no pipelines anywhere in
// src/), so these are never called; if they ever were, Firestore catches the error and the
// pipeline condition simply reports an error instead of matching. See vite.config.ts (resolve.alias).
export class RE2JS {
  static compile(): never {
    throw new Error('Regular expressions in Firestore pipelines are not included in this app');
  }
}
