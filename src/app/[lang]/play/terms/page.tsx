import type { Metadata } from 'next';
import { PlayLegal } from '@/components/PlayLegal';
import { isLanguage } from '@/i18n';
import { playTerms } from '@/legal/play';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: 'ZipyZeePlay terms of use', description: 'The rules for using the ZipyZeePlay Android app.', alternates: alternatesFor(lang, '/play/terms') };
}

/** ZipyZeePlay's terms of use: the link Google Play uses. */
export default async function PlayTermsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <PlayLegal lang={isLanguage(lang) ? lang : 'en'} title="ZipyZeePlay terms of use" page={playTerms} />;
}
