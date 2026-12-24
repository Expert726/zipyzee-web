import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { ZeeChat } from '@/components/zee/ZeeChat';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: PageProps<'/[lang]/zee'>): Promise<Metadata> {
  const { lang } = await params;
  const l = isLanguage(lang) ? lang : 'en';
  return { title: tr(l, 'Ask Zee'), description: tr(l, 'Ask Zee, ZipyZee\'s AI assistant: get answers, study a PDF and find the right tool for your file.'), alternates: alternatesFor(lang, '/zee') };
}

// Ask Zee (the app's Zee screen): chat, tool links, Make it cards and Study a PDF; src/components/zee/ZeeChat.tsx.
export default async function ZeePage({ params }: PageProps<'/[lang]/zee'>) {
  const { lang } = await params;
  return (
    <div className="pt-6 pb-4">
      {/* the chat has no visible heading; this one is for screen readers and search */}
      <h1 className="sr-only">{tr(isLanguage(lang) ? lang : 'en', 'Ask Zee')}</h1>
      <ZeeChat />
    </div>
  );
}
