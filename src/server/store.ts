import { createHash } from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db/client';
import * as t from '@/db/schema';
import { composeDraft, outlineDraft, resign, validateDraft, writeDraft, type AiDraft, type Draft, type Finding } from '@/ai/drafts';
import { AIUnavailable, type Provider } from '@/ai/provider';
import { readReply, validateReply, type Suggestion } from '@/ai/replies';
import { applyChanges, impact, type Change, type ImpactRow } from '@/domain/impact';
import { longDate } from '@/domain/dates';
import { buildView, type Group, type View } from '@/domain/rules';
import type { Commitment, Issue, State } from '@/domain/types';
import { exportWorkbook } from '@/import/export';
import { parseWorkbook } from '@/import/workbook';
import { draftFacts, factsHash } from './facts';
import { savedRun } from './saved-run';

export class ActionError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

const name = z.string().min(1).max(200);
const day = z.iso.date();
const email = z.email().max(200);
export const Accepted = z.object({
  replyId: z.uuid(),
  accepted: z.array(z.object({ index: z.number().int().min(0), itemId: name.optional(), date: day.optional() })).max(50),
});
const settingsShape = { today: day, gapDays: z.number().int().min(0).max(365), escalateAfter: z.number().int().min(1).max(50), headsUpDays: z.number().int().min(0).max(365) };
export const Preview = z.union([
  z.object({ type: z.literal('receive'), itemId: name }),
  z.object({ type: z.literal('settings'), ...settingsShape }),
  Accepted,
]);
export const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('generate'), contacts: z.array(name).max(100), force: z.boolean().optional(), manual: z.boolean().optional() }),
  z.object({ type: z.literal('saveDraft'), contact: name, version: z.number().int(), subject: z.string().max(300), body: z.string().max(5000) }),
  z.object({ type: z.literal('setSender'), contact: name, sender: name }),
  z.object({ type: z.literal('approve'), contact: name, version: z.number().int(), factsHash: z.string(), exceptionReason: z.string().max(500).optional() }),
  z.object({ type: z.literal('skip'), contact: name }),
  z.object({ type: z.literal('markSent'), contact: name }),
  z.object({ type: z.literal('receive'), itemId: name }),
  z.object({ type: z.literal('unreceive'), itemId: name }),
  z.object({ type: z.literal('reopen'), contact: name }),
  z.object({ type: z.literal('setDue'), itemId: name, date: day }),
  z.object({ type: z.literal('setSent'), itemId: name, sent: z.number().int().min(0).max(50) }),
  z.object({ type: z.literal('setContact'), name, email: email.optional(), escName: name.optional(), escEmail: email.optional() }),
  z.object({ type: z.literal('settings'), ...settingsShape }),
  z.object({ type: z.literal('interpret'), contact: name, message: z.string().min(1).max(4000) }),
  z.object({ type: z.literal('applyReply'), ...Accepted.shape }),
  z.object({ type: z.literal('reset') }),
]);
export type Action = z.infer<typeof Action>;
export type ReplyOutput = { suggestions: Suggestion[]; rejected: { reason: string; suggestion: { quote: string; itemId: string | null } }[] };
export type ActResult = { duplicate?: boolean; impact?: ImpactRow[]; errors?: string[]; replyId?: string };

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Q = Db | Tx;

// PostgreSQL takes at most 65,535 parameters in one statement; 1,000 rows of any table here stays under it.
const chunks = <T,>(rows: T[]) => Array.from({ length: Math.ceil(rows.length / 1000) }, (_, i) => rows.slice(i * 1000, (i + 1) * 1000));

async function insertState(tx: Tx, importId: string, state: State) {
  await tx.insert(t.settings).values({ importId, ...state.settings });
  const projects = [...new Set(state.items.map((i) => i.project))];
  for (const names of chunks(projects)) await tx.insert(t.projects).values(names.map((p) => ({ importId, name: p })));
  for (const rows of chunks(state.contacts)) await tx.insert(t.contacts).values(rows.map((c) => ({ importId, ...c })));
  for (const rows of chunks(state.items)) await tx.insert(t.items).values(rows.map((i) => ({ importId, ...i })));
  for (const rows of chunks(state.commitments)) await tx.insert(t.commitments).values(rows.map((c) => ({ importId, ...c })));
}

