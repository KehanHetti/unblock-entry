# Unblock

Know what's holding up your project.

Unblock helps a construction project manager chase overdue drawings, reports and sign-offs. It reads the outstanding-items workbook, works out who needs a reminder, drafts one email per person with AI and waits for approval. It never sends email.

## What it does

- Loads an `.xlsx` register and flags missing or wrong values by sheet and row.
- Shows overdue items by project, by person and by the milestone they block.
- Drafts a friendly, firm or escalation email, and blocks approval if it does not match the register.
- Marks items received, shows the effect first and expires approvals that are now out of date.
- Reads a pasted reply, quotes its evidence and saves only what the manager ticks.
- Exports the updated register to Excel.

## Run it

Needs Node 22.9 or later and a free Groq key.

```bash
npm ci
cp .env.example .env.local   # set GROQ_API_KEY
npm run dev
```

Open http://localhost:3000 and drop in the workbook, which is not part of this repository. With `DATABASE_URL` empty, data is held in memory until you stop the app. To keep it, set a PostgreSQL URL and run `npm run db:migrate` first.

| Command | AI |
|---|---|
| `npm run dev` | Groq `openai/gpt-oss-120b` |
| `npm run dev:local` | `qwen3.5:4b` in Ollama on your computer |
| `npm run demo` | No key needed. A small stand-in classifier, not a language model |

## AI and safeguards

Code decides what is overdue, the reminder stage, dates and recipients. AI writes the wording and reads replies, code checks its output, and a person approves every email and confirms every receipt. Results are in [EVALUATION.md](EVALUATION.md) and known gaps in [LIMITATIONS.md](LIMITATIONS.md).

## Tests

```bash
npm test          # persistence tests need an empty PostgreSQL database in TEST_DATABASE_URL
npm run typecheck
npm run lint
npm run e2e       # needs E2E_DATABASE_URL and the workbook
```

## Stack

Next.js, React, TypeScript, Tailwind CSS, PostgreSQL, Drizzle, ExcelJS, Zod, Vitest, Playwright.

More: [Architecture](ARCHITECTURE.md), [Decisions](DECISIONS.md), [Third-party code](THIRD_PARTY.md)
