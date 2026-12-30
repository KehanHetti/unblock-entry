import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect } from '@/db/client';
import { createStore, type Store } from '@/server/store';
import { AIUnavailable, type Provider } from '@/ai/provider';
import type { DraftFacts } from '@/ai/drafts';
import { fixtureWorkbook } from './fixture';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://unblock:unblock@localhost:5432/unblock_test';
const { db, pool } = connect(url);
let fail = false;
const provider: Provider = {
  name: 'stub', model: 'stub',
  async complete({ name, user }) {
    if (fail) throw new AIUnavailable('down');
    const input = JSON.parse(user);
    const data = name === 'reminder_email'
      ? { opening: `Hi ${(input as DraftFacts).recipient.split(' ')[0]},`, closing: 'Please send a date.', notes: [] }
      : { suggestions: [{ itemId: 'T-01', action: 'claimed_delivered', quote: 'Deliverable T-01 is attached', dateExpression: null, proposedDate: null, uncertainty: null, explanation: 'x' }] };
    return { data, model: 'stub', provider: 'stub', retries: 0 };
  },
};
let store: Store;
const make = async () => store.importWorkbook(await fixtureWorkbook(), 'fixture.xlsx');
const act = (ws: string, action: Parameters<Store['act']>[1], id: string = randomUUID()) => store.act(ws, action, id);
const draft = async (ws: string, contact: string) => (await store.snapshot(ws)).drafts.find((d) => d.contact === contact)!;
const approve = async (ws: string, contact: string, extra: object = {}) => {
  const d = await draft(ws, contact);
  return act(ws, { type: 'approve', contact, version: d.version, factsHash: d.factsHash, ...extra });
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: 'drizzle' });
  store = createStore(db, () => provider);
});
afterAll(() => pool.end());

describe('store', () => {
  it('persists an import', async () => {
    const ws = await make();
    const other = connect(url);
    const snap = await createStore(other.db, () => provider).snapshot(ws);
    expect(snap.view.counts.overdue).toBe(9);
    await other.pool.end();
  });

  it('drafts, then requires a confirmed sender before approval', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    expect((await draft(ws, 'Ann Multi')).source).toBe('ai');
    await expect(approve(ws, 'Ann Multi')).rejects.toThrow(/sender/i);
    await act(ws, { type: 'setSender', contact: 'Ann Multi', sender: 'Pat Lead' });
    await approve(ws, 'Ann Multi');
    expect((await draft(ws, 'Ann Multi')).status).toBe('approved');
  });

  it('expires approval on receipt, once, however many times the click arrives', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    await act(ws, { type: 'setSender', contact: 'Ann Multi', sender: 'Pat Lead' });
    await approve(ws, 'Ann Multi');
    const id = randomUUID();
    const first = await act(ws, { type: 'receive', itemId: 'T-01' }, id);
    const again = await act(ws, { type: 'receive', itemId: 'T-01' }, id);
    expect(again.duplicate).toBe(true);
    expect(first.impact?.find((r) => r.label === 'Ann Multi: copied')).toMatchObject({ after: 'Nobody' });
    const d = await draft(ws, 'Ann Multi');
    expect(d).toMatchObject({ status: 'expired', stale: true });
    await expect(approve(ws, 'Ann Multi')).rejects.toThrow(/changed/i);
  });

  it('rejects an approval of an older version and a wrong deadline', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    const d = await draft(ws, 'Di Seven');
    await act(ws, { type: 'saveDraft', contact: 'Di Seven', version: d.version, subject: d.subject, body: d.body.replace('December 18', 'December 30') });
    await expect(act(ws, { type: 'approve', contact: 'Di Seven', version: d.version, factsHash: d.factsHash })).rejects.toThrow(/newer version/i);
    await expect(approve(ws, 'Di Seven')).rejects.toThrow(/December 18/);
  });

  it('needs a reason to send directly when nobody can be escalated to', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Bo Nocc'] });
    await expect(approve(ws, 'Bo Nocc')).rejects.toThrow(/reason/i);
    await approve(ws, 'Bo Nocc', { exceptionReason: 'Deadline is close' });
    const snap = await store.snapshot(ws);
    expect(snap.drafts.find((d) => d.contact === 'Bo Nocc')).toMatchObject({ status: 'approved', cc: null, exceptionReason: 'Deadline is close' });
    expect(snap.view.groups.find((g) => g.contact === 'Bo Nocc')!.escalationPending).toBe(true);
    await act(ws, { type: 'setContact', name: 'Bo Nocc', escName: 'New Boss', escEmail: 'new.boss@x.example' });
    expect(await draft(ws, 'Bo Nocc')).toMatchObject({ status: 'expired' });
  });

  it('changes nothing for a reply until the manager accepts it, and previews without saving', async () => {
    const ws = await make();
    const res = await act(ws, { type: 'interpret', contact: 'Ann Multi', message: 'Deliverable T-01 is attached' });
    expect((await store.snapshot(ws)).view.counts.overdue).toBe(9);
    const preview = await store.preview(ws, { replyId: res.replyId!, accepted: [{ index: 0 }] });
    expect(preview.find((r) => r.label === 'Overdue items')).toMatchObject({ before: '9', after: '8' });
    expect((await store.snapshot(ws)).view.counts.overdue).toBe(9);
    await act(ws, { type: 'applyReply', replyId: res.replyId!, accepted: [{ index: 0 }] });
    expect((await store.snapshot(ws)).view.counts.overdue).toBe(8);
    await expect(act(ws, { type: 'applyReply', replyId: res.replyId!, accepted: [{ index: 0 }] })).rejects.toThrow(/already/i);
  });

  it('keeps state intact when the AI is down', async () => {
    const ws = await make();
    fail = true;
    const res = await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    fail = false;
    expect(res.errors).toEqual([expect.stringContaining('Di Seven')]);
    expect((await store.snapshot(ws)).drafts).toEqual([]);
  });

  it('resets one workspace only', async () => {
    const a = await make(), b = await make();
    await act(a, { type: 'receive', itemId: 'T-01' });
    await act(b, { type: 'receive', itemId: 'T-01' });
    await act(a, { type: 'settings', gapDays: 10, escalateAfter: 2, headsUpDays: 3, today: '2026-12-29' });
    await act(a, { type: 'reset' });
    const sa = await store.snapshot(a);
    expect(sa.view.counts.overdue).toBe(9);
    expect(sa.view.settings.gapDays).toBe(7);
    expect((await store.snapshot(b)).view.counts.overdue).toBe(8);
  });
});

