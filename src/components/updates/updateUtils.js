/* Shared helpers for the Daily updates page: dates, status labels and CSV export. */

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const shift = (days, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() + days); return ymd(d); };
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const shortDay = (s) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const longDay = (s) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
export const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export const dateTimeOf = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function dayLabel(s) {
  if (s === shift(0)) return `Today, ${longDay(s)}`;
  if (s === shift(-1)) return `Yesterday, ${longDay(s)}`;
  return longDay(s);
}

export const STATUS = {
  DONE: { label: 'Done', chip: 'bg-emerald-500/10 text-emerald-700' },
  IN_PROGRESS: { label: 'In progress', chip: 'bg-amber-500/10 text-amber-700' },
  BLOCKED: { label: 'Blocked', chip: 'bg-red-500/10 text-red-600' },
};
export const STATUS_OPTIONS = Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }));

/** The date range of a report filter, ending today. Weeks start on Monday. */
export function rangeOf(key) {
  const today = new Date();
  const to = ymd(today);
  if (key === 'today') return { from: to, to };
  if (key === 'week') return { from: shift(-((today.getDay() + 6) % 7), today), to };
  if (key === '30d') return { from: shift(-29), to };
  return { from: shift(-6), to };
}

/** Downloads the updates as a spreadsheet file, one row per piece of work. */
export function exportCsv(updates, name = 'daily-updates') {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ['Date', 'Person', 'Role', 'Work', 'Status', 'Next', 'Blockers', 'Reviewed by', 'Review remark'];
  const rows = [];
  for (const u of updates) {
    for (const i of u.items) {
      rows.push([u.date, u.person.name, u.person.role, i.title, STATUS[i.status].label, u.plan, u.blockers, u.review?.by.name || '', u.review?.note || '']);
    }
  }
  const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** '17:00' -> '5:00 PM'. */
export const fmtTime = (hhmm) => { const h = Number(hhmm.slice(0, 2)); return `${h % 12 || 12}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`; };
