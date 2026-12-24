// Copied from the app (src/zee/toolMatch.ts); the website's own note to Zee is in toolNote below.
// Which ZipyZee tools a question to Zee is about ("how do I merge PDFs?" -> Merge PDF). Small on-device models don't
// know the app, so this is done in code: the matched tools go along with the question as a note (askZeeOffline) and
// always get an "Open <tool>" button under the answer. English and Roman Urdu words; pure and unit-tested. Every tool
// in the app can be found: by its words below, or by its own name ("how do I use Sticker maker?").
import { ANDROID_APP_LIVE } from '../config';
import { getTool, TOOLS } from '@/tools/registry';
import type { Tool } from '@/tools/types';

// phrases first (they become one word), then single words
const PHRASES: [RegExp, string][] = [
  [/\bremove (the )?password\b|\bopen (a )?locked\b|\bpassword remove\b/g, ' unlock '],
  [/\bblack and white\b|\bblack & white\b/g, ' grayscale '],
  [/\bpage numbers?\b|\bnumber (the )?pages\b/g, ' pagenumber '],
  [/\bbusiness cards?\b|\bvisiting cards?\b/g, ' businesscard '],
  [/\bid cards?\b|\bcnic\b|\bnic card\b/g, ' idcard '],
  [/\bweb ?page\b|\bwebsite\b|\burl\b|\blink\b/g, ' url '],
  [/\bedit (a |my |the )?pdf\b/g, ' annotate pdf '],
  [/\bremove (the )?background\b|\bbackground remove\b/g, ' removebg '],
  [/\bchange (the )?background\b|\bbackground change\b/g, ' changebg '],
  [/\bpdf\/?a\b/g, ' pdfa '],
  [/\b(many|multiple|several|all|bulk) (my )?(photos|images|pictures|pics)\b/g, ' batch image '],
  [/\b(send|transfer|share|move) (my )?(files?|photos?|pdfs?|documents?)\b.*\b(computer|laptop|pc|another phone|browser)\b/g, ' zeeshare '],
  [/\b(study|summari[sz]e|quiz me on|questions from) (a |my |this )?(pdf|chapter|book)\b|\bchat with (a |my )?pdf\b/g, ' studypdf '],
  [/\b(write|type) (a |my )?(document|note|notes) (on|in) (my )?(phone|app)\b/g, ' editor '],
];

const SYNONYMS: Record<string, string> = {
  combine: 'merge', join: 'merge', merging: 'merge', merged: 'merge', jor: 'merge', jorna: 'merge',
  smaller: 'compress', shrink: 'compress', reduce: 'compress', compressing: 'compress', compressed: 'compress', chota: 'compress', choti: 'compress',
  separate: 'split', divide: 'split', splitting: 'split', alag: 'split',
  lock: 'protect', password: 'protect', encrypt: 'protect', secure: 'protect',
  decrypt: 'unlock', unlocking: 'unlock',
  rotating: 'rotate', turn: 'rotate', ghumana: 'rotate',
  reorder: 'organize', rearrange: 'organize', organise: 'organize',
  signature: 'signature', signing: 'sign', signed: 'sign',
  highlight: 'annotate', comment: 'annotate', annotation: 'annotate',
  forms: 'form', fill: 'form',
  hide: 'redact', blackout: 'redact', redaction: 'redact',
  fix: 'repair', corrupt: 'repair', corrupted: 'repair', damaged: 'repair', broken: 'repair',
  grey: 'grayscale', gray: 'grayscale', greyscale: 'grayscale',
  picture: 'image', pictures: 'image', photo: 'image', photos: 'image', pic: 'image', pics: 'image', images: 'image', img: 'image',
  jpg: 'image', jpeg: 'image', png: 'image', tasveer: 'image', tasweer: 'image',
  docx: 'word', doc: 'word', powerpoint: 'ppt', pptx: 'ppt', slides: 'ppt', presentation: 'ppt',
  xlsx: 'excel', xls: 'excel', spreadsheet: 'excel', sheet: 'excel', sheets: 'excel',
  pdfs: 'pdf', scanner: 'scan', scanning: 'scan', scanned: 'scan',
  barcode: 'qr', qrcode: 'qr', eraser: 'erase', erasing: 'erase',
  enhance: 'upscale', hd: 'upscale', resizing: 'resize', dimensions: 'resize',
  exif: 'metadata', sticker: 'sticker', stickers: 'sticker', zipped: 'zip', rar: 'zip', '7z': 'zip', unzip: 'unzipit',
  notepad: 'editor', wordpad: 'editor',
  calculate: 'calculator', calc: 'calculator', ocr: 'text',
};

