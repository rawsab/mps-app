// Nutrition documents (decision 0102): what the nutrition-documents bucket accepts (migration 00078).

export const NUTRITION_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

/** For the file picker's `accept`. */
export const NUTRITION_DOCUMENT_ACCEPT = Object.keys(EXTENSIONS).join(',');

/** The stored file's extension. Throws for a type the bucket refuses. */
export function nutritionDocumentExtension(type: string): string {
  const extension = EXTENSIONS[type];
  if (!extension) throw new Error('Choose a PDF or a Word document.');
  return extension;
}

/** The problem with a chosen file, or null when it can be uploaded. */
export function nutritionDocumentProblem(file: Pick<File, 'size' | 'type'>): string | null {
  if (!EXTENSIONS[file.type]) return 'Choose a PDF or a Word document.';
  if (!file.size) return 'That file is empty.';
  if (file.size > NUTRITION_DOCUMENT_MAX_BYTES) return 'Documents can be up to 25 MB.';
  return null;
}

export const nutritionDocumentKind = (mimeType: string) => (mimeType === 'application/pdf' ? 'PDF' : 'Word');
