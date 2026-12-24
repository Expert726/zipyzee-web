import { tr, type Language } from '@/i18n';
import { TOOL_CONTENT } from '@/seo/toolContent';
import { toolsIn } from '@/tools/registry';
import type { Tool } from '@/tools/types';
import { ToolLink } from './nav/ToolLink';

/** Under a tool: how to use it and common questions (the popular tools), then other tools of the same kind. */
export function ToolInfo({ lang, tool }: { lang: Language; tool: Tool }) {
  const t = (s: string, v?: Record<string, string | number>) => tr(lang, s, v);
  const content = TOOL_CONTENT[tool.id];
  const related = toolsIn(tool.category).filter((x) => x.id !== tool.id && x.web && !x.comingSoon).slice(0, 8);
  return (
    <div className="max-w-3xl mx-auto mt-14 flex flex-col gap-10">
      {content && (
        <>
          <section aria-labelledby="how-to">
            <h2 id="how-to" className="text-[20px] font-semibold mb-3">{t('How to use {name}', { name: t(tool.name) })}</h2>
            <ol className="list-decimal ps-5 flex flex-col gap-2 text-[15px] text-muted">
              {content.steps.map((s) => <li key={s}>{t(s)}</li>)}
            </ol>
          </section>
          <section aria-labelledby="questions">
            <h2 id="questions" className="text-[20px] font-semibold mb-3">{t('Questions')}</h2>
            <div className="flex flex-col gap-4">
              {content.faq.map(([q, a]) => (
                <div key={q}>
                  <h3 className="text-[15px] font-semibold">{t(q)}</h3>
                  <p className="text-[15px] text-muted mt-1">{t(a)}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {related.length > 0 && (
        <nav aria-labelledby="related">
          <h2 id="related" className="text-[20px] font-semibold mb-3">{t('Related tools')}</h2>
          <ul className="grid gap-1 sm:grid-cols-2">
            {related.map((x) => <li key={x.id}><ToolLink tool={x} lang={lang} t={t} /></li>)}
          </ul>
        </nav>
      )}
    </div>
  );
}
