# 0100: Repeating programs

Matt, 2026-12-05 (decision 0097, Q3). A program can repeat until the coach stops it, with no fixed week or day count. Changing one week without the others is optional and low priority, and is not built.

- The coach ticks **Repeats until stopped** in the program details (mesocycle and personal training). It is part of the published document, so it reaches the client on publish.
- The client sees a **Cycle** picker. **+ Start cycle N** opens the next cycle of the same weeks and days with a fresh log. Earlier cycles stay readable as history. Progress, set totals and Stimulus & Fatigue follow the selected cycle.
- No dates or scheduling are needed. Stopping it: untick and publish, or archive or replace the program.
- Database: migration 76. `program_revisions.repeats`; `training_sessions.cycle` (unique per program, day and cycle); `start_session(program, day, cycle)` refuses cycle 2 or more unless the program repeats and the cycle before it has a session; `get_training_log` returns `cycle`. The saved document gains `repeats` only when it is on. pgTAP: `058_repeating_programs.test.sql`.
- **Delete a cycle** (coaches only, never the last one): migration 77, `delete_training_cycle`. It removes that cycle's workouts, sets, swaps and Stimulus & Fatigue answers, and later cycles move down a number. pgTAP is in `058`.
- Not built: a one-week override, cycle-aware client Home or Activity counts (they count sessions across cycles), a cycle number in backups and imports (imports always use cycle 1).

Manual checks: tick Repeats on a mesocycle, publish, open it as the client, log a day, press **+ Start cycle 2**, log the same day again, switch back to Cycle 1 and check its log is unchanged. Untick, publish, and check the picker disappears but old cycles remain.
