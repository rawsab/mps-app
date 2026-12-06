# 0102: Nutrition documents

Matt, 2026-12-05 (decision 0097, Q4). One document per client's nutrition program, sometimes updated during the program. The client sees only the latest version. A new nutrition program gets its own document.

- A **Nutrition document** panel on the nutrition program page. The coach uploads a PDF or Word file (up to 25 MB); each upload is a new version. Earlier versions stay listed with their dates and can be opened or removed.
- The client sees the panel only when a document exists, with the latest version and a download link (signed URL, as with meeting resources).
- Database: migration 78. Private `nutrition-documents` bucket, table `nutrition_documents`, `add_nutrition_document`, `remove_nutrition_document`, `list_nutrition_documents`. RLS and the Storage policy let a client read only the newest row and its file. pgTAP: `059_nutrition_documents.test.sql`.
- Not built: Word preview in the app (files download or open in the viewer), a library of bulking and cutting templates (Matt keeps those; the template library for programs is a separate item), notifying the client when a new version is added.

Manual checks: as the coach open a nutrition program, upload a PDF, then a second file. Check both appear under Earlier versions and the Nutrition document line shows the second. As the client open Nutrition and check only the newer one shows and downloads. Remove the newer one as the coach and check the client now sees the earlier one.
