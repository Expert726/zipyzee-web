'use client';
// Edit Excel, step 2 (the app's custom/sheet/SheetEditStep, made for a bigger screen): the spreadsheet's grid with its
// sheets as tabs. Click a cell and type in the bar above the grid (text, a number, or a formula like =SUM(B2:B9));
// Enter saves it and moves down, Tab moves right, arrow keys move. A row number or column letter opens insert /
// delete; the sheet menu adds, renames or deletes a sheet. Undo / Redo (Ctrl+Z / Ctrl+Y). Save hands the workbook to
// handlers/sheetTools.ts editSheet, which saves a new file (the original is never changed). Edits: tools/sheets/edit.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as XLSX from 'xlsx';
import { Loader2, MoreHorizontal, Plus, Redo2, Undo2 } from 'lucide-react';
import { useT } from '@/i18n/client';
import { columnLetters, readBook, xlsxBase64 } from '@/tools/sheets/book';
import { addSheet, cellText, deleteCols, deleteRows, deleteSheet, insertCols, insertRows, putSheet, renameSheet, setCell, sheetSize, shownSheets } from '@/tools/sheets/edit';
import { ToolError } from '@/tools/types';
import { Button } from '../../ui/Button';
import type { CustomSetupProps } from './index';

const MAX_ROWS = 2000;
const MAX_COLS = 60;
/** Extra empty rows / columns shown past the data, to type into. */
const PAD = 5;

type Menu = { kind: 'row' | 'col'; at: number; x: number; y: number } | { kind: 'sheet'; x: number; y: number } | null;

