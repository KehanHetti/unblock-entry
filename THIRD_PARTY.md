# Third-party services, tools and components

## AI

- Groq API serving `openai/gpt-oss-120b`, used by the app to draft emails and read replies.
- Claude Code, an AI coding agent, wrote the code, tests and documents with the entrant directing it.
- ChatGPT, used by the entrant for product planning and review.
- Published agent skill guides used to direct the coding agent, none of them included here: superpowers, ponytail, graphify, karpathy-guidelines, codebase-design, code-review-and-quality, code-review, writing-plans, humanizer, ui-ux-pro-max, impeccable and emil-design-eng.
- The local demo stand-in in `src/ai/local.ts` was written for this project. It is not a third-party model.

## Development without hosted calls

[Ollama](https://ollama.com) (MIT) ran `qwen3.5:4b` (Apache-2.0) on the entrant's computer. No model files are included here.

## Models compared

Compared for accuracy only, on the fictional cases. No model files are included here.

- Hosted, through their own services and terms: Google `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-20b`, and on OpenRouter `nemotron-3.5-super-vl` and `glm-5.3` (the last never answered).
- On the entrant's computer with Ollama: `qwen3:4b` and `qwen3:8b` (Apache-2.0), `phi4-mini` (MIT), and the Llama 3.2 and Gemma 3 models below.
- With llama-cpp-python (MIT): the rest of the table.

| Models | Licence |
|---|---|
| Qwen3 0.6B, 1.7B, 4B; SmolLM2 360M, 1.7B; SmolLM3 3B; Granite 4.0 H Micro | Apache-2.0 |
| Llama 3.2 1B, 3B | Llama 3.2 Community Licence |
| Gemma 3 1B, 4B | Gemma Terms of Use |

## Libraries

| Package | Licence |
|---|---|
| next, react, react-dom | MIT |
| tailwindcss, @tailwindcss/postcss | MIT |
| drizzle-orm | Apache-2.0 |
| drizzle-kit | MIT |
| pg | MIT |
| exceljs | MIT |
| zod | MIT |
| clsx, tailwind-merge | MIT |
| class-variance-authority | Apache-2.0 |
| lucide-react (icons) | ISC |
| @fontsource-variable/figtree (font) | OFL-1.1 |
| @electric-sql/pglite (demo database) | Apache-2.0 |
| typescript, @playwright/test | Apache-2.0 |
| vitest, eslint, eslint-config-next, tsx, type packages | MIT |

## Images

`public/site.svg` was drawn in code for this project. No third-party photo, rendering or logo is used.

This repository has no open-source licence.
