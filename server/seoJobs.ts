import type express from 'express';
import crypto from 'crypto';
import { jobsMustWait } from './dbBudget';
import { fnOn } from './functionSwitches';

// Scheduled SEO reports that run inside the store server itself (no Claude app or PC task needed):
//   weekly report    every Monday 04:00 Pakistan time
//   monthly report   1st of the month 04:30
//   30-day review    13 Jan 2027 10:00 (once)
//   90-day review    14 Mar 2027 10:00 (once)
// The other SEO jobs already run in the server: daily check + new-product SEO (server/seo.ts),
// Search Console / Merchant Center sync (server/googleData.ts), IndexNow (server.ts); the sitemap and
// product feed are built from the live catalog on every request. GET /api/admin/seo/jobs lists all.
//
// Reliability: the state of each job is in seo_jobs/{id} (Firestore), so a restart forgets nothing.
// A run that was due while the server was off runs at the next start (the latest one; it reports the
// data of that moment). A lease (transaction) stops two runs at once. At most 3 tries per period, with
// a growing pause; then it waits for the next period. Errors are kept on the job and in the audit log.
// A report is a summary of data the store already saved (no Google calls, no paid service).

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: Handler;
  indexNow: () => { lastAt: string; lastCount: number; lastStatus: string };
  liveCount: () => number;
}

const PK_MS = 5 * 3600_000;
const MIN = 60_000;
const DAY = 86400_000;
/** a Pakistan wall-clock time as a timestamp */
const pkTime = (y: number, m: number, d: number, h: number, min = 0) => Date.UTC(y, m, d, h, min) - PK_MS;
const pkDate = (t: number) => new Date(t + PK_MS); // read with getUTC* for Pakistan time
const ymd = (t: number) => pkDate(t).toISOString().slice(0, 10);
const MAX_TRIES = 3;
const LEASE = 15 * MIN;

interface Period {
  key: string;
  due: number;
}
interface JobDef {
  id: string;
  title: string;
  schedule: string;
  /** the latest period that is due now (null: nothing due yet) */
  current: (now: number) => Period | null;
  /** when the next period starts */
  next: (now: number) => number | null;
}

const weeklyDue = (now: number) => {
  const p = pkDate(now);
  const back = (p.getUTCDay() + 6) % 7; // days since Monday
  let due = pkTime(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate() - back, 4);
  if (due > now) due -= 7 * DAY;
  return due;
};
const monthlyDue = (now: number) => {
  const p = pkDate(now);
  let due = pkTime(p.getUTCFullYear(), p.getUTCMonth(), 1, 4, 30);
  if (due > now) due = pkTime(p.getUTCFullYear(), p.getUTCMonth() - 1, 1, 4, 30);
  return due;
};
const once = (id: string, title: string, due: number): JobDef => ({
  id,
  title,
  schedule: `Once, ${ymd(due)} 10:00 Pakistan time`,
  current: (now) => (now >= due ? { key: id, due } : null),
  next: (now) => (now < due ? due : null),
});

export const JOBS: JobDef[] = [
  {
    id: 'weekly-report',
    title: 'Weekly SEO report',
    schedule: 'Every Monday 04:00 Pakistan time',
    current: (now) => {
      const due = weeklyDue(now);
      return { key: `week-${ymd(due)}`, due };
    },
    next: (now) => weeklyDue(now) + 7 * DAY,
  },
  {
    id: 'monthly-report',
    title: 'Monthly SEO report',
    schedule: '1st of every month 04:30 Pakistan time',
    current: (now) => {
      const due = monthlyDue(now);
      return { key: `month-${ymd(due).slice(0, 7)}`, due };
    },
    next: (now) => {
      const p = pkDate(monthlyDue(now));
      return pkTime(p.getUTCFullYear(), p.getUTCMonth() + 1, 1, 4, 30);
    },
  },
  once('review-30', '30-day SEO review', pkTime(2027, 0, 13, 10)),
  once('review-90', '90-day SEO review', pkTime(2027, 2, 14, 10)),
];

