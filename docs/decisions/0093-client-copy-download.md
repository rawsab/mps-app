# 0093 — Styled client copy of a program

Date: 2026-12-05 · Status: accepted (owner request) · Built, not yet reviewed by the owner

- **Change.** A program's ⋯ menu has **Download client copy**, a finished file to give the client. A mesocycle downloads a styled spreadsheet (.xlsx); personal training downloads a Word document (.docx). This follows the two template samples: the mesocycle sample is a workbook, the personal training sample is a document.
- **Look.** Black title band with the gold logo, program title and theme, gold section headings, black table headers with gold text, pale grey rows, a gold rule at the start of each day, and the use notice and brand line at the bottom (page footer in Word, last rows of each sheet in Excel). Colours are the app's dark theme. Gold is text only on black and a fill only under black text.
- **Not a backup.** The backup spreadsheet and program file (decision 0062) are unchanged and stay the way to restore. The client copy can't be read back as a program.
- **Contents.** Prescriptions only. The layout is `clientCopy` (`src/domain/programs/clientCopy.ts`), the editor's Spreadsheet columns, with Compact load honoured (decision 0079). Writers: `src/lib/styledXlsx.ts` and `src/lib/docx.ts`, on `fflate`, no new dependency. Every spreadsheet cell is text, so "1-2" stays a range.
- **Not built.** Nutrition programs. Alternatives and demo links.
- **To confirm.** The use notice wording is a placeholder (`CLIENT_COPY_NOTICE`). Matt or the owner should write the real text and any extra details.
- **Manual checks.** Open each file in Excel or Google Sheets and Word or Google Docs. Check the logo shows (Google Sheets handles it least well) and that the colours read in grayscale print.