describe('previews and fault test', () => {
  it('previews a settings change without saving and catches an injected date', async () => {
    const ws = await make();
    const rows = await store.preview(ws, { type: 'settings', today: '2026-12-29', gapDays: 10, escalateAfter: 2, headsUpDays: 3 });
    expect(rows.find((r) => r.label === 'Draft groups')!.changed).toBe(true);
    expect((await store.snapshot(ws)).view.settings.gapDays).toBe(7);
    const fault = await store.faultTest(ws);
    expect(fault.cleanFindings.filter((f) => f.level === 'error')).toEqual([]);
    expect(fault.findings.map((f) => f.message).join(' ')).toContain(fault.correct);
    expect((await store.snapshot(ws)).drafts).toEqual([]);
  });
});

describe('review regressions', () => {
  it('re-signs a full-name sign-off when the sender changes', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    let d = await draft(ws, 'Ann Multi');
    await act(ws, { type: 'saveDraft', contact: 'Ann Multi', version: d.version, subject: d.subject, body: d.body.replace(/Pat$/, 'Pat Lead') });
    await act(ws, { type: 'setSender', contact: 'Ann Multi', sender: 'Sam Second' });
    d = await draft(ws, 'Ann Multi');
    expect(d.body.trim().endsWith('Sam Second')).toBe(true);
    expect(d.body).not.toContain('Pat');
  });
  it('does not let a slow AI answer overwrite a newer edit', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    const d = await draft(ws, 'Di Seven');
    const slow = createStore(db, () => ({
      ...provider,
      async complete(request) {
        await act(ws, { type: 'saveDraft', contact: 'Di Seven', version: d.version, subject: 'Edited by hand', body: d.body });
        return provider.complete(request);
      },
    }));
    const res = await slow.act(ws, { type: 'generate', contacts: ['Di Seven'], force: true }, randomUUID());
    expect(res.errors?.[0]).toMatch(/changed while/i);
    expect((await draft(ws, 'Di Seven')).subject).toBe('Edited by hand');
  });
});

