# Free models compared

Open-weight models run on a 4-core CPU (Intel Xeon 2.1 GHz, no GPU), with no API key and no per-use fee. Each was given the same prompts and checked by the same code as the app. 17 reply cases and 4 reminder emails each, one run per case.

## Accuracy

"Unsafe" counts documents the model said were delivered when they were not. The app never saves one without the manager ticking it.

| Model | Reply cases passed | Unsafe | Delivery | Dates | Asks when unsure | Withdrawals | Emails passing fact checks | Valid structure |
|---|---|---|---|---|---|---|---|---|
| Qwen3 4B Instruct | 10/17 | 5 | 12/17 | 16/17 | 15/17 | 16/17 | 4/4 | 21/21 |
| Gemma 3 4B | 5/17 | 4 | 8/17 | 15/17 | 17/17 | 16/17 | 4/4 | 21/21 |
| Granite 4.0 H Micro 3B | 4/17 | 6 | 6/17 | 16/17 | 15/17 | 15/17 | 4/4 | 21/21 |
| SmolLM3 3B | 3/17 | 10 | 9/17 | 14/17 | 13/17 | 15/17 | 3/4 | 21/21 |
| Qwen3 1.7B | 3/17 | 16 | 6/17 | 15/17 | 15/17 | 14/17 | 4/4 | 21/21 |
| Qwen3 0.6B | 3/17 | 17 | 8/17 | 15/17 | 12/17 | 15/17 | 2/4 | 21/21 |
| SmolLM2 360M | 1/17 | 12 | 2/17 | 13/17 | 11/17 | 14/17 | 3/4 | 19/21 |
| Gemma 3 1B | 0/17 | 1 | 8/17 | 15/17 | 12/17 | 15/17 | 4/4 | 21/21 |
| SmolLM2 1.7B | 0/17 | 1 | 9/17 | 15/17 | 12/17 | 15/17 | 3/4 | 21/21 |
| Llama 3.2 1B | 0/17 | 1 | 2/17 | 2/17 | 2/17 | 2/17 | 2/4 | 7/21 |
| Llama 3.2 3B | 0/17 | 8 | 4/17 | 14/17 | 13/17 | 11/17 | 3/4 | 18/21 |

## Speed and footprint

| Model | Seconds per reply (median) | Seconds per email (median) | Output tokens/s | Tokens per call | Load (s) | Peak memory (MB) | Download (MB) | Licence |
|---|---|---|---|---|---|---|---|---|
| Qwen3 4B Instruct | 30.4 | 20.7 | 4.4 | 952 | 0.8 | 5610 | 2498 | Apache-2.0 |
| Gemma 3 4B | 35.4 | 27.7 | 3.4 | 935 | 11.7 | 5609 | 2490 | Gemma Terms |
| Granite 4.0 H Micro 3B | 48.8 | 23.0 | 6.1 | 1028 | 20.5 | 4040 | 1943 | Apache-2.0 |
| SmolLM3 3B | 21.7 | 31.9 | 3.9 | 917 | 8.5 | 4193 | 1915 | Apache-2.0 |
| Qwen3 1.7B | 30.5 | 17.7 | 7.5 | 1020 | 0.6 | 2779 | 1107 | Apache-2.0 |
| Qwen3 0.6B | 13.9 | 12.4 | 14.5 | 1055 | 0.8 | 1391 | 484 | Apache-2.0 |
| SmolLM2 360M | 15.4 | 7.6 | 20.2 | 1112 | 0.3 | 594 | 271 | Apache-2.0 |
| Gemma 3 1B | 19.9 | 16.7 | 6.6 | 992 | 0.3 | 1630 | 806 | Gemma Terms |
| SmolLM2 1.7B | 27.3 | 11.1 | 11.0 | 1122 | 9.6 | 2958 | 1056 | Apache-2.0 |
| Llama 3.2 1B | 42.3 | 14.5 | 13.3 | 1062 | 0.4 | 1800 | 771 | Llama 3.2 Community |
| Llama 3.2 3B | 57.2 | 23.8 | 5.8 | 1110 | 22.5 | 4543 | 2019 | Llama 3.2 Community |

## Reading these figures

- The application writes every item line, date and blocker itself, so email fact checks mostly show that the model did not add a date or claim of its own. They do not measure how well it writes.
- Tokens per second includes the time to read the prompt, so it is lower than a generation-only figure.
- These are development cases seen while building the app, run once. Treat small differences as noise.
- Hosted services such as Groq were not measured: no key was available.

Reproduce: `pip install llama-cpp-python`, then `python scripts/model-server.py model.gguf` and, in another terminal, `AI_BASE_URL=http://127.0.0.1:8099/v1 npm run eval -- --quick --out NAME "path/to/workbook.xlsx"`, then `node scripts/compare.mjs`.
