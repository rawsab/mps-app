import { describe, expect, it } from 'vitest';
import { nutritionDocumentExtension, nutritionDocumentProblem } from '@/domain/nutritionDocuments';

describe('nutrition documents', () => {
  it('accepts PDF and Word files and refuses the rest', () => {
    expect(nutritionDocumentProblem({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(nutritionDocumentProblem({ type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 1000 })).toBeNull();
    expect(nutritionDocumentProblem({ type: 'image/png', size: 1000 })).toMatch(/PDF or a Word/);
    expect(nutritionDocumentExtension('application/msword')).toBe('doc');
    expect(() => nutritionDocumentExtension('video/mp4')).toThrow();
  });

  it('refuses empty and oversized files', () => {
    expect(nutritionDocumentProblem({ type: 'application/pdf', size: 0 })).toBe('That file is empty.');
    expect(nutritionDocumentProblem({ type: 'application/pdf', size: 26 * 1024 * 1024 })).toMatch(/25 MB/);
  });
});
