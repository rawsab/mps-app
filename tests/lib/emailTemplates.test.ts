import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMAILS, fillTemplate, renderHtml } from '../../scripts/emails/templates';

const vars = { SiteURL: '.', ConfirmationURL: 'https://x.test/c', Email: 'a@example.test', NewEmail: 'b@example.test', Data: { display_name: 'Jo', invited_by: 'Matt' } };

describe('auth email templates', () => {
  for (const e of EMAILS) {
    it(`${e.key}: committed HTML is current and fills with no placeholders left`, () => {
      expect(readFileSync(`supabase/templates/${e.key}.html`, 'utf8')).toBe(renderHtml(e));
      expect(fillTemplate(renderHtml(e), vars)).not.toMatch(/\{\{|\}\}/);
      if (e.button) expect(renderHtml(e)).toContain('{{ .ConfirmationURL }}');
    });
  }

  it('invite switches wording on staff and falls back when invited_by is empty', () => {
    const html = renderHtml(EMAILS.find((e) => e.key === 'invite')!);
    expect(fillTemplate(html, vars)).toContain('Matt created your client account');
    expect(fillTemplate(html, { ...vars, Data: { ...vars.Data, staff: true } })).toContain('your coach account');
    expect(fillTemplate(html, { ...vars, Data: { display_name: 'Jo' } })).toContain('Modern Physique Systems created your');
  });
});
