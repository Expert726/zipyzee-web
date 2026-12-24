import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/config';
import { LANGUAGES } from '@/i18n/languages';
import { TOOLS } from '@/tools/registry';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ['', '/tools', '/zee', '/zeeshare', '/resume', '/privacy', '/privacy/app', '/terms', '/terms/app', '/contact', '/account/delete', '/play', '/play/privacy', '/play/terms', ...TOOLS.filter((x) => x.web).map((x) => `/tools/${x.id}`)];
  // each address also names its other language, the same pairs as the pages' own hreflang links
  return LANGUAGES.flatMap((l) =>
    paths.map((p) => ({
      url: `${SITE_URL}/${l}${p}`,
      alternates: { languages: Object.fromEntries(LANGUAGES.map((x) => [x, `${SITE_URL}/${x}${p}`])) },
    })),
  );
}
