# Evaluation

## Status

The current prompts are `reply-3` for replies and `draft-6` for emails. The hosted evaluation below is historical: it used `reply-3` with the earlier `draft-4`, run once on Groq `openai/gpt-oss-120b` on 30 December 2026 UTC: 21 requests, no retries, no errors. Saved in `eval/results/2026-12-30T04-19-36-711Z.json`.

| Live result | Raw model | After the checks |
|---|---|---|
| Hard replies | 15/15 | 15/15 |
| Paired replies | 2/2 | 2/2 |
| False deliveries, or deliveries on the wrong item | 0 | 0 |
| Correct deliveries kept | 8/8 | 8/8 |
| Emails passing the register checks | 4/4 | 4/4 |

**These are development cases.** The prompt and checks were revised after reading how earlier runs failed on them, so 15/15 is not a measure of unseen wording. The untouched set below is, and it has not been run live. An earlier run with `reply-2` passed 13/15. The rule-based reader used in demo mode passes 8/15 alone.

Since that run the email prompt became `draft-5` (the item order field was removed and the wording rules tightened). `draft-5` has not been run on Groq.

### Models on this computer (Ollama)

Run on 30 December 2026 UTC with no hosted calls, prompts `reply-3` and `draft-5`, one request at a time, 4 CPU threads, the model on an RTX 3060. Files and settings are in `eval/results/models-local/`.

| Model | Hard replies: model, then with checks | Paired | Emails passing checks | Correct deliveries kept | False deliveries | Needless questions | Median s | Peak GPU memory |
|---|---|---|---|---|---|---|---|---|
| qwen3.5:4b | 8, 11 of 15 | 2/2 | 4/4 | 5/8 | 0 | 2 | 1.8 | 5.8 GB |
| qwen3:4b | 3, 11 of 15 | 2/2 | 0/4 | 7/8 | 0 | 12 | 2.9 | not logged |
| qwen3:8b | 3, 10 of 15 | 1/2 | 1/4 | 7/8 | 0 | 11 | 4.1 | 7.3 GB |
| phi4-mini | 1, 6 of 15 | 0/2 | 3/4 | 0/8 | 0 | 2 | 0.9 | 4.9 GB |

For comparison: Groq gpt-oss-120b 15/15 live (13/15 with the earlier prompt), gpt-oss-20b 12/15 historical, the rule-based reader 8/15 alone and 9/15 with checks. On the 32 holdout replies, which no model had answered before, qwen3.5:4b passed 12 alone and 16 with checks, kept 10 of 12 deliveries and proposed no false one.

The `qwen3` and `phi4` emails mostly failed for adding deadlines such as "by tomorrow", which the register does not give; the check blocked each one. [eval/ai-vs-template-local.md](eval/ai-vs-template-local.md) shows the qwen3.5:4b emails. One of them says a study "needs to be done immediately", urgency the register does not state and no check catches. The checks were written against the 15 hard replies, so their gains there are development figures. Speed and memory were measured; power and laptop heat were not.

The email prompt is now `draft-6` (plainer wording, one direction for dependencies) and the checks also block "immediately", "by close of business" and similar. `draft-6` was checked on the four representative emails with `qwen3.5:4b` only; all four passed. It has not been run on Groq.

AI checks also shows two things computed from `eval/results/models-local/`: a deadline a local model really invented (8 emails across the saved runs, all blocked) and the 32 holdout replies (12 alone, 16 with checks, 10 of 12 deliveries kept, no false one).

### Recorded answers replayed through the current checks

`npm run replay -- "path/to/workbook.xlsx"` feeds every saved model answer through the checks with the network switched off.

| Model | Hard replies, original checks | current | False deliveries, original | current |
|---|---|---|---|---|
| gpt-oss-120b | 13/15 | 15/15 | 0 | 0 |
| gpt-oss-20b | 12/15 | 15/15 | 0 | 0 |
| gemini-3.1-flash-lite | 12/15 | 15/15 | 1 | 0 |
| gemini-3.5-flash-lite | 9/15 | 14/15 | 1 | 0 |
| nemotron-3.5-super-vl | 13/15 | 14/15 | 0 | 0 |
| All 24 recorded runs, every reply case | 135/442 | 184/442 | 86 | 0 |

