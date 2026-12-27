import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { tr, type Language } from '@/i18n';

/**
 * Round Ask Zee button that floats at the bottom end corner of a page. Put it last in the page: it is sticky, not
 * fixed, so at the end of the page it rests above the footer and never covers the footer's links.
 */
export function ZeeButton({ lang }: { lang: Language }) {
  const label = tr(lang, 'Ask Zee');
  return (
    <Link
      href={`/${lang}/zee`}
      aria-label={label}
      title={label}
      className="sticky bottom-4 sm:bottom-6 z-20 mt-6 ms-auto size-14 rounded-full grid place-items-center lime-fill shadow-soft transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <Sparkles size={26} aria-hidden="true" />
    </Link>
  );
}
