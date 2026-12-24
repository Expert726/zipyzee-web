import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, Download, FileText, Lock, Mail, MonitorPlay, Music, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { FEEDBACK_EMAIL, PLAY_APP_LIVE, PLAY_APP_URL } from '@/config';
import { isLanguage, tr } from '@/i18n';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = isLanguage(lang) ? lang : 'en';
  return { title: 'ZipyZeePlay', description: tr(l, 'ZipyZeePlay plays what is already on your Android phone. It works offline and has no ads.'), alternates: alternatesFor(lang, '/play') };
}

const FEATURES = [
  { icon: MonitorPlay, name: 'Video player', text: 'Plays the videos on your phone, with subtitles, gestures and a pop-up window.' },
  { icon: Music, name: 'Music player', text: 'Your songs and playlists, with an equalizer and background playback.' },
  { icon: Lock, name: 'Private folder', text: 'Keep videos out of your gallery, behind a PIN or fingerprint.' },
  { icon: Send, name: 'File transfer', text: 'Send files to another phone or a computer over Wi-Fi, without internet.' },
  { icon: Download, name: 'Status saver', text: 'Save the statuses you have viewed to your gallery.' },
  { icon: Trash2, name: 'Recycle bin', text: 'Get deleted videos back for 30 days.' },
];

// why the app asks for each permission (its privacy policy, "Permissions and why we ask")
const PERMISSIONS = [
  { name: 'Videos and music', why: 'To list and play the media on your phone.' },
  { name: 'Notifications', why: 'Playback controls and occasional app news. You can turn them off.' },
  { name: 'Camera', why: 'Scanning QR codes for file transfer.' },
  { name: 'Nearby Wi-Fi devices and location', why: 'Android needs these to make a hotspot for file transfer. Your location is never read or stored.' },
  { name: 'Media management (optional)', why: 'Delete, move and rename your media without Android asking each time.' },
  { name: 'Photo picker', why: 'Pick photos to send in file transfer. The app only gets the photos you pick.' },
  { name: 'Folder access (status saver)', why: 'Only the one folder you choose.' },
  { name: 'Fingerprint (app lock)', why: 'Checked by Android. The app only learns whether it matched.' },
];

/** ZipyZeePlay's landing page: what the app does, its permissions and data, its policies and how to reach us. */
export default async function PlayPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: l } = await params;
  const lang = isLanguage(l) ? l : 'en';
  const t = (s: string) => tr(lang, s);
  const resources = [
    { href: `/${lang}/play/privacy`, icon: ShieldCheck, name: 'Privacy policy', text: 'What stays on your phone and what leaves it.' },
    { href: `/${lang}/play/terms`, icon: FileText, name: 'Terms of use', text: 'The rules for using the app.' },
    // the app's "Delete your data" text is the last part of its privacy policy
    { href: `/${lang}/play/privacy#delete-data`, icon: Trash2, name: 'Delete your data', text: 'Clear everything the app keeps on your phone.' },
  ];
  return (
    <div className="max-w-5xl mx-auto py-10 flex flex-col gap-14">
      <header className="flex flex-col items-center text-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
        <img src="/zipyzee-play.svg" alt="" width={96} height={96} className="size-24" />
        <p className="text-[14px] font-semibold text-primary">ZipyZeePlay</p>
        <h1 className="text-[32px] sm:text-[44px] leading-tight font-semibold tracking-tight max-w-2xl">{t('A video and music player for your phone')}</h1>
        <p className="text-[16px] leading-relaxed text-secondary max-w-xl">{t('ZipyZeePlay plays what is already on your Android phone. It works offline and has no ads.')}</p>
        {PLAY_APP_LIVE ? (
          <a href={PLAY_APP_URL} target="_blank" rel="noopener noreferrer" className="lime-fill rounded-full min-h-14 px-6 inline-flex items-center font-semibold hover:brightness-95">
            {t('Get it on Google Play')}
          </a>
        ) : (
          <p className="rounded-full bg-fill px-5 py-2 text-[14px] font-semibold">{t('Coming soon to Google Play')}</p>
        )}
      </header>

      <section className="flex flex-col gap-5">
        <h2 className="text-[24px] font-semibold tracking-tight text-center">{t('What it does')}</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, name, text }) => (
            <li key={name} className="card p-5 flex flex-col gap-2">
              <span className="size-11 rounded-tile bg-fill grid place-items-center">
                <Icon size={22} className="text-primary" aria-hidden="true" />
              </span>
              <h3 className="text-[17px] font-semibold">{t(name)}</h3>
              <p className="text-[14px] leading-relaxed text-secondary">{t(text)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-4">
        <div className="text-center flex flex-col gap-2">
          <h2 className="text-[24px] font-semibold tracking-tight">{t('Permissions, and why')}</h2>
          <p className="text-[14px] text-secondary">{t('The app only asks when you use the feature that needs it.')}</p>
        </div>
        <dl className="card px-5 py-1">
          {PERMISSIONS.map(({ name, why }) => (
            <div key={name} className="grid gap-1 sm:grid-cols-[16rem_1fr] sm:gap-4 py-3.5 border-b border-line last:border-0">
              <dt className="text-[14px] font-semibold">{t(name)}</dt>
              <dd className="text-[14px] leading-relaxed text-secondary">{t(why)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card p-6 flex flex-col items-center text-center gap-2">
        <h2 className="text-[20px] font-semibold">{t('Your data')}</h2>
        <p className="text-[14px] leading-relaxed text-secondary max-w-2xl">{t('Your videos, music and settings stay on your phone. Files you transfer go only where you send them. Two Google services in the app (app news and the QR scanner) receive limited technical data, explained in the privacy policy.')}</p>
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-[24px] font-semibold tracking-tight text-center">{t('Policies and help')}</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {resources.map(({ href, icon: Icon, name, text }) => (
            <li key={name}>
              <Link href={href} className="card p-5 h-full flex items-center gap-4 hover:shadow-raised transition-shadow">
                <Icon size={22} className="text-primary shrink-0" aria-hidden="true" />
                <span className="flex-1 flex flex-col gap-0.5">
                  <span className="font-semibold">{t(name)}</span>
                  <span className="text-[14px] text-secondary">{t(text)}</span>
                </span>
                <ChevronRight size={18} className="flip-rtl text-secondary shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
          <li>
            <a href={`mailto:${FEEDBACK_EMAIL}`} className="card p-5 h-full flex items-center gap-4 hover:shadow-raised transition-shadow">
              <Mail size={22} className="text-primary shrink-0" aria-hidden="true" />
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="font-semibold">{t('Contact us')}</span>
                <span className="text-[14px] text-secondary break-all" dir="ltr">{FEEDBACK_EMAIL}</span>
              </span>
            </a>
          </li>
        </ul>
      </section>
    </div>
  );
}
