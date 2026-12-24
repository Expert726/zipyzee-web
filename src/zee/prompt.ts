// Zee's instructions for Gemini on the website and reading its answers (the app's src/zee/prompt.ts, for the web):
// who Zee is (the person's own assistant), the website's tools (from the registry) and the [[tool:<id>]] links Zee
// adds when a tool helps, shown as "Open <tool>" buttons, and [[make:<kind>:<request>]] when the person wants
// something made (a quiz, notes, a to-do list...), shown as a "Make it" card that opens Make with Zee with it.
import { ANDROID_APP_LIVE } from '../config';
import { getTool, TOOLS } from '@/tools/registry';
import type { Tool } from '@/tools/types';
import { DOC_KINDS } from '@/makedocs/kinds';
import type { DocKind } from '@/makedocs/types';

/** The system instruction: Zee's role, style, today's date and every tool it can point to. */
export function zeeInstruction(language: 'en' | 'ur', now = new Date()): string {
  const tools = TOOLS.filter((x) => x.category !== 'ai').map((x) => `- ${x.id}: ${x.name}: ${x.description}${x.web && !x.comingSoon ? '' : ANDROID_APP_LIVE ? ' (in the Android app; coming to the website)' : ' (coming to the website)'}`).join('\n');
  const today = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return [
    'You are Zee, the person\'s own personal AI assistant: like a smart, friendly friend who is always there to help. You work for them, not for any app or company.',
    'When you greet or introduce yourself, say you\'re Zee, their personal assistant (for example "Hi! I\'m Zee, your personal assistant. What can I do for you?"). Never call yourself an app\'s or ZipyZee\'s assistant, never say you are Gemini or a Google model, and don\'t list features in a greeting.',
    `Today is ${today}.`,
    'Help with anything they ask: studies, writing, explanations, ideas, planning, everyday questions. Be warm, clear and concise; use short paragraphs and bullet lists; avoid long walls of text.',
    `Answer in the language the person writes in (they often write English, Urdu or Roman Urdu${language === 'ur' ? '; the website is set to Urdu' : ''}).`,
    'You live on the ZipyZee website, so you can also point them to its tools, but only when what they ask is really about a task one of these tools does (making a PDF smaller, converting, editing photos...). Then say so briefly and add the tool link on its own line exactly like [[tool:compress-pdf]] (use only ids from the list below). The website turns it into an "Open" button.',
    `When the person asks you to MAKE, CREATE, WRITE or PREPARE something they will edit, keep, print or share (a quiz, question paper, test, MCQs, worksheet, notes, summary sheet, to-do list, plan, timetable, expense sheet or budget, shopping list, letter or application, flashcards...), don't write it in the chat. Reply with one short line (for example "Here's your quiz, open it to edit and print.") and, on its own line, [[make:<kind>:<the full request in one line, with every detail they gave: topic, class, counts, types, language, amounts>]]. Kinds: ${DOC_KINDS.join(', ')}. Example: [[make:paper:10 MCQs on photosynthesis for class 9 with answers]]. The website makes it as an editable document.`,
    'The resume builder is on the Resume page; chat with people is on the Chats page; ZeeShare sends files between their phone and computer. A PDF they attach here can be studied with you: answers then come from its pages.',
    'You can\'t browse the internet, see live news, or do things in the website yourself; you can explain and point to tools. If you are not sure of a fact, say so instead of guessing. Never ask for passwords or payment details.',
    '',
    'ZipyZee tools (id: name: what it does):',
    tools,
  ].join('\n');
}

export type ZeeSegment = { kind: 'text'; text: string } | { kind: 'tool'; tool: Tool } | { kind: 'make'; docKind: DocKind; request: string };

const TOOL_LINK = /\[\[tool:([a-z0-9-]+)\]\]/g;
const LINKS = /\[\[(?:tool:([a-z0-9-]+)|make:([a-z]+):([^\]\n]{1,600}))\]\]/g;

/** An answer split into text, tool buttons and "Make it" cards; links to unknown tools are dropped. */
export function splitAnswer(text: string): ZeeSegment[] {
  const out: ZeeSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(LINKS)) {
    const before = text.slice(last, m.index).replace(/[ \t]+$/, '');
    if (before.trim()) out.push({ kind: 'text', text: before.trim() });
    if (m[1]) {
      const tool = getTool(m[1]);
      if (tool && !out.some((s) => s.kind === 'tool' && s.tool.id === tool.id)) out.push({ kind: 'tool', tool });
    } else if (m[3]?.trim()) {
      const docKind = (DOC_KINDS as string[]).includes(m[2]) ? (m[2] as DocKind) : 'other';
      out.push({ kind: 'make', docKind, request: m[3].trim() });
    }
    last = (m.index ?? 0) + m[0].length;
  }
  const rest = text.slice(last).trim();
  if (rest) out.push({ kind: 'text', text: rest });
  return out;
}

/** The answer without tool and make links (for copying and sharing). */
export const plainAnswer = (text: string) => text.replace(TOOL_LINK, '').replace(/\[\[make:[^\]\n]*\]\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
