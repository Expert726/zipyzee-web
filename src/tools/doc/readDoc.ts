// Old Word files (.doc, Word 97-2003) read in the browser, for Word to PDF. A .doc is a "compound file" (opened with
// the CFB reader inside SheetJS, already in the site); its WordDocument stream starts with the FIB, which says where
// the text pieces are (the CLX in the 0Table / 1Table stream) and where the character and paragraph formatting tables
// are (PlcBteChpx / PlcBtePapx -> 512-byte FKP pages). Read here: the main text in order (fields show their result),
// paragraphs with alignment, indents and heading styles (built-in styles 1-9), runs with bold, italic, underline,
// strike, size and colour, tables (cell and row marks), line and page breaks. Not read: pictures, headers and
// footers, footnotes, fonts and the page size (A4 or Letter is used). Word 6 / 95 and password-protected files are
// refused with a reason. Pure apart from the CFB reader; unit-tested.

export type DocRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; sizePt?: number; color?: string };
export type DocPara = { kind: 'p'; runs: DocRun[]; align?: 'left' | 'center' | 'right' | 'justify'; heading?: number; indentPt?: number; firstPt?: number; pageBreakBefore?: boolean };
export type DocTable = { kind: 'table'; rows: DocPara[][][] };
export type DocBlock = DocPara | DocTable | { kind: 'pagebreak' };

export class DocError extends Error {
  constructor(public reason: 'encrypted' | 'old' | 'damaged') {
    super(reason);
  }
}

// Word's 16 basic colours (sprmCIco)
const ICO = ['', '000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0'];

type Sprm = { op: number; arg: Uint8Array };
type Range = { start: number; end: number; sprms: Sprm[]; istd?: number };

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** A grpprl (list of property changes) as sprms. */
export function readSprms(b: Uint8Array, start: number, end: number): Sprm[] {
  const out: Sprm[] = [];
  let i = start;
  while (i + 2 <= end) {
    const op = u16(b, i);
    i += 2;
    const spra = op >> 13;
    let len = [1, 1, 2, 4, 2, 2, -1, 3][spra];
    if (len < 0) {
      // variable: one length byte (two for the table-definition sprms)
      if (op === 0xd608 || op === 0xd606) {
        len = u16(b, i) + 1;
        i += 1;
      } else {
        len = b[i];
        i += 1;
      }
    }
    if (i + len > end) break;
    out.push({ op, arg: b.subarray(i, i + len) });
    i += len;
  }
  return out;
}

