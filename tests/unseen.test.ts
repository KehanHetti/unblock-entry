import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { parseWorkbook, REGISTER } from '@/import/workbook';
import { buildView } from '@/domain/rules';

// A register unrelated to the sample: other names and ids, shuffled columns, typed dates, other settings.
const d = (s: string) => new Date(`${s}T00:00:00Z`);
type Row = { id: string; who: string; project: string; due: string | Date | null; sent?: number; last?: Date; status?: string; blocking?: string };
async function workbook(rows: Row[], gap = 10, after = 3) {
  const wb = new ExcelJS.Workbook();
  const headers = [...REGISTER].reverse();
  const reg = wb.addWorksheet('Register');
  reg.addRow(headers);
  for (const r of rows) {
    const cells: Record<string, unknown> = { 'Item ID': r.id, Project: r.project, Item: 'Plan “révisé” – phase 2', 'Owed by': r.who, 'Requested by': 'Íris Vale', 'Date due': r.due, Status: r.status ?? 'Open', 'Reminders sent': r.sent ?? 0, 'Last reminder': r.last ?? null, Blocking: r.blocking ?? null };
    reg.addRow(headers.map((h) => cells[h] ?? null));
  }
  const con = wb.addWorksheet('Contacts');
  con.addRow(['Name', 'Organisation', 'Party type', 'Email', 'Escalation contact', 'Escalation email']);
  for (const who of new Set(rows.map((r) => r.who))) con.addRow([who, 'Org', 'Agency', `p${who.length}@y.example`, who.startsWith('No') ? null : 'Lead', who.startsWith('No') ? null : 'lead@y.example']);
  wb.addWorksheet('Settings').addRows([['Setting', 'Value'], ['Today', d('2027-03-15')], ['Days between reminders', gap], ['Reminders before escalation', after], ['Heads-up window (days)', 5]]);
  return buildView((await parseWorkbook(Buffer.from(await wb.xlsx.writeBuffer()))).state);
}

describe('an unfamiliar register', () => {
  const rows: Row[] = [
    { id: 'QL/22-a', who: 'Zoë Okoye', project: 'Quarry Lane', due: '2027-03-01', blocking: 'Shell' },
    { id: 'HB.104', who: 'Zoë Okoye', project: 'Harbour', due: d('2027-02-01'), sent: 3, last: d('2027-03-01') },
    { id: '7', who: 'No Boss', project: 'Harbour', due: d('2027-02-10'), sent: 3, last: d('2027-03-01') },
    { id: 'W1', who: 'Waits', project: 'Mill', due: d('2027-03-01'), sent: 1, last: d('2027-03-10') },
    { id: 'T1', who: 'Today', project: 'Mill', due: d('2027-03-15') },
    { id: 'R1', who: 'Done', project: 'Mill', due: d('2027-01-01'), status: 'Received' },
    { id: 'N1', who: 'Blank', project: 'Mill', due: null },
  ];
  it('works out every outcome from the file', async () => {
    const v = await workbook(rows);
    expect(v.counts).toMatchObject({ total: 7, overdue: 4, waiting: 1, escalations: 2 });
    const z = v.groups.find((g) => g.contact === 'Zoë Okoye')!;
    expect(z).toMatchObject({ stage: 'escalate', cc: 'lead@y.example', itemIds: ['HB.104', 'QL/22-a'] });
    expect(v.groups.find((g) => g.contact === 'No Boss')).toMatchObject({ stage: 'escalate', cc: null, escalationPending: true });
    expect(v.groups.some((g) => ['Waits', 'Today', 'Done', 'Blank'].includes(g.contact))).toBe(false);
  });
  it('follows the settings in the file', async () => {
    const v = await workbook(rows, 3, 5);
    expect(v.counts).toMatchObject({ waiting: 0, escalations: 0 });
  });
  it('handles nothing overdue and 5,000 rows', async () => {
    expect((await workbook([{ id: 'a', who: 'A', project: 'P', due: d('2027-04-01') }])).groups).toEqual([]);
    const many = Array.from({ length: 5000 }, (_, i) => ({ id: `X-${i}`, who: `P${i % 200}`, project: `J${i % 40}`, due: d('2027-02-01') }));
    const t = performance.now();
    expect((await workbook(many)).counts.overdue).toBe(5000);
    console.log(`5,000 rows written, imported and computed in ${Math.round(performance.now() - t)} ms`);
  }, 60_000);
});
