import ExcelJS from 'exceljs';
import type { State } from '@/domain/types';
import { CONTACTS, REGISTER } from './workbook';

// A leading =, +, - or @ would be run as a formula by a spreadsheet; a quote keeps it as text.
const safe = (v: string | null) => (v && /^[=+\-@]/.test(v) ? `'${v}` : v);
const day = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00Z`) : null);

/** The updated list in the same three sheets, so it can be loaded again. */
export async function exportWorkbook(state: State): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const register = wb.addWorksheet('Register');
  register.addRow([...REGISTER]);
  for (const i of state.items)
    register.addRow([safe(i.id), safe(i.project), safe(i.title), safe(i.type), safe(i.owedBy), safe(i.org), safe(i.partyType), safe(i.email), safe(i.requestedBy),
      day(i.requested), day(i.due), safe(i.status), day(i.received), i.sent, day(i.lastReminder), safe(i.priority), safe(i.blocking), safe(i.notes)]);
  const contacts = wb.addWorksheet('Contacts');
  contacts.addRow([...CONTACTS]);
  for (const c of state.contacts) contacts.addRow([c.name, c.org, c.type, c.email, c.escName, c.escEmail].map(safe));
  const s = state.settings;
  wb.addWorksheet('Settings').addRows([['Setting', 'Value'], ['Today', day(s.today)], ['Days between reminders', s.gapDays], ['Reminders before escalation', s.escalateAfter], ['Heads-up window (days)', s.headsUpDays]]);
  for (const ws of wb.worksheets) { ws.getRow(1).font = { bold: true }; ws.columns.forEach((c) => (c.width = 18)); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
