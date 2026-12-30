import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWorkbook } from '@/import/workbook';
import { buildView } from '@/domain/rules';
import { applyChanges, impact } from '@/domain/impact';
import { fixtureWorkbook } from './fixture';

const load = async (buf?: Buffer) => (await parseWorkbook(buf ?? (await fixtureWorkbook()))).state;
const group = (v: ReturnType<typeof buildView>, name: string) => v.groups.find((g) => g.contact === name);

describe('workbook import', () => {
  it('reads settings, contacts and items with calendar dates', async () => {
    const s = await load();
    expect(s.settings).toEqual({ today: '2026-12-29', gapDays: 7, escalateAfter: 2, headsUpDays: 3 });
    expect(s.items).toHaveLength(13);
    expect(s.items[0]).toMatchObject({ id: 'T-01', due: '2026-12-07', row: 2, sent: 2, requestedBy: 'Pat Lead' });
  });
  it('finds columns by header name, not position', async () => {
    const s = await load(await fixtureWorkbook((wb) => wb.getWorksheet('Register')!.spliceColumns(1, 0, ['Extra'])));
    expect(s.items[0]).toMatchObject({ id: 'T-01', due: '2026-12-07' });
  });
  it('names a missing sheet or column', async () => {
    await expect(load(await fixtureWorkbook((wb) => wb.removeWorksheet('Contacts')))).rejects.toThrow(/Contacts/);
    await expect(load(await fixtureWorkbook((wb) => { wb.getWorksheet('Register')!.getCell('K1').value = 'When'; }))).rejects.toThrow(/Date due/);
  });
  it('flags an unreadable date with its row instead of guessing', async () => {
    const r = await parseWorkbook(await fixtureWorkbook((wb) => { wb.getWorksheet('Register')!.getCell('K2').value = 'next week'; }));
    expect(r.state.items[0].due).toBeNull();
    expect(r.issues).toContainEqual(expect.objectContaining({ sheet: 'Register', row: 2 }));
  });
  it('keeps the first of a duplicated item ID and reports the other', async () => {
    const r = await parseWorkbook(await fixtureWorkbook((wb) => { wb.getWorksheet('Register')!.getCell('A3').value = 'T-01'; }));
    expect(r.state.items.filter((i) => i.id === 'T-01')).toHaveLength(1);
    expect(r.issues.map((i) => i.message).join()).toMatch(/duplicate/i);
  });
});

describe('reminder rules', () => {
  it('counts overdue: open and due before today only', async () => {
    const v = buildView(await load());
    expect(v.counts).toMatchObject({ total: 13, open: 11, received: 1, cancelled: 1, overdue: 9, waiting: 1, noDueDate: 1 });
    expect(v.items.find((i) => i.id === 'T-07')!.overdue).toBe(false);
  });
  it('writes one draft per person at the highest stage', async () => {
    const v = buildView(await load());
    expect(group(v, 'Ann Multi')).toMatchObject({ stage: 'escalate', itemIds: ['T-01', 'T-02', 'T-03'], cc: 'rae.boss@x.example', escalationPending: false });
    expect(group(v, 'Di Seven')!.stage).toBe('firm'); // exactly seven days
    expect(group(v, 'Cy Wait')).toBeUndefined();
  });
  it('suggests the requester of the highest stage item and asks to confirm when there are two', async () => {
    const v = buildView(await load());
    expect(group(v, 'Ann Multi')).toMatchObject({ suggestedSender: 'Pat Lead', requesters: ['Pat Lead', 'Sam Second'] });
  });
  it('marks escalation pending without inventing a CC', async () => {
    expect(group(buildView(await load()), 'Bo Nocc')).toMatchObject({ stage: 'escalate', cc: null, escalationPending: true });
  });
  it('holds bad rows without dropping the person', async () => {
    const v = buildView(await load());
    expect(group(v, 'Gil Backwards')!.itemIds).toEqual(['T-11']);
    expect(group(v, 'Fy Nomail')).toBeUndefined();
    expect(v.exceptions.map((e) => `${e.kind}:${e.itemId ?? e.contact}`)).toEqual(
      expect.arrayContaining(['no-email:T-09', 'no-due-date:T-08', 'date-order:T-10', 'no-escalation:Bo Nocc']));
  });
  it('follows the settings', async () => {
    const s = await load();
    const v = buildView({ ...s, settings: { ...s.settings, gapDays: 10 } });
    expect(group(v, 'Di Seven')).toBeUndefined();
    expect(v.counts.waiting).toBeGreaterThan(1);
    const w = buildView({ ...s, settings: { ...s.settings, escalateAfter: 3 } });
    expect(group(w, 'Ann Multi')!.stage).toBe('firm');
  });
  it('groups open requirements by project and Blocking text', async () => {
    const m = buildView(await load()).milestones.find((m) => m.name === 'Site plan')!;
    expect(m).toMatchObject({ project: 'Project One', open: ['T-01', 'T-02'], received: [] });
  });
});

