import { Fragment } from 'react';
import Link from 'next/link';
import type { Language } from '@/i18n';
import type { PolicySection } from '@/legal/privacyWeb';

/**
 * A legal page (privacy policy, terms of use): title, date line, intro, contents, sections, links. `other` links to
 * the matching page for the other product (the website's policy <-> the Android app's).
 */
export function LegalDoc({ lang, t, title, dated, intro, sections, other, links }: { lang: Language; t: (s: string, v?: Record<string, string | number>) => string; title: string; dated: string; intro: string; sections: PolicySection[]; other?: { href: string; label: string };
  /** replaces the website's links at the bottom */ links?: { href: string; label: string }[] }) {
  const footer = links ?? [
    { href: `/${lang}/privacy`, label: t('Privacy policy') },
    { href: `/${lang}/terms`, label: t('Terms of use') },
    { href: `/${lang}/contact`, label: t('Contact us') },
    { href: `/${lang}/account/delete`, label: t('Delete account') },
  ];
  return (
    <article className="max-w-3xl mx-auto py-10 flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-[32px] sm:text-[40px] font-semibold tracking-tight">{title}</h1>
        <p className="text-[13px] text-secondary">{dated}</p>
        {other && (
          <p className="text-[14px]">
            <Link href={other.href} className="text-primary font-semibold hover:underline underline-offset-4">
              {other.label}
            </Link>
          </p>
        )}
        <p className="text-[16px] leading-relaxed">{intro}</p>
      </header>

      <nav className="card p-5" aria-label={t('Contents')}>
        <p className="text-[13px] font-semibold mb-2">{t('Contents')}</p>
        <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[14px]">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-primary hover:underline underline-offset-4">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map((s) => (
        <section key={s.id} id={s.id} className="flex flex-col gap-3 scroll-mt-24">
          <h2 className="text-[20px] font-semibold">{s.title}</h2>
          {s.paragraphs?.map((p) => (
            <p key={p} className="text-[15px] leading-relaxed">
              {p}
            </p>
          ))}
          {s.bullets && (
            <ul className="list-disc ps-6 flex flex-col gap-1.5 text-[15px] leading-relaxed">
              {s.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
          {s.rows && (
            <div className="grid gap-3">
              {s.rows.map((r) => (
                <div key={r.what} className="card p-4 grid gap-1.5 sm:grid-cols-3 sm:gap-4 text-[14px]">
                  <p>
                    <span className="block text-[12px] font-semibold text-secondary">{t('What')}</span>
                    {r.what}
                  </p>
                  <p>
                    <span className="block text-[12px] font-semibold text-secondary">{t('Why')}</span>
                    {r.why}
                  </p>
                  <p>
                    <span className="block text-[12px] font-semibold text-secondary">{t('Kept')}</span>
                    {r.kept}
                  </p>
                </div>
              ))}
            </div>
          )}
          {s.after?.map((p) => (
            <p key={p} className="text-[15px] leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}

      <p className="text-[14px] text-secondary border-t border-line pt-6 flex flex-wrap gap-x-2">
        {footer.map((l, i) => (
          <Fragment key={l.href}>
            {i > 0 && '·'}
            <Link href={l.href} className="text-primary font-semibold hover:underline">
              {l.label}
            </Link>
          </Fragment>
        ))}
      </p>
    </article>
  );
}
