# Technical walkthrough

**How is the workbook read?** `src/import/workbook.ts` opens it with ExcelJS and finds columns by header name. Dates become `YYYY-MM-DD` strings, so time zones cannot shift them. Anything unreadable is left blank and reported with its row.

**How is eligibility decided?** `assess` in `src/domain/rules.ts`. Overdue means open and due before the Settings date. Waiting means the last reminder was fewer days ago than the gap. The stage comes from the number of reminders sent. `buildView` then groups eligible items by person.

**How does AI write an email?** `src/ai/drafts.ts` sends one person's items as JSON and asks for a subject, opening, closing and short notes. The application writes each item line and its date itself.

**How is it checked?** `validateDraft` in the same file, run when written, when edited and again at approval.

**How are updates saved?** `src/server/store.ts`, inside a transaction that locks the import. The same `applyChanges` function produces the preview and the saved change.

**How does the project view work?** Items are grouped by project and the Blocking column. The bracket is plain CSS.

**How are tests run?** `npm test`, `npm run e2e`, `npm run eval`.

## Likely live changes

| Request | Where |
|---|---|
| Wait 10 days instead of 7 | Settings, Days between reminders, Preview, Save. On a fresh import: 9 draft groups. |
| Change the escalation threshold | Settings, Reminders before escalation. |
| Add an item | Add a row to the workbook and import it. |
| Fix a contact | Exceptions. |
| Change a due date | Open the item, Correct the due date. |
| Show it persists | Reload the page. |