/** Each tool's words: all must be in the question; `order` = the first must come before the second (X to Y). */
const TERMS: Record<string, { all: string[]; order?: boolean }> = {
  'merge-pdf': { all: ['merge', 'pdf'] },
  'split-pdf': { all: ['split', 'pdf'] },
  'compress-pdf': { all: ['compress', 'pdf'] },
  'rotate-pdf': { all: ['rotate', 'pdf'] },
  'organize-pdf': { all: ['organize'] },
  'page-numbers': { all: ['pagenumber'] },
  'pdf-watermark': { all: ['watermark', 'pdf'] },
  'remove-watermark': { all: ['remove', 'watermark'] },
  'crop-pdf': { all: ['crop', 'pdf'] },
  'sign-pdf': { all: ['sign', 'pdf'] },
  'annotate-pdf': { all: ['annotate'] },
  'pdf-forms': { all: ['form', 'pdf'] },
  'protect-pdf': { all: ['protect', 'pdf'] },
  'unlock-pdf': { all: ['unlock'] },
  'redact-pdf': { all: ['redact'] },
  'compare-pdf': { all: ['compare', 'pdf'] },
  'repair-pdf': { all: ['repair', 'pdf'] },
  'pdf-to-pdfa': { all: ['pdfa'] },
  'extract-images': { all: ['extract', 'image', 'pdf'] },
  'grayscale-pdf': { all: ['grayscale'] },
  'remove-bg': { all: ['removebg'] },
  'change-bg': { all: ['changebg'] },
  'compress-image': { all: ['compress', 'image'] },
  'resize-image': { all: ['resize'] },
  'crop-image': { all: ['crop', 'image'] },
  'convert-image': { all: ['convert', 'image'] },
  'passport-photo': { all: ['passport'] },
  'upscale-image': { all: ['upscale'] },
  'object-eraser': { all: ['erase'] },
  'blur-image': { all: ['blur'] },
  'draw-image': { all: ['draw', 'image'] },
  'image-watermark': { all: ['watermark', 'image'] },
  collage: { all: ['collage'] },
  'strip-metadata': { all: ['metadata'] },
  'sticker-maker': { all: ['sticker'] },
  'signature-maker': { all: ['signature'] },
  'smart-scan': { all: ['scan'] },
  'id-scan': { all: ['idcard'] },
  'qr-scanner': { all: ['qr'] },
  ocr: { all: ['text', 'image'] },
  'searchable-pdf': { all: ['searchable'] },
  'urdu-ocr': { all: ['urdu', 'text', 'image'] },
  'business-card': { all: ['businesscard'] },
  'image-to-excel': { all: ['image', 'excel'], order: true },
  'word-to-pdf': { all: ['word', 'pdf'], order: true },
  'ppt-to-pdf': { all: ['ppt', 'pdf'], order: true },
  'excel-to-pdf': { all: ['excel', 'pdf'], order: true },
  'pdf-to-word': { all: ['pdf', 'word'], order: true },
  'pdf-to-ppt': { all: ['pdf', 'ppt'], order: true },
  'pdf-to-excel': { all: ['pdf', 'excel'], order: true },
  'convert-sheet': { all: ['csv'] },
  'edit-sheet': { all: ['edit', 'excel'] },
  'excel-to-image': { all: ['excel', 'image'], order: true },
  'merge-excel': { all: ['merge', 'excel'] },
  'pdf-to-image': { all: ['pdf', 'image'], order: true },
  'images-to-pdf': { all: ['image', 'pdf'], order: true },
  'url-to-pdf': { all: ['url', 'pdf'] },
  'extract-archive': { all: ['unzipit'] },
  'pdf-to-text': { all: ['pdf', 'text'], order: true },
  'age-calculator': { all: ['age'] },
  'batch-edit': { all: ['batch'] },
  'zee-share': { all: ['zeeshare'] },
  'study-pdf': { all: ['studypdf'] },
  'text-editor': { all: ['editor'] },
  'translate-pdf': { all: ['translate', 'pdf'] },
  calculator: { all: ['calculator'] },
};
// "extract zip", "open rar" = Extract ZIP / RAR; "make a zip" = Make a ZIP
const ARCHIVE_OPEN = /\b(extract|open|unzip)\b.*\b(zip|rar|7z)\b|\bunzip\b/;
const ARCHIVE_MAKE = /\b(make|create|compress)\b.*\bzip\b/;