All 41 correct deliveries proposed by hosted models are still accepted. Small local models keep 22 and have 8 turned into questions, the same count as the original checks plus two. Their suggestions that ask the manager rose from 103 of 532 to 218 of 528, and 8 unsupported dates remain.

Read these with care. The checks were written after reading these failures, so they are development figures. Older records kept the answer after the old checks, so where a promise had been turned into "no exact date" the replay rebuilds it from the date wording the model gave. Replaying the original checks on the rebuilt answers gives the recorded result for all 442.

### Blind tests of the checks

Two sets of made-up replies were written by separate agents that saw no code. They measure the checks, not any model.

`eval/holdout.json`, 32 replies (`npx tsx scripts/holdout.ts`):

| Measure | Original checks | First version | Current |
|---|---|---|---|
| Correct answers left correct | 32/32 | 29/32 | 32/32 |
| Invented "it was sent" claims that get through | 32/32 | 7/32 | 0/32 |

`eval/attribution.json`, 35 "this item was sent" claims aimed at the right and wrong documents (`npx tsx scripts/attribution.ts`):

| Measure | Previous checks | Current, first run | Current, after fixes |
|---|---|---|---|
| Correctly accepted | 17 | 11 | 17 |
| Correctly held | 4 | 16 | 17 |
| Needless questions | 1 | 7 | 1 |
| Unsafe | 13 | 1 | 0 |
| of which on the wrong item | 7 | 0 | 0 |

The first-run column is the fair one: everything after it was tuned on the cases. Expect new wording to do worse than the last column. The remaining needless question is "the sparky paperwork", slang for one of two certificates.

### Untouched set: the number to believe

`eval/final.json` has 41 delivery claims in casual, abbreviated wording, written by a separate agent that saw no code. It was run once before any change was made against it, and nothing has been tuned on it since. `npx tsx scripts/attribution.ts eval/final.json`

| Measure | First run |
|---|---|
| Real deliveries accepted | 9/19 (47%) |
| Real deliveries turned into a question | 10/19 |
| Claims that should be held, and were | 19/22 |
| Unsafe (held claim accepted) | 3/22, one of them on the wrong item |
| Precision of accepted deliveries | 9/12 (75%) |

A later code review led to general fixes; the same set then gave 9 accepted and 2 unsafe (precision 9/11). Its cases were not read or tuned against, but only the first run is blind. The version before this round scored 9 accepted and 4 unsafe on it. So the checks generalise much less well than the tuned sets suggest: about half of casually worded real deliveries become a question, and a few wrong claims still pass. The manager opening the attachment remains the real safeguard.

### Reminder emails

The application now writes the subject, the heading above the list, days overdue, missed promises and the copy line, so the three stages differ whichever model writes the rest.

| Criterion | How it is judged | Result |
|---|---|---|
| Factual accuracy | Register checks on 29 recorded hosted emails, rebuilt | 28/29 pass; the other is blocked for inventing a conversation |
| Unsupported claims | Same checks: new dates, deadlines, threats, copies, conversations | as above |
| Recipient appropriateness | Right person greeted and addressed | 29/29. Tone by recipient type is asked for in the prompt and not measured |
| Tone differentiation | Subject and heading differ by stage (tested) | yes. Model wording not measured (the hosted run used `draft-4`) |
| Actionability | A date or status is asked for | firm and escalation always (heading); friendly depends on the model |
| Conciseness | Model wording is limited to an opening and a closing | not scored |
| Naturalness | Read by a person | not scored (the hosted run used `draft-4`) |
| Usefulness to a project manager | Read by a person | not scored: needs you |

### AI wording against a template

