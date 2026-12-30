# Submission note

**Unblock** finds what is overdue on a construction project register, drafts one reminder per late person with AI, and leaves every approval to the project manager. It sends nothing.

**Start it.** Node 22.9 or later and a free Groq key. `npm ci`, copy `.env.example` to `.env.local`, fill in `GROQ_API_KEY`, `npm run dev`, open http://localhost:3000 and drop in the supplied workbook. Without `DATABASE_URL` the register stays in memory until you stop it; with a PostgreSQL URL, run `npm run db:migrate` first and it is kept. With no key at all, `npm run demo` shows the workflow with a stand-in that is not a language model.

**AI in the product.** Groq `openai/gpt-oss-120b` writes the wording of each reminder and reads pasted replies. Code decides what is overdue, the stage, dates, recipients and copies, and checks the model's output. A person approves every email and confirms every receipt.

**How well it does.** On the 15 hard replies it was developed against, the model passed 15, and 2 of 2 paired replies, with no false delivery; a rule-based reader passed 8. Four live emails from an earlier email prompt passed the register checks. A deliberately wrong date is blocked from approval.

A small local model invented "by tomorrow" in its emails; all were blocked, and the screen shows one.

**What does not work yet.** Replies are pasted by hand. On unseen casual wording the delivery checks accepted 9 of 19 real deliveries, asked about the other 10, and let 2 to 3 of 22 wrong ones through. Email wording is checked for facts, not for quality. Built for desktop.

**Made up or mocked.** All data is fictional. No email is sent. `npm run demo` and the browser tests use stand-ins for the model.

**Tools used to build it.** Claude Code (code, tests, documents), ChatGPT (product planning and review). Ollama with `qwen3.5:4b` for development without hosted calls. Compared for accuracy only: Gemini Flash Lite, gpt-oss-20b, Nemotron and GLM (hosted), and Qwen3, Phi-4 mini, Llama 3.2, Gemma 3, SmolLM and Granite (local).

**Demonstration video.** Recorded by browser automation (Playwright), narrated with an AI voice (Kokoro TTS), edited with FFmpeg and Pillow. The app shown is running for real; two summary screens show saved test results.

**Ready-made code.** Next.js, React, Tailwind CSS, Drizzle, node-postgres, ExcelJS, Zod, Lucide, PGlite, Figtree, class-variance-authority, clsx, tailwind-merge, Vitest, Playwright.
