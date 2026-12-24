// What search engines read about a tool: its title and description, and the structured data.
import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/config';
import { tr, type Language } from '@/i18n';
import type { Tool } from '@/tools/types';
import { TOOL_CONTENT } from './toolContent';

export function toolSeo(lang: Language, tool: Tool): Metadata {
  // a tool that isn't on the web yet has nothing to offer a searcher: the page stays, out of the results
  if (!tool.web || tool.comingSoon) return { title: tr(lang, tool.name), description: tr(lang, tool.description), robots: { index: false, follow: true } };
  const own = TOOL_CONTENT[tool.id];
  if (own) return { title: tr(lang, own.title), description: tr(lang, own.description) };
  return {
    title: tr(lang, '{name}: free online', { name: tr(lang, tool.name) }),
    description: tr(lang, '{description}. Free online on ZipyZee, no sign-up and no watermark.', { description: tr(lang, tool.description) }),
  };
}

export function toolJsonLd(lang: Language, tool: Tool) {
  const url = `${SITE_URL}/${lang}/tools/${tool.id}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: tr(lang, tool.name),
        url,
        description: tr(lang, TOOL_CONTENT[tool.id]?.description ?? tool.description),
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        inLanguage: lang,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/${lang}` },
          { '@type': 'ListItem', position: 2, name: tr(lang, tool.name), item: url },
        ],
      },
    ],
  };
}

export function siteJsonLd(lang: Language) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${SITE_URL}/#org`, name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/icon.svg` },
      { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/${lang}`, inLanguage: lang, publisher: { '@id': `${SITE_URL}/#org` } },
    ],
  };
}
