import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { LegalDoc } from '@/components/LegalDoc';
import { TERMS_WEB_EFFECTIVE, termsWebIntro, termsWebSections } from '@/legal/termsWeb';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = isLanguage(lang) ? lang : 'en';
  return { title: tr(l, 'Terms of use'), description: tr(l, 'The rules for using the free tools, chat and AI on the ZipyZee website.'), alternates: alternatesFor(lang, '/terms') };
}

/** The website's terms of use (src/legal/termsWeb.ts), with a contents list. */
export default async function TermsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  return <LegalDoc lang={lang} t={t} title={t('Terms of use')} dated={t('Effective {date}. For the ZipyZee website; the Android app has its own terms.', { date: TERMS_WEB_EFFECTIVE })} intro={termsWebIntro(t)} sections={termsWebSections(t)} other={{ href: `/${lang}/terms/app`, label: t('Using the Android app? Read the ZipyZee app\'s terms of use') }} />;
}
