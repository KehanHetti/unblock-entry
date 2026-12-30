# Plan, overnight round of 2026-12-30

Base: `ui-clarity` 2785ac9 (stable, recording). Work: `generalize`.

1. Blind set written by a separate agent before any code change; answers frozen and hashed.
2. Fix safeguards only (no prompt change, so hosted behaviour during recording is unchanged). Failing test first.
3. One local inference pass on the blind set; score the same raw answers with old and new safeguards.
4. Local draft examples on an unfamiliar register.
5. Measure 10 to 10,000 items; fix material bottlenecks only.
6. Full tests, replay, browser run, two independent code reviews.
7. Stop servers, unload the model.

Thermals: no CPU sensor, so GPU inference with 4 CPU threads. Batches of 3, 30 s apart; pause at 65 C until below 55, cancel at 68, stop at 70.
