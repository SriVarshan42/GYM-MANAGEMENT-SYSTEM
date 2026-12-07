/** Date helpers. Everything is plain "YYYY-MM-DD" strings in the user's LOCAL
 *  time zone. (`new Date().toISOString()` is UTC, which returns *yesterday*
 *  in India between 00:00 and 05:30, exactly when gyms open.) */

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** Parse "YYYY-MM-DD" as a LOCAL date (no UTC shift). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Add whole months, clamping to the end of the month:
 *  31 Jan + 1 month = 28/29 Feb (the naive setMonth() gives 3 March). */
export function addMonthsISO(iso: string, months: number): string {
  const start = parseISODate(iso);
  const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(start.getDate(), lastDay));
  return toISODate(target);
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function formatLongDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
