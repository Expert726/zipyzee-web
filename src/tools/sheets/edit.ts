// Edit Excel (added on request): changes to a workbook made in the app, each one returning a new sheet / workbook (the
// original objects are never changed), so the editor's undo is a list of snapshots. Cells nobody touched keep their
// formulas, number formats and merges. Inserting or deleting rows and columns moves the cells, merges, sizes and the
// A1 references in this sheet's formulas, as Excel does. Pure and unit-tested.
import * as XLSX from 'xlsx';
import { sheetName, toExcelPx } from './book';
import { toCellValue } from './table';

type Axis = 'row' | 'col';

const isCell = (key: string) => key[0] !== '!';

/** The used range from the cells and merges ('' when the sheet is empty). */
function refOf(ws: XLSX.WorkSheet): string {
  let r0 = Infinity;
  let c0 = Infinity;
  let r1 = -1;
  let c1 = -1;
  const take = (r: number, c: number) => {
    r0 = Math.min(r0, r);
    c0 = Math.min(c0, c);
    r1 = Math.max(r1, r);
    c1 = Math.max(c1, c);
  };
  for (const key of Object.keys(ws)) {
    if (!isCell(key)) continue;
    const { r, c } = XLSX.utils.decode_cell(key);
    take(r, c);
  }
  for (const m of ws['!merges'] ?? []) {
    take(m.s.r, m.s.c);
    take(m.e.r, m.e.c);
  }
  return r1 < 0 ? '' : XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: r1, c: c1 } });
}

function withRef(ws: XLSX.WorkSheet): XLSX.WorkSheet {
  const ref = refOf(ws);
  const out = { ...ws };
  if (ref) out['!ref'] = ref;
  else delete out['!ref'];
  return out;
}

/** What the editor shows and edits for a cell: a formula as "=…", else the text Excel shows. */
export function cellText(ws: XLSX.WorkSheet, r: number, c: number): string {
  const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  if (!cell) return '';
  if (cell.f) return `=${cell.f}`;
  return cell.w ?? (cell.v == null ? '' : String(cell.v));
}

/**
 * Typed text into a cell: numbers become numbers ("1,250" -> 1250; codes with leading zeros stay text), "=SUM(A1:A3)"
 * a formula (Excel works it out when the file opens), empty clears the cell.
 */
export function setCell(ws: XLSX.WorkSheet, r: number, c: number, text: string): XLSX.WorkSheet {
  const key = XLSX.utils.encode_cell({ r, c });
  const out = { ...ws };
  const s = text.replace(/\r\n?/g, '\n');
  const old = ws[key] as XLSX.CellObject | undefined;
  if (!s.trim()) {
    delete out[key];
  } else if (s.startsWith('=') && s.trim().length > 1) {
    out[key] = { t: 'n', f: s.trim().slice(1) } as XLSX.CellObject;
  } else {
    const v = toCellValue(s);
    const cell: XLSX.CellObject = typeof v === 'number' ? { t: 'n', v } : { t: 's', v: s };
    // keep the cell's number format (money, dates) when a number replaces a number
    if (typeof v === 'number' && old?.z) cell.z = old.z;
    out[key] = cell;
  }
  return withRef(out);
}

/** Where index i goes when `count` rows / columns are inserted (count > 0) or deleted (count < 0) at `at`; null = deleted. */
function moved(i: number, at: number, count: number): number | null {
  if (count > 0) return i >= at ? i + count : i;
  const n = -count;
  if (i < at) return i;
  if (i < at + n) return null;
  return i - n;
}

const REF = /(\$?)([A-Z]{1,3})(\$?)(\d+)/;
const REFS = new RegExp(`(^|[^A-Za-z0-9_.!$])${REF.source}(?::${REF.source})?(?![A-Za-z0-9_(])`, 'g');

/**
 * A formula's A1 references (and A1:B9 ranges) after rows / columns are inserted or deleted, outside "quoted text".
 * A range losing its first or last row shrinks; a reference whose cell is gone becomes #REF!. References to other
 * sheets (Sheet2!A1) are left alone.
 */