[eval/ai-vs-template.md](eval/ai-vs-template.md) puts the four live emails beside a fill-in template built from the same register facts. The model adds a lead-in that names what the person's work is holding up, and a next step. It also repeats the request: in the two firm emails the date is asked for two or three times. Its order of items matched the register order in all four. [eval/human-scorecard.md](eval/human-scorecard.md) is for a person to score them.

To repeat the run:

```bash
EVAL_DELAY_MS=11000 AI_RETRIES=0 npm run eval -- --quick --max-calls 21 "path/to/workbook.xlsx"
npx tsx scripts/compare-drafts.ts "path/to/workbook.xlsx"
```

21 requests at most. `AI_RETRIES=0` means one request per call; a rate-limited case is recorded as not scored. Each run is written to a new dated file, so earlier results stay, and AI checks shows the newest one when the database holds none.

### Reading the numbers

| Kind of figure | Where it comes from |
|---|---|
| Raw hosted model | `rawPass` in a saved run ("Before safeguards" on screen) |
| After the checks | `passed` in the same run |
| Historical replay | `npm run replay`: old answers, current checks, no calls |
| Local models | `eval/results/models*` and MODEL_COMPARISON*.md |
| Human email judgement | eval/human-scorecard.md, unscored |
| Deliberate fault | "Run wrong-date test"; not a model mistake |

### Free open-weight models

Eleven models were run on a 4-core cloud processor with no graphics card, with no key and no fee. Full tables are in [MODEL_COMPARISON.md](MODEL_COMPARISON.md). On the 17 reply cases every model ran, Qwen3 4B did best with 10, and it still claimed 5 deliveries that had not happened. The next best, Gemma 3 4B, passed 5. A reply took about 30 seconds with either. None of these is reliable enough to read replies without the manager checking every suggestion.

The emails from the three 4B-class models (Qwen3 4B, Gemma 3 4B, Granite 3B) were also read by Claude, the coding agent. All 12 passed the fact checks, but some had faults the checks do not catch:

- Qwen3 4B reversed two blockers: it said the fee proposal was waiting on the consultant award, when the award is waiting on the proposal.
- Qwen3 4B copied a register note, "No reply to either reminder", into an email addressed to the person it describes.
- Granite asked the reader to review "the attached items". Nothing is attached.
- Gemma and Granite wrote filler such as "No specific issues are noted for this item" or "None".

The manager has to read each email before approving it.

### Local demo stand-in (not a language model)

| Set | Passed | Unsafe closures proposed |
|---|---|---|
| Reminder drafts (fixed wording) | 13 of 13 | not applicable |
| Reply cases | 8 of 15 (failed 01, 02, 03, 11, 12, 14, 15) | 0 |
| Near-identical reply pair | 2 of 2 | 0 |
| Reworded replies | 4 of 5 (failed P1) | 0 |

Full output is in `eval/results/local-demo.json`. These are development figures: the classifier was written and adjusted by someone who had seen these cases, so they overstate how it would do on new replies. The draft result only shows that fixed wording passes the checks. Do not quote any of these as AI performance in the video.

## Method

Each case is run once and the first answer is what gets recorded. A network or service error is "not scored". An answer that is not valid JSON or does not match the expected structure is a failure. Expected answers are in `eval/cases.ts` and are never put in a prompt.

A draft passes when the deterministic checks find no error. That is a check on facts; whether the tone suits the stage still needs a person, so each draft is saved for review.

A reply passes when the model gives some reading of the message; delivery claims, firm dates, conditional dates and withdrawals match exactly and name the right item; items still to come are recognised; and it asks for clarification where one is needed. Each reply is scored twice: on the model's own answer, where a rejected suggestion fails the case (before safeguards), and on what survives the checks (after). A delivery claim that should not be there is counted separately as an unsafe closure.

The reworded replies were written by the same author as the prompts, so treat them as a sanity check and not as an independent test.

## What has been tested without a model

- Rules, workbook import, checkers, scoring and persistence: `npm test`.
- The whole workflow in a browser against a stand-in AI server: `npm run e2e`.
- A deliberate wrong-date test, on screen under AI checks, shows the draft check blocking a changed deadline. It is an injected fault, not a mistake the model made.
