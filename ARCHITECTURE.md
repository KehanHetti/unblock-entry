# Architecture

One Next.js app and one PostgreSQL database (Neon). With no `DATABASE_URL`, and in `npm run demo`, it uses PGlite in memory instead and keeps nothing; only the demo also replaces the model. The browser renders what the server computes and sends actions back.

```
workbook -> import -> database -> rules -> screen
                                   |
                         facts for one person -> Groq (wording) + item lines from the register -> checks -> draft -> manager approves
reply text + that person's open items -> Groq -> checks -> suggestions -> manager ticks -> database
```

## Where things live

| Path | Responsibility |
|---|---|
| `src/domain` | Pure functions: dates, reminder rules, grouping, exceptions, before-and-after preview. No database, no AI. |
| `src/import/workbook.ts` | Reads the three sheets by header name. |
| `src/ai` | Provider interface, Groq client, the local demo stand-in (`local.ts`), the two prompts, the two checkers, scoring. |
| `src/server/store.ts` | Every read and write, approval rules, transactions. |
| `src/app/api` | Thin routes that validate input with Zod. |
| `src/components` | Screens. |

## Who decides what

Code decides whether an item is overdue, whether it can be chased, the stage, the recipient, the copy and the status. The model writes the opening, closing and short context notes; the application writes the subject, the heading, each item line with its date, lateness, missed promise and blocker, and who is copied. The model ranks the items by urgency, and the application uses that order only when it names every item once. The model also proposes readings of a reply. A person approves drafts and confirms receipts.

## Data

`imports` holds the untouched parsed workbook, which reset restores from. `settings`, `projects`, `contacts`, `items` and `commitments` hold the working register, all keyed by import, so imports are isolated. `email_drafts` holds one current draft per person. `replies` and `proposed_updates` record what was read and what was decided. `activity_logs` has a unique action ID, so a repeated click is applied once. `evaluations` is not touched by reset.

## Keeping approvals honest

Each draft stores a hash of the facts it was written from: recipient, copy, stage, items, dates, blockers and today's date. After any change, drafts whose hash no longer matches lose their approval. Approving also requires the version the manager was looking at. Writes lock the import row, so two changes cannot interleave. AI calls happen outside the lock, and a draft edited during a call is not overwritten.

## Checks on AI output

Drafts: all eligible items and no others, every written date traceable to the register, each original due date on the same line as its own item (so swapped deadlines fail), no new relative deadline ("by Friday"), no other project, the blocker named when escalating, no address or claim of copying that is not true, signed by the chosen sender. A due date and a promised date cannot be swapped, and new time limits or threats in the wording are blocked. This is a list of patterns, so it cannot catch every phrasing. Unexplained numbers are warnings.

Replies: the quote must appear in the message, the item must be one of that person's open items, a calendar date must be written inside the quoted words, or be the only date in the reply with a quote that points back to it (a weekday never becomes a date), a delivery must be matched to that item by the project and title words around it (`src/ai/attribution.ts`), a delivery sent to someone else becomes a question, conditions stay conditional, a later correction word raises a warning, and an unwritten year must be the next such date. A delivery claim changes nothing until the manager ticks it.

These checks cover facts that can be compared. They do not judge tone or catch every unsupported claim, which is why a person reads each email.
