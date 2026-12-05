const dtf = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const dttf = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const fmtDate = (v) => (v ? dtf.format(new Date(v)) : '—');
export const fmtDateTime = (v) => (v ? dttf.format(new Date(v)) : '—');
export const lpa = (v) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} LPA`);
export const num = (v, d = 0) => (v == null ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
export const pct = (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`);
export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
export const title = (s = '') => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function timeAgo(v) {
  if (!v) return '';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(v);
}

export function daysLeft(v) {
  const d = Math.ceil((new Date(v).getTime() - Date.now()) / 86400000);
  if (d < 0) return 'closed';
  if (d === 0) return 'today';
  return `${d} day${d === 1 ? '' : 's'} left`;
}

const palette = ['#3346b8', '#e8902a', '#1d8a5a', '#b4416a', '#2a8fa3', '#7a5bc7', '#5b6170'];
export const colorFor = (s = '') => palette[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
export const CHART = palette;
