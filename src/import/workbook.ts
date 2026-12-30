import ExcelJS from 'exceljs';
import { noteCommitments } from '@/domain/commitments';
import { isoDate } from '@/domain/dates';
import type { Contact, Issue, Item, Settings, State } from '@/domain/types';

export class WorkbookError extends Error {}

export const REGISTER = ['Item ID', 'Project', 'Item', 'Type', 'Owed by', 'Organisation', 'Party type', 'Email', 'Requested by', 'Date requested',
  'Date due', 'Status', 'Date received', 'Reminders sent', 'Last reminder', 'Priority', 'Blocking', 'Notes'] as const;
export const CONTACTS = ['Name', 'Organisation', 'Party type', 'Email', 'Escalation contact', 'Escalation email'] as const;

function plain(v: ExcelJS.CellValue): unknown {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return v.result;
    if ('text' in v) return v.text;
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return v;
}
const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());

/** null = empty, undefined = present but not a date we can read without guessing. */
function date(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString().slice(0, 10);
  const m = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return (m && isoDate(+m[1], +m[2], +m[3])) || undefined;
}

function table<K extends string>(wb: ExcelJS.Workbook, sheet: string, columns: readonly K[]) {
  const ws = wb.getWorksheet(sheet);
  if (!ws) throw new WorkbookError(`The workbook has no "${sheet}" sheet.`);
  const at = new Map<string, number>();
  ws.getRow(1).eachCell((cell, col) => at.set(String(plain(cell.value)).trim().toLowerCase(), col));
  const missing = columns.filter((c) => !at.has(c.toLowerCase()));
  if (missing.length) throw new WorkbookError(`The "${sheet}" sheet is missing the column(s): ${missing.join(', ')}.`);
  const rows: { row: number; get: (k: K) => unknown }[] = [];
  ws.eachRow((r, row) => {
    if (row === 1) return;
    const get = (k: K) => plain(r.getCell(at.get(k.toLowerCase())!).value);
    if (columns.some((c) => text(get(c)) !== null)) rows.push({ row, get });
  });
  return rows;
}

export async function parseWorkbook(buffer: Buffer | ArrayBuffer): Promise<{ state: State; issues: Issue[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as ExcelJS.Buffer);
  } catch {
    throw new WorkbookError('That file could not be read as an .xlsx workbook.');
  }
  const issues: Issue[] = [];

  const set = new Map<string, unknown>();
  const ws = wb.getWorksheet('Settings');
  if (!ws) throw new WorkbookError('The workbook has no "Settings" sheet.');
  ws.eachRow((r) => set.set(String(plain(r.getCell(1).value)).trim().toLowerCase(), plain(r.getCell(2).value)));
  const today = date(set.get('today'));
  if (!today) throw new WorkbookError('Settings needs a "Today" date.');
  const whole = (label: string, min: number) => {
    const raw = text(set.get(label.toLowerCase()));
    const n = Number(raw);
    if (raw === null || !Number.isInteger(n) || n < min) throw new WorkbookError(`Settings needs a whole number for "${label}".`);
    return n;
  };
  const settings: Settings = { today, gapDays: whole('Days between reminders', 0), escalateAfter: whole('Reminders before escalation', 1), headsUpDays: whole('Heads-up window (days)', 0) };

  const contacts: Contact[] = [];
  for (const { row, get } of table(wb, 'Contacts', CONTACTS)) {
    const name = text(get('Name'));
    if (!name) { issues.push({ sheet: 'Contacts', row, message: 'Row has no name and was not loaded.' }); continue; }
    if (contacts.some((c) => c.name === name)) { issues.push({ sheet: 'Contacts', row, message: `Duplicate contact ${name}; the first row is used.` }); continue; }
    contacts.push({ name, org: text(get('Organisation')) ?? '', type: text(get('Party type')) ?? '', email: text(get('Email')), escName: text(get('Escalation contact')), escEmail: text(get('Escalation email')) });
  }

  const items: Item[] = [];
  const seen = new Set<string>();
  for (const { row, get } of table(wb, 'Register', REGISTER)) {
    const flag = (message: string) => issues.push({ sheet: 'Register', row, message });
    const id = text(get('Item ID'));
    if (!id) { flag('Row has no Item ID and was not loaded.'); continue; }
    if (seen.has(id)) { flag(`Duplicate Item ID ${id}; only the first row is used.`); continue; }
    const when = (column: 'Date requested' | 'Date due' | 'Date received' | 'Last reminder') => {
      const d = date(get(column));
      if (d === undefined) flag(`${id}: "${text(get(column))}" in ${column} is not a date. Left blank.`);
      return d ?? null;
    };
    const rawSent = text(get('Reminders sent'));
    const sent = Number(rawSent ?? 0);
    const problem = !Number.isInteger(sent) || sent < 0 ? `"Reminders sent" says "${rawSent}", which is not a whole number.`
      : rawSent === null && text(get('Last reminder')) !== null ? '"Reminders sent" is blank although there is a last reminder date.' : null;
    if (problem) flag(`${id}: ${problem}`);
    seen.add(id);
    items.push({
      id, row, project: text(get('Project')) ?? 'No project', title: text(get('Item')) ?? id, type: text(get('Type')) ?? '',
      owedBy: text(get('Owed by')) ?? 'Unknown', org: text(get('Organisation')) ?? '', partyType: text(get('Party type')) ?? '', email: text(get('Email')),
      requestedBy: text(get('Requested by')) ?? 'Unknown', requested: when('Date requested'), due: when('Date due'), status: text(get('Status')) ?? '',
      received: when('Date received'), sent: problem ? 0 : sent, problem, lastReminder: when('Last reminder'),
      priority: text(get('Priority')) ?? '', blocking: text(get('Blocking')), notes: text(get('Notes')),
    });
  }
  if (!items.length) throw new WorkbookError('The Register sheet has no items.');
  return { state: { settings, contacts, items, commitments: items.flatMap(noteCommitments) }, issues };
}