describe('independent review', () => {
  it('will not approve swapped deadlines, and saves nothing', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    await act(ws, { type: 'setSender', contact: 'Ann Multi', sender: 'Pat Lead' });
    const d = await draft(ws, 'Ann Multi');
    const body = d.body.replace('December 7', 'X').replace('December 15', 'December 7').replace('X', 'December 15');
    await act(ws, { type: 'saveDraft', contact: 'Ann Multi', version: d.version, subject: d.subject, body });
    await expect(approve(ws, 'Ann Multi')).rejects.toThrow(/is not its (due )?date/);
    expect((await draft(ws, 'Ann Multi')).status).toBe('draft');
  });
});

describe('facts that move during an AI call', () => {
  it('does not save a draft written from information that has since changed', async () => {
    const ws = await make();
    const slow = createStore(db, () => ({ ...provider, async complete(r) { await act(ws, { type: 'receive', itemId: 'T-01' }); return provider.complete(r); } }));
    const res = await slow.act(ws, { type: 'generate', contacts: ['Ann Multi'] }, randomUUID());
    expect(res.errors?.[0]).toMatch(/changed while/i);
    expect((await store.snapshot(ws)).drafts).toEqual([]);
  });
});

describe('hand edits', () => {
  it('are not overwritten by automatic or bulk writing', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    const d = await draft(ws, 'Ann Multi');
    await act(ws, { type: 'saveDraft', contact: 'Ann Multi', version: d.version, subject: 'Mine', body: d.body });
    await act(ws, { type: 'receive', itemId: 'T-01' });
    await act(ws, { type: 'generate', contacts: ['Ann Multi'] });
    expect(await draft(ws, 'Ann Multi')).toMatchObject({ subject: 'Mine', stale: true });
    await act(ws, { type: 'generate', contacts: ['Ann Multi'], force: true });
    expect((await draft(ws, 'Ann Multi')).subject).not.toBe('Mine');
  });
});

describe('undo', () => {
  it('reverses a receipt made here, but not one that came in the workbook', async () => {
    const ws = await make();
    await act(ws, { type: 'receive', itemId: 'T-01' });
    await act(ws, { type: 'unreceive', itemId: 'T-01' });
    expect((await store.snapshot(ws)).view.items.find((i) => i.id === 'T-01')).toMatchObject({ status: 'Open', received: null });
    await expect(act(ws, { type: 'unreceive', itemId: 'T-12' })).rejects.toThrow(/workbook/i);
  });
  it('withdraws an approval or a skip', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    await approve(ws, 'Di Seven');
    await act(ws, { type: 'reopen', contact: 'Di Seven' });
    expect(await draft(ws, 'Di Seven')).toMatchObject({ status: 'draft', approvedVersion: null });
  });
});

describe('reading the same reply again', () => {
  it('reuses the waiting result instead of calling the model twice', async () => {
    const ws = await make();
    const read = () => act(ws, { type: 'interpret', contact: 'Ann Multi', message: 'Deliverable T-01 is attached' });
    const first = await read();
    fail = true;
    try { expect((await read()).replyId).toBe(first.replyId); } finally { fail = false; }
  });
});

describe('after the email goes out', () => {
  it('records a reminder only for an approved draft, then stops asking for the waiting period', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    await expect(act(ws, { type: 'markSent', contact: 'Di Seven' })).rejects.toThrow(/Approve/);
    await approve(ws, 'Di Seven');
    const result = await act(ws, { type: 'markSent', contact: 'Di Seven' });
    const after = await store.snapshot(ws);
    expect(after.view.items.find((i) => i.id === 'T-06')).toMatchObject({ sent: 2, lastReminder: '2026-12-29' });
    expect(after.view.groups.some((g) => g.contact === 'Di Seven')).toBe(false);
    expect(after.activity.some((a) => a.event === 'approval expired')).toBe(false);
    expect(result.impact).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Di Seven: stage', after: 'No reminder' })]));
  });
  it('says so when a receipt expires an approval', async () => {
    const ws = await make();
    await act(ws, { type: 'generate', contacts: ['Di Seven'] });
    await approve(ws, 'Di Seven');
    const result = await act(ws, { type: 'receive', itemId: 'T-06' });
    expect(result.impact).toContainEqual({ label: 'Di Seven: approval', before: 'Approved', after: 'Expired', changed: true });
  });
});