async function loadState(q: Q, importId: string): Promise<State> {
  const [settings] = await q.select().from(t.settings).where(eq(t.settings.importId, importId));
  if (!settings) throw new ActionError('That workspace does not exist. Import the workbook again.', 404);
  const strip = <T extends { importId: string }>({ importId: _, ...rest }: T) => rest;
  const contacts = await q.select().from(t.contacts).where(eq(t.contacts.importId, importId));
  const items = await q.select().from(t.items).where(eq(t.items.importId, importId)).orderBy(asc(t.items.row));
  const commitments = await q.select().from(t.commitments).where(eq(t.commitments.importId, importId)).orderBy(asc(t.commitments.id));
  return {
    settings: strip(settings), contacts: contacts.map(strip), items: items.map(strip),
    commitments: commitments.map(({ id: _, importId: __, ...c }) => c as Commitment),
  };
}

const draftKey = (importId: string, contact: string) => and(eq(t.emailDrafts.importId, importId), eq(t.emailDrafts.contact, contact));

function groupOf(view: View, contact: string): Group {
  const group = view.groups.find((g) => g.contact === contact);
  if (!group) throw new ActionError(`${contact} has no reminder due, so the facts have changed.`);
  return group;
}

/** The state has changed: drop approval or skip from every draft whose facts moved. */
async function expireStale(tx: Tx, importId: string, actionId: string) {
  const expired: string[] = [];
  const state = await loadState(tx, importId);
  const view = buildView(state);
  for (const d of await tx.select().from(t.emailDrafts).where(eq(t.emailDrafts.importId, importId))) {
    const group = view.groups.find((g) => g.contact === d.contact);
    const hash = group && factsHash(group, draftFacts(state, view, group, d.sender));
    if (hash === d.factsHash || d.status === 'draft' || d.status === 'expired') continue;
    await tx.update(t.emailDrafts).set({ status: d.status === 'approved' ? 'expired' : 'draft', approvedVersion: null, exceptionReason: null, updatedAt: new Date() })
      .where(draftKey(importId, d.contact));
    if (d.status !== 'approved') continue;
    expired.push(d.contact);
    await tx.insert(t.activityLogs).values({ importId, actionId: `${actionId}:expire:${d.contact}`, event: 'approval expired', entity: d.contact, previous: { version: d.version }, reason: 'The facts behind the email changed' });
  }
  return expired;
}

function acceptedChanges(state: State, contact: string, output: ReplyOutput, accepted: z.infer<typeof Accepted>['accepted']): Change[] {
  const open = new Set(state.items.filter((i) => i.owedBy === contact && i.status === 'Open').map((i) => i.id));
  return accepted.map(({ index, itemId, date }) => {
    const s = output.suggestions[index];
    if (!s) throw new ActionError('That suggestion does not exist.', 400);
    const id = itemId ?? s.itemId;
    if (!id || !open.has(id)) throw new ActionError(`Choose one of ${contact}'s open items for "${s.quote}".`, 400);
    if (s.action === 'claimed_delivered') return { type: 'receive', itemId: id };
    const when = date ?? s.proposedDate;
    const kind = s.action === 'conditional_date' ? 'conditional' : s.action === 'withdrawn' ? 'withdrawn' : s.action === 'promised_date' || date ? 'confirmed' : 'ambiguous';
    return { type: 'commit', itemId: id, date: when, expression: s.dateExpression ?? when ?? 'no date given', quote: s.quote, kind };
  });
}

