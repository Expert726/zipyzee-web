'use client';
// Email + password sign-in and sign-up (the app's LoginView / SignupView email parts): no verification step, Forgot
// password = Firebase's reset email. Used by Chats (Auth.tsx Login) and Delete account. Same accounts as the app.
import { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useT } from '@/i18n/client';
import { ChatError, MIN_PASSWORD, resetPassword, signInEmail, signUpEmail } from '@/chat/firebase';
import { Button } from '../ui/Button';

const inputClass = 'w-full min-h-12 rounded-tile bg-surface border border-line-strong px-3 text-[15px] font-normal';

/** The "or" line between Google and email. */
export function OrLine() {
  const t = useT();
  return (
    <div className="flex items-center gap-3 w-full text-[13px] font-medium text-secondary" aria-hidden="true">
      <span className="h-px flex-1 bg-line" />
      {t('or')}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function PasswordInput({ value, onChange, autoComplete, hint }: { value: string; onChange: (v: string) => void; autoComplete: string; hint?: string }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-start">
      {t('Password')}
      <span className="relative">
        <input
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          dir="ltr"
          className={`${inputClass} pe-12`}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? t('Hide password') : t('Show password')}
          className="absolute end-1 top-1/2 -translate-y-1/2 size-10 grid place-items-center text-secondary hover:text-text"
        >
          {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </span>
      {hint && <span className="text-[12px] font-normal text-secondary">{hint}</span>}
    </label>
  );
}

function EmailInput({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint?: string }) {
  const t = useT();
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-start">
      {t('Email')}
      <input type="email" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} dir="ltr" className={inputClass} />
      {hint && <span className="text-[12px] font-normal text-secondary">{hint}</span>}
    </label>
  );
}

const message = (e: unknown, t: (s: string) => string) => (e instanceof ChatError ? e.message : t('Something went wrong. Try again.'));

/** Email + password, Forgot password, Sign in; `onCreate` shows "New here? Create an account". */
export function EmailSignIn({ onCreate, email, setEmail }: { onCreate?: () => void; email: string; setEmail: (v: string) => void }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const signIn = async () => {
    setError(null);
    setSent(null);
    if (!email.trim() || !password) return setError(t('Enter your email and password.'));
    setBusy(true);
    await signInEmail(email, password).catch((e: unknown) => setError(message(e, t)));
    setBusy(false);
  };

  const forgot = async () => {
    setError(null);
    setSent(null);
    if (!email.trim()) return setError(t('Enter your email first, then tap Forgot password.'));
    await resetPassword(email).then(() => setSent(email.trim()), (e: unknown) => setError(message(e, t)));
  };

  return (
    <form
      className="flex flex-col gap-3 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        void signIn();
      }}
    >
      <EmailInput value={email} onChange={setEmail} />
      <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      <button type="button" onClick={() => void forgot()} className="self-end text-[13px] font-semibold text-primary hover:underline">
        {t('Forgot password?')}
      </button>
      {error && <p className="text-[13px] text-error text-start" role="alert">{error}</p>}
      {sent && <p className="text-[13px] text-start" role="status">{t('We sent a link to reset your password to {trim}.', { trim: sent })}</p>}
      <Button type="submit" disabled={busy}>
        {busy ? <Loader2 size={18} className="animate-spin" aria-label={t('Loading')} /> : t('Sign in')}
      </Button>
      {onCreate && (
        <p className="text-[13px] text-secondary">
          {t('New here? ')}
          <button type="button" onClick={onCreate} className="font-semibold text-primary hover:underline">
            {t('Create an account')}
          </button>
        </p>
      )}
    </form>
  );
}

/** Full name, email, password (8+): the account is made at once; Create account (username) comes next. */
export function EmailSignUp({ onSignIn, email, setEmail }: { onSignIn: () => void; email: string; setEmail: (v: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setError(null);
    if (!name.trim()) return setError(t('Enter your name.'));
    if (!email.trim() || !password) return setError(t('Enter your email and password.'));
    if (password.length < MIN_PASSWORD) return setError(t('Use at least 8 characters.'));
    setBusy(true);
    await signUpEmail(name, email, password).catch((e: unknown) => setError(message(e, t)));
    setBusy(false);
  };

  return (
    <form
      className="flex flex-col gap-3 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-start">
        {t('Full name')}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" dir="auto" className={inputClass} />
      </label>
      <EmailInput value={email} onChange={setEmail} hint={t('Only you can see it.')} />
      <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" hint={t('At least 8 characters.')} />
      {error && <p className="text-[13px] text-error text-start" role="alert">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy ? <Loader2 size={18} className="animate-spin" aria-label={t('Loading')} /> : t('Create account')}
      </Button>
      <p className="text-[13px] text-secondary">
        {t('Already have an account? ')}
        <button type="button" onClick={onSignIn} className="font-semibold text-primary hover:underline">
          {t('Sign in')}
        </button>
      </p>
    </form>
  );
}
