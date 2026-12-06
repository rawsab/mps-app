# 0103: Day notes

Matt, 2026-12-05 (decision 0097, Q7). Notes for each day and each exercise, both collapsible so they are not in the way when empty. For personal training the day note replaces the email he sends with the client's copy, so it must appear in the client copy below the day (decision 0093).

- Exercise notes already existed and sit inside the collapsed **Exercise details**. No change.
- New: a **Day notes** section on each day in List View, closed while empty. Up to 5000 characters.
- The client sees it at the top of the day, open, under **Notes from your coach**. Nothing shows when the day has no note.
- The client copy (spreadsheet and Word) gets a one-cell row, "Notes: …", directly below that day's exercises (italic in Word).
- Database: migration 79 (`workout_days.notes`, draft save and read, training log). The saved document carries `notes` only when a day has one. pgTAP: `060_day_notes.test.sql`.
- Not built: day notes in the Spreadsheet, Session and Grid editors (List View and the Client preview pencil are the places to edit them), and in the backup spreadsheet.

Manual checks: add a day note in List View, publish, open the day as the client and check it shows at the top. Download the client copy as a spreadsheet and as a Word file and check the note sits below that day.
