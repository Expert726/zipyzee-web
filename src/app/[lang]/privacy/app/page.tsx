import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { LegalDoc } from '@/components/LegalDoc';
import { PRIVACY_APP_EFFECTIVE, privacyAppIntro, privacyAppSections } from '@/legal/privacyApp';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: tr(isLanguage(lang) ? lang : 'en', 'ZipyZee Android app privacy policy'), alternates: alternatesFor(lang, '/privacy/app') };
}

/**
 * The Android app's privacy policy (src/legal/privacyApp.ts, generated from the app's own text): the page Google Play
 * links to as the app's privacy policy.
 */
export default async function AppPrivacyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  return (
    <LegalDoc
      lang={lang}
      t={t}
      title={t('ZipyZee Android app privacy policy')}
      dated={t('Effective {date}. For the ZipyZee Android app on Google Play.', { date: PRIVACY_APP_EFFECTIVE })}
      intro={privacyAppIntro(t)}
      sections={privacyAppSections(t)}
      other={{ href: `/${lang}/privacy`, label: t('Using the website? Read the ZipyZee website\'s privacy policy') }}
    />
  );
}
