import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { LegalDoc } from '@/components/LegalDoc';
import { PRIVACY_WEB_EFFECTIVE, privacyWebIntro, privacyWebSections } from '@/legal/privacyWeb';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = isLanguage(lang) ? lang : 'en';
  return { title: tr(l, 'Privacy policy'), description: tr(l, 'What leaves your browser on the ZipyZee website, why, and when it is deleted.'), alternates: alternatesFor(lang, '/privacy') };
}

/** The website's privacy policy (src/legal/privacyWeb.ts), with a contents list. */
export default async function PrivacyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  return (
    <LegalDoc lang={lang} t={t} title={t('Privacy policy')} dated={t('Effective {date}. For the ZipyZee website; the Android app has its own policy.', { date: PRIVACY_WEB_EFFECTIVE })} intro={privacyWebIntro(t)} sections={privacyWebSections(t)} other={{ href: `/${lang}/privacy/app`, label: t('Using the Android app? Read the ZipyZee app\'s privacy policy') }} />
  );
}
