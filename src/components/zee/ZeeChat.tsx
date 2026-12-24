'use client';
// Ask Zee on the website (the app's Zee screen; the app runs a model on the phone, the website asks Gemini through
// Firebase AI Logic, protected by App Check, no key in the site). Answers stream in, with "Stop". A question about
// what ZipyZee's tools do gets a note for Zee and an "Open <tool>" button (src/zee/toolMatch.ts, as in the app);
// [[make:…]] becomes a "Make it" card that opens Make with Zee with the request. Study a PDF (the app's Study with
// PDF): its text is read here, split into pages and chunks (src/zee/rag.ts, BM25); a question the PDF covers is
// answered from its best excerpts with "Page N" badges, anything else as an everyday answer ("Not from your PDF").
// Quick actions: Explain simply, Summarize, Key points, Practice quiz. Conversations stay in this browser until
// deleted (src/zee/history.ts).
import { ANDROID_APP_LIVE } from '@/config';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUp, Check, Copy, FileText, History, Loader2, MessageSquarePlus, Paperclip, Sparkles, Square, Trash2, WandSparkles, X } from 'lucide-react';
import { useLanguage, useT } from '@/i18n/client';
import { streamZee, ZeeError, zeeReady, type ZeeTurn } from '@/lib/firebase';
import { pdfBlocks } from '@/tools/handlers/pdfToText';
import { plainAnswer, splitAnswer, zeeInstruction } from '@/zee/prompt';
import { matchTools, toolNote, withToolLinks } from '@/zee/toolMatch';
import { parseMarkdown, type Inline } from '@/zee/markdown';
import { actionRequest, buildIndex, chunkPages, coverage, pagesOf, PDF_COVERAGE, retrieve, studySystem, type Bm25Index, type Chunk, type StudyAction } from '@/zee/rag';
import { deleteAllConversations, deleteConversation, saveConversation, titleFrom, useZeeHistory, type ZeeConversation, type ZeeMessage } from '@/zee/history';
import { ConfirmDialog } from '../ui/ConfirmDialog';

/** Gemini has room: up to 6 excerpts, about 6,000 tokens of the PDF per answer. */
const EXCERPT_TOKENS = 6000;
const HISTORY_TURNS = 12;
const MAX_PDF_BYTES = 50 * 1024 * 1024;
type Pdf = { name: string; chunks: Chunk[]; index: Bm25Index; pages: number };

const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
/** The time, for event handlers (kept outside the component: React's compiler treats Date.now in it as render code). */
const stamp = () => Date.now();

function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.code ? (
          <code key={i} className="px-1 rounded bg-black/10 text-[13px]">
            {p.text}
          </code>
        ) : p.bold ? (
          <strong key={i}>{p.text}</strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** Zee's Markdown: paragraphs, headings, lists, code (src/zee/markdown.ts, shared with the app). */
function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 leading-relaxed" dir="auto">
      {parseMarkdown(text).map((b, i) =>
        b.kind === 'heading' ? (
          <p key={i} className="font-semibold text-[15px]">
            <Inlines parts={b.parts} />
          </p>
        ) : b.kind === 'bullet' ? (
          <p key={i} className="flex gap-2 ps-1">
            <span aria-hidden="true">•</span>
            <span>
              <Inlines parts={b.parts} />
            </span>
          </p>
        ) : b.kind === 'number' ? (
          <p key={i} className="flex gap-2 ps-1">
            <span className="font-semibold">{b.n}.</span>
            <span>
              <Inlines parts={b.parts} />
            </span>
          </p>
        ) : b.kind === 'code' ? (
          <pre key={i} className="whitespace-pre-wrap rounded-lg bg-black/5 p-3 text-[13px] overflow-x-auto" dir="ltr">
            {b.text}
          </pre>
        ) : (
          <p key={i}>
            <Inlines parts={b.parts} />
          </p>
        ),
      )}
    </div>
  );
}

