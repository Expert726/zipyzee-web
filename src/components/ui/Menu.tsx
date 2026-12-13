'use client';
// A small menu opened from a button (the app's MenuPopover): items with an icon, destructive ones in red. Esc, a click
// outside or choosing an item closes it. Placed under the button, kept on screen; on the inline-end side by default.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type MenuItem = { label: string; icon?: LucideIcon; danger?: boolean; onSelect: () => void } | null | false | undefined;

export function Menu({ label, items, children, align = 'end', className = '' }: { label: string; items: MenuItem[]; children: ReactNode; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const list = items.filter(Boolean) as Exclude<MenuItem, null | false | undefined>[];
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={className || 'size-9 rounded-full grid place-items-center hover:bg-fill'}>
        {children}
      </button>
      {open && (
        <div role="menu" className={`absolute z-40 top-full mt-1 ${align === 'end' ? 'end-0' : 'start-0'} card shadow-raised py-1.5 min-w-52`}>
          {list.map((it) => {
            const Icon = it.icon;
            return (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
                className={`w-full flex items-center gap-2.5 text-start px-4 py-2 text-[14px] hover:bg-fill ${it.danger ? 'text-error' : ''}`}
              >
                {Icon && <Icon size={16} aria-hidden="true" className="shrink-0" />}
                {it.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
