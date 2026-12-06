// Admin route permission check (run in CI and before every deploy).
//
// Lists every staff-guarded API route, the Admin section (area) it belongs to and which roles may use it,
// and FAILS when:
//   - an /api/admin/... route has no staff guard at all, or
//   - a route's area is not a section any role can be given (typo in adminRoles.ts).
// Routes without an area are allowed only for the full-access roles (owner / admin): the server refuses
// every limited role there ("deny by default"), so they are listed but are not an error.
//
// Usage: node scripts/check-admin-routes.mjs [--md]   (--md prints the permission matrix as a Markdown table)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rolesSrc = fs.readFileSync(path.join(repo, 'src/services/adminRoles.ts'), 'utf8');

const areaBlock = rolesSrc.slice(rolesSrc.indexOf('API_AREAS'));
const areas = [...areaBlock.matchAll(/\[\/(.+?)\/, '(\w+)'\]/g)].map((m) => [new RegExp(m[1]), m[2]]);
const roleTabs = {};
const tabsBlock = rolesSrc.slice(rolesSrc.indexOf('const ROLE_TABS'), rolesSrc.indexOf('};', rolesSrc.indexOf('const ROLE_TABS')));
for (const m of tabsBlock.matchAll(/^\s+([A-Z_]+): (?:'ALL'|\[([^\]]*)\])/gm)) {
  roleTabs[m[1]] = m[2] === undefined ? 'ALL' : [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]);
}
const roles = Object.keys(roleTabs);
const tabType = rolesSrc.slice(rolesSrc.indexOf('export type AdminTab'), rolesSrc.indexOf(';', rolesSrc.indexOf('export type AdminTab')));
const knownTabs = new Set([...tabType.matchAll(/'(\w+)'/g)].map((m) => m[1]));
if (!knownTabs.size || !roles.length) {
  console.error('ADMIN ROUTE CHECK FAILED: could not read the sections / roles from src/services/adminRoles.ts');
  process.exit(1);
}

const files = ['server.ts', ...fs.readdirSync(path.join(repo, 'server')).filter((f) => f.endsWith('.ts')).map((f) => 'server/' + f)];
const prefixGuards = [];
const rows = [];
const problems = [];
for (const f of files) {
  const t = fs.readFileSync(path.join(repo, f), 'utf8');
  for (const m of t.matchAll(/app\.use\(\s*['"`](\/api[^'"`]*)['"`]\s*,\s*(?:d\.)?(requireAdmin|requireSuperAdmin)\s*\)/g)) prefixGuards.push([m[1], m[2]]);
}
for (const f of files) {
  const t = fs.readFileSync(path.join(repo, f), 'utf8');
  for (const m of t.matchAll(/app\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]+)['"`]\s*,([\s\S]{0,400}?)(async\s*\(|\(\s*_?req|function\b)/g)) {
    const p = m[2];
    const guardText = m[3];
    let guard = '';
    if (/requireSuperAdmin/.test(guardText)) guard = 'owner only';
    else if (/requireFullAdmin/.test(guardText)) guard = 'owner + admin';
    else if (/requireAdminOrSeller/.test(guardText)) guard = 'staff or seller';
    else if (/requireAdmin/.test(guardText)) guard = 'staff';
    else {
      const pg = prefixGuards.find(([pre]) => p === pre || p.startsWith(pre + '/'));
      if (pg) guard = pg[1] === 'requireSuperAdmin' ? 'owner only' : 'staff';
    }
    const line = t.slice(0, m.index).split('\n').length;
    if (!guard) {
      if (p.startsWith('/api/admin')) problems.push(`${m[1].toUpperCase()} ${p} (${f}:${line}) has no staff guard`);
      continue;
    }
    const area = areas.find(([re]) => re.test(p))?.[1] || null;
    if (area && !knownTabs.has(area)) problems.push(`${p}: unknown section "${area}"`);
    const allowed = roles.filter((r) => {
      if (guard === 'owner only') return r === 'SUPER_ADMIN';
      if (guard === 'owner + admin') return roleTabs[r] === 'ALL';
      if (roleTabs[r] === 'ALL') return true;
      return Boolean(area) && roleTabs[r].includes(area);
    });
    rows.push({ method: m[1].toUpperCase(), path: p, guard, area, allowed, file: `${f}:${line}` });
  }
}
rows.sort((a, b) => (a.path + a.method).localeCompare(b.path + b.method));

if (process.argv.includes('--md')) {
  const short = { SUPER_ADMIN: 'Owner', ADMIN: 'Admin', MANAGER: 'Mgr', PRODUCT_MANAGER: 'Prod Mgr', ORDER_MANAGER: 'Order Mgr' };
  console.log(`| Method | Route | Guard | Section | ${roles.map((r) => short[r] || r).join(' | ')} |`);
  console.log(`|---|---|---|---|${roles.map(() => '---').join('|')}|`);
  for (const r of rows) {
    const sec = r.area || (r.guard === 'staff' || r.guard === 'staff or seller' ? '(none: full access only)' : '-');
    console.log(`| ${r.method} | \`${r.path}\` | ${r.guard} | ${sec} | ${roles.map((x) => (r.allowed.includes(x) ? 'yes' : 'no')).join(' | ')} |`);
  }
} else {
  const unclassified = rows.filter((r) => !r.area && (r.guard === 'staff' || r.guard === 'staff or seller'));
  console.log(`${rows.length} staff routes checked; ${unclassified.length} without a section (owner/admin only, deny by default for other roles).`);
}
if (problems.length) {
  console.error('\nADMIN ROUTE CHECK FAILED:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('Admin route check passed.');
