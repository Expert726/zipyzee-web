// Canonical URL + language alternates for a page's metadata. Relative paths: the layout's metadataBase
// (NEXT_PUBLIC_SITE_URL, https://www.zipyzee.com in production) makes them absolute, so Google treats the domain as the
// main address even though the site also opens at the vercel.app one. Every indexable page sets this itself: the
// layout doesn't, because a canonical there would carry over to pages that don't set their own.
import type { Metadata } from 'next';
import { isLanguage } from '@/i18n';

/** `path` without the language: '' for the home page, '/tools', '/privacy/app'... */
export function alternatesFor(lang: string, path = ''): Metadata['alternates'] {
  const l = isLanguage(lang) ? lang : 'en';
  return { canonical: `/${l}${path}`, languages: { en: `/en${path}`, ur: `/ur${path}`, 'x-default': `/en${path}` } };
}