export function shiftFormula(f: string, axis: Axis, at: number, count: number): string {
  return f
    .split(/("(?:[^"]|"")*")/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(REFS, (all, pre: string, d1: string, c1: string, d2: string, r1: string, e1?: string, c2?: string, e2?: string, r2?: string) => {
          const one = { col: XLSX.utils.decode_col(c1), row: Number(r1) - 1 };
          const two = c2 ? { col: XLSX.utils.decode_col(c2), row: Number(r2) - 1 } : null;
          const pick = (p: { col: number; row: number }) => (axis === 'row' ? p.row : p.col);
          const put = (p: { col: number; row: number }, v: number) => (axis === 'row' ? { ...p, row: v } : { ...p, col: v });
          const fmt = (p: { col: number; row: number }, dc: string, dr: string) => `${dc}${XLSX.utils.encode_col(p.col)}${dr}${p.row + 1}`;
          if (!two) {
            const v = moved(pick(one), at, count);
            return v === null ? `${pre}#REF!` : `${pre}${fmt(put(one, v), d1, d2)}`;
          }
          let a = moved(pick(one), at, count);
          let b = moved(pick(two), at, count);
          if (count < 0) {
            // a range keeps what's left of it: the start moves to the first row after the gap, the end to the last before
            if (a === null && b === null) return `${pre}#REF!`;
            if (a === null) a = at;
            if (b === null) b = at - 1;
            if (b < a) return `${pre}#REF!`;
          }
          return `${pre}${fmt(put(one, a!), d1, d2)}:${fmt(put(two, b!), e1 ?? '', e2 ?? '')}`;
        }),
    )
    .join('');
}

/** Inserts (count > 0) or deletes (count < 0) rows or columns at `at`, moving everything after it. */
export function shift(ws: XLSX.WorkSheet, axis: Axis, at: number, count: number): XLSX.WorkSheet {
  const out: XLSX.WorkSheet = {};
  for (const [key, value] of Object.entries(ws)) {
    if (!isCell(key)) {
      out[key] = value;
      continue;
    }
    const pos = XLSX.utils.decode_cell(key);
    const v = moved(axis === 'row' ? pos.r : pos.c, at, count);
    if (v === null) continue;
    const cell = { ...(value as XLSX.CellObject) };
    if (cell.f) cell.f = shiftFormula(cell.f, axis, at, count);
    out[XLSX.utils.encode_cell(axis === 'row' ? { r: v, c: pos.c } : { r: pos.r, c: v })] = cell;
  }
  // merged cells: moved, shrunk, or gone when all of it was deleted
  const merges = (ws['!merges'] ?? []).flatMap((m) => {
    const key = axis === 'row' ? 'r' : 'c';
    let s = moved(m.s[key], at, count);
    let e = moved(m.e[key], at, count);
    if (count < 0) {
      if (s === null && e === null) return [];
      if (s === null) s = at;
      if (e === null) e = at - 1;
      if (e < s) return [];
    }
    const range = { s: { ...m.s, [key]: s! }, e: { ...m.e, [key]: e! } };
    return range.s.r === range.e.r && range.s.c === range.e.c ? [] : [range];
  });
  if (ws['!merges']) out['!merges'] = merges;
  // row heights / column widths move with their rows / columns
  const sizes = axis === 'row' ? '!rows' : '!cols';
  if (ws[sizes]) {
    const list = [...(ws[sizes] as object[])];
    if (count > 0) list.splice(at, 0, ...Array(count).fill(undefined));
    else list.splice(at, -count);
    out[sizes] = list;
  }
  return withRef(out);
}

