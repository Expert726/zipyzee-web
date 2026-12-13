'use client';
// A titled dialog over the page (the app's BottomSheet, as a centered card on the web): Esc or the backdrop closes it.
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useT } from '@/i18n/client';

export function Dialog({ open, title, onClose, children, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[55] grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 bg-overlay animate-[fade_150ms_ease-out]" aria-hidden="true" tabIndex={-1} onClick={onClose} />
      <div className={`relative card w-full ${wide ? 'max-w-lg' : 'max-w-sm'} max-h-[88dvh] overflow-y-auto p-5 flex flex-col gap-3 shadow-raised animate-[fade_180ms_ease-out]`}>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-[18px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="size-9 rounded-full grid place-items-center hover:bg-fill">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