export function createStore(db: Db, provider: () => Provider) {
  async function importWorkbook(buffer: Buffer, filename: string) {
    const parsed = await parseWorkbook(buffer);
    return db.transaction(async (tx) => {
      const [row] = await tx.insert(t.imports).values({ filename, fingerprint: createHash('sha256').update(buffer).digest('hex'), snapshot: parsed }).returning({ id: t.imports.id });
      await insertState(tx, row.id, parsed.state);
      await tx.insert(t.activityLogs).values({ importId: row.id, actionId: 'import', event: 'imported', entity: filename });
      return row.id;
    });
  }

  async function snapshot(importId: string) {
    if (!z.uuid().safeParse(importId).success) throw new ActionError('That workspace does not exist.', 404);
    const state = await loadState(db, importId);
    const view = buildView(state);
    const [meta] = await db.select().from(t.imports).where(eq(t.imports.id, importId));
    const rows = await db.select().from(t.emailDrafts).where(eq(t.emailDrafts.importId, importId));
    const drafts = rows.map(({ importId: _, ...d }) => {
      const group = view.groups.find((g) => g.contact === d.contact);
      const facts = group && draftFacts(state, view, group, d.sender);
      return { ...d, findings: d.findings as Finding[], stale: !group || factsHash(group, facts!) !== d.factsHash };
    });
    const replyRows = await db.select().from(t.replies).where(eq(t.replies.importId, importId)).orderBy(desc(t.replies.createdAt)).limit(10);
    const activity = await db.select().from(t.activityLogs).where(eq(t.activityLogs.importId, importId)).orderBy(desc(t.activityLogs.id)).limit(30);
    return {
      workspace: importId, filename: meta.filename, issues: (meta.snapshot as { issues: Issue[] }).issues,
      contacts: state.contacts, commitments: state.commitments, view, drafts,
      replies: replyRows.map((r) => ({ id: r.id, contact: r.contact, message: r.message, status: r.status, model: r.model, ...(r.output as ReplyOutput) })),
      activity: activity.map((a) => ({ id: a.id, event: a.event, entity: a.entity, reason: a.reason, at: a.createdAt.toISOString() })),
    };
  }

  async function replyRow(q: Q, importId: string, replyId: string) {
    const [reply] = await q.select().from(t.replies).where(and(eq(t.replies.id, replyId), eq(t.replies.importId, importId)));
    if (!reply) throw new ActionError('That reply does not exist.', 404);
    return reply;
  }

  async function preview(importId: string, input: z.infer<typeof Preview>) {
    const state = await loadState(db, importId);
    if ('type' in input) {
      if (input.type === 'settings') {
        const { type: _, ...settings } = input;
        return impact(state, applyChanges(state, [{ type: 'settings', settings }]), null, []);
      }
      const item = state.items.find((i) => i.id === input.itemId);
      if (!item) throw new ActionError('That item does not exist.', 404);
      return impact(state, applyChanges(state, [input]), item.owedBy, [item.id]);
    }
    const reply = await replyRow(db, importId, input.replyId);
    const changes = acceptedChanges(state, reply.contact, reply.output as ReplyOutput, input.accepted);
    return impact(state, applyChanges(state, changes), reply.contact, changes.flatMap((c) => ('itemId' in c ? [c.itemId] : [])));
  }

  /** Calls the AI outside any transaction, then saves under the lock only if nobody touched the draft meanwhile. */
  async function generate(importId: string, action: Extract<Action, { type: 'generate' }>): Promise<ActResult> {
    const state = await loadState(db, importId);
    const view = buildView(state);
    const errors: string[] = [];
    const queue = [...new Set(action.contacts)];
    const worker = async () => {
      for (let contact = queue.shift(); contact; contact = queue.shift()) {
        try {
          const group = groupOf(view, contact);
          const [old] = await db.select().from(t.emailDrafts).where(draftKey(importId, contact));
          const sender = old?.senderConfirmed && group.requesters.includes(old.sender) ? old.sender : group.suggestedSender;
          const facts = draftFacts(state, view, group, sender);
          const hash = factsHash(group, facts);
          if (old && old.factsHash === hash && !action.force) continue; // unchanged: no new AI call
          if (old?.source === 'edited' && !action.force) continue; // a person's wording is replaced only when they ask
          let draft: Draft, source = 'template', model: string | null = null;
          if (action.manual) draft = outlineDraft(facts);
          else {
            const ai = provider();
            const result = await writeDraft(ai, facts);
            draft = composeDraft(facts, result.data as AiDraft); source = 'ai'; model = result.model;
          }
          const values = {
            recipient: group.email, cc: group.cc, sender, senderConfirmed: sender === old?.sender && !!old.senderConfirmed,
            subject: draft.subject, body: draft.body, itemIds: draft.itemIds, stage: group.stage, source, model,
            findings: validateDraft(facts, draft), status: 'draft', approvedVersion: null, exceptionReason: null, factsHash: hash, updatedAt: new Date(),
          };
          await db.transaction(async (tx) => {
            await tx.select().from(t.imports).where(eq(t.imports.id, importId)).for('update');
            const [now] = await tx.select().from(t.emailDrafts).where(draftKey(importId, contact));
            // The AI call takes seconds. Anything saved in that time wins.
            if (now?.updatedAt.getTime() !== old?.updatedAt.getTime()) throw new ActionError('The draft changed while the AI was writing, so it was not replaced.');
            const latest = await loadState(tx, importId);
            const view = buildView(latest);
            const current = view.groups.find((g) => g.contact === contact);
            if (!current || factsHash(current, draftFacts(latest, view, current, sender)) !== hash)
              throw new ActionError('The register changed while the AI was writing, so the draft was not saved. Write it again.');
            await tx.insert(t.emailDrafts).values({ importId, contact, ...values, version: 1 })
              .onConflictDoUpdate({ target: [t.emailDrafts.importId, t.emailDrafts.contact], set: { ...values, version: (old?.version ?? 0) + 1 } });
          });
        } catch (e) {
          if (!(e instanceof AIUnavailable) && !(e instanceof ActionError)) throw e;
          errors.push(`${contact}: ${e.message}`);
        }
      }
    };
    await Promise.all([worker(), worker()]);
    return errors.length ? { errors } : {};
  }

  async function interpret(importId: string, action: Extract<Action, { type: 'interpret' }>): Promise<ActResult> {
    const state = await loadState(db, importId);
    const open = state.items.filter((i) => i.owedBy === action.contact && i.status === 'Open').map(({ id, project, title, due }) => ({ id, project, title, due }));
    if (!open.length) throw new ActionError(`${action.contact} has no open items.`, 400);
    // The same reply, still waiting for review, is shown again instead of spending another model call.
    const [waiting] = await db.select().from(t.replies).where(and(eq(t.replies.importId, importId), eq(t.replies.contact, action.contact), eq(t.replies.message, action.message), eq(t.replies.status, 'pending'))).orderBy(desc(t.replies.createdAt)).limit(1);
    // Unless an item it names has since been closed.
    const stillOpen = (waiting?.output as ReplyOutput | undefined)?.suggestions.every((s) => !s.itemId || open.some((i) => i.id === s.itemId));
    if (waiting && stillOpen) return { replyId: waiting.id };
    const ai = provider();
    const result = await readReply(ai, action.message, open, state.settings.today);
    const output = validateReply(action.message, open, result.data as { suggestions: Suggestion[] }, state.settings.today, [...new Set(state.items.map((i) => i.project))]);
    return db.transaction(async (tx) => {
      const [reply] = await tx.insert(t.replies).values({ importId, contact: action.contact, message: action.message, output, provider: result.provider, model: result.model }).returning({ id: t.replies.id });
      if (output.suggestions.length)
        await tx.insert(t.proposedUpdates).values(output.suggestions.map((s) => ({ importId, replyId: reply.id, itemId: s.itemId, action: s.action, quote: s.quote })));
      return { replyId: reply.id };
    });
  }

  async function act(importId: string, action: Action, actionId: string): Promise<ActResult> {
    if (!z.uuid().safeParse(importId).success) throw new ActionError('That workspace does not exist.', 404);
    if (action.type === 'generate') return generate(importId, action);
    if (action.type === 'interpret') return interpret(importId, action);

    return db.transaction(async (tx) => {
      const [workspace] = await tx.select().from(t.imports).where(eq(t.imports.id, importId)).for('update'); // one writer at a time
      if (!workspace) throw new ActionError('That workspace does not exist.', 404);
      const fresh = await tx.insert(t.activityLogs).values({ importId, actionId, event: action.type }).onConflictDoNothing().returning({ id: t.activityLogs.id });
      if (!fresh.length) return { duplicate: true };
      const log = (values: Partial<typeof t.activityLogs.$inferInsert>) => tx.update(t.activityLogs).set(values).where(eq(t.activityLogs.id, fresh[0].id));

      if (action.type === 'reset') {
        for (const table of [t.emailDrafts, t.replies, t.commitments, t.items, t.contacts, t.projects, t.settings] as const)
          await tx.delete(table).where(eq(table.importId, importId));
        await insertState(tx, importId, (workspace.snapshot as { state: State }).state);
        await log({ event: 'demo data reset' });
        return {};
      }

      const state = await loadState(tx, importId);
      const view = buildView(state);

      if (action.type === 'reopen') {
        await tx.update(t.emailDrafts).set({ status: 'draft', approvedVersion: null, exceptionReason: null, updatedAt: new Date() }).where(draftKey(importId, action.contact));
        await log({ event: 'draft reopened for review', entity: action.contact });
        return {};
      }

      if (action.type === 'saveDraft' || action.type === 'setSender' || action.type === 'approve' || action.type === 'skip') {
        const group = groupOf(view, action.contact);
        const [d] = await tx.select().from(t.emailDrafts).where(draftKey(importId, action.contact));
        if (!d) throw new ActionError('Write the draft first.');
        const facts = draftFacts(state, view, group, d.sender);
        const current = factsHash(group, facts) === d.factsHash;
        const set = (values: Partial<typeof t.emailDrafts.$inferInsert>) => tx.update(t.emailDrafts).set({ ...values, updatedAt: new Date() }).where(draftKey(importId, action.contact));
        const changed = () => new ActionError('The facts behind this email have changed. Regenerate it and review it again.');

        if (action.type === 'skip') {
          await set({ status: 'skipped', approvedVersion: null });
          await log({ event: 'draft skipped', entity: action.contact });
        } else if (action.type === 'setSender') {
          if (!group.requesters.includes(action.sender)) throw new ActionError('Choose one of the people who requested these items.', 400);
          const same = d.sender === action.sender;
          const body = same ? d.body : resign(d.body, d.sender, action.sender);
          const findings = validateDraft({ ...facts, sender: action.sender }, { subject: d.subject, body, itemIds: d.itemIds });
          await set({ sender: action.sender, senderConfirmed: true, body, findings, ...(same ? {} : { version: d.version + 1, status: 'draft', approvedVersion: null }) });
          await log({ event: 'sender confirmed', entity: action.contact, previous: d.sender, next: action.sender });
        } else if (action.type === 'saveDraft') {
          if (action.version !== d.version) throw new ActionError('A newer version of this draft exists. Reload it first.');
          if (!current) throw changed();
          await set({ subject: action.subject, body: action.body, source: 'edited', version: d.version + 1, status: 'draft', approvedVersion: null,
            findings: validateDraft(facts, { subject: action.subject, body: action.body, itemIds: d.itemIds }) });
          await log({ event: 'draft edited', entity: action.contact, previous: { version: d.version } });
        } else {
          if (action.version !== d.version) throw new ActionError('A newer version of this draft exists. Review that one.');
          if (action.factsHash !== d.factsHash || !current) throw changed();
          const errors = validateDraft(facts, d).filter((f) => f.level === 'error');
          if (errors.length) throw new ActionError(`This draft cannot be approved yet. ${errors.map((e) => e.message).join(' ')}`);
          if (group.requesters.length > 1 && !d.senderConfirmed) throw new ActionError(`Confirm the sender first: ${group.requesters.join(' or ')}.`);
          const reason = action.exceptionReason?.trim();
          if (group.escalationPending && !reason) throw new ActionError('Nobody can be copied. Give a reason for sending a direct reminder.');
          await set({ status: 'approved', approvedVersion: d.version, exceptionReason: group.escalationPending ? reason! : null });
          await log({ event: group.escalationPending ? 'approved for direct follow-up, escalation still pending' : 'draft approved', entity: action.contact, next: { version: d.version }, reason: reason ?? null });
        }
        return {};
      }

      let changes: Change[];
      let contact: string | null = null;
      if (action.type === 'applyReply') {
        const reply = await replyRow(tx, importId, action.replyId);
        if (reply.status !== 'pending') throw new ActionError('This reply has already been applied.');
        contact = reply.contact;
        changes = acceptedChanges(state, reply.contact, reply.output as ReplyOutput, action.accepted);
        await tx.update(t.replies).set({ status: 'applied' }).where(eq(t.replies.id, reply.id));
        const rows = await tx.select().from(t.proposedUpdates).where(eq(t.proposedUpdates.replyId, reply.id)).orderBy(asc(t.proposedUpdates.id));
        const yes = new Set(action.accepted.map((a) => a.index));
        for (const [index, row] of rows.entries())
          await tx.update(t.proposedUpdates).set({ decision: yes.has(index) ? 'accepted' : 'rejected', decidedAt: new Date() }).where(eq(t.proposedUpdates.id, row.id));
      } else if (action.type === 'markSent') {
        const [d] = await tx.select().from(t.emailDrafts).where(draftKey(importId, action.contact));
        const group = groupOf(view, action.contact);
        if (!d || d.status !== 'approved' || factsHash(group, draftFacts(state, view, group, d.sender)) !== d.factsHash) throw new ActionError('Approve the current draft first.');
        // Used up rather than expired: the email it approved is the one that went out.
        await tx.update(t.emailDrafts).set({ status: 'draft', approvedVersion: null, updatedAt: new Date() }).where(draftKey(importId, action.contact));
        contact = action.contact;
        changes = d.itemIds.map((itemId) => ({ type: 'reminded', itemId }));
      } else if (action.type === 'settings') {
        const { type: _, ...settings } = action;
        changes = [{ type: 'settings', settings }];
      } else if (action.type === 'unreceive') {
        const original = (workspace.snapshot as { state: State }).state.items.find((i) => i.id === action.itemId);
        if (original?.status !== 'Open') throw new ActionError('That item was already closed in the workbook, so it cannot be reopened here.');
        contact = original.owedBy;
        changes = [action];
      } else if (action.type === 'receive' || action.type === 'setDue' || action.type === 'setSent') {
        const item = state.items.find((i) => i.id === action.itemId);
        if (!item) throw new ActionError('That item does not exist.', 404);
        if (item.status !== 'Open') throw new ActionError(`${item.id} is already ${item.status.toLowerCase()}.`);
        contact = item.owedBy;
        changes = [action];
      } else {
        if (!state.contacts.some((c) => c.name === action.name)) throw new ActionError('That contact does not exist.', 404);
        contact = action.name;
        changes = [action];
      }

      const next = applyChanges(state, changes);
      const ids = changes.flatMap((c) => ('itemId' in c ? [c.itemId] : []));
      for (const change of changes) {
        if (change.type === 'settings') await tx.update(t.settings).set(change.settings).where(eq(t.settings.importId, importId));
        else if (change.type === 'setContact') {
          const c = next.contacts.find((x) => x.name === change.name)!;
          await tx.update(t.contacts).set(c).where(and(eq(t.contacts.importId, importId), eq(t.contacts.name, c.name)));
        } else if (change.type === 'commit') {
          const { type: _, ...c } = change;
          await tx.insert(t.commitments).values({ importId, ...c, source: 'reply' });
        } else {
          const item = next.items.find((x) => x.id === change.itemId)!;
          await tx.update(t.items).set({ status: item.status, received: item.received, due: item.due, sent: item.sent, lastReminder: item.lastReminder, problem: item.problem }).where(and(eq(t.items.importId, importId), eq(t.items.id, item.id)));
        }
      }
      const events = { markSent: 'marked as sent by the manager', receive: 'item marked received', unreceive: 'receipt undone', setDue: 'due date corrected', setSent: 'reminder count verified', setContact: 'contact updated', settings: 'settings changed', applyReply: 'reply updates applied' };
      await log({ event: events[action.type], entity: ids.join(', ') || contact, previous: action.type === 'settings' ? state.settings : null, next: changes });
      const expired = await expireStale(tx, importId, actionId);
      const approvals: ImpactRow[] = expired.map((c) => ({ label: `${c}: approval`, before: 'Approved', after: 'Expired', changed: true }));
      return { impact: [...impact(state, next, contact, ids), ...approvals] };
    });
  }

  /** Deliberate fault test: alter a due date in a correct draft and show that the check catches it. Saves nothing. */
  async function faultTest(importId: string) {
    const state = await loadState(db, importId);
    const view = buildView(state);
    const group = view.groups.find((g) => g.stage === 'friendly') ?? view.groups[0];
    if (!group) throw new ActionError('There is no reminder to test.');
    const facts = draftFacts(state, view, group, group.suggestedSender);
    const original = outlineDraft(facts);
    const item = facts.items[0];
    const wrong = new Date(Date.parse(item.due) + 11 * 86_400_000).toISOString().slice(0, 10);
    const altered = { ...original, body: original.body.replace(longDate(item.due), longDate(wrong)) };
    return { contact: group.contact, itemId: item.id, correct: longDate(item.due), injected: longDate(wrong), body: altered.body,
      findings: validateDraft(facts, altered), cleanFindings: validateDraft(facts, original) };
  }

  async function evaluationRun() {
    const [latest] = await db.select().from(t.evaluations).orderBy(desc(t.evaluations.id)).limit(1);
    if (!latest) return savedRun();
    return db.select().from(t.evaluations).where(eq(t.evaluations.runId, latest.runId)).orderBy(asc(t.evaluations.id));
  }

  /** The register as it stands now, including receipts and corrections. */
  async function exportList(importId: string) {
    if (!z.uuid().safeParse(importId).success) throw new ActionError('That workspace does not exist.', 404);
    return exportWorkbook(await loadState(db, importId));
  }

  return { importWorkbook, snapshot, act, preview, faultTest, evaluationRun, exportList };
}
export type Store = ReturnType<typeof createStore>;
export type Snapshot = Awaited<ReturnType<Store['snapshot']>>;