export const insertRows = (ws: XLSX.WorkSheet, at: number, n = 1) => shift(ws, 'row', at, n);
export const deleteRows = (ws: XLSX.WorkSheet, at: number, n = 1) => shift(ws, 'row', at, -n);
export const insertCols = (ws: XLSX.WorkSheet, at: number, n = 1) => shift(ws, 'col', at, n);
export const deleteCols = (ws: XLSX.WorkSheet, at: number, n = 1) => shift(ws, 'col', at, -n);

/** Column c's width set from the grid (design px); saved in the file as Excel pixels. */
export function setColWidth(ws: XLSX.WorkSheet, c: number, width: number): XLSX.WorkSheet {
  const cols = [...((ws['!cols'] as XLSX.ColInfo[] | undefined) ?? [])];
  while (cols.length < c) cols.push({});
  cols[c] = { wpx: toExcelPx(width) };
  return { ...ws, '!cols': cols };
}

/** The rows and columns a sheet uses (0 x 0 when empty). */
export function sheetSize(ws: XLSX.WorkSheet) {
  if (!ws['!ref']) return { rows: 0, cols: 0 };
  const r = XLSX.utils.decode_range(ws['!ref']);
  return { rows: r.e.r + 1, cols: r.e.c + 1 };
}

// ---------- the workbook: sheets added, renamed, deleted, changed ----------

/** Sheets the person can see and edit (hidden ones are kept as they are). */
export const shownSheets = (wb: XLSX.WorkBook) => wb.SheetNames.filter((_n, i) => !wb.Workbook?.Sheets?.[i]?.Hidden);

/** The workbook with one sheet replaced. */
export const putSheet = (wb: XLSX.WorkBook, name: string, ws: XLSX.WorkSheet): XLSX.WorkBook => ({ ...wb, Sheets: { ...wb.Sheets, [name]: ws } });

const usedNames = (wb: XLSX.WorkBook, except?: string) => new Set(wb.SheetNames.filter((n) => n !== except).map((n) => n.toLowerCase()));

/** A new empty sheet at the end; resolves its (unique) name too. */
export function addSheet(wb: XLSX.WorkBook, wanted: string): { wb: XLSX.WorkBook; name: string } {
  const name = sheetName(wanted, usedNames(wb));
  const meta = wb.Workbook?.Sheets ? { ...wb.Workbook, Sheets: [...wb.Workbook.Sheets, { name }] } : wb.Workbook;
  return { wb: { ...wb, SheetNames: [...wb.SheetNames, name], Sheets: { ...wb.Sheets, [name]: {} }, Workbook: meta }, name };
}

/** Renames a sheet (Excel's rules; a taken name gets " 2"). Resolves the name it got. */
export function renameSheet(wb: XLSX.WorkBook, from: string, wanted: string): { wb: XLSX.WorkBook; name: string } {
  const name = sheetName(wanted, usedNames(wb, from));
  if (name === from) return { wb, name };
  const i = wb.SheetNames.indexOf(from);
  const Sheets = { ...wb.Sheets, [name]: wb.Sheets[from] };
  delete Sheets[from];
  const meta = wb.Workbook?.Sheets ? { ...wb.Workbook, Sheets: wb.Workbook.Sheets.map((s, j) => (j === i ? { ...s, name } : s)) } : wb.Workbook;
  return { wb: { ...wb, SheetNames: wb.SheetNames.map((n) => (n === from ? name : n)), Sheets, Workbook: meta }, name };
}

/** Deletes a sheet; the last sheet the person can see is never deleted (a workbook needs one). */
export function deleteSheet(wb: XLSX.WorkBook, name: string): XLSX.WorkBook {
  if (shownSheets(wb).length <= 1 || !wb.Sheets[name]) return wb;
  const i = wb.SheetNames.indexOf(name);
  const Sheets = { ...wb.Sheets };
  delete Sheets[name];
  const meta = wb.Workbook?.Sheets ? { ...wb.Workbook, Sheets: wb.Workbook.Sheets.filter((_s, j) => j !== i) } : wb.Workbook;
  return { ...wb, SheetNames: wb.SheetNames.filter((n) => n !== name), Sheets, Workbook: meta };
}
