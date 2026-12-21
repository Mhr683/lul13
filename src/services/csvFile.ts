// CSV files made in the browser (Excel, Google Sheets).

type Cell = string | number | null | undefined;

/** One cell. Text that a spreadsheet would run as a formula (a product or city called "=1+1") stays text. */
export const csvCell = (v: Cell): string => {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v ?? '').replace(/\r\n?/g, '\n');
  if (/^\s*[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const csvText = (rows: Cell[][]): string => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

/** Saves the rows as a file (with the mark that makes Excel read Urdu and other letters correctly) */
export function downloadCsv(name: string, rows: Cell[][]): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csvText(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
