// Copied from the app (src/ai/rag.ts). On the website the excerpts go to Gemini, which has room for more of them.
// Study with PDF, the pure parts: a PDF's text (pages split by form feeds, as PdfNative.extractText writes it) becomes
// overlapping chunks tagged with their page; a question finds its best 2–3 chunks with BM25, all in TypeScript on the
// phone; the tutor prompt is built to fit the model's context (n_ctx). Unit-tested in __tests__/offlineAi.test.ts.

export type Chunk = { id: number; page: number; text: string };

export const CHUNK_WORDS = 320;
export const CHUNK_OVERLAP = 50;

/** Rough token count (about 4 characters a token in English, fewer in Urdu): keeps prompts inside n_ctx. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.2);

/** The text of each page (page 1 first); empty pages stay, so numbers match the PDF. */
export const pagesFromText = (text: string) => text.split('\f').map((p) => p.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim());

/**
 * Pages to chunks of about CHUNK_WORDS words, the last CHUNK_OVERLAP words repeated at the start of the next chunk
 * (on the same page) so a sentence cut at the edge is still found whole. A chunk never spans two pages.
 */
export function chunkPages(pages: string[], size = CHUNK_WORDS, overlap = CHUNK_OVERLAP): Chunk[] {
  const chunks: Chunk[] = [];
  pages.forEach((pageText, i) => {
    const words = pageText.split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const step = Math.max(1, size - overlap);
    for (let start = 0; start < words.length; start += step) {
      chunks.push({ id: chunks.length, page: i + 1, text: words.slice(start, start + size).join(' ') });
      if (start + size >= words.length) break;
    }
  });
  return chunks;
}

const STOP = new Set(('a an and are as at be but by for from has have how i if in into is it its of on or that the their this to '
  + 'was were what when where which who why will with you your do does did can could should would about explain tell me '
  + 'please give').split(' '));

/** Lower-case words (any script: Urdu stays Urdu), without very common English words. */
export function terms(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));
}

export type Bm25Index = { docs: string[][]; df: Map<string, number>; avgLen: number };

/**
 * How much of the question the PDF talks about: the share of its words that appear in the PDF (1 when it has no
 * words of its own, like "explain"). Zee answers from the PDF at 0.5 or more, otherwise as everyday Zee.
 */
export function coverage(index: Bm25Index, question: string): number {
  const words = [...new Set(terms(question))];
  if (!words.length) return 1;
  return words.filter((w) => index.df.has(w)).length / words.length;
}

/** The share of a question's words a PDF must have for Zee to answer from it. */
export const PDF_COVERAGE = 0.5;

export function buildIndex(chunks: Chunk[]): Bm25Index {
  const docs = chunks.map((c) => terms(c.text));
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / Math.max(1, docs.length);
  return { docs, df, avgLen };
}

/** BM25 scores (k1 1.2, b 0.75) of every chunk for the question; 0 = no shared words. */
export function scoreChunks(index: Bm25Index, question: string, k1 = 1.2, b = 0.75): number[] {
  const q = [...new Set(terms(question))];
  const n = index.docs.length;
  return index.docs.map((doc) => {
    if (!doc.length) return 0;
    const tf = new Map<string, number>();
    for (const w of doc) tf.set(w, (tf.get(w) ?? 0) + 1);
    let score = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const df = index.df.get(w) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / index.avgLen)));
    }
    return score;
  });
}

/**
 * The best chunks for the question that fit `tokenBudget` (at most `max`), in page order so the excerpts read
 * naturally. With no matching words (a "summarise" request), the first chunks of the PDF.
 */
export function retrieve(chunks: Chunk[], index: Bm25Index, question: string, tokenBudget: number, max = 3): Chunk[] {
  const scores = scoreChunks(index, question);
  const ranked = chunks.map((c, i) => ({ c, s: scores[i] })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c);
  const pool = ranked.length ? ranked : chunks;
  const picked: Chunk[] = [];
  let used = 0;
  for (const c of pool) {
    const cost = estimateTokens(c.text) + 12;
    if (picked.length >= max || used + cost > tokenBudget) break;
    picked.push(c);
    used += cost;
  }
  return picked.sort((a, b) => a.page - b.page || a.id - b.id);
}

/** Quick actions above the message box. */
export type StudyAction = 'explain' | 'summary' | 'keyPoints' | 'quiz';

const ACTION_REQUEST: Record<StudyAction, string> = {
  explain: 'Explain this simply, as if I were 12 years old, step by step with an everyday example.',
  summary: 'Summarize this clearly in a short paragraph, then list the main ideas.',
  keyPoints: 'List the key points as short bullet points.',
  quiz: 'Make a practice quiz of exactly 3 multiple-choice questions, each with options A) B) C) D) on their own lines, then an "Answer key" with each answer and the page it comes from.',
};

export const actionRequest = (action: StudyAction, topic?: string) =>
  topic?.trim() ? `${ACTION_REQUEST[action]} Topic: ${topic.trim()}` : ACTION_REQUEST[action];

/** What Zee says when the answer isn't in the PDF (the benchmark checks for it). */
export const NOT_IN_PDF = 'I couldn\'t find this in your uploaded PDF.';

export const TUTOR_PROMPT = 'You are Zee, a patient and clear tutor for students. Answer ONLY from the PDF excerpts given '
  + 'below. Cite the page for each fact like (Page 4). Break difficult ideas into simple steps with an example. If the '
  + `answer is not in the excerpts, reply only: "${NOT_IN_PDF}" (in the language of the question), and do not answer `
  + 'from your own knowledge; never make things up. Reply in the language of the question.';

/**
 * For the quick actions (explain, summary, key points, quiz) there's always something to work with: no "not in the
 * PDF" rule, which small models otherwise apply to the whole task.
 */
export const TASK_PROMPT = 'You are Zee, a patient and clear tutor for students. The text below is from the student\'s PDF. '
  + 'Do the task they ask using only this text, even if it is short or is a list or table: never say the PDF has nothing '
  + 'about it, and don\'t add facts that aren\'t in it. Cite pages like (Page 2). Reply in the language of the request.';

/** The system message for a study question (or, with `task`, a quick action): the rules plus the excerpts. */
export function studySystem(name: string, excerpts: Chunk[], task = false): string {
  const body = excerpts.map((c) => `[page ${c.page}]\n${c.text}`).join('\n\n');
  return `${task ? TASK_PROMPT : TUTOR_PROMPT}\n\nPDF: ${name}\n\n${body}`;
}

/** The pages an answer used, for its badges ("Page 3", "Page 7"). */
export const pagesOf = (excerpts: Chunk[]) => [...new Set(excerpts.map((c) => c.page))].sort((a, b) => a - b);

/**
 * How many tokens the excerpts may take: the context minus the answer, the tutor rules, the question and earlier
 * turns, with room to spare. Small models (n_ctx 1536) still get about two chunks.
 */
export function excerptBudget(nCtx: number, answerTokens: number, question: string, history: string[]): number {
  const fixed = estimateTokens(TUTOR_PROMPT) + estimateTokens(question) + history.reduce((n, h) => n + estimateTokens(h) + 8, 0) + 64;
  return Math.max(0, nCtx - answerTokens - fixed);
}