export function registerSeoJobs(app: express.Express, d: Deps) {
  const { adminDb, requireAdmin } = d;
  const jobsCol = adminDb.collection('seo_jobs');
  const reportsCol = adminDb.collection('seo_reports');
  const audit = (action: string, details: string) => {
    const id = `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    adminDb
      .collection('audit_logs')
      .doc(id)
      .set({ id, actorUid: 'system', actorName: 'SEO schedule', action, resource: 'SEO', details: details.slice(0, 480), createdAt: new Date().toISOString() })
      .catch(() => {});
  };

  // ---------------------------------------------------------------- the report (saved data only)
  const buildReport = async (job: JobDef, key: string, by: string) => {
    const read = async (col: string, id: string) => ((await adminDb.collection(col).doc(id).get().catch(() => null))?.data() as any) || null;
    const [gsc, mc, settings, auditSnap, earliest] = await Promise.all([
      read('seo_google', 'gsc'),
      read('seo_google', 'merchant'),
      read('seo_settings', 'main'),
      adminDb.collection('seo_audits').orderBy('day', 'desc').limit(1).get().catch(() => null),
      reportsCol.orderBy('createdAt', 'asc').limit(1).get().catch(() => null),
    ]);
    const a: any = auditSnap?.docs[0]?.data() || null;
    const first: any = earliest?.docs[0]?.data() || null;
    const search = gsc?.connected
      ? {
          range: gsc.range,
          totals: gsc.totals,
          previous: gsc.previous,
          topQueries: (gsc.topQueries || []).slice(0, 10),
          topPages: (gsc.topPages || []).slice(0, 10),
          sitemaps: (gsc.sitemaps || []).map((s: any) => ({ path: s.path, submitted: s.submitted, errors: s.errors, lastDownloaded: s.lastDownloaded })),
          readAt: gsc.fetchedAt,
          error: gsc.error || '',
        }
      : { notConnected: gsc?.error || 'Search Console has not been read yet.' };
    const merchant = mc?.connected
      ? {
          counts: mc.counts,
          storeProductsInFeed: mc.storeProductsInFeed,
          topIssues: (mc.issues || []).slice(0, 10),
          mismatchCount: mc.mismatchCount || 0,
          accountIssues: mc.accountIssues || [],
          readAt: mc.fetchedAt,
          error: mc.error || '',
        }
      : { notConnected: mc?.error || 'Merchant Center has not been read yet.' };
    const site = a
      ? {
          checkedOn: a.day,
          liveProducts: a.liveProducts,
          sitemapUrls: a.sitemapUrls,
          robotsOk: a.robotsOk,
          pagesNot200: (a.non200 || []).length,
          noindexPages: (a.noindex || []).length,
          canonicalProblems: (a.canonicalProblems || []).length,
          invalidStructuredData: (a.invalidStructuredData || []).length,
          productsNotInSitemap: (a.productsNotInSitemap || []).length,
          duplicateTitles: (a.duplicateTitles || []).length,
          averageProductScore: a.avgScore,
          productsUnder60: a.productsUnder60,
          singlePicture: a.singleImage,
          notInGoogleFeed: a.notInGoogleFeed,
        }
      : { notChecked: 'No daily technical check saved yet.' };
    const report: any = {
      id: `${job.id}-${key}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
      job: job.id,
      title: job.title,
      period: key,
      createdAt: new Date().toISOString(),
      by,
      liveProducts: d.liveCount(),
      search,
      merchant,
      site,
      automation: {
        lastDailyRun: settings?.lastAutoRun || '',
        lastFill: settings?.lastAutoFill || '',
        lastError: settings?.lastAutoError || '',
        indexNow: d.indexNow(),
      },
    };
    // the reviews compare with the first saved report (the starting point)
    if (job.id.startsWith('review-') && first) {
      report.comparedWith = { report: first.id, createdAt: first.createdAt, search: first.search?.totals || null, merchant: first.merchant?.counts || null, liveProducts: first.liveProducts };
    }
    // fields an older saved check does not have are left out (Firestore refuses undefined values)
    const clean = JSON.parse(JSON.stringify(report));
    await reportsCol.doc(clean.id).set(clean);
    return clean;
  };

  // ---------------------------------------------------------------- running one job
  // Done for its period (kept here so that every ten minutes does not ask the database the same again)
  const finished = new Map<string, string>();
  const tryRun = async (job: JobDef, now = Date.now()) => {
    const p = job.current(now);
    if (!p || finished.get(job.id) === p.key) return;
    const ref = jobsCol.doc(job.id);
    // lease: only one run of a job at a time (also across a restart in the middle of a run)
    const got = await adminDb
      .runTransaction(async (tx) => {
        const s: any = (await tx.get(ref)).data() || {};
        if (s.doneKey === p.key) {
          finished.set(job.id, p.key);
          return false;
        }
        const tries = s.key === p.key ? Number(s.tries) || 0 : 0;
        if (tries >= MAX_TRIES) return false;
        if ((Date.parse(s.leaseUntil || '') || 0) > now) return false;
        if (s.key === p.key && (Date.parse(s.retryAfter || '') || 0) > now) return false;
        tx.set(ref, { id: job.id, key: p.key, tries: tries + 1, leaseUntil: new Date(now + LEASE).toISOString(), startedAt: new Date(now).toISOString() }, { merge: true });
        return true;
      })
      .catch(() => false);
    if (!got) return;
    const late = now - p.due > 30 * MIN;
    try {
      const r = await buildReport(job, p.key, late ? 'automatic (catch-up after the server was off)' : 'automatic');
      await ref.set({ doneKey: p.key, lastRunAt: r.createdAt, lastOk: true, lastError: '', lastReport: r.id, leaseUntil: '', retryAfter: '' }, { merge: true });
      audit('SEO_SCHEDULE_RUN', `${job.title} (${p.key}) saved as ${r.id}${late ? ' — caught up' : ''}`);
      console.log(`[seo-jobs] ${job.title} ${p.key} done`);
    } catch (err: any) {
      const s: any = (await ref.get().catch(() => null))?.data() || {};
      const tries = Number(s.tries) || 1;
      const msg = String(err?.message || err).slice(0, 300);
      await ref.set({ lastOk: false, lastError: `${new Date().toISOString()} · ${msg}`, leaseUntil: '', retryAfter: new Date(Date.now() + tries * 30 * MIN).toISOString() }, { merge: true }).catch(() => {});
      audit('SEO_SCHEDULE_FAILED', `${job.title} (${p.key}) try ${tries}/${MAX_TRIES}: ${msg}`);
      console.warn(`[seo-jobs] ${job.title} failed (try ${tries}):`, msg);
    }
  };
  let ticking = false;
  const tick = async () => {
    if (ticking || jobsMustWait() || !fnOn('auto.seoReports')) return;
    ticking = true;
    try {
      for (const job of JOBS) await tryRun(job);
    } finally {
      ticking = false;
    }
  };
  // first look 6 minutes after start (after the daily catch-up), then every 10 minutes
  setTimeout(() => tick().catch(() => {}), 6 * MIN).unref?.();
  setInterval(() => tick().catch(() => {}), 10 * MIN).unref?.();

  // ---------------------------------------------------------------- admin routes
  app.get('/api/admin/seo/jobs', requireAdmin, async (_req, res) => {
    try {
      const now = Date.now();
      const snap = await jobsCol.get();
      const state = new Map(snap.docs.map((x) => [x.id, x.data() as any]));
      const jobs = JOBS.map((j) => {
        const s = state.get(j.id) || {};
        const p = j.current(now);
        const waiting = p && s.doneKey !== p.key;
        return {
          id: j.id,
          title: j.title,
          schedule: j.schedule,
          lastRunAt: s.lastRunAt || '',
          lastOk: s.lastOk !== false,
          lastError: s.lastError || '',
          lastReport: s.lastReport || '',
          tries: s.key === p?.key ? Number(s.tries) || 0 : 0,
          next: waiting ? 'due now (runs within 10 minutes)' : j.next(now) ? new Date(j.next(now)!).toISOString() : 'done',
        };
      });
      const reports = (await reportsCol.orderBy('createdAt', 'desc').limit(20).get()).docs.map((x) => {
        const r: any = x.data();
        return { id: x.id, title: r.title, period: r.period, createdAt: r.createdAt, by: r.by };
      });
      // the jobs that run elsewhere in the server, with their last saved run
      const read = async (col: string, id: string) => ((await adminDb.collection(col).doc(id).get().catch(() => null))?.data() as any) || {};
      const [st, g, m] = await Promise.all([read('seo_settings', 'main'), read('seo_google', 'gsc'), read('seo_google', 'merchant')]);
      const ix = d.indexNow();
      const builtIn = [
        { title: 'Daily technical check + SEO for new products', schedule: 'Every day about 03:00 (a missed day runs 5 minutes after a restart)', lastRunAt: st.lastAutoRun || '', lastError: st.lastAutoError || '' },
        { title: 'Search Console data', schedule: 'Once a day', lastRunAt: g.fetchedAt || '', lastError: g.error || '' },
        { title: 'Merchant Center data', schedule: 'Every 6 hours', lastRunAt: m.fetchedAt || '', lastError: m.error || '' },
        { title: 'IndexNow (Bing, Yandex): changed products', schedule: 'Every 30 minutes (changes while the server was off are sent after a start)', lastRunAt: ix.lastAt || '', lastError: ix.lastStatus === 'failed' ? 'last report failed; tried again (at most 3 times)' : '' },
        { title: 'Sitemap and product feed', schedule: 'Built from the live catalog on every request', lastRunAt: 'always current', lastError: '' },
      ];
      res.json({ success: true, timezone: 'Asia/Karachi (UTC+5)', jobs, builtIn, reports });
    } catch (err: any) {
      console.error('[seo-jobs] list failed:', err);
      res.status(503).json({ error: 'Could not read the schedules.' });
    }
  });
  app.get('/api/admin/seo/reports/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').slice(0, 120);
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'Bad report id.' });
    const r = await reportsCol.doc(id).get().catch(() => null);
    if (!r?.exists) return res.status(404).json({ error: 'Report not found.' });
    res.json({ success: true, report: r.data() });
  });
  // a report now (does not mark the scheduled one as done); at most one every 10 minutes
  let lastManual = 0;
  app.post('/api/admin/seo/jobs/run-report', requireAdmin, async (_req, res) => {
    if (Date.now() - lastManual < 10 * MIN) return res.status(429).json({ error: 'A report was made less than 10 minutes ago.' });
    lastManual = Date.now();
    try {
      const r = await buildReport({ ...JOBS[0], id: 'manual-report', title: 'SEO report (made by hand)' }, ymd(Date.now()) + '-' + Date.now().toString(36), 'admin');
      res.json({ success: true, report: { id: r.id, title: r.title, period: r.period, createdAt: r.createdAt, by: r.by } });
    } catch (err: any) {
      res.status(503).json({ error: String(err?.message || err).slice(0, 200) });
    }
  });

  return { tick, buildReport };
}
