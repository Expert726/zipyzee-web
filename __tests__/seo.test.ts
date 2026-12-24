import { describe, expect, it } from 'vitest';
import { urWeb } from '@/i18n/urWeb';
import { ur } from '@/i18n/ur';
import { TOOL_CONTENT } from '@/seo/toolContent';
import { getTool } from '@/tools/registry';

describe('search text', () => {
  it('is only written for tools that work on the web', () => {
    for (const id of Object.keys(TOOL_CONTENT)) expect(getTool(id)?.web, id).toBe(true);
  });

  it('has Urdu for every sentence and fits a search result', () => {
    const urdu: Record<string, string> = { ...ur, ...urWeb };
    for (const [id, c] of Object.entries(TOOL_CONTENT)) {
      for (const s of [c.title, c.description, ...c.steps, ...c.faq.flat()]) expect(urdu[s], `${id}: ${s}`).toBeTruthy();
      expect(c.title.length, id).toBeLessThanOrEqual(50); // " | ZipyZee" is added
      expect(c.description.length, id).toBeLessThanOrEqual(160);
    }
  });
});
