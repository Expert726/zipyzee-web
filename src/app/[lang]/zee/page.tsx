import type { Metadata } from 'next';
import { isLanguage, tr } from '@/i18n';
import { ZeeChat } from '@/components/zee/ZeeChat';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: PageProps<'/[lang]/zee'>): Promise<Metadata> {
  const { lang } = await params;
  return { title: tr(isLanguage(lang) ? lang : 'en', 'Ask Zee'), alternates: alternatesFor(lang, '/zee') };
}

// Ask Zee (the app's Zee screen): chat, tool links, Make it cards and Study a PDF; src/components/zee/ZeeChat.tsx.
export default function ZeePage() {
  return (
    <div className="pt-6 pb-4">
      <ZeeChat />
    </div>
  );
}
