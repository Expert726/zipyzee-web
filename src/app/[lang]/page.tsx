import type { Metadata } from 'next';
import { ShieldCheck, Zap, BadgeCheck } from 'lucide-react';
import { isLanguage, tr } from '@/i18n';
import { Suspense } from 'react';
import { HomeTabs, HomeTools } from '@/components/HomeTabs';
import { OurApps } from '@/components/OurApps';
// import { QuickActions } from '@/components/QuickActions';
import { ZeeButton } from '@/components/ZeeButton';
import { ToolSearchBox } from '@/components/nav/ToolSearch';
import { TOOL_COUNT } from '@/tools/registry';
import { alternatesFor } from '@/lib/seo';
import { JsonLd } from '@/components/JsonLd';
import { siteJsonLd } from '@/seo/tool';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { alternates: alternatesFor(lang, '') };
}

export default async function HomePage({ params }: PageProps<'/[lang]'>) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  return (
    <>
      <JsonLd data={siteJsonLd(lang)} />
      <section className="relative pt-4 pb-12 sm:pb-14 xl:pt-14 text-center flex flex-col items-center gap-4">
        <OurApps lang={lang} />
        <h1 className="text-[30px] sm:text-[44px] leading-tight font-semibold tracking-[-0.03em] lg:whitespace-nowrap">{t('{count} free tools for PDFs, photos and scans', { count: TOOL_COUNT })}</h1>
        <p className="text-[16px] sm:text-[17px] text-muted max-w-xl mb-4">{t('Merge, split and compress PDFs, resize and convert photos. Free, and your files never leave your computer.')}</p>
        {/* hidden for now: the ZeeEditor, ZeeMake and Ask Zee cards (Ask Zee is the floating ZeeButton below)
        <QuickActions lang={lang} /> */}
        {/* quick access to any tool */}
        <div className="w-full flex justify-center mt-2">
          <ToolSearchBox />
        </div>
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] text-muted mt-4">
          <li className="flex items-center gap-1.5"><ShieldCheck size={16} className="text-brand" aria-hidden="true" />{t('Files stay on your computer')}</li>
          <li className="flex items-center gap-1.5"><Zap size={16} className="text-brand" aria-hidden="true" />{t('No sign-up')}</li>
          <li className="flex items-center gap-1.5"><BadgeCheck size={16} className="text-brand" aria-hidden="true" />{t('Free, no watermark')}</li>
        </ul>
      </section>
      <Suspense fallback={<HomeTools />}>
        <HomeTabs />
      </Suspense>
      <ZeeButton lang={lang} />
    </>
  );
}
