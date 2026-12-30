# Model benchmarks

All models on the same cases from the supplied workbook. One run each.

## Accuracy, sorted by hard replies passed

| Model | Where | Hard replies | Email fact checks | Near-identical pair | Reworded replies | Failed calls |
|---|---|---|---|---|---|---|
| nemotron-3.5-super-vl (OpenRouter) | Hosted | 13/15 | 4/4 | 2/2 | not run | 0 |
| gpt-oss-120b (Groq) | Hosted | 13/15 | 13/13 | 2/2 | 4/5 | 0 |
| gemini-3.1-flash-lite (Google) | Hosted | 12/15 | 4/4 | 2/2 | not run | 0 |
| gpt-oss-20b (Groq) | Hosted | 12/15 | 4/4 | 2/2 | not run | 0 |
| gemini-3.5-flash-lite (Google) | Hosted | 9/15 | 4/4 | 2/2 | not run | 0 |
| llama3.2:1b | Local, RTX 3060 | 4/15 | 11/13 | 0/2 | 2/5 | 2 |
| llama3.2:1b | Local, CPU only | 4/15 | 10/13 | 0/2 | 2/5 | 0 |
| gemma3:1b | Local, RTX 3060 | 2/15 | 4/13 | 0/2 | 0/5 | 0 |
| gemma3:4b | Local, RTX 3060 | 2/15 | 9/13 | 0/2 | 3/5 | 4 |
| llama3.2:3b | Local, RTX 3060 | 2/15 | 12/13 | 0/2 | 1/5 | 0 |
| gemma3:4b | Local, CPU only | 2/15 | 9/13 | 0/2 | 3/5 | 4 |
| llama3.2:3b | Local, CPU only | 2/15 | 7/13 | 0/2 | 2/5 | 0 |
| gemma3:1b | Local, CPU only | 1/15 | 7/13 | 0/2 | 0/5 | 0 |

## Speed and tokens, sorted by median time

| Model | Where | Median s | 90th pct s | Total min | Tokens in | Tokens out | Output tokens/s | Retries | Cost |
|---|---|---|---|---|---|---|---|---|---|
| gemini-3.1-flash-lite (Google) | Hosted | 0.8 | 1.2 | 0.3 | 12611 | 3147 | 172 | 0 | $0 |
| gpt-oss-20b (Groq) | Hosted | 0.9 | 1.4 | 0.3 | 17991 | 14287 | 688 | 0 | $0 |
| gemini-3.5-flash-lite (Google) | Hosted | 0.9 | 1.0 | 0.3 | 12611 | 2508 | 128 | 0 | $0 |
| gemma3:1b | Local, RTX 3060 | 1.3 | 1.8 | 2.0 | 19945 | 4470 | 38 | 0 | $0 |
| llama3.2:1b | Local, RTX 3060 | 1.3 | 2.7 | 2.3 | 17981 | 6321 | 46 | 0 | $0 |
| gemma3:4b | Local, RTX 3060 | 1.4 | 8.0 | 1.3 | 18002 | 2407 | 32 | 3 | $0 |
| llama3.2:3b | Local, RTX 3060 | 2.2 | 4.9 | 1.9 | 19036 | 9050 | 79 | 0 | $0 |
| gemma3:1b | Local, CPU only | 4.6 | 7.8 | 3.1 | 19945 | 4092 | 22 | 0 | $0 |
| llama3.2:1b | Local, CPU only | 8.0 | 26.4 | 16.6 | 19036 | 7457 | 7 | 2 | $0 |
| gpt-oss-120b (Groq) | Hosted | 9.9 | 12.2 | 4.6 | 28248 | 19190 | 69 | 40 | $0 |
| gemma3:4b | Local, CPU only | 13.2 | 29.3 | 23.8 | 17987 | 2418 | 2 | 7 | $0 |
| llama3.2:3b | Local, CPU only | 20.0 | 27.5 | 16.5 | 19036 | 9177 | 9 | 3 | $0 |
| nemotron-3.5-super-vl (OpenRouter) | Hosted | 29.5 | 36.8 | 10.7 | 12956 | 49282 | 77 | 0 | $0 |

## Reading these figures

- Hosted runs other than gpt-oss-120b used quick mode: 4 emails instead of 13, and no reworded replies. Hard replies and the pair are comparable across all models.
- The application writes item lines and dates itself, so email checks mostly show the model added no false date or claim. They do not measure writing quality.
- gpt-oss-120b times include waits for rate limits (40 retries), so its real speed is faster.
- Failed calls are left out of time and token figures.
- These cases were seen while building the app. Treat small differences as noise.
- Did not run: z-ai/glm-5.3 on OpenRouter (overloaded upstream, HTTP 429) and qwen3.8-27b on Groq (one request exceeds its free output limit per minute).

A separate set of runs on a cloud 4-core CPU, without a graphics card, is in [MODEL_COMPARISON.md](MODEL_COMPARISON.md). Its times are from different hardware, so do not compare them with the times above.
