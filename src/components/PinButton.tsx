'use client';
import { Pin } from 'lucide-react';
import { useT } from '@/i18n/client';
import { toggle, usePins } from '@/lib/pins';
import type { Tool } from '@/tools/types';

/** Pins a tool so it comes first in the tool lists. An icon on tool cards; with `withText`, a small pill on the tool's page. */
export function PinButton({ id, name, withText, className = '' }: { id: Tool['id']; name: string; withText?: boolean; className?: string }) {
  const t = useT();
  const on = usePins().includes(id);
  const label = t(on ? 'Unpin {name}' : 'Pin {name}', { name: t(name) });
  return (
    <button
      type="button"
      onClick={(e) => {
        const button = e.currentTarget;
        const focused = document.activeElement === button;
        toggle(id);
        // the card moves up or down, which drops keyboard focus: give it back without jumping the page
        if (focused) requestAnimationFrame(() => button.focus({ preventScroll: true }));
      }}
      // with text, the visible words are the name; without, the label carries it
      aria-label={withText ? undefined : label}
      aria-pressed={withText ? on : undefined}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
        withText ? 'min-h-10 px-4 border border-line-strong bg-surface text-sm font-medium hover:bg-fill' : 'size-10 hover:bg-fill'
      } ${on ? 'text-primary' : 'text-secondary hover:text-text'} ${className}`}
    >
      <Pin size={withText ? 16 : 18} fill={on ? 'currentColor' : 'none'} aria-hidden="true" />
      {withText && t(on ? 'Pinned' : 'Pin this tool')}
    </button>
  );
}
