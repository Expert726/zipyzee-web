import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { DocError, docHtml, readDoc, type DocPara } from '@/tools/doc/readDoc';

// fixtures/sample.doc: a Word 97 file written by macOS textutil (heading, centred bold line, italic / underline /
// strike / red / 20 pt runs, right-aligned line, a 3 x 2 table, Urdu text)
const cfb = (b: Uint8Array) => XLSX.CFB.read(b, { type: 'array' });
const bytes = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'sample.doc')));

describe('readDoc (.doc, Word 97-2003)', () => {
  const blocks = readDoc(bytes, cfb);
  const paras = blocks.filter((b): b is DocPara => b.kind === 'p');
  const text = (p: DocPara) => p.runs.map((r) => r.text).join('');

  it('reads the text in order, Urdu included', () => {
    const all = paras.map(text).join('\n');
    expect(all).toContain('ZipyZee Report');
    expect(all.indexOf('Centered bold line')).toBeLessThan(all.indexOf('After the table'));
    expect(all).toContain('اردو متن اور');
  });

  it('reads alignment and run formatting', () => {
    expect(paras.find((p) => text(p) === 'Centered bold line')?.align).toBe('center');
    expect(paras.find((p) => text(p).startsWith('Right aligned'))?.align).toBe('right');
    const runs = paras.find((p) => text(p).startsWith('Normal text'))!.runs;
    expect(runs.find((r) => r.text === 'italic')?.italic).toBe(true);
    expect(runs.find((r) => r.text === 'underline')?.underline).toBe(true);
    expect(runs.find((r) => r.text === 'strike')?.strike).toBe(true);
    // textutil stored the HTML's #C00000 as B00004 and 20pt as 26.5 pt: the values in the file
    expect(runs.find((r) => r.text === 'red words')?.color).toBe('B00004');
    expect(runs.find((r) => r.text === 'big 20pt text')?.sizePt).toBe(26.5);
    expect(runs.filter((r) => r.text.includes(' and '))).toHaveLength(2);
  });

  it('reads the table as rows and cells', () => {
    const table = blocks.find((b) => b.kind === 'table');
    expect(table && table.kind === 'table' && table.rows.map((r) => r.map((c) => c.map(text).join(' ')))).toEqual([
      ['Platform', 'Users'],
      ['Android', '12,400'],
      ['Website', '8,900'],
    ]);
  });

  it('makes HTML with the text escaped', () => {
    const html = docHtml([{ kind: 'p', runs: [{ text: '<b>&', bold: true }] }]);
    expect(html).toBe('<p><span style="font-weight:700">&lt;b&gt;&amp;</span></p>');
  });

  it('refuses a file that is not a Word document', () => {
    expect(() => readDoc(new Uint8Array([1, 2, 3, 4]), cfb)).toThrow(DocError);
  });
});
