'use client';
// Web page to PDF on the web (the app's handlers/urlToPdf.ts, which prints an off-screen WebView). A browser can't read
// another site's page itself (CORS), so our own server fetches the HTML (app/api/page/route.ts: public pages only); the
// page is then shown here without its scripts, and "Save as PDF" prints it with the browser: real text and links.
// Full page keeps the site's look; Reader view keeps only the article (Mozilla Readability, as in Firefox's reader).
// Page size A4 / Letter / One long page and background colours, like the app. Pages that need a login or build
// themselves with JavaScript can't be captured this way: the screen says so and points to the browser's own Print.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Download, Globe, Loader2 } from 'lucide-react';
import { useT } from '@/i18n/client';
import { parseLink } from '@/chat/format';
import { Button } from '../ui/Button';

type View = 'full' | 'reader';
type Size = 'a4' | 'letter' | 'long';
type Page = { html: string; url: string };

const PAGE_CSS: Record<Exclude<Size, 'long'>, string> = { a4: 'A4', letter: 'letter' };

/** "admissions-guide" from https://example.edu/admissions-guide/ (the app's pageName). */
function pageName(url: string): string {
  const link = parseLink(url);
  if (!link) return 'web-page';
  const path = link.url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].split('/').filter(Boolean);
  const last = decodeURIComponent(path[path.length - 1] ?? '').replace(/\.[a-z0-9]+$/i, '');
  const stem = (last || link.domain.split('.')[0]).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return stem || 'web-page';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function printCss(size: Size, backgrounds: boolean) {
  return `@page { ${size === 'long' ? '' : `size: ${PAGE_CSS[size]};`} margin: 12mm; }
html { ${backgrounds ? '-webkit-print-color-adjust: exact; print-color-adjust: exact;' : ''} }
img, video, svg { max-width: 100% !important; height: auto; }
@media print { a { text-decoration: underline; } }`;
}

/** The site's own page, without scripts, embeds, event handlers; lazy images loaded; links relative to the site. */
function fullPage(page: Page, size: Size, backgrounds: boolean): { html: string; text: number } {
  const doc = new DOMParser().parseFromString(page.html, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, frame, frameset, link[rel=preload], link[rel=modulepreload], meta[http-equiv]').forEach((n) => n.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name) || (/^(href|src|action|formaction)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    }
  });
  doc.querySelectorAll('img').forEach((img) => {
    const lazy = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
    if (lazy && (!img.getAttribute('src') || /^data:|placeholder|blank|spacer/i.test(img.getAttribute('src') ?? ''))) img.setAttribute('src', lazy);
    const set = img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset');
    if (set) img.setAttribute('srcset', set);
    img.setAttribute('loading', 'eager');
  });
  const base = doc.createElement('base');
  base.href = page.url;
  doc.head.prepend(base);
  const style = doc.createElement('style');
  style.textContent = printCss(size, backgrounds);
  doc.head.append(style);
  return { html: `<!doctype html>${doc.documentElement.outerHTML}`, text: (doc.body?.textContent ?? '').trim().length };
}

/** Just the article (title, byline, text, pictures) in a clean, readable layout. */
async function readerPage(page: Page, size: Size, backgrounds: boolean): Promise<string | null> {
  const { Readability } = await import('@mozilla/readability');
  const doc = new DOMParser().parseFromString(page.html, 'text/html');
  const base = doc.createElement('base');
  base.href = page.url;
  doc.head.prepend(base);
  const art = new Readability(doc).parse();
  if (!art?.content) return null;
  const host = parseLink(page.url)?.domain ?? '';
  return `<!doctype html><html dir="${art.dir === 'rtl' ? 'rtl' : 'auto'}"><head><meta charset="utf-8"><base href="${esc(page.url)}"><title>${esc(art.title ?? '')}</title><style>
body { font: 17px/1.65 Georgia, 'Noto Naskh Arabic', serif; color: #111; max-width: 720px; margin: 32px auto; padding: 0 20px; }
h1 { font: 600 30px/1.25 system-ui, sans-serif; margin: 0 0 8px; }
.meta { color: #555; font: 14px system-ui, sans-serif; margin-bottom: 28px; }
img, figure { max-width: 100%; height: auto; } figure { margin: 20px 0; } figcaption { color: #555; font-size: 14px; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: 12px; border-radius: 6px; } a { color: #1d4ed8; }
${printCss(size, backgrounds)}
</style></head><body><h1>${esc(art.title ?? '')}</h1><p class="meta">${esc([art.byline, art.siteName || host].filter(Boolean).join(' · '))}<br>${esc(page.url)}</p>${art.content}</body></html>`;
}

