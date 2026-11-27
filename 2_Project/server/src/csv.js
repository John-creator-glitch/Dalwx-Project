import { staffName } from './constants.js';
import { openFollowUps } from './store/query.js';

// CSV injection: spreadsheets run cells that start with = + - @ (or tab/CR). Neutralise with a leading apostrophe.
export function csvCell(value) {
  let v = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const COLUMNS = [
  ['Lead ID', (l) => l.id], ['Received (UTC)', (l) => l.createdAt], ['Type', (l) => l.type], ['Name', (l) => l.name],
  ['Email', (l) => l.email], ['Phone', (l) => l.phone], ['Company', (l) => l.company], ['Country', (l) => l.country],
  ['Product', (l) => l.productInterest], ['Quantity', (l) => l.quantity], ['Source', (l) => l.source], ['Status', (l) => l.status],
  ['Assigned to', (l) => staffName(l.assignee)], ['Marketing consent', (l) => (l.consent?.marketing ? 'yes' : 'no')],
  ['Next follow-up', (l) => openFollowUps(l).map((x) => x.dueAt).sort()[0]], ['Message', (l) => l.message],
];

export function leadsToCsv(leads) {
  const rows = [COLUMNS.map(([h]) => h), ...leads.map((l) => COLUMNS.map(([, f]) => f(l)))];
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`; // BOM so Excel reads UTF-8
}
