# Free models compared

Open-weight models run on AMD Ryzen 7 5800X 8-Core Processor (graphics card off), with no API key and no per-use fee. Each was given the same prompts and checked by the same code as the app. 22 reply cases and 13 reminder emails each, one run per case.

## Accuracy

"Unsafe" counts documents the model said were delivered when they were not. The app never saves one without the manager ticking it.

| Model | Reply cases passed | Unsafe | Delivery | Dates | Asks when unsure | Withdrawals | Emails passing fact checks | Valid structure |
|---|---|---|---|---|---|---|---|---|
| llama3.2:1b | 6/22 | 0 | 13/22 | 19/22 | 22/22 | 20/22 | 10/13 | 35/35 |
| gemma3:4b | 5/22 | 1 | 14/22 | 19/22 | 17/22 | 20/22 | 9/13 | 31/35 |
| llama3.2:3b | 4/22 | 0 | 13/22 | 18/22 | 18/22 | 19/22 | 7/13 | 35/35 |
| gemma3:1b | 1/22 | 0 | 13/22 | 19/22 | 19/22 | 20/22 | 7/13 | 35/35 |

## Speed and footprint

| Model | Seconds per reply (median) | Seconds per email (median) | Output tokens/s | Tokens per call | Load (s) | Peak memory (MB) | Download (MB) | Licence |
|---|---|---|---|---|---|---|---|---|
| llama3.2:1b | 15.5 | 4.6 | 7.5 | 757 | – | 1523 | 1321 | see model card |
| gemma3:4b | 13.0 | 26.6 | 1.7 | 658 | – | 2889 | 3350 | see model card |
| llama3.2:3b | 21.2 | 11.6 | 9.3 | 806 | – | 2568 | 2019 | see model card |
| gemma3:1b | 4.4 | 5.2 | 21.8 | 687 | – | 883 | 806 | see model card |

## Reading these figures

- The application writes every item line, date and blocker itself, so email fact checks mostly show that the model did not add a date or claim of its own. They do not measure how well it writes.
- Tokens per second includes the time to read the prompt, so it is lower than a generation-only figure.
- These are development cases seen while building the app, run once. Treat small differences as noise.
- Hosted services such as Groq were not measured: no key was available.

Reproduce: `pip install llama-cpp-python`, then `python scripts/model-server.py model.gguf` and, in another terminal, `AI_BASE_URL=http://127.0.0.1:8099/v1 npm run eval -- --quick --out NAME "path/to/workbook.xlsx"`, then `node scripts/compare.mjs`.
