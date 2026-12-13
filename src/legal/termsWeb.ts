// The website's terms of use (/terms). The Android app has its own (the app's src/legal/terms.ts and
// hosting/terms.html); sentences that say the same thing use the same words, so their Urdu is shared.
import type { Translate } from '@/i18n';
import { FEEDBACK_EMAIL } from '@/config';
import type { PolicySection } from './privacyWeb';

export const TERMS_WEB_EFFECTIVE = '10 December 2026';

export const termsWebIntro = (t: Translate) => t('These are the rules for using the ZipyZee website, in plain words. By using it you agree to them.');

export function termsWebSections(t: Translate): PolicySection[] {
  return [
    {
      id: 'use',
      title: t('1. Using ZipyZee'),
      paragraphs: [t('ZipyZee\'s tools are free to use. Only use files you own or have the right to change. You must be 13 or older to use ZipyZee, and to have a chat account.')],
      bullets: [
        t('Don\'t use the website to break the law or to harm other people.'),
        t('Only unlock, edit or sign documents that are yours, or that you have permission to change.'),
        t('Don\'t try to break, overload or copy the website or its services.'),
        t('Only save web pages, and share files, that you\'re allowed to: someone else\'s work stays theirs.'),
      ],
    },
    {
      id: 'files',
      title: t('2. Your files'),
      paragraphs: [
        t('The tools work in your browser. When you edit a PDF or photo, the result is a new file you download, and your original isn\'t changed.'),
        t('What the website keeps in your browser (documents, resumes, ZeeShare history) is deleted if you clear this site\'s data, so keep your own copy of anything important.'),
      ],
    },
    {
      id: 'chat',
      title: t('3. Chat and ZeeShare'),
      paragraphs: [
        t('You\'re responsible for what you send. Don\'t send illegal content, spam, or other people\'s private files.'),
        t('Messages and files delete by themselves: a few minutes or an hour after they\'re seen, as the chat is set, or 24 hours after they\'re sent (30 days in the ZipyZee Team chat). ZeeShare items leave the chat 5 minutes after they\'re shared. Keep your own copy of anything important.'),
        t('You can edit a text message for 5 minutes after sending it, and block anyone you don\'t want to hear from. Only forward files you\'re allowed to share.'),
        t('We may suspend accounts that are reported for abuse.'),
        t('You can delete your account any time on the Delete account page: it is hidden at once and our team deletes it after 7 days. Signing in again before then keeps it.'),
      ],
    },
    {
      id: 'ai',
      title: t('4. AI'),
      paragraphs: [t('Zee\'s answers are written by AI and can be wrong. Check anything important (health, money, legal, exams) yourself.')],
    },
    {
      id: 'free',
      title: t('5. Free, and ads later'),
      paragraphs: [t('The ZipyZee website is free and shows no ads right now. To keep it free, it may show ads later, and some tools may get fair-use limits. Before that, we\'ll update these terms and the privacy policy here.')],
    },
    {
      id: 'warranty',
      title: t('6. No warranty'),
      paragraphs: [
        t('ZipyZee is provided "as is". As far as the law allows, we aren\'t responsible for lost files or for decisions made from what the website produces.'),
        t('Converted files may not look exactly like the original. Keep your original files.'),
      ],
    },
    {
      id: 'changes',
      title: t('7. Changes'),
      paragraphs: [t('If these terms change, we\'ll update them here with a new date.')],
    },
    {
      id: 'contact',
      title: t('8. Contact us'),
      paragraphs: [t('Questions about these terms? Email {email}, or message the ZipyZee Team in Chats.', { email: FEEDBACK_EMAIL })],
    },
  ];
}
