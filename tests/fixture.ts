import ExcelJS from 'exceljs';

const d = (s: string) => new Date(s + 'T00:00:00Z');
export const REGISTER_HEADERS = ['Item ID', 'Project', 'Item', 'Type', 'Owed by', 'Organisation', 'Party type', 'Email',
  'Requested by', 'Date requested', 'Date due', 'Status', 'Date received', 'Reminders sent', 'Last reminder', 'Priority', 'Blocking', 'Notes'];

type Row = { id: string; who?: string; project?: string; by?: string; requested?: string; due?: string | null; status?: string; sent?: number; last?: string | null; blocking?: string; notes?: string };

export const ROWS: Row[] = [
  { id: 'T-01', who: 'Ann Multi', sent: 2, last: '2026-12-18', due: '2026-12-07', blocking: 'Site plan', notes: 'Promised for Dec 11, then Dec 18' },
  { id: 'T-02', who: 'Ann Multi', sent: 1, last: '2026-12-17', due: '2026-12-15', blocking: 'Site plan', by: 'Pat Lead' },
  { id: 'T-03', who: 'Ann Multi', sent: 0, due: '2026-12-22', project: 'Project Two', by: 'Sam Second' },
  { id: 'T-04', who: 'Bo Nocc', sent: 2, last: '2026-12-15', due: '2026-12-01', blocking: 'Zoning' },
  { id: 'T-05', who: 'Cy Wait', sent: 1, last: '2026-12-27', due: '2026-12-21' },
  { id: 'T-06', who: 'Di Seven', sent: 1, last: '2026-12-22', due: '2026-12-18' },
  { id: 'T-07', who: 'Ed Today', due: '2026-12-29' },
  { id: 'T-08', who: 'Ed Today', due: null },
  { id: 'T-09', who: 'Fy Nomail', due: '2026-12-16' },
  { id: 'T-10', who: 'Gil Backwards', requested: '2026-12-10', due: '2026-12-02' },
  { id: 'T-11', who: 'Gil Backwards', due: '2026-12-19' },
  { id: 'T-12', who: 'Ed Today', due: '2026-12-01', status: 'Received' },
  { id: 'T-13', who: 'Ed Today', due: '2026-12-01', status: 'Cancelled' },
];

export async function fixtureWorkbook(mutate?: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Read first').addRow(['Everything here is made up.']);
  const reg = wb.addWorksheet('Register');
  reg.addRow(REGISTER_HEADERS);
  const email = (n: string) => (n === 'Fy Nomail' ? null : n.toLowerCase().replace(' ', '.') + '@x.example');
  for (const r of ROWS) {
    const who = r.who ?? 'Ann Multi';
    reg.addRow([r.id, r.project ?? 'Project One', `Deliverable ${r.id}`, 'Report', who, 'Org', 'Consultant', email(who),
      r.by ?? 'Pat Lead', d(r.requested ?? '2026-11-01'), r.due === null ? null : d(r.due ?? '2026-12-01'), r.status ?? 'Open',
      r.status === 'Received' ? d('2026-12-02') : null, r.sent ?? 0, r.last ? d(r.last) : null, 'High', r.blocking ?? null, r.notes ?? null]);
  }
  const con = wb.addWorksheet('Contacts');
  con.addRow(['Name', 'Organisation', 'Party type', 'Email', 'Escalation contact', 'Escalation email']);
  for (const n of [...new Set(ROWS.map((r) => r.who ?? 'Ann Multi'))]) {
    const boss = n === 'Bo Nocc' ? [null, null] : ['Rae Boss', 'rae.boss@x.example'];
    con.addRow([n, 'Org', 'Consultant', email(n), ...boss]);
  }
  const set = wb.addWorksheet('Settings');
  set.addRows([['Setting', 'Value', 'What it means'], ['Today', d('2026-12-29'), ''], ['Days between reminders', 7, ''],
    ['Reminders before escalation', 2, ''], ['Heads-up window (days)', 3, '']]);
  mutate?.(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
