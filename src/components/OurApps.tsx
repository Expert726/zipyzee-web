// Our other apps on the home page, like an app launcher: the app's icon with its name under it. A column in the empty
// space at the side on wide screens, a centred row above the heading on smaller ones. Add an app to APPS to show it.
import Link from 'next/link';
import { ANDROID_APP_LIVE, PLAY_URL } from '@/config';
import { tr, type Language } from '@/i18n';

/** `href`: our page about the app, or its store listing. None yet = shown as coming soon, with no link. */
const appsFor = (lang: Language): { name: string; icon: string; href?: string }[] => [
  { name: 'ZipyZee', icon: '/icon.svg', href: ANDROID_APP_LIVE ? PLAY_URL : undefined },
  { name: 'ZipyZeePlay', icon: '/zipyzee-play.svg', href: `/${lang}/play` },
];

export function OurApps({ lang }: { lang: Language }) {
  const t = (s: string) => tr(lang, s);
  return (
    <nav aria-label={t('Our apps')} className="flex flex-col items-center gap-2 xl:absolute xl:top-6 xl:end-0 2xl:-end-24">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">{t('Our apps')}</p>
      <ul className="flex xl:flex-col justify-center gap-4">
        {appsFor(lang).map(({ name, icon, href }) => {
          const tile = (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
              <img src={icon} alt="" width={56} height={56} className={`size-14 rounded-[16px] shadow-soft transition-transform ${href ? 'group-hover:-translate-y-0.5' : ''}`} />
              <span className="text-[12px] font-semibold leading-tight">{name}</span>
              {!href && <span className="text-[10px] text-secondary leading-tight">{t('Coming soon')}</span>}
            </>
          );
          const box = 'w-24 flex flex-col items-center gap-1.5 text-center';
          return (
            <li key={name}>
              {!href ? (
                <span className={box}>{tile}</span>
              ) : href.startsWith('http') ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className={`group ${box} hover:text-primary`}>
                  {tile}
                </a>
              ) : (
                <Link href={href} className={`group ${box} hover:text-primary`}>
                  {tile}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
