'use client';
// One chat (the app's screens/chats/ChatThreadScreen + thread/): messages oldest to newest with day headings; text
// (links clickable), link cards, files (photos shown, others downloaded), voice messages (recorded and played here;
// heard by everyone = gone in a minute). Each message's ⋯: Copy, Edit (mine, 5 minutes), Forward, Report (theirs),
// Delete for me, Delete for everyone (mine). The chat's ⋮: Messages delete (as soon as seen / 5 min / 1 hour / 24 h,
// for everyone), Clear chat, Block / Unblock, Report, Delete my messages, Delete chat, Leave group. Opening it clears
// my unread count; seen messages move to the chat's "Messages delete" (not in the ZipyZee Team chat); "As soon as
// seen" deletes them for everyone when I leave; expired ones are removed: all as in the app, on the same data.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowLeft, Ban, Check, CheckCheck, Clock, Copy, Download, Eraser, ExternalLink, EyeOff, FileText, Flag, Forward, Loader2, LogOut, Mic, MoreHorizontal, MoreVertical, Paperclip, Pause,
  Pencil, Play, Send, Timer, Trash2, X,
} from 'lucide-react';
import { useT } from '@/i18n/client';
import { MAX_CHAT_FILE_MB } from '@/config';
import {
  burnSeen, ChatError, deleteExpired, deleteMessage, editMessage, forwardMessage, leaveGroup, markHeard, markRead, newMessageId, readFile, reconnect, sendFile, sendLink, sendReport, sendText, sendVoice,
  setBlocked, setSeenDelete, shortenSeen, watchMessages, watchProfile,
} from '@/chat/firebase';
import {
  burnsOnLeave, canEdit, clockText, dayLabel, DEFAULT_SEEN_DELETE, fileMeta, hoursLeft, isExpired, isSupportChat, parseLink, sameDay, SEEN_CHOICES, seenLifeMs, seenToBurn, seenToShorten, SUPPORT_DAYS,
  timeOfDay, type SeenDelete,
} from '@/chat/format';
import { clearChat, deleteChat, hideMessage, useChatPrefs } from '@/chat/prefs';
import type { Chat, Message, Profile } from '@/chat/types';
import { formatBytes } from '@/lib/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Dialog } from '../ui/Dialog';
import { Menu, type MenuItem } from '../ui/Menu';
import { MAX_VOICE_S, useRecorder, type Recording } from './useRecorder';
import { Avatar } from './Avatar';

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

