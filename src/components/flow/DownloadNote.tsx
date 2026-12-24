'use client';
// Says how much a tool downloads the first time, before it does (every download over 20 MB). The sizes are the model
// plus the engine that runs it; change them when a model changes (src/lib/segment.worker.ts, inpaint.ts, upscale.ts).
import { Download } from 'lucide-react';
import { useT } from '@/i18n/client';

/** Tool id -> MB, at most. */
export const DOWNLOAD_MB: Record<string, number> = {
  'remove-bg': 115,
  'change-bg': 115,
  'passport-photo': 115,
  'sticker-maker': 115,
  'object-eraser': 235,
  'upscale-image': 60,
};

export function DownloadNote({ toolId }: { toolId: string }) {
  const t = useT();
  const mb = DOWNLOAD_MB[toolId];
  if (!mb) return null;
  return (
    <p className="flex items-center justify-center gap-1.5 text-[13px] text-secondary text-center">
      <Download size={16} className="shrink-0" aria-hidden="true" />
      {t('The first time, this tool downloads up to {mb} MB, then keeps it in your browser.', { mb })}
    </p>
  );
}
