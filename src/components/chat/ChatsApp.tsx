'use client';
// Chats on the web (the app's Chats tab): signed out -> Google sign-in; no profile yet -> Create account; then the
// list (the pinned ZipyZee Team chat first, unread counts, previews) beside the open chat (stacked on phones), and New
// chat by @username, New group, and Settings (profile, "Who can message me", "Messages delete" for new chats, my invite
// link + QR, Delete account). The open chat is in the address (?c=<chatId>) so Back and refresh keep it; an invite
// (?u=<username>, or …/u/<username> from the app) opens a chat with that person. Same Firestore data and rules as the
// app, so the phone and the web show the same chats.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, CheckCheck, ChevronRight, Copy, Loader2, LogOut, MessageSquarePlus, Search, Settings, Timer, UserX, Users, X } from 'lucide-react';
import { useLanguage, useT } from '@/i18n/client';
import {
  ChatError, createGroup, getProfile, openDirectChat, openSupportChat, profileByUsername, restoreAccount, searchUsers, setFindable, signOut, supportUid, touchPresence, updateProfile, watchAuth, watchBlocked,
  watchChats, watchDeleteRequests, watchProfile, type AuthUser,
} from '@/chat/firebase';
import { chatTime, cleanUsername, firstName, isSupportChat, previewText, SEEN_CHOICES, usernameFromInvite } from '@/chat/format';
import { setDefaultSeenDelete, useChatPrefs } from '@/chat/prefs';
import type { Role } from '@/chat/types';
import { INVITE_URL } from '@/config';
import { qrSvg } from '@/lib/qrDraw';
import { Dialog } from '../ui/Dialog';
import type { Chat, Profile } from '@/chat/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Avatar } from './Avatar';
import { Login, Setup } from './Auth';
import { seenLabel, seenNote, Thread } from './Thread';

/** My invite link (the app's NewChatScreen inviteLink): opens the app, or this site's chat with me. */
export const inviteLink = (username: string) => `${INVITE_URL}/u/${username}`;

