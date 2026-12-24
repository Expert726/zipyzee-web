import { tr, type Language } from '@/i18n';
import type { PolicySection } from '@/legal/privacyWeb';
import { LegalDoc } from './LegalDoc';

/**
 * A ZipyZeePlay legal page. The app's text is English only, so the whole page stays English and left-to-right, also
 * under /ur. Its links stay within ZipyZeePlay (which has its own policy and no accounts).
 */
export function PlayLegal({ lang, title, page }: { lang: Language; title: string; page: { effective: string; intro: string; sections: PolicySection[] } }) {
  return (
    <div lang="en" dir="ltr">
      <LegalDoc
        lang={lang}
        t={(s, v) => tr('en', s, v)}
        title={title}
        dated={`Effective ${page.effective}. For the ZipyZeePlay Android app.`}
        intro={page.intro}
        sections={page.sections}
        links={[
          { href: `/${lang}/play`, label: 'ZipyZeePlay' },
          { href: `/${lang}/play/privacy`, label: 'Privacy policy' },
          { href: `/${lang}/play/terms`, label: 'Terms of use' },
          { href: `/${lang}/contact`, label: 'Contact us' },
        ]}
      />
    </div>
  );
}