describe('impact preview', () => {
  it('shows what a receipt changes and leaves the original untouched', async () => {
    const s = await load();
    const after = applyChanges(s, [{ type: 'receive', itemId: 'T-01' }]);
    expect(s.items[0].status).toBe('Open');
    const rows = Object.fromEntries(impact(s, after, 'Ann Multi', ['T-01']).map((r) => [r.label, [r.before, r.after]]));
    expect(rows['Overdue items']).toEqual(['9', '8']);
    expect(rows['Ann Multi: stage']).toEqual(['Escalate', 'Firm']);
    expect(rows['Ann Multi: copied']).toEqual(['rae.boss@x.example', 'Nobody']);
    expect(rows['Project One: Site plan']).toEqual(['2 open', '1 open']);
  });
  it('records a promise without moving the original due date', async () => {
    const s = await load();
    const after = applyChanges(s, [{ type: 'commit', itemId: 'T-01', date: '2027-01-06', quote: 'Jan 6', expression: 'Jan 6', kind: 'confirmed' }]);
    expect(after.items[0].due).toBe('2026-12-07');
    expect(after.commitments).toContainEqual(expect.objectContaining({ itemId: 'T-01', date: '2027-01-06' }));
  });
});

const REAL = 'references/Project 1/Project 1 sample data.xlsx';
describe.skipIf(!existsSync(REAL))('supplied workbook (local only)', () => {
  it('matches the expected totals', async () => {
    const s = await load(readFileSync(REAL));
    const v = buildView(s);
    expect(v.counts).toMatchObject({ total: 42, projects: 5, contacts: 18, open: 34, received: 7, cancelled: 1, overdue: 24, waiting: 4, noDueDate: 1, eligible: 18 });
    expect(v.byProject.map((p) => p.overdue)).toEqual([11, 5, 3, 3, 2]);
    const stages = (g: ReturnType<typeof buildView>['groups']) => ['friendly', 'firm', 'escalate'].map((x) => g.filter((i) => i.stage === x).length);
    expect(stages(v.groups)).toEqual([3, 6, 4]);
    const ten = buildView({ ...s, settings: { ...s.settings, gapDays: 10 } });
    expect([ten.counts.waiting, ten.groups.length, ...stages(ten.groups)]).toEqual([8, 9, 3, 3, 3]);
  });
});

describe('review regressions', () => {
  it('holds an item whose last reminder date is missing instead of assuming the gap has passed', async () => {
    const s = await load();
    const v = buildView({ ...s, items: s.items.map((i) => (i.id === 'T-06' ? { ...i, lastReminder: null } : i)) });
    expect(group(v, 'Di Seven')).toBeUndefined();
    expect(v.exceptions).toContainEqual(expect.objectContaining({ kind: 'no-last-reminder', itemId: 'T-06' }));
  });
});

describe.skipIf(!existsSync(REAL))('the two near-identical replies (local only)', () => {
  it('same counts, opposite escalation outcome once the manager confirms', async () => {
    const s = await load(readFileSync(REAL));
    const after = (itemId: string) => {
      const v = buildView(applyChanges(s, [{ type: 'receive', itemId }]));
      const g = group(v, 'Avery Stone')!;
      return [v.counts.overdue, g.itemIds.length, v.milestones.find((m) => m.name === 'Site plan resubmission')!.open.length, g.stage, g.ccName];
    };
    expect(after('OI-001')).toEqual([23, 3, 3, 'firm', null]);
    expect(after('OI-002')).toEqual([23, 3, 3, 'escalate', 'Renee Okafor']);
  });
});
