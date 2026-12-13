// The little Markdown Zee writes, as blocks the app draws: paragraphs, headings, bullet and numbered lists, code
// blocks, and **bold** / `code` inside a line. Pure and unit-tested; drawn by src/screens/zee/ZeeText.tsx.

export type Inline = { text: string; bold?: boolean; code?: boolean };
export type Block =
  | { kind: 'para'; parts: Inline[] }
  | { kind: 'heading'; parts: Inline[] }
  | { kind: 'bullet'; parts: Inline[] }
  | { kind: 'number'; n: string; parts: Inline[] }
  | { kind: 'code'; text: string };

/** "**bold**" and "`code`" inside a line. */
export function inline(line: string): Inline[] {
  const out: Inline[] = [];
  for (const piece of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
    if (!piece) continue;
    if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) out.push({ text: piece.slice(2, -2), bold: true });
    else if (piece.startsWith('`') && piece.endsWith('`') && piece.length > 2) out.push({ text: piece.slice(1, -1), code: true });
    else out.push({ text: piece });
  }
  return out;
}

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'para', parts: inline(para.join(' ')) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) code.push(lines[i]);
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const number = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', parts: inline(heading[1]) });
    } else if (bullet) {
      flush();
      blocks.push({ kind: 'bullet', parts: inline(bullet[1]) });
    } else if (number) {
      flush();
      blocks.push({ kind: 'number', n: number[1], parts: inline(number[2]) });
    } else if (!line.trim()) {
      flush();
    } else {
      para.push(line.trim());
    }
  }
  flush();
  return blocks;
}
