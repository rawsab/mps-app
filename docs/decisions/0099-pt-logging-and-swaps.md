# 0099: Personal training logging and exercise swaps

Matt, 2026-12-05 (decision 0097, Q2). PT clients write down what they did and can swap an exercise. The program stays exactly as written, and the coach sees what the client did next to it. Most clients will not use it.

- Personal training programs now use the same set log as mesocycles (weight and reps per set). Set totals and Stimulus & Fatigue stay mesocycle only.
- **I did a different exercise** under each exercise opens a free-text name, saved for that session only. The prescribed exercise is untouched. Clearing the box removes the swap.
- The coach (and the client) see "Did instead: …" under the planned exercise in the Client log view.
- Database: migration 75 (`start_session` allows PT, table `session_exercise_swaps` with RLS and no direct writes, `save_exercise_swap`, `get_training_log` returns `swaps`). pgTAP: `057_pt_logging_swaps.test.sql`.
- Not built: progress and streak stats from PT logs, picking from a list of exercises.

Manual checks: as a PT client open a published PT program day, add sets, type a swap, reload. As the coach open the client's log for that program and check "Did instead" shows beside the planned exercise.
