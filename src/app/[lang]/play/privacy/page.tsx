import type { Metadata } from 'next';
import { PlayLegal } from '@/components/PlayLegal';
import { isLanguage } from '@/i18n';
import { playPrivacy } from '@/legal/play';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: 'ZipyZeePlay privacy policy', description: 'What the ZipyZeePlay Android app keeps on your phone, what leaves it, and how to delete it.', alternates: alternatesFor(lang, '/play/privacy') };
}

/** ZipyZeePlay's privacy policy: the link Google Play uses. */
export default async function PlayPrivacyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <PlayLegal lang={isLanguage(lang) ? lang : 'en'} title="ZipyZeePlay privacy policy" page={playPrivacy} />;
}