/** Text with its web links clickable. */
function Linked({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="underline break-all">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

function FileBody({ chatId, m, mine }: { chatId: string; m: Message; mine: boolean }) {
  const t = useT();
  const f = m.file!;
  const image = /^image\/(jpeg|png|webp|gif|avif)$/.test(f.mimeType);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!image) return;
    let alive = true;
    let made: string | null = null;
    void readFile(chatId, m.id, f)
      .then((b) => {
        made = URL.createObjectURL(b);
        if (alive) setUrl(made);
      })
      .catch(() => alive && setError(t('This file has been deleted.')));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [chatId, m.id, f, image, t]);

  const download = async () => {
    setBusy(true);
    try {
      const blob = await readFile(chatId, m.id, f);
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 3000);
    } catch (e) {
      setError(e instanceof ChatError ? e.message : t('Could not open it'));
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-1.5 min-w-48">
      {image &&
        (url ? (
          // eslint-disable-next-line @next/next/no-img-element -- a photo sent in the chat
          <img src={url} alt={f.name} className="max-w-full max-h-72 rounded-lg object-contain bg-black/5" />
        ) : !error ? (
          <span className="h-40 w-56 rounded-lg bg-black/5 grid place-items-center">
            <Loader2 size={18} className="animate-spin opacity-60" aria-hidden="true" />
          </span>
        ) : null)}
      <div className="flex items-center gap-2.5">
        {!image && <FileText size={26} className="shrink-0 opacity-80" aria-hidden="true" />}
        <span className="flex-1 min-w-0">
          <span className="block truncate font-medium text-[14px]" dir="auto">
            {f.name}
          </span>
          <span className={`block text-[11px] ${mine ? 'opacity-75' : 'text-secondary'}`}>{fileMeta(f.size, f.pages, formatBytes)}</span>
        </span>
        {m.allowSave !== false && (
          <button type="button" onClick={() => void download()} disabled={busy} aria-label={t('Save to Downloads')} title={t('Save to Downloads')} className="size-9 rounded-full grid place-items-center bg-black/10 hover:bg-black/15 shrink-0">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
      {error && <span className="text-[12px] opacity-80">{error}</span>}
    </div>
  );
}

function VoiceBody({ chatId, m, onHeard }: { chatId: string; m: Message; onHeard: () => void }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [left, setLeft] = useState(m.duration ?? 0);
  const play = async () => {
    if (state === 'playing') {
      audio.current?.pause();
      setState('idle');
      return;
    }
    if (!audio.current) {
      setState('loading');
      try {
        const blob = await readFile(chatId, m.id, m.file!);
        const a = new Audio(URL.createObjectURL(blob));
        a.ontimeupdate = () => setLeft(Math.max(0, (a.duration || m.duration || 0) - a.currentTime));
        a.onended = () => {
          setState('idle');
          onHeard();
        };
        audio.current = a;
      } catch {
        setState('idle');
        return;
      }
    }
    await audio.current.play().catch(() => {});
    setState('playing');
  };
  useEffect(() => () => audio.current?.pause(), []);
  return (
    <div className="flex items-center gap-3 min-w-48">
      <button type="button" onClick={() => void play()} aria-label={state === 'playing' ? t('Pause') : t('Play')} className="size-10 rounded-full grid place-items-center bg-black/10 hover:bg-black/15">
        {state === 'loading' ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : state === 'playing' ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
      </button>
      <span className="text-[13px] font-medium">🎤 {clockText(left)}</span>
    </div>
  );
}

type ThreadProps = {
  chatId: string;
  chat?: Chat;
  me: string;
  myName: string;
  support: string | null;
  title: string;
  profiles: Record<string, Profile | null>;
  /** for Forward: my other chats and their names */
  chats: Chat[];
  titleOf: (c: Chat) => string;
  /** people I blocked (users/{me}/private/blocks) */
  blocked: string[];
  onBack: () => void;
};

/** "Messages delete" choices (the app's SeenDeleteSheet). */
export const seenLabel = (t: (s: string) => string, v: SeenDelete) => (v === 1 ? t('As soon as seen') : v === 5 ? t('5 minutes after seen') : v === 60 ? t('1 hour after seen') : t('24 hours'));
export const seenNote = (t: (s: string) => string, v: SeenDelete) =>
  v === 1
    ? t('Deleted for everyone once they\'ve seen it and leave the chat. Not seen: deleted after 24 hours.')
    : v === 0
      ? t('24 hours after they\'re sent, seen or not.')
      : `${seenLabel(t, v)}. ${t('Not seen: deleted after 24 hours.')}`;

export function Thread({ chatId, chat, me, support, title, profiles, chats, titleOf, blocked, onBack }: ThreadProps) {
  const t = useT();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Message | null>(null);
  const [toDelete, setToDelete] = useState<Message | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // dialogs
  const [seenOpen, setSeenOpen] = useState(false);
  const [forwarding, setForwarding] = useState<Message | null>(null);
  const [reporting, setReporting] = useState<{ kind: 'message'; m: Message } | { kind: 'user' } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; action: string; run: () => void } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const removing = useRef(new Set<string>());
  const prefs = useChatPrefs();
  const isSupport = isSupportChat(chatId, support);
  const group = chat?.type === 'group';
  const directOther = chat?.type === 'direct' ? chat.members.find((u) => u !== me) : undefined;
  const blockedHere = !!directOther && blocked.includes(directOther);
  const seenDelete: SeenDelete = chat?.seenDelete ?? DEFAULT_SEEN_DELETE;
  const [liveOther, setLiveOther] = useState<Profile | null>(null);
  useEffect(() => (directOther ? watchProfile(directOther, setLiveOther) : undefined), [directOther]);

  useEffect(() => watchMessages(chatId, setMsgs, () => setError(t('Messages could not load'))), [chatId, t]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // messages I sent from this page, shown at once (🕓) until the server's copy arrives in `msgs`
  const [outbox, setOutbox] = useState<Message[]>([]);
  // a dead connection (sleep, Wi-Fi change, a frozen background tab) leaves writes queued: restart Firestore's
  // connection when the tab is shown again and when the network is back
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === 'visible') void reconnect().catch(() => {});
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  // what this browser shows: not expired, not hidden ("Delete for me"), not cleared, not from people I blocked
  const clearedAt = prefs.cleared[chatId] ?? 0;
  const live = useMemo(() => {
    const server = (msgs ?? []).filter((m) => !isExpired(m.expiresAt, now) && !prefs.hidden[m.id] && m.createdAt > clearedAt && !blocked.includes(m.from)).reverse();
    const have = new Set(server.map((m) => m.id));
    return [...server, ...outbox.filter((m) => !have.has(m.id))];
  }, [msgs, outbox, now, prefs.hidden, clearedAt, blocked]);

  // expired messages go for everyone; opening clears my unread count; seen ones move to the chat's "Messages delete"
  useEffect(() => {
    for (const m of msgs ?? []) {
      if (!isExpired(m.expiresAt, now) || removing.current.has(m.id)) continue;
      removing.current.add(m.id);
      void deleteExpired(chatId, m).catch(() => {});
    }
  }, [msgs, now, chatId]);
  const unreadForMe = chat?.unread[me] ?? 0;
  useEffect(() => {
    if (document.visibilityState === 'visible') void markRead(chatId, me).catch(() => {});
  }, [chatId, me, unreadForMe, msgs?.length]);
  useEffect(() => {
    if (!chat || !msgs || isSupport) return;
    const due = seenToShorten(msgs, chat.members, chat.readAt, me, Date.now(), seenLifeMs(chat.seenDelete));
    if (due.length) void shortenSeen(chatId, due, chat.last?.id, seenLifeMs(chat.seenDelete)).catch(() => {});
  }, [msgs, chat, me, chatId, isSupport]);
  // "As soon as seen": what everyone has seen is deleted for everyone when I leave the chat (or close the page)
  const burnRef = useRef<() => void>(() => {});
  useEffect(() => {
    burnRef.current = () => {
      if (!chat || !msgs || isSupport || !burnsOnLeave(chat.seenDelete)) return;
      const due = seenToBurn(msgs, chat.members, chat.readAt, me, Date.now());
      if (due.length) void burnSeen(chatId, due, chat.last?.id).catch(() => {});
    };
  }, [chat, msgs, me, chatId, isSupport]);
  useEffect(() => {
    const leave = () => burnRef.current();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  // braces: Chrome's scrollIntoView returns a Promise, and an effect may only return a clean-up function
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [live.length]);

  const others = (chat?.members ?? []).filter((u) => u !== me);
  const other = others.length === 1 ? liveOther ?? profiles[others[0]] : undefined;
  const status = isSupport
    ? t('Messages and files here delete after {days} days', { days: SUPPORT_DAYS })
    : group
      ? t('{count} members', { count: chat?.members.length ?? 0 })
      : other?.lastSeen && now - other.lastSeen < 3 * 60_000
        ? t('Online')
        : other
          ? `@${other.username}`
          : '';
  // 🕓 sending -> ✓ sent -> ✓✓ delivered (they've been online since) -> green ✓✓ seen (they opened the chat)
  const seenByAll = (m: Message) => others.length > 0 && others.every((u) => (chat?.readAt[u] ?? 0) >= m.createdAt);
  const deliveredToAll = (m: Message) => others.length > 0 && others.every((u) => (chat?.readAt[u] ?? 0) >= m.createdAt || ((u === others[0] && liveOther?.lastSeen) || profiles[u]?.lastSeen || 0) >= m.createdAt);

  const flash = (s: string) => {
    setNote(s);
    setTimeout(() => setNote((cur) => (cur === s ? null : cur)), 3500);
  };

  // like WhatsApp: the box clears and the message shows at once (🕓 until the server has it); no waiting here
  const send = () => {
    const body = text.trim();
    if (!body) return;
    setError(null);
    setText('');
    const failed = () => {
      setError(t('Not sent. Check your connection and try again.'));
      setText((cur) => cur || body);
    };
    if (editing) {
      setEditing(null);
      void editMessage(chatId, editing.id, body).catch(failed);
      return;
    }
    const link = parseLink(body);
    const asLink = !!link && link.url === body.replace(/\s+/g, '');
    // eslint-disable-next-line react-hooks/purity -- runs on Send, not during render
    const at = Date.now();
    const m: Message = { id: newMessageId(chatId), from: me, kind: asLink ? 'link' : 'text', ...(asLink ? { link } : { text: body }), createdAt: at, expiresAt: at + 24 * 3600_000, viewOnce: false, allowSave: true, opened: false, pending: true };
    setOutbox((o) => [...o, m]);
    deliver(m);
  };

  /** Sends an outbox message (again); a failure marks it red with the reason, tap it to try again. */
  const deliver = (m: Message) => {
    setOutbox((o) => o.map((x) => (x.id === m.id ? { ...x, failed: false } : x)));
    const known = chat ? { members: chat.members, support } : undefined;
    const sent = m.kind === 'link' && m.link ? sendLink(chatId, me, m.link, undefined, known, m.id) : sendText(chatId, me, m.text ?? '', known, m.id);
    sent.catch((e: unknown) => {
      setOutbox((o) => o.map((x) => (x.id === m.id ? { ...x, failed: true } : x)));
      const code = (e as { status?: string })?.status;
      setError(
        code === 'RESOURCE_EXHAUSTED'
          ? t('Chat has reached today\'s free limit. Try again later.')
          : code === 'PERMISSION_DENIED'
            ? t('This message wasn\'t allowed. You may have been removed from this chat.')
            : t('Not sent. Check your connection and try again.'),
      );
    });
  };

  const attach = async (f: File) => {
    if (f.size > MAX_CHAT_FILE_MB * 1024 * 1024) return setError(t('Files up to {mb} MB can be sent.', { mb: MAX_CHAT_FILE_MB }));
    setSending(true);
    setError(null);
    try {
      await sendFile(chatId, me, f);
    } catch (e) {
      setError(e instanceof ChatError ? e.message : t('Could not send the file. Try again.'));
    }
    setSending(false);
  };

  // ---- voice messages (up to a minute) ----
  const sendRecording = async (r: Recording | null) => {
    if (!r) return;
    setSending(true);
    try {
      await sendVoice(chatId, me, r.blob, r.seconds);
    } catch (e) {
      setError(e instanceof ChatError ? e.message : t('Not sent'));
    }
    setSending(false);
  };
  const recorder = useRecorder((r) => void sendRecording(r));

  // ---- report, block, clear, leave (the app's thread menu) ----
  const report = async (why: string) => {
    const r = reporting;
    setReporting(null);
    if (!r) return;
    try {
      if (r.kind === 'message') await sendReport(me, { kind: 'message', chatId, msgId: r.m.id, reported: r.m.from, text: [r.m.text ?? r.m.file?.name ?? r.m.link?.url ?? '', why].filter(Boolean).join('\n\n') });
      else if (directOther)
        await sendReport(me, {
          kind: 'user',
          chatId,
          reported: directOther,
          text: [live.filter((m) => m.from === directOther).slice(-5).map((m) => m.text ?? m.file?.name ?? '').join('\n'), why].filter(Boolean).join('\n\n'),
        });
      flash(t('Thanks for reporting'));
    } catch {
      setError(t('Not reported'));
    }
  };
  const block = (on: boolean) => {
    if (!directOther) return;
    const run = () => void setBlocked(me, directOther, on).catch(() => setError(on ? t('Not blocked') : t('Not unblocked')));
    if (!on) return run();
    setConfirm({ title: t('Block {name}?', { name: title }), body: t('They can\'t message you, and you can\'t message them, until you unblock.'), action: t('Block'), run });
  };

  const forwardTo = async (target: Chat) => {
    const m = forwarding;
    setForwarding(null);
    if (!m) return;
    try {
      await forwardMessage(m, chatId, target.id, me);
      flash(t('Forwarded to {name}', { name: titleOf(target) }));
    } catch {
      setError(t('Not forwarded'));
    }
  };

  const mineIds = (msgs ?? []).filter((m) => m.from === me).map((m) => m.id);
  const menuItems: MenuItem[] = [
    !isSupport && { label: t('Messages delete'), icon: Clock, onSelect: () => setSeenOpen(true) },
    { label: t('Clear chat'), icon: Eraser, onSelect: () => setConfirm({ title: t('Clear this chat?'), body: t('Its messages are removed from this browser. The others still have them.'), action: t('Clear'), run: () => clearChat(chatId) }) },
    !!directOther && !isSupport && { label: blockedHere ? t('Unblock') : t('Block'), icon: Ban, danger: !blockedHere, onSelect: () => block(!blockedHere) },
    !!directOther && !isSupport && { label: t('Report'), icon: Flag, danger: true, onSelect: () => setReporting({ kind: 'user' }) },
    !!mineIds.length && {
      label: t('Delete my messages'),
      icon: Trash2,
      danger: true,
      onSelect: () => setConfirm({ title: t('Delete your messages?'), body: t('Everything you sent in this chat is deleted for everyone.'), action: t('Delete'), run: () => mineIds.forEach((id) => void deleteMessage(chatId, id).catch(() => {})) }),
    },
    { label: t('Delete chat'), icon: Trash2, danger: true, onSelect: () => setConfirm({ title: t('Delete this chat?'), body: t('It leaves your list in this browser until a new message comes. The others still have it.'), action: t('Delete'), run: () => { deleteChat(chatId); onBack(); } }) },
    group && {
      label: t('Leave group'),
      icon: LogOut,
      danger: true,
      onSelect: () => setConfirm({ title: t('Leave {name}?', { name: title }), body: t('You won\'t get its messages any more.'), action: t('Leave group'), run: () => void leaveGroup(chatId, me).then(onBack, () => setError(t('Could not leave'))) }),
    },
  ];

  const messageItems = (m: Message, mine: boolean): MenuItem[] => [
    (m.kind === 'text' || m.kind === 'link') && { label: t('Copy'), icon: Copy, onSelect: () => void navigator.clipboard?.writeText(m.text ?? m.link?.url ?? '').then(() => flash(t('Copied'))) },
    mine && m.kind === 'text' && canEdit(m, me, now) && { label: t('Edit'), icon: Pencil, onSelect: () => { setEditing(m); setText(m.text ?? ''); } },
    !m.pending && m.allowSave !== false && !m.viewOnce && { label: t('Forward'), icon: Forward, onSelect: () => setForwarding(m) },
    !mine && { label: t('Report'), icon: Flag, danger: true, onSelect: () => setReporting({ kind: 'message', m }) },
    !m.pending && { label: t('Delete for me'), icon: EyeOff, onSelect: () => hideMessage(m.id, m.expiresAt) },
    mine && !m.pending && { label: t('Delete for everyone'), icon: Trash2, danger: true, onSelect: () => setToDelete(m) },
  ];

  const forwardTargets = chats.filter((c) => c.id !== chatId);

  return (
    <div className="card flex flex-col h-[calc(100dvh-7rem)] min-h-[28rem] overflow-hidden">
      <header className="flex items-center gap-3 px-3 py-2.5 border-b border-line">
        <button type="button" onClick={onBack} aria-label={t('Back')} className="size-10 rounded-full grid place-items-center hover:bg-fill lg:hidden">
          <ArrowLeft size={19} aria-hidden="true" className="flip-rtl" />
        </button>
        <Avatar uid={isSupport ? 'zipyzee' : group ? chatId : others[0] ?? ''} name={title} team={isSupport} group={group} />
        <span className="flex-1 min-w-0">
          <span className="block font-semibold truncate" dir="auto">
            {title}
          </span>
          <span className={`block text-[12px] truncate ${status === t('Online') ? 'text-success' : 'text-secondary'}`}>{status}</span>
        </span>
        <Menu label={t('Chat options')} items={menuItems}>
          <MoreVertical size={19} aria-hidden="true" />
        </Menu>
      </header>

      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 flex flex-col gap-1.5" aria-live="polite">
        {msgs == null ? (
          <Loader2 size={22} className="animate-spin text-primary m-auto" aria-label={t('Loading messages')} />
        ) : (
          <>
            {/* the auto-delete note, like the app's pill at the top of a thread; tap to change it */}
            <button
              type="button"
              disabled={isSupport}
              onClick={() => setSeenOpen(true)}
              className="self-center mb-2 max-w-md flex items-start gap-1.5 rounded-xl bg-warning-soft/70 px-3 py-2 text-center text-[12px] text-secondary enabled:hover:bg-warning-soft"
            >
              <Timer size={14} aria-hidden="true" className="shrink-0 mt-px" />
              <span>{isSupport ? t('Messages and files here delete after {days} days', { days: SUPPORT_DAYS }) : seenNote(t, seenDelete)}</span>
            </button>
            {isSupport && (
              <div className="self-start max-w-[80%] rounded-2xl rounded-ss-md bg-fill px-3.5 py-2.5 text-[14px]">{t('Hi! 👋 This is the ZipyZee team. Tell us a tool you need, a problem you ran into, or how we can make the app better. We read every message and reply here.')}</div>
            )}
            {live.map((m, i) => {
              const mine = m.from === me;
              const prev = live[i - 1];
              const day = !prev || !sameDay(prev.createdAt, m.createdAt);
              const sender = group && !mine && (!prev || prev.from !== m.from) ? profiles[m.from]?.name : undefined;
              return (
                <div key={m.id} className="flex flex-col">
                  {day && <p className="self-center my-2 px-3 py-1 rounded-full bg-fill text-[11px] font-medium text-secondary">{dayLabel(m.createdAt || now)}</p>}
                  <div className={`group flex items-end gap-1 max-w-[85%] ${mine ? 'self-end flex-row-reverse' : 'self-start'}`}>
                    <div className={`rounded-2xl px-3.5 py-2 text-[14px] ${mine ? 'lime-fill rounded-ee-md' : 'bg-fill rounded-ss-md'}`}>
                      {sender && <p className="text-[12px] font-semibold text-primary mb-0.5">{sender}</p>}
                      {m.kind === 'text' && (
                        <p className="whitespace-pre-wrap break-words" dir="auto">
                          <Linked text={m.text ?? ''} />
                        </p>
                      )}
                      {m.kind === 'link' && m.link && (
                        <a href={m.link.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg bg-black/5 px-2.5 py-2 hover:bg-black/10">
                          <ExternalLink size={16} aria-hidden="true" className="shrink-0" />
                          <span className="min-w-0">
                            <span className="block font-semibold truncate">{m.link.title || m.link.domain}</span>
                            <span className="block text-[12px] opacity-75 truncate" dir="ltr">
                              {m.link.url}
                            </span>
                          </span>
                        </a>
                      )}
                      {m.kind === 'link' && m.text && (
                        <p className="mt-1 whitespace-pre-wrap break-words" dir="auto">
                          {m.text}
                        </p>
                      )}
                      {m.kind === 'file' && m.file && <FileBody chatId={chatId} m={m} mine={mine} />}
                      {m.kind === 'file' && !m.file && <p className="italic opacity-75">{t('View-once file, opened')}</p>}
                      {m.kind === 'voice' && m.file && <VoiceBody chatId={chatId} m={m} onHeard={() => chat && void markHeard(chatId, m, chat.members, me, chat.last?.id).catch(() => {})} />}
                      <p className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] ${mine ? 'opacity-70' : 'text-secondary'}`}>
                        {m.editedAt && <span>{t('Edited')} ·</span>}
                        <span title={t('Deletes in {n} h', { n: hoursLeft(m.expiresAt, now) })}>{timeOfDay(m.createdAt || now)}</span>
                        {mine &&
                          (m.failed ? (
                            <button type="button" onClick={() => deliver(m)} title={t('Not sent. Tap to try again.')} aria-label={t('Not sent. Tap to try again.')} className="text-error">
                              <AlertCircle size={13} aria-hidden="true" />
                            </button>
                          ) : m.pending ? (
                            <Clock size={12} aria-label={t('Sending')} />
                          ) : seenByAll(m) ? (
                            <CheckCheck size={14} className="text-[#1D7A2E]" aria-label={t('Seen')} />
                          ) : deliveredToAll(m) ? (
                            <CheckCheck size={14} aria-label={t('Delivered')} />
                          ) : (
                            <Check size={14} aria-label={t('Sent')} />
                          ))}
                      </p>
                    </div>
                    <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                      <Menu label={t('More options')} items={messageItems(m, mine)} align={mine ? 'end' : 'start'} className="size-7 rounded-full grid place-items-center hover:bg-fill text-secondary">
                        <MoreHorizontal size={15} aria-hidden="true" />
                      </Menu>
                    </span>
                  </div>
                </div>
              );
            })}
          </>
        )}
        <div ref={bottom} />
      </div>

      <ConfirmDialog
        open={!!toDelete}
        icon={<Trash2 size={22} aria-hidden="true" />}
        title={t('Delete message?')}
        body={t('It is deleted for everyone in this chat.')}
        confirm={t('Delete')}
        danger
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const m = toDelete;
          setToDelete(null);
          if (m) void deleteMessage(chatId, m.id).catch(() => setError(t('Not deleted')));
        }}
      />
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirm={confirm?.action ?? ''}
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          c?.run();
        }}
      />

      <Dialog open={seenOpen} title={t('Messages delete')} onClose={() => setSeenOpen(false)}>
        <p className="text-[13px] text-secondary">{t('For everyone in this chat. Voice messages still delete a minute after they\'re played.')}</p>
        <div className="flex flex-col gap-1.5">
          {SEEN_CHOICES.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={seenDelete === v}
              onClick={() => {
                setSeenOpen(false);
                if (v !== seenDelete) void setSeenDelete(chatId, v).catch(() => setError(t('Not saved')));
              }}
              className={`flex items-start gap-3 rounded-row px-3 py-2.5 text-start border ${seenDelete === v ? 'border-primary bg-primary/5' : 'border-line hover:bg-fill'}`}
            >
              <span className={`mt-0.5 size-4 rounded-full border-2 shrink-0 ${seenDelete === v ? 'border-primary bg-primary' : 'border-line-strong'}`} />
              <span>
                <span className="block text-[14px] font-semibold">{seenLabel(t, v)}</span>
                <span className="block text-[12px] text-secondary">{v === 1 ? t('Deleted for everyone once they\'ve seen it and leave the chat. Not seen: deleted after 24 hours.') : v === 0 ? t('24 hours after they\'re sent, seen or not.') : t('Not seen: deleted after 24 hours.')}</span>
              </span>
            </button>
          ))}
        </div>
      </Dialog>

      <Dialog open={!!forwarding} title={t('Forward to')} onClose={() => setForwarding(null)}>
        {!forwardTargets.length ? (
          <p className="text-[14px] text-secondary">{t('No chats yet')}</p>
        ) : (
          <ul className="flex flex-col max-h-[60vh] overflow-y-auto -mx-1">
            {forwardTargets.map((c) => {
              const o = c.members.find((u) => u !== me) ?? '';
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => void forwardTo(c)} className="w-full flex items-center gap-3 px-2 py-2 rounded-row hover:bg-fill text-start">
                    <Avatar uid={c.type === 'group' ? c.id : o} name={titleOf(c)} group={c.type === 'group'} team={isSupportChat(c.id, support)} />
                    <span className="flex-1 font-semibold text-[14px] truncate" dir="auto">
                      {titleOf(c)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Dialog>

      <ReportDialog
        open={!!reporting}
        title={reporting?.kind === 'user' ? t('Report {name}?', { name: title }) : t('Report this message?')}
        body={reporting?.kind === 'user' ? t('Their last few messages are sent to the ZipyZee team to review. They aren\'t told.') : t('The message is sent to the ZipyZee team to review. The sender isn\'t told.')}
        canBlock={reporting?.kind === 'user' && !!directOther && !blockedHere}
        onCancel={() => setReporting(null)}
        onReport={(why, thenBlock) => {
          void report(why).then(() => {
            if (thenBlock && directOther) void setBlocked(me, directOther, true).catch(() => setError(t('Not blocked')));
          });
        }}
      />

      {note && (
        <p className="px-4 py-1.5 text-[13px] text-success border-t border-line" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="px-4 py-1.5 text-[13px] text-error border-t border-line" role="alert">
          {error}
        </p>
      )}
      {recorder.problem && (
        <p className="px-4 py-1.5 text-[13px] text-error border-t border-line" role="alert">
          {recorder.problem === 'denied' ? t('Allow the microphone for this site in your browser to send voice messages.') : t('The microphone couldn\'t start. Close other apps that use it and try again.')}
        </p>
      )}
      {editing && (
        <p className="px-4 py-1.5 text-[12px] text-secondary border-t border-line flex items-center gap-2">
          <Pencil size={13} aria-hidden="true" />
          <span className="flex-1">{t('Editing message')}</span>
          <button type="button" onClick={() => { setEditing(null); setText(''); }} aria-label={t('Cancel editing')} className="size-7 rounded-full grid place-items-center hover:bg-fill">
            <X size={14} aria-hidden="true" />
          </button>
        </p>
      )}

      {blockedHere ? (
        // blocked (like WhatsApp): no message box until they're unblocked
        <div className="p-3 border-t border-line flex flex-col items-center gap-1 text-center">
          <p className="text-[13px] text-secondary">{t('You blocked this person.')}</p>
          <button type="button" onClick={() => block(false)} className="text-[14px] font-semibold text-primary hover:underline">
            {t('Unblock')}
          </button>
        </div>
      ) : recorder.state === 'recording' ? (
        <div className="flex items-center gap-3 p-2.5 border-t border-line">
          <button type="button" onClick={() => void recorder.stop(false)} aria-label={t('Delete recording')} title={t('Delete recording')} className="size-11 rounded-full grid place-items-center hover:bg-fill shrink-0 text-error">
            <Trash2 size={19} aria-hidden="true" />
          </button>
          <span className="flex-1 flex items-center gap-2 text-[15px] font-medium tabular-nums">
            <span className="size-2.5 rounded-full bg-error animate-pulse" aria-hidden="true" />
            {clockText(recorder.seconds)} / {clockText(MAX_VOICE_S)}
          </span>
          <button type="button" onClick={() => void recorder.stop(true).then(sendRecording)} aria-label={t('Send voice message')} title={t('Send voice message')} className="size-11 rounded-full lime-fill grid place-items-center shrink-0">
            <Send size={18} aria-hidden="true" className="flip-rtl" />
          </button>
        </div>
      ) : (
        <form
          className="flex items-end gap-2 p-2.5 border-t border-line"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void attach(f);
            }}
          />
          {!editing && (
            <button type="button" onClick={() => fileInput.current?.click()} disabled={sending} aria-label={t('Send a file')} title={t('Send a file')} className="size-11 rounded-full grid place-items-center hover:bg-fill shrink-0">
              {sending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Paperclip size={19} aria-hidden="true" />}
            </button>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            dir="auto"
            placeholder={t('Message')}
            aria-label={t('Message')}
            className="flex-1 min-h-11 max-h-36 resize-none rounded-[22px] bg-fill px-4 py-2.5 text-[15px] focus:outline-2 focus:outline-primary"
          />
          {/* empty box: the mic records a voice message; with text: Send */}
          {!text.trim() && !editing ? (
            <button type="button" onClick={() => void recorder.start()} disabled={recorder.state === 'starting' || sending} aria-label={t('Record a voice message')} title={t('Record a voice message')} className="size-11 rounded-full lime-fill grid place-items-center shrink-0 disabled:opacity-50">
              {recorder.state === 'starting' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
            </button>
          ) : (
            <button type="submit" disabled={!text.trim()} aria-label={editing ? t('Save') : t('Send')} title={editing ? t('Save') : t('Send')} className="size-11 rounded-full lime-fill grid place-items-center shrink-0 disabled:opacity-50">
              {editing ? <Check size={19} aria-hidden="true" /> : <Send size={18} aria-hidden="true" className="flip-rtl" />}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

/** Report (Google Play's user-generated content policy): an optional note, then Report (or Report and block). */
function ReportDialog({ open, title, body, canBlock, onCancel, onReport }: { open: boolean; title: string; body: string; canBlock: boolean; onCancel: () => void; onReport: (why: string, thenBlock: boolean) => void }) {
  const t = useT();
  const [why, setWhy] = useState('');
  const done = (thenBlock: boolean) => {
    onReport(why.trim(), thenBlock);
    setWhy('');
  };
  return (
    <Dialog open={open} title={title} onClose={onCancel}>
      <p className="text-[14px] text-secondary">{body}</p>
      <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={500} dir="auto" placeholder={t('What\'s wrong? (optional)')} className="w-full rounded-tile bg-surface border border-line-strong p-3 text-[14px]" />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-5 min-h-11 rounded-full text-[14px] font-semibold border border-line-strong hover:bg-fill">
          {t('Cancel')}
        </button>
        {canBlock && (
          <button type="button" onClick={() => done(true)} className="px-5 min-h-11 rounded-full text-[14px] font-semibold border border-error text-error hover:bg-error/5">
            {t('Report and block')}
          </button>
        )}
        <button type="button" onClick={() => done(false)} className="px-5 min-h-11 rounded-full text-[14px] font-semibold bg-error text-white hover:brightness-95">
          {t('Report')}
        </button>
      </div>
    </Dialog>
  );
}