function Answer({ m, lang }: { m: ZeeMessage; lang: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="self-start max-w-[92%] flex flex-col gap-2">
      <div className="rounded-2xl rounded-ss-md bg-fill px-4 py-3 text-[15px] flex flex-col gap-3">
        {splitAnswer(m.text).map((s, i) =>
          s.kind === 'text' ? (
            <Markdown key={i} text={s.text} />
          ) : s.kind === 'tool' ? (
            <Link key={i} href={`/${lang}/tools/${s.tool.id}`} className="self-start inline-flex items-center gap-2 px-4 min-h-10 rounded-full lime-fill text-[14px] font-semibold">
              <s.tool.icon size={16} aria-hidden="true" />
              {t('Open {tool}', { tool: t(s.tool.name) })}
            </Link>
          ) : (
            <Link key={i} href={`/${lang}/tools/make-doc?request=${encodeURIComponent(s.request)}&kind=${s.docKind}`} className="card p-3 flex items-center gap-3 hover:shadow-raised transition-shadow">
              <span className="size-10 rounded-tile lime-fill grid place-items-center shrink-0">
                <WandSparkles size={18} aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold">{t('Open in ZeeMake')}</span>
                <span className="block text-[12px] text-secondary truncate" dir="auto">
                  {s.request}
                </span>
              </span>
            </Link>
          ),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 ps-1 text-[12px] text-secondary">
        {m.pages?.map((p) => (
          <span key={p} className="px-2 py-0.5 rounded-full bg-category-tint text-category font-semibold">
            {t('Page {n}', { n: p })}
          </span>
        ))}
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard?.writeText(plainAnswer(m.text)).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
          className="inline-flex items-center gap-1 hover:text-text"
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? t('Copied') : t('Copy')}
        </button>
      </div>
    </div>
  );
}

export function ZeeChat() {
  const t = useT();
  const lang = useLanguage();
  const history = useZeeHistory();
  const [conv, setConv] = useState<ZeeConversation | null>(null);
  const [text, setText] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const ready = zeeReady();
  const messages = useMemo(() => conv?.messages ?? [], [conv]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, streaming]);
  useEffect(() => () => abort.current?.abort(), []);

  const newChat = () => {
    abort.current?.abort();
    setConv(null);
    setPdf(null);
    setError(null);
    setStreaming(null);
  };

  /** Asks Zee; `asked` is what's shown, `task` a PDF quick action. */
  const ask = async (asked: string, task?: StudyAction) => {
    const question = asked.trim();
    if (!question || streaming !== null) return;
    setError(null);
    setText('');
    const now = stamp();
    const userMsg: ZeeMessage = { id: id(), role: 'user', text: question, createdAt: now };
    const base: ZeeConversation = conv ?? { id: id(), title: titleFrom(question), createdAt: now, updatedAt: now, messages: [], ...(pdf ? { pdf: pdf.name } : {}) };
    const withQ: ZeeConversation = { ...base, updatedAt: now, messages: [...base.messages, userMsg] };
    setConv(withQ);
    saveConversation(withQ);
    const earlier: ZeeTurn[] = base.messages.slice(-HISTORY_TURNS).map((m) => ({ role: m.role, text: m.role === 'model' ? plainAnswer(m.text) : m.text }));

    // what goes to Gemini: a PDF quick action, a question the PDF covers, or an everyday question (with tool notes)
    let system = zeeInstruction(lang === 'ur' ? 'ur' : 'en');
    let prompt = question;
    let pages: number[] | undefined;
    let tools = matchTools(question);
    let notFromPdf = false;
    if (pdf && task) {
      const excerpts = retrieve(pdf.chunks, pdf.index, question, EXCERPT_TOKENS, 6);
      const used = excerpts.length ? excerpts : pdf.chunks.slice(0, 6);
      system = studySystem(pdf.name, used, true);
      prompt = actionRequest(task);
      pages = pagesOf(used);
      tools = [];
    } else if (pdf && coverage(pdf.index, question) >= PDF_COVERAGE) {
      const excerpts = retrieve(pdf.chunks, pdf.index, question, EXCERPT_TOKENS, 6);
      system = studySystem(pdf.name, excerpts);
      pages = pagesOf(excerpts);
      tools = [];
    } else {
      notFromPdf = !!pdf;
      if (tools.length) prompt = `${question}\n\n${toolNote(tools)}`;
    }

    const ctl = new AbortController();
    abort.current = ctl;
    setStreaming('');
    let answer = '';
    try {
      answer = await streamZee(system, tools.length ? [] : earlier, prompt, (soFar) => setStreaming(soFar), ctl.signal);
      if (tools.length && answer.trim()) answer = withToolLinks(answer, tools);
      if (notFromPdf && answer.trim()) answer = `*${t('Not from your PDF')}*\n\n${answer}`;
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof ZeeError ? e.message : t('Zee couldn\'t make it this time. Try again.'));
    }
    abort.current = null;
    setStreaming(null);
    if (!answer.trim()) return;
    const done: ZeeConversation = { ...withQ, updatedAt: stamp(), messages: [...withQ.messages, { id: id(), role: 'model', text: answer, createdAt: stamp(), ...(pages?.length ? { pages } : {}) }] };
    setConv(done);
    saveConversation(done);
  };

  const attach = async (f: File | undefined) => {
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return setError(t('{name} isn\'t a PDF.', { name: f.name }));
    if (f.size > MAX_PDF_BYTES) return setError(t('{name} is too large (over 50 MB).', { name: f.name }));
    setError(null);
    setReading(t('Reading {name}...', { name: f.name }));
    try {
      const { pages } = await pdfBlocks(f, false, (i, total) => setReading(t('Reading page {n} of {total}...', { n: i + 1, total })));
      const texts = pages.map((p) => p.map((b) => b.text).join('\n'));
      const chunks = chunkPages(texts);
      if (!chunks.length) setError(t('No text found in {name}. A scanned PDF needs Searchable PDF first.', { name: f.name }));
      else setPdf({ name: f.name, chunks, index: buildIndex(chunks), pages: texts.length });
    } catch {
      setError(t('{name} couldn\'t be opened. It may be damaged, or protected with a password.', { name: f.name }));
    }
    setReading(null);
  };

  const examples = [t('Explain photosynthesis simply'), t('Write a leave application for 2 days'), t('Make a 10-question quiz on the solar system'), t('How do I make a PDF smaller?')];
  const actions: [StudyAction, string][] = [
    ['explain', t('Explain simply')],
    ['summary', t('Summarize')],
    ['keyPoints', t('Key points')],
    ['quiz', t('Practice quiz')],
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] items-start">
      {/* conversations in this browser */}
      <aside className={`card p-3 flex-col gap-1 lg:sticky lg:top-20 max-h-[calc(100dvh-7rem)] overflow-y-auto ${showHistory ? 'flex' : 'hidden lg:flex'}`} aria-label={t('Chats with Zee')}>
        <button type="button" onClick={() => { newChat(); setShowHistory(false); }} className="flex items-center gap-2 px-3 min-h-10 rounded-full lime-fill text-[14px] font-semibold mb-2">
          <MessageSquarePlus size={16} aria-hidden="true" />
          {t('New chat')}
        </button>
        {!history.length && <p className="text-[13px] text-secondary px-2 py-4">{t('Your chats with Zee stay in this browser.')}</p>}
        {history.map((c) => (
          <div key={c.id} className={`group flex items-center gap-1 rounded-row ${conv?.id === c.id ? 'bg-fill' : 'hover:bg-fill/60'}`}>
            <button
              type="button"
              onClick={() => {
                abort.current?.abort();
                setConv(c);
                setPdf(null);
                setShowHistory(false);
              }}
              className="flex-1 min-w-0 text-start px-3 py-2"
            >
              <span className="block text-[14px] truncate" dir="auto">
                {c.title}
              </span>
              {c.pdf && <span className="block text-[11px] text-secondary truncate">📄 {c.pdf}</span>}
            </button>
            <button type="button" onClick={() => { deleteConversation(c.id); if (conv?.id === c.id) newChat(); }} aria-label={t('Delete')} title={t('Delete')} className="size-8 rounded-full grid place-items-center hover:bg-fill-strong opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100">
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        {!!history.length && (
          <button type="button" onClick={() => setAskClear(true)} className="mt-2 self-start px-3 text-[12px] font-semibold text-error hover:underline">
            {t('Delete all')}
          </button>
        )}
      </aside>

      <section className="card flex flex-col h-[calc(100dvh-7rem)] min-h-[30rem] overflow-hidden">
        <header className="flex items-center gap-3 px-4 py-3 border-b border-line">
          <span className="size-10 rounded-full lime-fill grid place-items-center shrink-0">
            <Sparkles size={18} aria-hidden="true" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold truncate" dir="auto">
              {conv?.title ?? 'Zee'}
            </span>
            <span className="block text-[12px] text-secondary">{t('Your personal assistant')}</span>
          </span>
          <button type="button" onClick={() => setShowHistory((s) => !s)} aria-label={t('Chats with Zee')} title={t('Chats with Zee')} className="lg:hidden size-10 rounded-full grid place-items-center hover:bg-fill">
            <History size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={newChat} aria-label={t('New chat')} title={t('New chat')} className="size-10 rounded-full grid place-items-center hover:bg-fill">
            <MessageSquarePlus size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-5 flex flex-col gap-4">
          {!ready ? (
            <p className="m-auto text-center text-secondary max-w-sm">{t(ANDROID_APP_LIVE ? 'Zee isn\'t set up on this website yet. Try the ZipyZee Android app.' : 'Zee isn\'t set up on this website yet.')}</p>
          ) : !messages.length && streaming === null ? (
            <div className="m-auto flex flex-col items-center text-center gap-4 max-w-md">
              <span className="size-16 rounded-full lime-fill grid place-items-center">
                <Sparkles size={28} aria-hidden="true" />
              </span>
              <p className="text-[20px] font-semibold">{t('Hi! I\'m Zee, your personal assistant. What can I do for you?')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {(pdf ? [] : examples).map((x) => (
                  <button key={x} type="button" onClick={() => void ask(x)} className="px-4 min-h-10 rounded-full border border-line-strong text-[13px] hover:bg-fill">
                    {x}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {messages.map((m) =>
            m.role === 'user' ? (
              <p key={m.id} className="self-end max-w-[85%] rounded-2xl rounded-ee-md lime-fill px-4 py-2.5 text-[15px] whitespace-pre-wrap break-words" dir="auto">
                {m.text}
              </p>
            ) : (
              <Answer key={m.id} m={m} lang={lang} />
            ),
          )}
          {streaming !== null &&
            (streaming ? (
              <div className="self-start max-w-[92%] rounded-2xl rounded-ss-md bg-fill px-4 py-3 text-[15px]">
                <Markdown text={plainAnswer(streaming)} />
              </div>
            ) : (
              <p className="self-start flex items-center gap-2 text-[14px] text-secondary">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                {t('Zee is thinking...')}
              </p>
            ))}
          <div ref={bottom} />
        </div>

        {error && (
          <p className="px-4 py-2 text-[13px] text-error border-t border-line" role="alert">
            {error}
          </p>
        )}
        {(pdf || reading) && (
          <div className="px-3 pt-2.5 flex flex-col gap-2 border-t border-line">
            {reading ? (
              <p className="flex items-center gap-2 text-[13px] text-secondary">
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                {reading}
              </p>
            ) : (
              pdf && (
                <>
                  <span className="self-start inline-flex items-center gap-2 ps-3 pe-1 py-1 rounded-full bg-category-tint text-category text-[13px] font-semibold max-w-full">
                    <FileText size={14} aria-hidden="true" className="shrink-0" />
                    <span className="truncate" dir="auto">
                      {pdf.name}
                    </span>
                    <span className="font-normal opacity-80 shrink-0">· {t('{count} pages', { count: pdf.pages })}</span>
                    <button type="button" onClick={() => setPdf(null)} aria-label={t('Remove {name}', { name: pdf.name })} className="size-6 rounded-full grid place-items-center hover:bg-black/10 shrink-0">
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {actions.map(([k, label]) => (
                      <button key={k} type="button" disabled={streaming !== null} onClick={() => void ask(label, k)} className="px-3.5 min-h-9 rounded-full border border-line-strong text-[13px] font-medium hover:bg-fill disabled:opacity-50">
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )
            )}
          </div>
        )}
        <form
          className="flex items-end gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" onClick={() => fileInput.current?.click()} disabled={!ready || !!reading} aria-label={t('Study a PDF')} title={t('Study a PDF')} className="size-11 rounded-full grid place-items-center hover:bg-fill shrink-0 disabled:opacity-40">
            <Paperclip size={19} aria-hidden="true" />
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void ask(text);
              }
            }}
            rows={1}
            dir="auto"
            disabled={!ready}
            placeholder={pdf ? t('Ask about your PDF, or anything else') : t('Ask Zee anything')}
            aria-label={t('Message')}
            className="flex-1 min-h-11 max-h-40 resize-none rounded-[22px] bg-fill px-4 py-2.5 text-[15px] focus:outline-2 focus:outline-primary field-sizing-content"
          />
          {streaming !== null ? (
            <button type="button" onClick={() => abort.current?.abort()} aria-label={t('Stop generating')} title={t('Stop generating')} className="size-11 rounded-full bg-ink text-on-ink grid place-items-center shrink-0">
              <Square size={15} aria-hidden="true" fill="currentColor" />
            </button>
          ) : (
            <button type="submit" disabled={!text.trim() || !ready} aria-label={t('Send')} title={t('Send')} className="size-11 rounded-full lime-fill grid place-items-center shrink-0 disabled:opacity-50">
              <ArrowUp size={19} aria-hidden="true" />
            </button>
          )}
        </form>
        <p className="px-4 pb-2.5 text-[11px] text-secondary text-center">{t('Zee\'s answers are written by AI and can be wrong. Check anything important.')}</p>
      </section>

      <ConfirmDialog
        open={askClear}
        icon={<Trash2 size={22} aria-hidden="true" />}
        title={t('Delete all chats with Zee?')}
        body={t('They are removed from this browser.')}
        confirm={t('Delete all')}
        danger
        onCancel={() => setAskClear(false)}
        onConfirm={() => {
          setAskClear(false);
          deleteAllConversations();
          newChat();
        }}
      />
    </div>
  );
}