export function SheetEditor({ files, onStart }: CustomSetupProps) {
  const t = useT();
  const file = files[0];
  // undo history: workbook snapshots (every edit returns a new workbook)
  const [hist, setHist] = useState<{ list: XLSX.WorkBook[]; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState('');
  const [sel, setSel] = useState({ r: 0, c: 0 });
  const [draft, setDraft] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const bar = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    readBook(file)
      .then((wb) => {
        if (!live) return;
        setHist({ list: [wb], at: 0 });
        setSheet(shownSheets(wb)[0] ?? wb.SheetNames[0]);
      })
      .catch((e: unknown) => live && setError(e instanceof ToolError ? e.message : t('{name} couldn\'t be opened. It may be damaged or not a spreadsheet.', { name: file.name })));
    return () => {
      live = false;
    };
  }, [file, t]);

  const wb = hist ? hist.list[hist.at] : null;
  const ws = wb && sheet ? wb.Sheets[sheet] : null;
  const size = useMemo(() => (ws ? sheetSize(ws) : { rows: 0, cols: 0 }), [ws]);
  const rows = Math.min(MAX_ROWS, Math.max(size.rows + PAD, 30));
  const cols = Math.min(MAX_COLS, Math.max(size.cols + PAD, 12));

  const commit = (next: XLSX.WorkBook) => setHist((h) => (h ? { list: [...h.list.slice(0, h.at + 1), next].slice(-100), at: Math.min(h.at + 1, 99) } : h));
  const editSheet = (fn: (s: XLSX.WorkSheet) => XLSX.WorkSheet) => wb && ws && commit(putSheet(wb, sheet, fn(ws)));
  const undo = () => setHist((h) => (h && h.at > 0 ? { ...h, at: h.at - 1 } : h));
  const redo = () => setHist((h) => (h && h.at < h.list.length - 1 ? { ...h, at: h.at + 1 } : h));
  const selected = ws ? cellText(ws, sel.r, sel.c) : '';
  const shown = draft ?? selected;

  const saveDraft = () => {
    if (draft !== null && draft !== selected) editSheet((s) => setCell(s, sel.r, sel.c, draft));
    setDraft(null);
  };
  const go = (r: number, c: number) => {
    saveDraft();
    setSel({ r: Math.max(0, Math.min(rows - 1, r)), c: Math.max(0, Math.min(cols - 1, c)) });
  };

  // keyboard: Ctrl+Z / Ctrl+Y anywhere in the editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        setDraft(null);
        undo();
      } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
        e.preventDefault();
        setDraft(null);
        redo();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    grid.current?.querySelector(`[data-cell="${sel.r}-${sel.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [sel]);

  if (error) return <p className="card p-8 text-center text-error" role="alert">{error}</p>;
  if (!wb || !ws)
    return (
      <div className="card p-10 flex flex-col items-center gap-3 text-secondary">
        <Loader2 size={26} className="animate-spin text-primary" aria-hidden="true" />
        {t('Opening spreadsheet')}
      </div>
    );

  const names = shownSheets(wb);
  const display = (r: number, c: number) => {
    const cell = ws[`${columnLetters(c)}${r + 1}`] as XLSX.CellObject | undefined;
    if (!cell) return '';
    return cell.w ?? (cell.f ? `=${cell.f}` : cell.v == null ? '' : String(cell.v));
  };
  const menuItems: [string, () => void, boolean?][] =
    menu?.kind === 'row'
      ? [
          [t('Insert row above'), () => editSheet((s) => insertRows(s, menu.at))],
          [t('Insert row below'), () => editSheet((s) => insertRows(s, menu.at + 1))],
          [t('Delete row'), () => editSheet((s) => deleteRows(s, menu.at)), true],
        ]
      : menu?.kind === 'col'
        ? [
            [t('Insert column left'), () => editSheet((s) => insertCols(s, menu.at))],
            [t('Insert column right'), () => editSheet((s) => insertCols(s, menu.at + 1))],
            [t('Delete column'), () => editSheet((s) => deleteCols(s, menu.at)), true],
          ]
        : menu?.kind === 'sheet'
          ? [
              [
                t('Rename sheet'),
                () => {
                  const name = window.prompt(t('Sheet name'), sheet);
                  if (!name?.trim()) return;
                  const r = renameSheet(wb, sheet, name.trim());
                  commit(r.wb);
                  setSheet(r.name);
                },
              ],
              ...(names.length > 1
                ? ([
                    [
                      t('Delete sheet'),
                      () => {
                        const next = deleteSheet(wb, sheet);
                        commit(next);
                        setSheet(shownSheets(next)[0]);
                      },
                      true,
                    ],
                  ] as [string, () => void, boolean][])
                : []),
            ]
          : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <span className="min-w-14 h-10 rounded-tile bg-fill grid place-items-center text-[13px] font-semibold tabular-nums" aria-label={t('Cell {name}', { name: `${columnLetters(sel.c)}${sel.r + 1}` })}>
          {columnLetters(sel.c)}
          {sel.r + 1}
        </span>
        <input
          ref={bar}
          value={shown}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              go(sel.r + (e.shiftKey ? -1 : 1), sel.c);
            } else if (e.key === 'Tab') {
              e.preventDefault();
              go(sel.r, sel.c + (e.shiftKey ? -1 : 1));
            } else if (e.key === 'Escape') setDraft(null);
          }}
          onBlur={saveDraft}
          placeholder={t('Text, a number, or a formula like =SUM(B2:B9)')}
          aria-label={t('Value')}
          dir="auto"
          className="flex-1 min-w-48 h-10 rounded-tile bg-surface border border-line-strong px-3 text-[14px] font-mono"
        />
        <button type="button" onClick={undo} disabled={hist!.at === 0} aria-label={t('Undo')} title={t('Undo')} className="size-10 rounded-full grid place-items-center hover:bg-fill disabled:opacity-30">
          <Undo2 size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={redo} disabled={hist!.at >= hist!.list.length - 1} aria-label={t('Redo')} title={t('Redo')} className="size-10 rounded-full grid place-items-center hover:bg-fill disabled:opacity-30">
          <Redo2 size={18} aria-hidden="true" />
        </button>
        <Button arrow disabled={hist!.at === 0 && draft === null} onClick={() => { saveDraft(); onStart({ data: xlsxBase64(draft !== null && draft !== selected ? putSheet(wb, sheet, setCell(ws, sel.r, sel.c, draft)) : wb) }); }}>
          {t('Save')}
        </Button>
      </div>

      <div
        ref={grid}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] };
          if (moves[e.key]) {
            e.preventDefault();
            go(sel.r + moves[e.key][0], sel.c + moves[e.key][1]);
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            editSheet((s) => setCell(s, sel.r, sel.c, ''));
          } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            // typing on a cell starts editing it
            e.preventDefault();
            setDraft(e.key);
            bar.current?.focus();
          }
        }}
        className="card overflow-auto max-h-[65vh] outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={sheet}
      >
        <table className="border-collapse text-[13px] bg-paper text-paper-ink" dir="ltr">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky start-0 z-20 bg-fill border border-line w-12" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className={`bg-fill border border-line px-2 h-8 min-w-24 font-semibold cursor-pointer hover:bg-fill-strong ${sel.c === c ? 'text-primary' : 'text-secondary'}`} onClick={(e) => setMenu({ kind: 'col', at: c, x: e.clientX, y: e.clientY })}>
                  {columnLetters(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className={`sticky start-0 bg-fill border border-line px-2 font-semibold cursor-pointer hover:bg-fill-strong ${sel.r === r ? 'text-primary' : 'text-secondary'}`} onClick={(e) => setMenu({ kind: 'row', at: r, x: e.clientX, y: e.clientY })}>
                  {r + 1}
                </th>
                {Array.from({ length: cols }, (_, c) => {
                  const on = sel.r === r && sel.c === c;
                  return (
                    <td
                      key={c}
                      data-cell={`${r}-${c}`}
                      onClick={() => {
                        go(r, c);
                        grid.current?.focus();
                      }}
                      onDoubleClick={() => {
                        go(r, c);
                        setTimeout(() => bar.current?.focus(), 0);
                      }}
                      className={`border border-line/70 px-2 h-8 max-w-64 truncate cursor-cell ${on ? 'outline-2 outline-primary -outline-offset-2 bg-primary/5' : ''}`}
                    >
                      {on && draft !== null ? draft : display(r, c)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(size.rows > MAX_ROWS || size.cols > MAX_COLS) && <p className="text-[12px] text-secondary">{t('Showing the first {rows} rows and {cols} columns.', { rows: MAX_ROWS, cols: MAX_COLS })}</p>}

      <div className="flex items-center gap-1 overflow-x-auto">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === sheet} onClick={() => { saveDraft(); setSheet(n); setSel({ r: 0, c: 0 }); }} className={`px-4 min-h-9 rounded-full text-[13px] font-medium shrink-0 ${n === sheet ? 'bg-ink text-on-ink' : 'hover:bg-fill'}`}>
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            const added = addSheet(wb, t('Sheet {n}', { n: wb.SheetNames.length + 1 }));
            commit(added.wb);
            setSheet(added.name);
          }}
          aria-label={t('Add sheet')}
          title={t('Add sheet')}
          className="size-9 rounded-full grid place-items-center hover:bg-fill shrink-0"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button type="button" onClick={(e) => setMenu({ kind: 'sheet', x: e.clientX, y: e.clientY })} aria-label={t('Sheet options')} title={t('Sheet options')} className="size-9 rounded-full grid place-items-center hover:bg-fill shrink-0">
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </div>

      {menu && (
        <div className="fixed inset-0 z-50" onClick={() => setMenu(null)}>
          <div role="menu" className="absolute card shadow-raised py-1.5 min-w-48" style={{ left: Math.min(menu.x, window.innerWidth - 210), top: Math.min(menu.y, window.innerHeight - 160) }} onClick={(e) => e.stopPropagation()}>
            <p className="px-4 pt-1 pb-2 text-[12px] font-semibold text-secondary">
              {menu.kind === 'row' ? t('Row {n}', { n: menu.at + 1 }) : menu.kind === 'col' ? t('Column {name}', { name: columnLetters(menu.at) }) : sheet}
            </p>
            {menuItems.map(([label, act, danger]) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setDraft(null);
                  act();
                  setMenu(null);
                }}
                className={`w-full text-start px-4 py-2 text-[14px] hover:bg-fill ${danger ? 'text-error' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
