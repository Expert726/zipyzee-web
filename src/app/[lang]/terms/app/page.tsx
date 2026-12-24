import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { LegalDoc } from '@/components/LegalDoc';
import { TERMS_APP_EFFECTIVE, termsAppIntro, termsAppSections } from '@/legal/termsApp';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = isLanguage(lang) ? lang : 'en';
  return { title: tr(l, 'ZipyZee Android app terms of use'), description: tr(l, 'The rules for using the ZipyZee Android app and its tools, chat and AI.'), alternates: alternatesFor(lang, '/terms/app') };
}

/** The Android app's terms of use (src/legal/termsApp.ts, generated from the app's own text). */
export default async function AppTermsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  return (
    <LegalDoc
      lang={lang}
      t={t}
      title={t('ZipyZee Android app terms of use')}
      dated={t('Effective {date}. For the ZipyZee Android app on Google Play.', { date: TERMS_APP_EFFECTIVE })}
      intro={termsAppIntro(t)}
      sections={termsAppSections(t)}
      other={{ href: `/${lang}/terms`, label: t('Using the website? Read the ZipyZee website\'s terms of use') }}
    />
  );
}
