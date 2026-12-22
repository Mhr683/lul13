// One backup of the database every day by itself, also when no new version of the store comes out. The work is done by
// scripts/firestore-backup.ts in a program of its own: it looks first whether the day has room (server/dbBudget.ts), reads the
// file back and keeps the last 7. A backup made before a release counts too: then there is no second one that day.
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { backupNoteFile, jobsMustWait } from './dbBudget';

const HOUR = 60 * 60_000;
/** A little less than a day, so that the hour does not move on every time */
const EVERY = 22 * HOUR;
const TELL_AFTER = 3 * 24 * HOUR;
const MOST_MS = 10 * 60_000;

/** The last backup that was finished and read back; at = 0: none yet */
export function lastBackup(): { at: number; documents: number } {
  try {
    const x = JSON.parse(fs.readFileSync(backupNoteFile(), 'utf-8')).last;
    return { at: Number(x?.at) || 0, documents: Number(x?.documents) || 0 };
  } catch {
    return { at: 0, documents: 0 };
  }
}

/** For Admin → Integrations */
export function lastBackupLine(last = lastBackup()) {
  if (!last.at) return 'Last backup: none noted yet';
  const when = new Date(last.at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  return `Last backup: ${when} (${last.documents.toLocaleString('en-US')} documents)`;
}

/** Runs the script; '' = done, otherwise its last words */
function runBackup(): Promise<string> {
  return new Promise((done) => {
    // Next to the database's note: on this computer anokha-runtime\backups\firestore
    const dir = path.join(path.dirname(backupNoteFile()), 'firestore');
    const child = spawn(process.execPath, ['--dns-result-order=ipv4first', '--import', 'tsx', 'scripts/firestore-backup.ts', 'backup', dir], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let said = '';
    const hear = (x: Buffer) => (said = (said + x).slice(-2000));
    child.stdout.on('data', hear);
    child.stderr.on('data', hear);
    const late = setTimeout(() => child.kill(), MOST_MS);
    child.on('error', (err) => {
      clearTimeout(late);
      done(err.message);
    });
    child.on('close', (code) => {
      clearTimeout(late);
      done(code === 0 ? '' : said.trim().split('\n').pop()?.slice(0, 300) || `ended with ${code}`);
    });
    try {
      // The store goes first
      if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      /* it runs at the usual priority */
    }
  });
}

export function watchBackups(d: { tellOwner: (subject: string, lines: string[]) => Promise<unknown>; run?: () => Promise<string>; now?: () => number }) {
  const now = d.now || Date.now;
  const begun = now();
  let running = false;
  let toldAt = 0;
  const look = async () => {
    if (running || now() - lastBackup().at < EVERY) return;
    let why = 'the free database use of the day was needed for the store';
    if (!jobsMustWait()) {
      running = true;
      why = await (d.run || runBackup)().catch((err) => String(err?.message || err));
      running = false;
      if (!why) return console.log(`[backup] made by itself. ${lastBackupLine()}`);
      console.warn('[backup] not made, again in an hour:', why);
    }
    // Counted from the start of the store when no backup was ever noted
    if (now() - (lastBackup().at || begun) < TELL_AFTER || now() - toldAt < 24 * HOUR) return;
    toldAt = now();
    await d
      .tellOwner('Store database: no backup for three days', [
        `${lastBackupLine()}. The store makes one every day by itself, but the last tries did not work: ${why}`,
        'The store itself works. Tell Claude about this e-mail.',
      ])
      .catch((err) => console.warn('[backup] e-mail to the owner:', err?.message));
  };
  setTimeout(() => void look(), 10 * 60_000).unref?.();
  setInterval(() => void look(), HOUR).unref?.();
}