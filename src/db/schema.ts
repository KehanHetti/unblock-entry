import { boolean, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const importId = () => uuid('import_id').notNull().references(() => imports.id, { onDelete: 'cascade' });
const at = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const day = (name: string) => date(name, { mode: 'string' });

export const imports = pgTable('imports', {
  id: uuid('id').primaryKey().defaultRandom(),
  filename: text('filename').notNull(),
  fingerprint: text('fingerprint').notNull(),
  snapshot: jsonb('snapshot').notNull(), // the untouched import; reset rebuilds from this
  createdAt: at('created_at'),
});

export const settings = pgTable('settings', {
  importId: importId().primaryKey(),
  today: day('today').notNull(),
  gapDays: integer('gap_days').notNull(),
  escalateAfter: integer('escalate_after').notNull(),
  headsUpDays: integer('heads_up_days').notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(), importId: importId(), name: text('name').notNull(),
}, (t) => [unique().on(t.importId, t.name)]);

export const contacts = pgTable('contacts', {
  importId: importId(), name: text('name').notNull(), org: text('org').notNull(), type: text('type').notNull(),
  email: text('email'), escName: text('esc_name'), escEmail: text('esc_email'),
}, (t) => [primaryKey({ columns: [t.importId, t.name] })]);

export const items = pgTable('items', {
  importId: importId(), id: text('item_id').notNull(), row: integer('source_row').notNull(), project: text('project').notNull(),
  title: text('title').notNull(), type: text('type').notNull(), owedBy: text('owed_by').notNull(), org: text('org').notNull(),
  partyType: text('party_type').notNull(), email: text('email'), requestedBy: text('requested_by').notNull(), requested: day('date_requested'),
  due: day('date_due'), status: text('status').notNull(), received: day('date_received'), sent: integer('reminders_sent').notNull(),
  lastReminder: day('last_reminder'), priority: text('priority').notNull(), blocking: text('blocking'), notes: text('notes'), problem: text('problem'),
}, (t) => [
  primaryKey({ columns: [t.importId, t.id] }),
  foreignKey({ columns: [t.importId, t.project], foreignColumns: [projects.importId, projects.name] }).onDelete('cascade'),
  index().on(t.importId, t.owedBy),
]);

export const commitments = pgTable('commitments', {
  id: serial('id').primaryKey(), importId: importId(), itemId: text('item_id').notNull(), date: day('promised_date'),
  expression: text('expression').notNull(), quote: text('quote').notNull(), kind: text('kind').notNull(), source: text('source').notNull(),
}, (t) => [index().on(t.importId)]);

export const emailDrafts = pgTable('email_drafts', {
  importId: importId(), contact: text('contact').notNull(), recipient: text('recipient').notNull(), cc: text('cc'),
  sender: text('sender').notNull(), senderConfirmed: boolean('sender_confirmed').notNull().default(false),
  subject: text('subject').notNull(), body: text('body').notNull(), itemIds: jsonb('item_ids').$type<string[]>().notNull(),
  stage: text('stage').notNull(), source: text('source').notNull(), model: text('model'), findings: jsonb('findings').notNull(),
  status: text('status').notNull().default('draft'), version: integer('version').notNull().default(1), approvedVersion: integer('approved_version'),
  factsHash: text('facts_hash').notNull(), exceptionReason: text('exception_reason'), createdAt: at('created_at'), updatedAt: at('updated_at'),
}, (t) => [primaryKey({ columns: [t.importId, t.contact] })]);

export const replies = pgTable('replies', {
  id: uuid('id').primaryKey().defaultRandom(), importId: importId(), contact: text('contact').notNull(), message: text('message').notNull(),
  status: text('status').notNull().default('pending'), output: jsonb('output').notNull(), provider: text('provider').notNull(),
  model: text('model').notNull(), createdAt: at('created_at'),
});

export const proposedUpdates = pgTable('proposed_updates', {
  id: serial('id').primaryKey(), importId: importId(), replyId: uuid('reply_id').notNull().references(() => replies.id, { onDelete: 'cascade' }),
  itemId: text('item_id'), action: text('action').notNull(), quote: text('quote').notNull(), decision: text('decision').notNull().default('pending'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(), importId: importId(), actionId: text('action_id').notNull(), event: text('event').notNull(),
  entity: text('entity'), previous: jsonb('previous'), next: jsonb('next'), reason: text('reason'), createdAt: at('created_at'),
}, (t) => [unique().on(t.importId, t.actionId)]);

export const evaluations = pgTable('evaluations', {
  id: serial('id').primaryKey(), runId: text('run_id').notNull(), testId: text('test_id').notNull(), kind: text('kind').notNull(),
  provider: text('provider').notNull(), model: text('model').notNull(), promptVersion: text('prompt_version').notNull(),
  expected: jsonb('expected'), actual: jsonb('actual'), passed: boolean('passed'), error: text('error'),
  retries: integer('retries').notNull().default(0), humanReview: text('human_review'), createdAt: at('created_at'),
});
