import { describe, expect, it } from 'vitest';
import { applyChanges } from '@/domain/impact';
import { headsUpNote, weeklySummary } from '@/domain/reports';
import { buildView } from '@/domain/rules';
import { exportWorkbook } from '@/import/export';
import { parseWorkbook } from '@/import/workbook';
import { fixtureWorkbook } from './fixture';

const load = async () => (await parseWorkbook(await fixtureWorkbook())).state;

describe('saving the updated list', () => {
  it('writes a workbook that loads back with the same rules applied', async () => {
    const after = applyChanges(await load(), [{ type: 'receive', itemId: 'T-01' }]);
    const back = (await parseWorkbook(await exportWorkbook(after))).state;
    expect(back.items.find((i) => i.id === 'T-01')).toMatchObject({ status: 'Received', received: '2026-12-29', due: '2026-12-07' });
    expect(buildView(back).counts).toEqual(buildView(after).counts);
    expect(back.settings).toEqual(after.settings);
  });
  it('never writes a cell that a spreadsheet would run as a formula', async () => {
    const s = await load();
    s.items[0].notes = '=HYPERLINK("http://x","y")';
    const back = (await parseWorkbook(await exportWorkbook(s))).state;
    expect(back.items[0].notes).toBe('\'=HYPERLINK("http://x","y")');
  });
});

describe('weekly project summary', () => {
  it('states what is overdue, what is held up, what arrived and what is next', async () => {
    const s = applyChanges(await load(), [{ type: 'receive', itemId: 'T-02' }]);
    const text = weeklySummary(s, buildView(s), 'Project One');
    expect(text).toContain('Project One, week to December 29, 2026');
    expect(text).toMatch(/Overdue: \d+ of \d+ open/);
    expect(text).toContain('Site plan: waiting on T-01 Deliverable T-01 (Ann Multi)');
    expect(text).toContain('Received in the last 7 days: T-02 Deliverable T-02');
    expect(text).toContain('Due in the next 7 days: T-07 Deliverable T-07');
  });
});

describe('heads-up note', () => {
  it('lists only items due soon and names no deadline of its own', async () => {
    const s = await load();
    const note = headsUpNote(buildView(s), 'Ed Today')!;
    expect(note).toContain('Deliverable T-07');
    expect(note).toContain('December 29, 2026');
    expect(note).not.toContain('T-12');
    expect(headsUpNote(buildView(s), 'Bo Nocc')).toBeNull();
  });
});
