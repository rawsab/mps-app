# 0098: "?" for reps or weight

Matt, 2026-12-05 (decision 0097, Q1). The coach can leave reps or weight as "?". The client sees it and types the real number when training.

- A new value, not null and not zero: reps `{ kind: 'to_find', perSide }` and load `{ mode: 'to_find' }`. Both have no number and no unit.
- Type `?` in the Reps / time or Load cell (grid, spreadsheet, compact Load), or pick the load mode **To find**.
- The client sees `? reps` and `? weight`. What they log is the normal logged set; a logged set cannot itself be "?".
- Database: migrations 73 and 74 (enum values, effort constraint, draft save and read functions). pgTAP: `056_to_find.test.sql`.
- Later weeks stay Matt's choice: copy week 1 and adjust, or note "RIR +1".

Manual checks: type `?` in Reps and Load for a mesocycle exercise, save, publish, and view it as the client (Client preview and Training). Check the client can log real numbers on that set.