export function UrlToPdf() {
  const t = useT();
  const params = useSearchParams();
  const [url, setUrl] = useState(() => params.get('url') ?? '');
  const [view, setView] = useState<View>('full');
  const [size, setSize] = useState<Size>('a4');
  const [backgrounds, setBackgrounds] = useState(true);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState<{ html: string; thin: boolean; noArticle: boolean } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const errorText = (code: string) =>
    ({
      'bad-url': t('Paste a web link, like example.edu/notes.'),
      blocked: t('This address can\'t be opened from ZipyZee.'),
      'not-found': t('This website couldn\'t be found. Check the link.'),
      login: t('This page needs you to sign in. Open it in your browser and use Print (Ctrl+P) instead.'),
      status: t('The website didn\'t send the page. It may be down, or it may not allow this.'),
      'not-html': t('This link isn\'t a web page (it may be a file). Download it instead.'),
      'too-big': t('This page is too large (over 5 MB).'),
      timeout: t('The website took too long to answer. Try again.'),
      redirects: t('The website sent us around in circles. Try the final address of the page.'),
    })[code] ?? t('Couldn\'t reach the website. Check your connection and try again.');

  const load = async () => {
    const link = parseLink(url);
    if (!link) return setError(t('Paste a web link, like example.edu/notes.'));
    setError(null);
    setLoading(true);
    setPage(null);
    setDoc(null);
    try {
      const res = await fetch(`/api/page?url=${encodeURIComponent(link.url)}`);
      const data = (await res.json().catch(() => ({}))) as { html?: string; url?: string; error?: string };
      if (!res.ok || !data.html) setError(errorText(data.error ?? 'network'));
      else setPage({ html: data.html, url: data.url ?? link.url });
    } catch {
      setError(errorText('network'));
    }
    setLoading(false);
  };

  // the printable page, rebuilt when the view, size or backgrounds change
  useEffect(() => {
    if (!page) return;
    let live = true;
    void (async () => {
      if (view === 'reader') {
        const html = await readerPage(page, size, backgrounds);
        if (!live) return;
        if (html) setDoc({ html, thin: false, noArticle: false });
        else setDoc({ ...fullPage(page, size, backgrounds), thin: false, noArticle: true });
      } else {
        const full = fullPage(page, size, backgrounds);
        if (live) setDoc({ html: full.html, thin: full.text < 80, noArticle: false });
      }
    })();
    return () => {
      live = false;
    };
  }, [page, view, size, backgrounds]);

  const save = () => {
    const w = frame.current?.contentWindow;
    const d = frame.current?.contentDocument;
    if (!w || !d || !page) return;
    // the PDF's suggested name comes from the page title
    d.title = pageName(page.url);
    if (size === 'long') {
      // one long page: as tall as the content (in mm at 96 dpi), A4 wide
      const mm = Math.min(5000, Math.ceil((d.documentElement.scrollHeight * 25.4) / 96) + 30);
      const s = d.createElement('style');
      s.textContent = `@page { size: 210mm ${mm}mm; margin: 8mm; }`;
      d.head.append(s);
    }
    w.focus();
    w.print();
  };

  const choice = (on: boolean) => `px-4 min-h-10 rounded-full text-[14px] font-medium border ${on ? 'bg-ink text-on-ink border-transparent' : 'bg-surface border-line-strong hover:bg-fill'}`;

  return (
    <div className="flex flex-col gap-4">
      <form
        className="card p-5 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
          {t('Web page link')}
          <span className="flex gap-2">
            <span className="relative flex-1 min-w-0">
              <Globe size={18} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-secondary" aria-hidden="true" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" inputMode="url" placeholder="https://" dir="ltr" className="w-full min-h-12 rounded-full bg-surface border border-line-strong ps-10 pe-4 text-[15px] font-normal" />
            </span>
            <Button type="submit" arrow disabled={!url.trim() || loading}>
              {loading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : t('Open page')}
            </Button>
          </span>
        </label>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-[13px] font-semibold mb-1.5">{t('Keep')}</legend>
            <div className="flex gap-2">
              <button type="button" aria-pressed={view === 'full'} onClick={() => setView('full')} className={choice(view === 'full')}>
                {t('Full page')}
              </button>
              <button type="button" aria-pressed={view === 'reader'} onClick={() => setView('reader')} className={choice(view === 'reader')}>
                {t('Just the article')}
              </button>
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-[13px] font-semibold mb-1.5">{t('Page size')}</legend>
            <div className="flex gap-2">
              {(
                [
                  ['a4', 'A4'],
                  ['letter', t('Letter')],
                  ['long', t('One long page')],
                ] as [Size, string][]
              ).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={size === k} onClick={() => setSize(k)} className={choice(size === k)}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-[14px] self-end min-h-10">
            <input type="checkbox" checked={backgrounds} onChange={(e) => setBackgrounds(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            {t('Include background colors')}
          </label>
        </div>
        {error && (
          <p className="flex items-start gap-2 text-[14px] text-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
            {error}
          </p>
        )}
      </form>

      {doc && (
        <section className="flex flex-col gap-3">
          {(doc.thin || doc.noArticle) && (
            <p className="card p-4 flex items-start gap-2 text-[14px] bg-warning-soft">
              <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5 text-warning-text" />
              {doc.noArticle
                ? t('No article was found on this page, so the full page is shown.')
                : t('This page builds itself with JavaScript, so it may come out nearly empty. Try "Just the article", or open it in your browser and press Ctrl+P.')}
            </p>
          )}
          <div className="card p-3 flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-48 text-[13px] text-secondary">{t('Check the preview, then Save as PDF and choose "Save as PDF" in the print window.')}</p>
            <Button arrow onClick={save}>
              <Download size={16} aria-hidden="true" className="inline me-1.5" />
              {t('Save as PDF')}
            </Button>
          </div>
          <div className="card p-2 bg-fill">
            {/* no scripts run in the page (sandbox without allow-scripts); allow-modals lets it print */}
            <iframe ref={frame} title={t('Web page preview')} srcDoc={doc.html} sandbox="allow-same-origin allow-modals" className="w-full h-[70vh] rounded-md bg-white border border-line" />
          </div>
        </section>
      )}

      {!doc && !loading && (
        <p className="text-[13px] text-secondary px-1">
          {t('ZipyZee\'s server fetches the page for your browser (it isn\'t stored). Pages behind a login, or that build themselves with JavaScript, can\'t be saved this way: open them in your browser and press Ctrl+P.')}
        </p>
      )}
    </div>
  );
}