/** The runs of one formatting table (CHPX when papx is false, PAPX when true), by file position. */
function readFkps(word: Uint8Array, table: Uint8Array, fc: number, lcb: number, papx: boolean): Range[] {
  const out: Range[] = [];
  if (!lcb || fc + lcb > table.length) return out;
  const n = (lcb - 4) / 8;
  for (let k = 0; k < n; k++) {
    const pn = u32(table, fc + (n + 1) * 4 + k * 4) & 0x3fffff;
    const base = pn * 512;
    if (base + 512 > word.length) continue;
    const page = word.subarray(base, base + 512);
    const crun = page[511];
    for (let r = 0; r < crun; r++) {
      const start = u32(page, r * 4);
      const end = u32(page, (r + 1) * 4);
      const at = (crun + 1) * 4 + r * (papx ? 13 : 1);
      const off = page[at] * 2;
      if (!off) {
        out.push({ start, end, sprms: [] });
        continue;
      }
      if (papx) {
        let cb = page[off];
        let p = off + 1;
        let size: number;
        if (cb === 0) {
          cb = page[p];
          p += 1;
          size = cb * 2;
        } else size = cb * 2 - 1;
        const istd = u16(page, p);
        out.push({ start, end, istd, sprms: readSprms(page, p + 2, Math.min(511, p + size)) });
      } else {
        const cb = page[off];
        out.push({ start, end, sprms: readSprms(page, off + 1, Math.min(511, off + 1 + cb)) });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

function find(ranges: Range[], fc: number): Range | undefined {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (fc < r.start) hi = mid - 1;
    else if (fc >= r.end) lo = mid + 1;
    else return r;
  }
  return undefined;
}

/** Two runs look the same (so their text joins into one run). */
const sameStyle = (a: Omit<DocRun, 'text'>, b: Omit<DocRun, 'text'>) =>
  !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && !!a.strike === !!b.strike && a.sizePt === b.sizePt && a.color === b.color;

const toggle = (v: number, prev = false) => (v === 0 ? false : v === 1 ? true : v === 0x81 ? !prev : prev);

function runStyle(r: Range | undefined): Omit<DocRun, 'text'> {
  const s: Omit<DocRun, 'text'> = {};
  for (const { op, arg } of r?.sprms ?? []) {
    if (op === 0x0835) s.bold = toggle(arg[0]);
    else if (op === 0x0836) s.italic = toggle(arg[0]);
    else if (op === 0x0837) s.strike = toggle(arg[0]);
    else if (op === 0x2a3e) s.underline = arg[0] !== 0;
    else if (op === 0x4a43) s.sizePt = u16(arg, 0) / 2;
    else if (op === 0x2a42 && ICO[arg[0]]) s.color = ICO[arg[0]];
    else if (op === 0x6870 && arg[3] === 0) s.color = [arg[0], arg[1], arg[2]].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return s;
}

type ParaInfo = { align?: DocPara['align']; heading?: number; inTable: boolean; rowEnd: boolean; indentPt?: number; firstPt?: number; pageBreakBefore?: boolean };
const twip = (v: number) => (v > 0x7fff ? v - 0x10000 : v) / 20;

function paraStyle(r: Range | undefined): ParaInfo {
  const p: ParaInfo = { inTable: false, rowEnd: false };
  if (r?.istd && r.istd >= 1 && r.istd <= 9) p.heading = r.istd;
  for (const { op, arg } of r?.sprms ?? []) {
    if (op === 0x2403 || op === 0x2461) p.align = (['left', 'center', 'right', 'justify'] as const)[arg[0]] ?? 'left';
    else if (op === 0x2416) p.inTable = arg[0] !== 0;
    else if (op === 0x2417) p.rowEnd = arg[0] !== 0;
    else if (op === 0x6649) p.inTable ||= u32(arg, 0) > 0;
    else if (op === 0x6646) p.rowEnd ||= u32(arg, 0) > 0; // sprmPFInnerTtp
    else if (op === 0x840f || op === 0x845e) p.indentPt = twip(u16(arg, 0));
    else if (op === 0x8411 || op === 0x8460) p.firstPt = twip(u16(arg, 0));
    else if (op === 0x2407) p.pageBreakBefore = arg[0] !== 0;
  }
  return p;
}

/** Reads a .doc file's bytes into blocks. `readCfb` = SheetJS's CFB.read (passed in, so this stays testable). */
export function readDoc(bytes: Uint8Array, readCfb: (b: Uint8Array) => { FileIndex: { name: string; content: ArrayLike<number> }[] }): DocBlock[] {
  let cfb;
  try {
    cfb = readCfb(bytes);
  } catch {
    throw new DocError('damaged');
  }
  const stream = (name: string) => {
    const e = cfb.FileIndex.find((f) => f.name === name);
    return e?.content ? Uint8Array.from(e.content as ArrayLike<number>) : undefined;
  };
  const word = stream('WordDocument');
  if (!word || word.length < 0x1aa) throw new DocError('damaged');
  if (u16(word, 0) !== 0xa5ec) throw new DocError('damaged');
  const nFib = u16(word, 2);
  // Word 6 (0x65) and Word 95 (0x68) keep their text another way
  if (nFib < 0x6a) throw new DocError('old');
  const flags = u16(word, 0x0a);
  if (flags & 0x0100) throw new DocError('encrypted');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new DocError('damaged');

  const ccpText = u32(word, 0x4c);
  const fcClx = u32(word, 0x1a2);
  const lcbClx = u32(word, 0x1a6);
  const chpx = readFkps(word, table, u32(word, 0xfa), u32(word, 0xfe), false);
  const papx = readFkps(word, table, u32(word, 0x102), u32(word, 0x106), true);

  // the piece table: which file bytes hold which characters
  let i = fcClx;
  const end = fcClx + lcbClx;
  while (i < end && table[i] === 0x01) i += 3 + u16(table, i + 1);
  if (table[i] !== 0x02) throw new DocError('damaged');
  const lcb = u32(table, i + 1);
  const plc = i + 5;
  const n = (lcb - 4) / 12;
  const cp1252 = new TextDecoder('windows-1252');
  const chars: { ch: string; fc: number }[] = [];
  for (let k = 0; k < n && chars.length < ccpText; k++) {
    const cpStart = u32(table, plc + k * 4);
    const cpEnd = u32(table, plc + (k + 1) * 4);
    let fc = u32(table, plc + (n + 1) * 4 + k * 8 + 2);
    const compressed = (fc & 0x40000000) !== 0;
    if (compressed) fc = (fc & ~0x40000000) / 2;
    for (let c = 0; c < cpEnd - cpStart && chars.length < ccpText; c++) {
      const at = fc + c * (compressed ? 1 : 2);
      if (at + (compressed ? 1 : 2) > word.length) break;
      const ch = compressed ? cp1252.decode(word.subarray(at, at + 1)) : String.fromCharCode(u16(word, at));
      chars.push({ ch, fc: at });
    }
  }

  const blocks: DocBlock[] = [];
  let runs: DocRun[] = [];
  let field: number[] = []; // 1 = in the instruction (hidden), 2 = in the result
  let row: DocPara[][] = [];
  let cell: DocPara[] = [];
  let rows: DocPara[][][] = [];
  const addText = (text: string, fc: number) => {
    const style = runStyle(find(chpx, fc));
    const last = runs[runs.length - 1];
    if (last && sameStyle(last, style)) last.text += text;
    else runs.push({ text, ...style });
  };
  const para = (fc: number): DocPara & { info: ParaInfo } => {
    const info = paraStyle(find(papx, fc));
    const p: DocPara & { info: ParaInfo } = { kind: 'p', runs, info };
    if (info.align && info.align !== 'left') p.align = info.align;
    if (info.heading) p.heading = info.heading;
    if (info.indentPt) p.indentPt = info.indentPt;
    if (info.firstPt) p.firstPt = info.firstPt;
    if (info.pageBreakBefore) p.pageBreakBefore = true;
    runs = [];
    return p;
  };
  const strip = ({ info, ...p }: DocPara & { info: ParaInfo }): DocPara => (void info, p);
  const endTable = () => {
    if (row.length || cell.length) rows.push([...row, ...(cell.length ? [cell] : [])]);
    if (rows.length) blocks.push({ kind: 'table', rows });
    rows = [];
    row = [];
    cell = [];
  };

  for (const { ch, fc } of chars) {
    const code = ch.charCodeAt(0);
    if (code === 0x13) {
      field.push(1);
      continue;
    }
    if (code === 0x14) {
      if (field.length) field[field.length - 1] = 2;
      continue;
    }
    if (code === 0x15) {
      field.pop();
      continue;
    }
    if (field.includes(1)) continue;
    if (code === 0x0d || code === 0x07) {
      const p = para(fc);
      if (code === 0x07 || p.info.inTable) {
        // a cell mark ends a cell; the row's own end mark (TTP) ends the row
        if (code === 0x07 && (p.info.rowEnd || (!p.runs.length && !cell.length))) {
          rows.push(row);
          row = [];
          cell = [];
        } else if (code === 0x07) {
          cell.push(strip(p));
          row.push(cell);
          cell = [];
        } else cell.push(strip(p));
        continue;
      }
      if (rows.length || row.length) endTable();
      blocks.push(strip(p));
      continue;
    }
    if (code === 0x0c) {
      // page or section break: ends the paragraph
      if (runs.length) {
        if (rows.length || row.length) endTable();
        blocks.push(strip(para(fc)));
      }
      blocks.push({ kind: 'pagebreak' });
      continue;
    }
    if (code === 0x0b) {
      addText('\n', fc);
      continue;
    }
    if (code === 0x09) {
      addText('\u0009', fc);
      continue;
    }
    if (code === 0x1e) {
      addText('-', fc);
      continue;
    }
    if (code === 0xa0) {
      addText(' ', fc);
      continue;
    }
    // pictures, drawn objects, footnote marks, optional hyphens and other control characters aren't text
    if (code < 0x20 || code === 0x1f) continue;
    addText(ch, fc);
  }
  if (rows.length || row.length) endTable();
  if (runs.length) blocks.push({ kind: 'p', runs });
  field = [];
  // a trailing page break prints an empty page
  while (blocks.length && blocks[blocks.length - 1].kind === 'pagebreak') blocks.pop();
  return blocks;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The blocks as HTML for the print frame (one A4 / Letter flow; the browser splits pages). */
export function docHtml(blocks: DocBlock[]): string {
  const run = (r: DocRun) => {
    const css = [
      r.bold ? 'font-weight:700' : '',
      r.italic ? 'font-style:italic' : '',
      r.underline || r.strike ? `text-decoration:${[r.underline ? 'underline' : '', r.strike ? 'line-through' : ''].filter(Boolean).join(' ')}` : '',
      r.sizePt ? `font-size:${r.sizePt}pt` : '',
      r.color && r.color !== '000000' ? `color:#${r.color}` : '',
    ]
      .filter(Boolean)
      .join(';');
    const text = esc(r.text).replace(/\n/g, '<br>');
    return css ? `<span style="${css}">${text}</span>` : text;
  };
  const para = (p: DocPara) => {
    const tag = p.heading ? `h${Math.min(6, p.heading)}` : 'p';
    const css = [
      p.align ? `text-align:${p.align}` : '',
      p.indentPt ? `margin-left:${p.indentPt}pt` : '',
      p.firstPt ? `text-indent:${p.firstPt}pt` : '',
      p.pageBreakBefore ? 'break-before:page' : '',
    ]
      .filter(Boolean)
      .join(';');
    const body = p.runs.map(run).join('') || '&#8203;';
    return `<${tag}${css ? ` style="${css}"` : ''}>${body}</${tag}>`;
  };
  return blocks
    .map((b) =>
      b.kind === 'pagebreak'
        ? '<div style="break-after:page"></div>'
        : b.kind === 'table'
          ? `<table>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${c.map(para).join('')}</td>`).join('')}</tr>`).join('')}</table>`
          : para(b),
    )
    .join('\n');
}