/** The question's words, normalized (pure). */
export function questionWords(question: string): string[] {
  let s = ` ${question.toLowerCase().replace(/[^\p{L}\p{N}/&\s]+/gu, ' ')} `;
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  return s.split(/\s+/).filter(Boolean).map((w) => SYNONYMS[w] ?? w);
}

// the old AI tools are hidden: Study with PDF (Zee, on the phone) does what they did
const REPLACED: Record<string, string> = { 'ai-summary': 'study-pdf', 'chat-pdf': 'study-pdf', 'study-helper': 'study-pdf' };

const NAME_SKIP = new Set(['to', 'and', 'a', 'an', 'on', 'with', 'from', 'the', 'of', 'in', 'or', '/']);
/** A tool's own name as words ("Sticker maker" -> sticker, maker), matched like the question's. */
const nameWords = (tool: Tool) => questionWords(tool.name).filter((w) => !NAME_SKIP.has(w));

/** The tools the question is about, most specific first, at most `max` (pure). */
export function matchTools(question: string, max = 2): Tool[] {
  const lower = question.toLowerCase();
  const words = questionWords(question);
  const found: { tool: Tool; score: number }[] = [];
  const add = (asked: string, score: number) => {
    const id = REPLACED[asked] ?? asked;
    const tool = getTool(id);
    if (tool && !found.some((f) => f.tool.id === id)) found.push({ tool, score });
  };
  if (ARCHIVE_MAKE.test(lower)) add('make-zip', 3);
  else if (ARCHIVE_OPEN.test(lower)) add('extract-archive', 3);
  for (const [id, term] of Object.entries(TERMS)) {
    const at = term.all.map((w) => words.indexOf(w));
    if (at.some((i) => i < 0)) continue;
    if (term.order && at[0] > at[1]) continue;
    add(id, term.all.length + (term.order ? 0.5 : 0));
  }
  // any tool named in the question, even one without words above
  for (const tool of TOOLS) {
    const name = nameWords(tool);
    if (name.length && name.every((w) => words.includes(w))) add(tool.id, name.length);
  }
  found.sort((a, b) => b.score - a.score);
  const best = found[0]?.score ?? 0;
  return found.filter((f) => f.score >= best - 0.5).slice(0, max).map((f) => f.tool);
}

/** The note that goes along with the question (not shown): what the website's tools do, so Zee explains them. */
export function toolNote(tools: Tool[]): string {
  const here = tools.filter((x) => x.web && !x.comingSoon);
  if (!here.length) {
    return `(Note for Zee: ZipyZee's "${tools[0].name}" tool for this ${ANDROID_APP_LIVE ? 'works in the ZipyZee Android app and is coming to the website' : 'is coming to the website'}. Say so in one or two friendly lines, and that the button under your answer shows more. Don't describe other apps or websites.)`;
  }
  const list = here.map((x) => `"${x.name}" (${x.description})`).join(' and ');
  return `(Note for Zee: the ZipyZee website has the ${list} tool for this. Answer by telling them to use it on ZipyZee: click the "Open ${here[0].name}" button under your answer, choose the file(s), set the options and start; the new file downloads, and their files never leave their computer. Give 3 or 4 short steps. Don't describe other apps or websites.)`;
}

/** The answer with an Open button for each matched tool it doesn't link yet. */
export function withToolLinks(answer: string, tools: Tool[]): string {
  const missing = tools.filter((x) => !answer.includes(`[[tool:${x.id}]]`));
  return missing.length ? `${answer.trimEnd()}\n\n${missing.map((x) => `[[tool:${x.id}]]`).join('\n')}` : answer;
}