/** Profiles by uid, fetched once each (names and usernames for the list and the chat header). */
export function useProfiles(uids: string[]): Record<string, Profile | null> {
  const [found, setFound] = useState<Record<string, Profile | null>>({});
  const key = [...new Set(uids)].sort().join(',');
  useEffect(() => {
    let alive = true;
    const missing = key.split(',').filter((u) => u && !(u in found));
    if (!missing.length) return;
    void Promise.all(missing.map((u) => getProfile(u).catch(() => null))).then((ps) => {
      if (!alive) return;
      setFound((f) => ({ ...f, ...Object.fromEntries(missing.map((u, i) => [u, ps[i]])) }));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by the set of uids
  }, [key]);
  return found;
}

export function ChatsApp() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const open = params.get('c');
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [support, setSupport] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [askSignOut, setAskSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [restored, setRestored] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const prefs = useChatPrefs();
  const invite = params.get('u');
  const lang = useLanguage();
  // the ZipyZee Team account: account deletion requests ready to carry out (7 days over)
  const isAdmin = profile?.role === 'admin';
  const [readyDeletes, setReadyDeletes] = useState(0);
  useEffect(() => (isAdmin ? watchDeleteRequests((l) => setReadyDeletes(l.filter((r) => r.status === 'pending' && r.deleteAt <= Date.now()).length)) : undefined), [isAdmin]);

  useEffect(() => watchAuth(setUser), []);
  useEffect(() => {
    if (!user) return;
    return watchProfile(user.uid, setProfile);
  }, [user]);
  // signed in again within 7 days of Delete account: the account stays
  const pendingDelete = profile?.deleteAt;
  useEffect(() => {
    if (!user || !pendingDelete) return;
    void restoreAccount(user.uid).then((ok) => ok && setRestored(true), () => {});
  }, [user, pendingDelete]);
  useEffect(() => {
    if (!user || !profile) return;
    void supportUid().then(setSupport);
    return watchChats(user.uid, setChats, setError);
  }, [user, profile]);
  useEffect(() => (user && profile ? watchBlocked(user.uid, setBlocked) : undefined), [user, profile]);
  // an invite (?u=zain, or the app's …/u/zain): the chat with that person
  const hasProfile = !!profile;
  useEffect(() => {
    const name = invite ? usernameFromInvite(invite) ?? cleanUsername(invite) : null;
    if (!user || !hasProfile || !name) return;
    void profileByUsername(name)
      .then((p) => (p && p.uid !== user.uid ? openDirectChat(user.uid, p.uid).then((id) => router.replace(`?c=${encodeURIComponent(id)}`, { scroll: false })) : setError(t('No one has the username @{name}.', { name }))))
      .catch(() => setError(t('Could not open the chat. Try again.')));
  }, [invite, user, hasProfile, router, t]);
  // "Online" for the others while this page is open and showing (the app's presence)
  useEffect(() => {
    if (!user || !profile) return;
    const beat = () => document.visibilityState === 'visible' && void touchPresence(user.uid).catch(() => {});
    beat();
    const id = setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', beat);
    };
  }, [user, profile]);

  const go = useCallback((chatId: string | null) => router.push(chatId ? `?c=${encodeURIComponent(chatId)}` : '?', { scroll: false }), [router]);

  const others = useMemo(() => (chats ?? []).flatMap((c) => c.members).filter((u) => u !== user?.uid), [chats, user]);
  const profiles = useProfiles(others);

  if (user === undefined || (user && profile === undefined)) {
    return <Loader2 size={28} className="animate-spin text-primary mx-auto my-24" aria-label={t('Loading')} />;
  }
  if (!user) return <Login />;
  if (!profile) return <Setup user={user} />;

  const me = user.uid;
  const titleOf = (c: Chat) => {
    if (c.type === 'group') return c.name ?? t('Group');
    if (isSupportChat(c.id, support)) return t('ZipyZee Team');
    const o = profiles[c.members.find((u) => u !== me) ?? ''];
    return o === null ? t('Deleted account') : o?.name ?? '…';
  };
  // deleted here (until a newer message), and groups made by someone I blocked, stay out of the list
  const shown = (chats ?? []).filter((c) => !((prefs.deleted[c.id] ?? 0) >= (c.last?.at ?? 0)) && !(c.type === 'group' && c.createdBy && blocked.includes(c.createdBy)));
  const supportChat = shown.find((c) => isSupportChat(c.id, support));
  const rest = shown.filter((c) => c !== supportChat);
  const current = open ? (chats ?? []).find((c) => c.id === open) : undefined;

  const openSupport = async () => {
    try {
      go(await openSupportChat(me));
    } catch (e) {
      setError(e instanceof ChatError ? e.message : t('Could not open the chat. Try again.'));
    }
  };

  const row = (c: Chat, pinned = false) => {
    const unread = c.unread[me] ?? 0;
    const other = c.members.find((u) => u !== me) ?? '';
    const fromName = c.last && c.type === 'group' && c.last.from !== me ? firstName(profiles[c.last.from]?.name ?? '') : undefined;
    return (
      <li key={c.id}>
        <button type="button" onClick={() => go(c.id)} aria-current={c.id === open ? 'true' : undefined} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-row text-start ${c.id === open ? 'bg-fill' : 'hover:bg-fill/60'}`}>
          <Avatar uid={pinned ? 'zipyzee' : c.type === 'group' ? c.id : other} name={titleOf(c)} team={pinned} group={c.type === 'group'} />
          <span className="flex-1 min-w-0">
            <span className="flex items-baseline gap-2">
              <span className="flex-1 truncate font-semibold text-[15px]" dir="auto">
                {titleOf(c)}
              </span>
              {c.last && <span className={`text-[11px] shrink-0 ${unread ? 'text-primary font-semibold' : 'text-secondary'}`}>{chatTime(c.last.at)}</span>}
            </span>
            <span className="flex items-center gap-2">
              <span className="flex-1 min-w-0 flex items-center gap-1 text-[13px] text-secondary">
                {/* my last message: ✓ sent, green ✓✓ seen by everyone (like WhatsApp) */}
                {c.last && c.last.from === me && c.last.kind !== 'system' && (
                  c.members.filter((u) => u !== me).every((u) => (c.readAt[u] ?? 0) >= c.last!.at)
                    ? <CheckCheck size={14} className="shrink-0 text-[#1D7A2E]" aria-label={t('Seen')} />
                    : <Check size={14} className="shrink-0" aria-label={t('Sent')} />
                )}
                <span className="truncate" dir="auto">
                  {c.last ? previewText(c.last, me, c.type === 'group', fromName) : pinned ? t('Tell us what you need') : ''}
                </span>
              </span>
              {unread > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full lime-fill text-[11px] font-bold grid place-items-center shrink-0">{unread > 99 ? '99+' : unread}</span>}
            </span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
      <section className={`card p-3 flex flex-col gap-2 lg:sticky lg:top-20 ${open ? 'hidden lg:flex' : ''}`} aria-label={t('Chats')}>
        <div className="flex items-center gap-2 px-1">
          <Avatar uid={me} name={profile.name} />
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-[14px] truncate">{profile.name}</span>
            <span className="block text-[12px] text-secondary truncate" dir="ltr">@{profile.username}</span>
          </span>
          <button type="button" onClick={() => setFinding((f) => !f)} aria-label={t('New chat')} title={t('New chat')} className="size-10 rounded-full grid place-items-center hover:bg-fill">
            <MessageSquarePlus size={19} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setGroupOpen(true)} aria-label={t('New group')} title={t('New group')} className="size-10 rounded-full grid place-items-center hover:bg-fill">
            <Users size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t('Settings')} title={t('Settings')} className="size-10 rounded-full grid place-items-center hover:bg-fill">
            <Settings size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setAskSignOut(true)} aria-label={t('Sign out')} title={t('Sign out')} className="size-10 rounded-full grid place-items-center hover:bg-fill">
            <LogOut size={18} aria-hidden="true" className="flip-rtl" />
          </button>
        </div>
        {finding && <NewChat me={me} username={profile.username} onOpen={(id) => { setFinding(false); go(id); }} onClose={() => setFinding(false)} />}
        {isAdmin && (
          <Link href={`/${lang}/admin/deletions`} className="flex items-center gap-3 rounded-row px-3 py-2.5 bg-fill/60 hover:bg-fill">
            <UserX size={18} aria-hidden="true" className="text-error shrink-0" />
            <span className="flex-1 text-[14px] font-semibold">{t('Account deletion requests')}</span>
            {readyDeletes > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-error text-white text-[11px] font-bold grid place-items-center">{readyDeletes}</span>}
            <ChevronRight size={16} aria-hidden="true" className="text-secondary flip-rtl" />
          </Link>
        )}
        {restored && (
          <p className="flex items-start gap-2 rounded-xl bg-success/10 px-3 py-2 text-[13px]" role="status">
            <span className="flex-1">{t('Welcome back! Your account won\'t be deleted.')}</span>
            <button type="button" onClick={() => setRestored(false)} aria-label={t('Close')} className="shrink-0">
              <X size={14} aria-hidden="true" />
            </button>
          </p>
        )}
        {error && <p className="text-[13px] text-error px-2" role="alert">{error}</p>}
        {chats == null ? (
          <Loader2 size={22} className="animate-spin text-primary mx-auto my-8" aria-label={t('Loading chats')} />
        ) : (
          <ul className="flex flex-col">
            {support && support !== me && (supportChat ? row(supportChat, true) : (
              <li>
                <button type="button" onClick={() => void openSupport()} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-row text-start hover:bg-fill/60">
                  <Avatar uid="zipyzee" name={t('ZipyZee Team')} team />
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-[15px]">{t('ZipyZee Team')}</span>
                    <span className="block text-[13px] text-secondary truncate">{t('Tell us what you need')}</span>
                  </span>
                </button>
              </li>
            ))}
            {rest.map((c) => row(c))}
            {!rest.length && <li className="text-[13px] text-secondary text-center py-8 px-4">{t('No chats yet. Start one with New chat, or open a chat from the app.')}</li>}
          </ul>
        )}
        {chats != null && (
          <p className="mt-1 flex items-start gap-1.5 rounded-xl bg-warning-soft/70 px-3 py-2 text-[12px] text-secondary">
            <Timer size={14} aria-hidden="true" className="shrink-0 mt-px" />
            <span>
              {t('New chats')}: {seenNote(t, prefs.seenDelete)}
            </span>
          </p>
        )}
      </section>

      <ConfirmDialog
        open={askSignOut}
        icon={<LogOut size={22} aria-hidden="true" className="flip-rtl" />}
        title={t('Sign out?')}
        body={t('You can sign in again any time with the same Google account. Your chats stay in your account and on your phone.')}
        confirm={t('Sign out')}
        danger
        busy={signingOut}
        onCancel={() => setAskSignOut(false)}
        onConfirm={async () => {
          setSigningOut(true);
          go(null);
          await signOut().catch(() => {});
          setSigningOut(false);
          setAskSignOut(false);
        }}
      />
      <ChatSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} me={me} profile={profile} />
      <NewGroup open={groupOpen} me={me} onClose={() => setGroupOpen(false)} onCreated={(id) => { setGroupOpen(false); go(id); }} />
      <section className={open ? '' : 'hidden lg:block'}>
        {open ? (
          <Thread key={open} chatId={open} chat={current} me={me} myName={profile.name} support={support} title={current ? titleOf(current) : '…'} profiles={profiles} chats={shown} titleOf={titleOf} blocked={blocked} onBack={() => go(null)} />
        ) : (
          <div className="card p-10 text-center text-secondary text-[14px] min-h-80 grid place-items-center">{t('Choose a chat, or start a new one.')}</div>
        )}
      </section>
    </div>
  );
}

function NewChat({ me, username, onOpen, onClose }: { me: string; username: string; onOpen: (chatId: string) => void; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Profile[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = cleanUsername(text);
    let alive = true;
    const id = setTimeout(() => {
      if (q.length < 2) return void (alive && setFound(null));
      void searchUsers(q).then((r) => alive && setFound(r.filter((p) => p.uid !== me)));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [text, me]);
  return (
    <div className="rounded-row bg-fill p-2.5 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="relative flex-1">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-secondary" aria-hidden="true" />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Search by @username')} dir="ltr" autoCapitalize="none" className="w-full min-h-10 rounded-full bg-surface border border-line-strong ps-9 pe-3 text-[14px]" aria-label={t('New chat')} />
        </span>
        <button type="button" onClick={onClose} aria-label={t('Close')} className="size-9 rounded-full grid place-items-center hover:bg-fill-strong">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {found && !found.length && (
        <div className="flex flex-col gap-1.5 px-1">
          <p className="text-[13px] text-secondary">{t('No one with a username starting with @{text}.', { text: cleanUsername(text) })}</p>
          <CopyLink text={t('Chat with me on ZipyZee: {inviteLink}', { inviteLink: inviteLink(username) })} label={t('Copy your invite link')} />
        </div>
      )}
      {found?.map((p) => (
        <button
          key={p.uid}
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              onOpen(await openDirectChat(me, p.uid));
            } finally {
              setBusy(false);
            }
          }}
          className="flex items-center gap-3 px-2 py-1.5 rounded-row hover:bg-surface text-start"
        >
          <Avatar uid={p.uid} name={p.name} />
          <span className="min-w-0">
            <span className="block font-semibold text-[14px] truncate">{p.name}</span>
            <span className="block text-[12px] text-secondary" dir="ltr">@{p.username}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** A "Copy" for a link or a message with one (shows "Copied" for a moment). */
function CopyLink({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
      className="self-start inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
    >
      {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {done ? t('Copied') : label}
    </button>
  );
}

const ROLES: [Role, string][] = [
  ['student', 'Student'],
  ['professional', 'Working professional'],
  ['other', 'Other'],
];

/**
 * Chat settings (the app's Settings → Profile, Who can message me, Messages delete): name and "I am a" (the username
 * never changes), Anyone / Anyone with my link, the "Messages delete" new chats start with, my invite link + QR code,
 * and Delete account.
 */
function ChatSettings({ open, onClose, me, profile }: { open: boolean; onClose: () => void; me: string; profile: Profile }) {
  const t = useT();
  const lang = useLanguage();
  const prefs = useChatPrefs();
  const [name, setName] = useState(profile.name);
  const [role, setRole] = useState<Role>(profile.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = inviteLink(profile.username);
  const qr = useMemo(() => (open ? qrSvg(link, { ink: '#111827', background: '#FFFFFF' }) : null), [open, link]);
  const changed = name.trim() !== profile.name || role !== profile.role;
  const save = async () => {
    if (!name.trim()) return setError(t('Enter your name.'));
    setSaving(true);
    setError(null);
    try {
      await updateProfile(me, { name: name.trim().slice(0, 40), role });
    } catch {
      setError(t('Not saved'));
    }
    setSaving(false);
  };
  const choice = (on: boolean) => `px-3.5 min-h-9 rounded-full text-[13px] font-medium border ${on ? 'bg-ink text-on-ink border-transparent' : 'bg-surface border-line-strong hover:bg-fill'}`;
  return (
    <Dialog open={open} title={t('Settings')} onClose={onClose} wide>
      <section className="flex flex-col gap-2">
        <h3 className="text-[13px] font-semibold text-secondary">{t('Profile')}</h3>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t('Full name')}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} dir="auto" className="min-h-11 rounded-tile bg-surface border border-line-strong px-3 text-[15px] font-normal" />
        </label>
        <p className="text-[12px] text-secondary" dir="ltr">
          @{profile.username} · {t('Usernames can\'t be changed.')}
        </p>
        {profile.role !== 'admin' && (
          <fieldset>
            <legend className="text-[13px] font-semibold mb-1.5">{t('I am a')}</legend>
            <div className="flex flex-wrap gap-2">
              {ROLES.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={role === k} onClick={() => setRole(k)} className={choice(role === k)}>
                  {t(label)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {changed && (
          <button type="button" disabled={saving} onClick={() => void save()} className="self-start px-5 min-h-10 rounded-full lime-fill text-[14px] font-semibold disabled:opacity-50">
            {t('Save')}
          </button>
        )}
        {error && <p className="text-[13px] text-error">{error}</p>}
      </section>

      <section className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="text-[13px] font-semibold text-secondary">{t('Who can message me')}</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={profile.findable !== false} onClick={() => void setFindable(me, true).catch(() => setError(t('Not saved')))} className={choice(profile.findable !== false)}>
            {t('Anyone')}
          </button>
          <button type="button" aria-pressed={profile.findable === false} onClick={() => void setFindable(me, false).catch(() => setError(t('Not saved')))} className={choice(profile.findable === false)}>
            {t('Anyone with my link')}
          </button>
        </div>
        <p className="text-[12px] text-secondary">{profile.findable === false ? t('You don\'t show up in search. Your invite link and code still work.') : t('People can find you by @username.')}</p>
      </section>

      <section className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="text-[13px] font-semibold text-secondary">{t('Messages delete')}</h3>
        <div className="flex flex-wrap gap-2">
          {SEEN_CHOICES.map((v) => (
            <button key={v} type="button" aria-pressed={prefs.seenDelete === v} onClick={() => setDefaultSeenDelete(v)} className={choice(prefs.seenDelete === v)}>
              {seenLabel(t, v)}
            </button>
          ))}
        </div>
        <p className="text-[12px] text-secondary">{t('New chats start with this. Anyone in a chat can change it there.')}</p>
      </section>

      <section className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="text-[13px] font-semibold text-secondary">{t('Your invite link')}</h3>
        <div className="flex items-center gap-3">
          {qr && <div className="size-28 shrink-0 rounded-lg bg-white p-1.5 border border-line [&>svg]:size-full" role="img" aria-label={t('QR code')} dangerouslySetInnerHTML={{ __html: qr }} />}
          <div className="min-w-0 flex flex-col gap-1.5">
            <p className="text-[13px] break-all" dir="ltr">
              {link}
            </p>
            <CopyLink text={t('Chat with me on ZipyZee: {inviteLink}', { inviteLink: link })} label={t('Copy your invite link')} />
          </div>
        </div>
      </section>

      <section className="border-t border-line pt-3">
        <Link href={`/${lang}/account/delete`} className="text-[14px] font-semibold text-error hover:underline">
          {t('Delete account')}
        </Link>
      </section>
    </Dialog>
  );
}

/** New group (the app's NewGroupScreen): a name and at least one person, found by @username. */
function NewGroup({ open, me, onClose, onCreated }: { open: boolean; me: string; onClose: () => void; onCreated: (chatId: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [found, setFound] = useState<Profile[]>([]);
  const [picked, setPicked] = useState<Profile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const q = cleanUsername(text);
    let alive = true;
    const id = setTimeout(() => {
      if (q.length < 2) return void (alive && setFound([]));
      void searchUsers(q).then((r) => alive && setFound(r.filter((p) => p.uid !== me)));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [text, me]);
  const create = async () => {
    if (!name.trim()) return setError(t('Give the group a name.'));
    if (!picked.length) return setError(t('Add at least one person.'));
    setBusy(true);
    setError(null);
    try {
      const id = await createGroup(me, name.trim().slice(0, 40), picked.map((p) => p.uid));
      setName('');
      setPicked([]);
      setText('');
      onCreated(id);
    } catch {
      setError(t('Could not create the group. Try again.'));
    }
    setBusy(false);
  };
  return (
    <Dialog open={open} title={t('New group')} onClose={onClose} wide>
      <label className="flex flex-col gap-1 text-[13px] font-semibold">
        {t('Group name')}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t('Physics study group')} dir="auto" className="min-h-11 rounded-tile bg-surface border border-line-strong px-3 text-[15px] font-normal" />
      </label>
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] font-semibold">{t('Add people')}</p>
        {!!picked.length && (
          <div className="flex flex-wrap gap-1.5">
            {picked.map((p) => (
              <span key={p.uid} className="inline-flex items-center gap-1 ps-3 pe-1 py-1 rounded-full bg-fill text-[13px]">
                {p.name}
                <button type="button" onClick={() => setPicked((l) => l.filter((x) => x.uid !== p.uid))} aria-label={t('Remove {name}', { name: p.name })} className="size-6 rounded-full grid place-items-center hover:bg-fill-strong">
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
        <span className="relative">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-secondary" aria-hidden="true" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Search by @username')} dir="ltr" autoCapitalize="none" className="w-full min-h-10 rounded-full bg-surface border border-line-strong ps-9 pe-3 text-[14px]" aria-label={t('Add people')} />
        </span>
        {found
          .filter((p) => !picked.some((x) => x.uid === p.uid))
          .map((p) => (
            <button key={p.uid} type="button" onClick={() => setPicked((l) => [...l, p])} className="flex items-center gap-3 px-2 py-1.5 rounded-row hover:bg-fill text-start">
              <Avatar uid={p.uid} name={p.name} />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[14px] truncate">{p.name}</span>
                <span className="block text-[12px] text-secondary" dir="ltr">
                  @{p.username}
                </span>
              </span>
              <span className="text-[13px] font-semibold text-primary">{t('Add')}</span>
            </button>
          ))}
      </div>
      {error && <p className="text-[13px] text-error">{error}</p>}
      <button type="button" disabled={busy} onClick={() => void create()} className="self-end px-5 min-h-11 rounded-full lime-fill text-[14px] font-semibold disabled:opacity-50">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : t('Create group')}
      </button>
    </Dialog>
  );
}
