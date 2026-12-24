'use client';
// Background remover used to keep recent photos in this browser (IndexedDB). It no longer stores any, so whatever an
// earlier visit left behind is deleted.
import { useEffect } from 'react';
import { getAll, write } from '@/lib/idb';

export function ForgetOldPhotos() {
  useEffect(() => {
    getAll<{ id: string }>('recentphotos')
      .then((rows) => (rows.length ? write('recentphotos', [], rows.map((r) => r.id)) : undefined))
      .catch(() => {});
  }, []);
  return null;
}
